import { AI_CATEGORIES, CATEGORIES, CATEGORY_SKILLS, REQUEST_TYPES, URGENCIES } from '../constants.js';
import { cleanSkillTags } from '../utils/skills.js';

const keywordRules = [
  ['Plumbing', ['leak', 'leaking', 'tap', 'faucet', 'drain', 'pipe', 'toilet', 'sink', 'water']],
  ['Electrical', ['electric', 'wiring', 'switch', 'socket', 'light', 'fan', 'power', 'circuit']],
  ['Vehicle assistance', ['bicycle', 'bike', 'scooter', 'car', 'vehicle', 'tyre', 'tire', 'puncture']],
  ['Household assistance', ['move', 'moving', 'furniture', 'lift', 'carry', 'household', 'assemble', 'bookshelf']],
  ['Education', ['tutor', 'teach', 'teaching', 'homework', 'math', 'study', 'lesson', 'exam']],
  ['Errands and daily assistance', ['grocery', 'groceries', 'errand', 'shopping', 'medicine', 'pick up', 'daily']],
  ['Gardening', ['garden', 'plant', 'plants', 'watering', 'lawn', 'compost', 'prune']],
  ['Technology assistance', ['computer', 'laptop', 'wifi', 'wi-fi', 'printer', 'software', 'phone setup', 'technical']],
  ['Cooking and food assistance', ['cook', 'cooking', 'meal', 'food', 'kitchen', 'bake']],
];

const aiIntentRules = [
  {
    category: 'Plumbing Assistance',
    phrases: ['leaking tap', 'dripping tap', 'broken pipe', 'clogged sink', 'blocked drain', 'water leak', 'toilet flush'],
    tokens: ['plumb', 'plumbing', 'tap', 'faucet', 'leak', 'leaking', 'dripping', 'pipe', 'drain', 'sink', 'toilet', 'bathroom', 'valve', 'geyser'],
  },
  {
    category: 'Electrical Assistance',
    phrases: ['electrical switch', 'power outlet', 'circuit breaker', 'ceiling fan', 'light fixture', 'fuse box', 'short circuit'],
    tokens: ['electric', 'electrical', 'wiring', 'switch', 'socket', 'outlet', 'bulb', 'light', 'fan', 'power', 'circuit', 'fuse', 'voltage', 'inverter'],
  },
  {
    category: 'Household Assistance',
    phrases: ['carry furniture', 'move furniture', 'moving boxes', 'heavy lifting', 'clean room', 'home chores', 'shift sofa', 'carry upstairs'],
    tokens: ['furniture', 'sofa', 'couch', 'bed', 'mattress', 'table', 'chair', 'bookshelf', 'upstairs', 'downstairs', 'carry', 'lift', 'moving', 'household', 'clean', 'cleaning', 'organize', 'chores', 'shift'],
  },
  {
    category: 'Education & Tutoring',
    phrases: ['understanding mathematics', 'math homework', 'study help', 'exam preparation', 'school assignment', 'learn coding', 'tuition help'],
    tokens: ['math', 'mathematics', 'algebra', 'calculus', 'geometry', 'science', 'physics', 'chemistry', 'english', 'tutor', 'tutoring', 'teach', 'teaching', 'homework', 'study', 'studying', 'exam', 'lesson', 'assignment', 'subject', 'academic'],
  },
  {
    category: 'Technical Assistance',
    phrases: ['setting up my laptop', 'set up laptop', 'wifi connection', 'printer setup', 'phone setup', 'software install', 'email setup'],
    tokens: ['laptop', 'computer', 'desktop', 'pc', 'macbook', 'wifi', 'wi-fi', 'router', 'internet', 'printer', 'scanner', 'software', 'app', 'tablet', 'smartphone', 'phone', 'technical', 'tech', 'install', 'setup', 'update', 'backup'],
  },
  {
    category: 'Daily Living Assistance',
    phrases: ['buying groceries', 'elderly person', 'senior citizen', 'grocery shopping', 'pick up medicine', 'daily living', 'prepare meal', 'meal prep'],
    tokens: ['grocery', 'groceries', 'vegetables', 'supermarket', 'errand', 'errands', 'elderly', 'senior', 'medicine', 'pharmacy', 'prescription', 'shopping', 'companionship', 'cook', 'cooking', 'meal', 'food', 'deliver', 'daily'],
  },
  {
    category: 'Repair & Maintenance',
    phrases: ['bicycle puncture', 'flat tire', 'broken hinge', 'door lock', 'carpentry repair', 'appliance repair', 'garden maintenance'],
    tokens: ['repair', 'fix', 'fixing', 'broken', 'maintenance', 'carpenter', 'carpentry', 'hinge', 'door', 'window', 'lock', 'latch', 'paint', 'painting', 'bicycle', 'bike', 'scooter', 'car', 'vehicle', 'tyre', 'tire', 'puncture', 'garden', 'gardening', 'lawn', 'prune', 'appliance'],
  },
];

