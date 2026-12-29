import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { detectImageMimeType, MAX_IMAGE_BYTES, readLocalUpload, uploadImage } from '../src/services/storage.js';
import { requestSchema, resourceSchema } from '../src/validators.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

test('detectImageMimeType validates magic bytes and rejects non-images', () => {
  assert.equal(detectImageMimeType(PNG_1X1), 'image/png');
  assert.equal(detectImageMimeType(Buffer.from('<html><script>alert(1)</script></html>')), null);
  assert.equal(detectImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
});

test('uploadImage stores valid PNG locally and enforces size and provider config', async () => {
  const prevDir = process.env.UPLOAD_LOCAL_DIR;
  const prevProvider = process.env.STORAGE_PROVIDER;
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'helpgrid-uploads-'));
  process.env.UPLOAD_LOCAL_DIR = tempDir;
  process.env.STORAGE_PROVIDER = 'local';

  try {
    const saved = await uploadImage({ buffer: PNG_1X1, folder: 'requests' });
    assert.equal(saved.storageProvider, 'local');
    assert.equal(saved.mimeType, 'image/png');
    assert.match(saved.url, /^\/api\/uploads\/requests\/[a-f0-9-]+\.png$/);

    const filename = saved.url.split('/').pop();
    const loaded = await readLocalUpload('requests', filename);
    assert.equal(loaded.mimeType, 'image/png');
    assert.deepEqual(loaded.buffer, PNG_1X1);

    await assert.rejects(() => readLocalUpload('requests', '../secret.txt'), /not found/);
    await assert.rejects(() => uploadImage({ buffer: Buffer.from('not an image'), folder: 'requests' }), /valid JPEG, PNG, WebP, or GIF/);
    await assert.rejects(() => uploadImage({ buffer: Buffer.alloc(MAX_IMAGE_BYTES + 1), folder: 'requests' }), /5 MB or smaller/);

    process.env.STORAGE_PROVIDER = 'cloudinary';
    await assert.rejects(() => uploadImage({ buffer: PNG_1X1, folder: 'requests' }), /Cloudinary.*not configured/);
    process.env.STORAGE_PROVIDER = 's3';
    await assert.rejects(() => uploadImage({ buffer: PNG_1X1, folder: 'resources' }), /S3\/R2.*not configured/);
  } finally {
    if (prevDir === undefined) delete process.env.UPLOAD_LOCAL_DIR; else process.env.UPLOAD_LOCAL_DIR = prevDir;
    if (prevProvider === undefined) delete process.env.STORAGE_PROVIDER; else process.env.STORAGE_PROVIDER = prevProvider;
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test('requestSchema and resourceSchema accept uploaded paths and cloud URLs while rejecting unsafe URLs', () => {
  const reqValid = requestSchema.parse({
    title: 'Need help fixing tap',
    description: 'The kitchen tap is leaking steadily since morning.',
    imageUrl: '/api/uploads/requests/sample-123.png',
  });
  assert.equal(reqValid.imageUrl, '/api/uploads/requests/sample-123.png');

  const resValid = resourceSchema.parse({
    title: 'Cordless drill',
    description: 'Available to lend over the weekend to neighbours.',
    category: 'Tools',
    handoverPreference: 'residential_pickup',
    imageUrl: 'https://res.cloudinary.com/demo/image/upload/drill.jpg',
  });
  assert.equal(resValid.imageUrl, 'https://res.cloudinary.com/demo/image/upload/drill.jpg');

  assert.throws(() => requestSchema.parse({
    title: 'Need help fixing tap',
    description: 'The kitchen tap is leaking steadily since morning.',
    imageUrl: 'javascript:alert(1)',
  }));
});
