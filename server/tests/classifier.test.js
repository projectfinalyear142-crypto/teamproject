import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import express from 'express';
import { classifyCommunityRequest, classifyRequest } from '../src/services/classifier.js';
import { createStore } from '../src/store.js';
import { seedStore } from '../src/seed.js';
import { issueSession } from '../src/middleware/auth.js';
import requestRoutes from '../src/routes/requests.js';
import { errorHandler } from '../src/middleware/error.js';

async function mockProvider(payload, onRequest = null) {
  const server = http.createServer((req, res) => {
    if (req.url !== '/v1/chat/completions' || req.method !== 'POST') { res.writeHead(404); res.end(); return; }
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      if (onRequest) onRequest(JSON.parse(raw));
      if (payload instanceof Error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: payload.message }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  return { server, url: `http://127.0.0.1:${address.port}/v1` };
}

function configure(url) {
  process.env.AI_API_KEY = 'local-test-key';
  process.env.AI_BASE_URL = url;
  process.env.AI_MODEL = 'local-test-model';
}

function clearConfig() {
  delete process.env.AI_API_KEY;
  delete process.env.AI_BASE_URL;
  delete process.env.AI_MODEL;
}

test('OpenAI-compatible provider output is parsed and validated', async () => {
  const { server, url } = await mockProvider({ category: 'Plumbing', requiredSkills: ['Plumbing'], requestType: 'Skilled Assistance', urgency: 'Normal', confidence: 0.91 });
  configure(url);
  try {
    const result = await classifyRequest('Leaking tap', 'Water is leaking under the sink');
    assert.equal(result.source, 'ai');
    assert.equal(result.category, 'Plumbing');
    assert.equal(result.confidence, 0.91);
  } finally { clearConfig(); server.close(); }
});

test('Invalid provider output falls back instead of creating unsafe fields', async () => {
  const { server, url } = await mockProvider({ category: 'Not a real category', requiredSkills: ['root access'], requestType: 'Skilled Assistance', urgency: 'Normal', confidence: 0.99 });
  configure(url);
  try {
    const result = await classifyRequest('Leaking tap', 'Water is leaking under the sink');
    assert.equal(result.source, 'fallback');
    assert.equal(result.category, 'Plumbing');
    assert.deepEqual(result.requiredSkills, ['Plumbing']);
  } finally { clearConfig(); server.close(); }
});

test('Community classifier maps natural-language requests and uncertain inputs gracefully', async () => {
  clearConfig();
  const cases = [
    ['Carry heavy sofa', 'I need someone to help me carry furniture upstairs.', 'General Assistance', [], 'Household Assistance'],
    ['Mathematics help', 'I need help understanding mathematics.', 'Skilled Assistance', ['Mathematics'], 'Education & Tutoring'],
    ['Broken wall switch', 'My electrical switch is not working.', 'Skilled Assistance', ['Electrical work'], 'Electrical Assistance'],
    ['Bathroom tap issue', 'I need someone to help me fix a leaking tap.', 'Skilled Assistance', ['Plumbing'], 'Plumbing Assistance'],
    ['New laptop setup', 'I need help setting up my laptop.', 'General Assistance', [], 'Technical Assistance'],
    ['Help for neighbour', 'An elderly person nearby needs help buying groceries.', 'General Assistance', [], 'Daily Living Assistance'],
    ['Need assistance', 'Looking for an extra hand with a personal matter today.', 'General Assistance', [], 'Other / Needs Review'],
  ];

  for (const [title, description, requestType, requiredSkills, expected] of cases) {
    const result = await classifyCommunityRequest({ title, description, requestType, requiredSkills });
    assert.equal(result.category, expected, `Expected ${title} -> ${expected}, got ${result.category}`);
    assert.equal(result.source, 'fallback');
    assert.ok(Array.isArray(result.keywords));
  }
});

test('Community AI provider sends skills context, routes low confidence to Other / Needs Review, and falls back on errors', async () => {
  let capturedBody = null;
  const { server, url } = await mockProvider({
    category: 'Technical Assistance',
    keywords: ['laptop', 'wifi', 'setup'],
    confidence: 0.93,
    reason: 'User needs help configuring a laptop.',
  }, (body) => { capturedBody = body; });
  configure(url);

  try {
    const res = await classifyCommunityRequest({
      title: 'Device configuration',
      description: 'Need help getting my new workstation online.',
      requestType: 'Skilled Assistance',
      requiredSkills: ['Laptop setup'],
    });
    assert.equal(res.source, 'ai');
    assert.equal(res.category, 'Technical Assistance');
    assert.ok(res.keywords.includes('Laptop setup'));
    const userPayload = JSON.parse(capturedBody.messages[1].content);
    assert.deepEqual(userPayload.skills, ['Laptop setup']);
    assert.equal(userPayload.assistanceType, 'Skilled Assistance');
  } finally { clearConfig(); server.close(); }

  const lowConf = await mockProvider({
    category: 'Household Assistance',
    keywords: ['general'],
    confidence: 0.42,
    reason: 'Too vague to classify reliably.',
  });
  configure(lowConf.url);
  try {
    const res = await classifyCommunityRequest({
      title: 'Quick favour',
      description: 'Need someone to stop by for ten minutes.',
      requestType: 'General Assistance',
    });
    assert.equal(res.category, 'Other / Needs Review');
  } finally { clearConfig(); lowConf.server.close(); }

  const failing = await mockProvider(new Error('Provider offline'));
  configure(failing.url);
  try {
    const res = await classifyCommunityRequest({
      title: 'Leaking pipe',
      description: 'I need someone to help me fix a leaking tap.',
      requestType: 'General Assistance',
    });
    assert.equal(res.source, 'fallback');
    assert.equal(res.category, 'Plumbing Assistance');
  } finally { clearConfig(); failing.server.close(); }
});

test('Request creation automatically stores AI classification, preserves original selections, and re-classifies on description edit', async () => {
  const store = createStore('preview');
  await seedStore(store);
  const users = await store.all('users');
  const asha = users.find((u) => u.email === 'asha@helpgrid.demo');
  const arjun = users.find((u) => u.email === 'arjun@helpgrid.demo');

  let aiCalls = 0;
  const { server: aiServer, url } = await mockProvider({
    category: 'Education & Tutoring',
    keywords: ['mathematics', 'algebra', 'tutoring'],
    confidence: 0.94,
    reason: 'Request asks for help understanding mathematics.',
  }, () => { aiCalls += 1; });
  configure(url);

  const app = express();
  app.locals.store = store;
  app.use(express.json());
  app.use('/api/requests', requestRoutes);
  app.use(errorHandler);
  const apiServer = http.createServer(app);
  apiServer.listen(0, '127.0.0.1');
  await once(apiServer, 'listening');
  const base = `http://127.0.0.1:${apiServer.address().port}/api/requests`;

  const call = async (user, path = '', options = {}) => {
    const token = issueSession({ req: {}, cookie() {} }, user);
    const res = await fetch(`${base}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
    return { status: res.status, body: await res.json() };
  };

  try {
    // Create request with user-selected category 'Other' and 'General Assistance'
    const created = await call(asha, '', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Need help understanding algebra',
        description: 'I need help understanding mathematics and practice problems this week.',
        category: 'Other',
        requestType: 'General Assistance',
      }),
    });
    assert.equal(created.status, 201);
    assert.equal(aiCalls, 1);

    // Original user-selected fields are preserved; AI classification is saved separately
    assert.equal(created.body.request.category, 'Other');
    assert.equal(created.body.request.requestType, 'General Assistance');
    assert.equal(created.body.request.description, 'I need help understanding mathematics and practice problems this week.');
    assert.equal(created.body.request.aiClassification.category, 'Education & Tutoring');
    assert.equal(created.body.request.aiClassification.source, 'ai');
    assert.ok(created.body.request.aiClassification.keywords.includes('mathematics'));

    const createdId = created.body.request.id;

    // Dashboard reads must NEVER trigger additional AI calls
    const listBeforeAccept = await call(asha, '?scope=all');
    assert.equal(listBeforeAccept.status, 200);
    assert.equal(aiCalls, 1);
    assert.ok(listBeforeAccept.body.requests.some((r) => r.id === createdId && r.status === 'open' && r.aiClassification.category === 'Education & Tutoring'));

    // Updating description re-runs AI classification once
    const updated = await call(asha, `/${createdId}`, {
      method: 'PATCH',
      body: JSON.stringify({ description: 'I need help understanding calculus and differential equations.' }),
    });
    assert.equal(updated.status, 200);
    assert.equal(aiCalls, 2);

    // Accepting removes it from open count
    const acceptRes = await call(arjun, `/${createdId}/accept`, { method: 'POST' });
    assert.equal(acceptRes.status, 200);
    const listAfterAccept = await call(asha, '?scope=all');
    const openEdu = listAfterAccept.body.requests.filter((r) => r.status === 'open' && r.aiClassification.category === 'Education & Tutoring');
    assert.equal(openEdu.some((r) => r.id === createdId), false);
  } finally {
    clearConfig();
    aiServer.close();
    apiServer.close();
  }
});