const AI_CONFIDENCE_THRESHOLD = 0.6;
const urgencyWords = ['urgent', 'emergency', 'immediately', 'asap', 'right now', 'today'];

function baseResult(category, confidence, source = 'fallback') {
  const requiredSkills = CATEGORY_SKILLS[category] || [];
  return {
    category,
    requiredSkills,
    requestType: requiredSkills.length ? 'Skilled Assistance' : 'General Assistance',
    urgency: 'Normal',
    confidence,
    source,
    needsConfirmation: confidence < 0.7,
  };
}

export function fallbackClassify(title, description) {
  const text = `${title} ${description}`.toLowerCase();
  let best = { category: 'Other', score: 0 };
  for (const [category, words] of keywordRules) {
    const score = words.reduce((total, word) => total + (text.includes(word) ? 1 : 0), 0);
    if (score > best.score) best = { category, score };
  }
  const result = baseResult(best.category, best.score ? Math.min(0.94, 0.58 + best.score * 0.12) : 0.32);
  if (urgencyWords.some((word) => text.includes(word))) result.urgency = 'Urgent';
  else if (text.includes('soon') || text.includes('this week')) result.urgency = 'High';
  result.reason = best.score ? `Matched ${best.score} keyword${best.score === 1 ? '' : 's'} locally.` : 'No clear keyword match; please confirm the category.';
  return result;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeWord(text, token) {
  return new RegExp(`\\b${escapeRegex(token)}\\b`, 'i').test(text);
}

export function fallbackClassifyCommunityRequest({
  title = '',
  description = '',
  requestType = 'General Assistance',
  requiredSkills = [],
  generalTasks = '',
} = {}) {
  const skillsText = Array.isArray(requiredSkills) && requiredSkills.length
    ? requiredSkills.join(' ')
    : '';
  const combined = `${title} ${description} ${requestType !== 'General Assistance' ? skillsText : ''} ${generalTasks}`.toLowerCase();

  let best = { category: 'Other / Needs Review', score: 0, matchedTerms: [] };
  let secondScore = 0;

  for (const rule of aiIntentRules) {
    const matchedTerms = [];
    let score = 0;

    for (const phrase of rule.phrases) {
      if (combined.includes(phrase)) {
        score += 2.5;
        matchedTerms.push(phrase);
      }
    }
    for (const token of rule.tokens) {
      if (hasWholeWord(combined, token)) {
        score += 1;
        if (!matchedTerms.some((term) => term.includes(token))) {
          matchedTerms.push(token);
        }
      }
    }

    if (score > best.score) {
      secondScore = best.score;
      best = { category: rule.category, score, matchedTerms };
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  const ambiguousTie = best.score > 0 && secondScore >= best.score && best.score < 2.5;
  const rawConfidence = best.score
    ? Math.min(0.95, 0.52 + best.score * 0.12 - (ambiguousTie ? 0.18 : 0))
    : 0.3;
  const uncertain = best.score < 1 || ambiguousTie || rawConfidence < AI_CONFIDENCE_THRESHOLD;
  const category = uncertain ? 'Other / Needs Review' : best.category;
  const confidence = Number((uncertain ? Math.min(0.55, rawConfidence) : rawConfidence).toFixed(2));
  const combinedKeywords = cleanSkillTags([
    ...(requestType !== 'General Assistance' ? requiredSkills : []),
    ...best.matchedTerms,
  ], 8);

  return {
    category,
    keywords: combinedKeywords,
    confidence,
    source: 'fallback',
    reason: uncertain
      ? 'Intent was ambiguous or general; assigned to Other / Needs Review.'
      : `Matched ${best.matchedTerms.slice(0, 3).join(', ')} using local intent analysis.`,
    classifiedAt: new Date(),
  };
}

function validateProviderResult(value) {
  if (!value || typeof value !== 'object') throw new Error('AI response was not an object.');
  if (!CATEGORIES.includes(value.category)) throw new Error('AI returned an unknown category.');
  if (!Array.isArray(value.requiredSkills) || value.requiredSkills.length > 8
    || value.requiredSkills.some((skill) => typeof skill !== 'string' || !skill.trim() || skill.trim().length > 60)) {
    throw new Error('AI returned invalid skill tags.');
  }
  if (!REQUEST_TYPES.includes(value.requestType)) throw new Error('AI returned an unknown request type.');
  if (!URGENCIES.includes(value.urgency)) throw new Error('AI returned an unknown urgency.');
  const confidence = Number(value.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) throw new Error('AI returned invalid confidence.');
  return {
    category: value.category,
    requiredSkills: cleanSkillTags(value.requiredSkills, 8),
    requestType: value.requestType,
    urgency: value.urgency,
    confidence,
    source: 'ai',
    needsConfirmation: confidence < 0.7,
    reason: 'Suggested by the configured AI provider; please review before publishing.',
  };
}

function validateCommunityProviderResult(value, { requiredSkills = [] } = {}) {
  if (!value || typeof value !== 'object') throw new Error('AI response was not an object.');
  const rawCategory = String(value.category || '').trim();
  const matchedCategory = AI_CATEGORIES.find((cat) => cat.toLowerCase() === rawCategory.toLowerCase());
  if (!matchedCategory) throw new Error('AI returned an unknown community category.');
  const confidence = Number(value.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error('AI returned invalid classification confidence.');
  }
  const rawKeywords = Array.isArray(value.keywords) ? value.keywords : [];
  if (rawKeywords.some((item) => typeof item !== 'string' || item.trim().length > 60)) {
    throw new Error('AI returned invalid keywords.');
  }
  const uncertain = confidence < AI_CONFIDENCE_THRESHOLD;
  const finalCategory = uncertain ? 'Other / Needs Review' : matchedCategory;
  const keywords = cleanSkillTags([...rawKeywords, ...requiredSkills], 8);
  const reason = typeof value.reason === 'string' && value.reason.trim()
    ? value.reason.trim().slice(0, 300)
    : (uncertain
      ? 'Uncertain natural-language match; placed in Other / Needs Review.'
      : `Classified into ${finalCategory} by AI natural-language analysis.`);
  return {
    category: finalCategory,
    keywords,
    confidence: Number(confidence.toFixed(2)),
    source: 'ai',
    reason,
    classifiedAt: new Date(),
  };
}

async function callAiChatJson(messages) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return null;
  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.AI_TIMEOUT_MS || 12000));
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.AI_MODEL || 'gpt-4o-mini',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages,
      }),
    });
    if (!response.ok) throw new Error(`AI provider returned ${response.status}.`);
    const payload = await response.json();
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error('AI provider returned no classification.');
    return JSON.parse(content);
  } finally {
    clearTimeout(timeout);
  }
}

async function providerClassify(title, description) {
  const parsed = await callAiChatJson([
    {
      role: 'system',
      content: `Classify a community help request. Return ONLY JSON with category, requiredSkills, requestType, urgency, confidence. category must be one of ${JSON.stringify(CATEGORIES)}. requiredSkills must be an array of at most 8 concise free-text skill labels, not predefined IDs. requestType must be one of ${JSON.stringify(REQUEST_TYPES)}. urgency must be one of ${JSON.stringify(URGENCIES)}. Confidence is a number from 0 to 1. Do not assign helpers or make safety/moderation decisions.`,
    },
    { role: 'user', content: JSON.stringify({ title, description }) },
  ]);
  if (!parsed) return null;
  return validateProviderResult(parsed);
}

async function providerClassifyCommunityRequest({
  title,
  description,
  requestType,
  requiredSkills = [],
  generalTasks = '',
}) {
  const parsed = await callAiChatJson([
    {
      role: 'system',
      content: `You are classifying a neighbourhood assistance request by its true meaning and intent (not simple keyword matching).
Return ONLY JSON with keys: category, keywords, confidence, reason.
- category MUST be exactly one of: ${JSON.stringify(AI_CATEGORIES)}.
- Category guidance:
  - "Household Assistance": carrying/moving furniture, shifting boxes, cleaning, home chores, heavy lifting.
  - "Education & Tutoring": understanding math/subjects, homework, studying, tutoring, mentoring.
  - "Electrical Assistance": switches, wiring, outlets, lighting, fans, breakers, power issues.
  - "Plumbing Assistance": leaking taps, clogged drains, pipes, sinks, bathroom/kitchen water fixtures.
  - "Repair & Maintenance": fixing doors/hinges/appliances, carpentry, bicycle/vehicle repair, gardening/yard work.
  - "Technical Assistance": setting up laptops, Wi-Fi, printers, smartphones, software/digital troubleshooting.
  - "Daily Living Assistance": buying groceries, pharmacy/errands, elderly assistance, meal/cooking support.
  - "Other / Needs Review": unclear, vague, ambiguous, or multi-unrelated requests (use this instead of guessing when confidence < ${AI_CONFIDENCE_THRESHOLD}).
- keywords: array of up to 8 concise lowercase keywords or skills reflecting the request (incorporating user-supplied skills when relevant).
- confidence: number between 0 and 1.
- reason: one short sentence explaining the classification.`,
    },
    {
      role: 'user',
      content: JSON.stringify({
        title,
        description,
        assistanceType: requestType,
        ...(requestType !== 'General Assistance' && requiredSkills.length ? { skills: requiredSkills } : {}),
        ...(generalTasks ? { generalTasks } : {}),
      }),
    },
  ]);
  if (!parsed) return null;
  return validateCommunityProviderResult(parsed, {
    requiredSkills: requestType !== 'General Assistance' ? requiredSkills : [],
  });
}

export async function classifyRequest(title, description) {
  try {
    const result = await providerClassify(title, description);
    if (result) return result;
  } catch (error) {
    // Never log request text or provider credentials. Fallback is safe and explainable.
    console.warn(`[HelpGrid] AI classification unavailable; using local fallback (${error.message})`);
  }
  return fallbackClassify(title, description);
}

export async function classifyCommunityRequest({
  title,
  description,
  requestType = 'General Assistance',
  requiredSkills = [],
  generalTasks = '',
} = {}) {
  try {
    const result = await providerClassifyCommunityRequest({
      title,
      description,
      requestType,
      requiredSkills,
      generalTasks,
    });
    if (result) return result;
  } catch (error) {
    console.warn(`[HelpGrid] AI community classification unavailable; using local fallback (${error.message})`);
  }
  return fallbackClassifyCommunityRequest({
    title,
    description,
    requestType,
    requiredSkills,
    generalTasks,
  });
}

export function normalizeRequestClassification(input, title, description, fallback) {
  const category = input.category || fallback.category;
  if (!CATEGORIES.includes(category)) return { ...fallback, categorySource: 'fallback', needsConfirmation: true };
  const suggestedSkills = input.category && input.category !== fallback.category && !input.requiredSkills?.length
    ? (CATEGORY_SKILLS[category] || [])
    : (input.requiredSkills?.length ? input.requiredSkills : fallback.requiredSkills);
  const requiredSkills = cleanSkillTags(suggestedSkills, 8);
  const requestType = input.requestType || fallback.requestType;
  const safeType = REQUEST_TYPES.includes(requestType) ? requestType : fallback.requestType;
  return {
    category,
    requiredSkills,
    requestType: safeType,
    urgency: URGENCIES.includes(input.urgency) ? input.urgency : fallback.urgency,
    confidence: Number.isFinite(Number(input.classificationConfidence)) ? Number(input.classificationConfidence) : fallback.confidence,
    categorySource: input.category
      ? (['ai', 'fallback', 'user'].includes(input.categorySource) ? input.categorySource : 'user')
      : fallback.source,
  };
}
