import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from '../utils/http.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_UPLOAD_DIR = path.resolve(here, '../../uploads');

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_UPLOAD_FOLDERS = new Set(['requests', 'resources', 'general']);
const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export function detectImageMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) return 'image/png';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') return 'image/gif';
  return null;
}

export function normalizeUploadFolder(folder) {
  const clean = String(folder || 'general').trim().toLowerCase();
  return ALLOWED_UPLOAD_FOLDERS.has(clean) ? clean : 'general';
}

export function getUploadRootDir() {
  return process.env.UPLOAD_LOCAL_DIR ? path.resolve(process.env.UPLOAD_LOCAL_DIR) : DEFAULT_UPLOAD_DIR;
}

export async function readLocalUpload(folder, filename) {
  if (!ALLOWED_UPLOAD_FOLDERS.has(folder) || !/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes('..')) {
    throw new HttpError(404, 'Uploaded image not found.');
  }
  const root = getUploadRootDir();
  const target = path.resolve(root, folder, filename);
  if (!target.startsWith(root + path.sep)) throw new HttpError(404, 'Uploaded image not found.');
  try {
    const buffer = await fs.readFile(target);
    const mimeType = detectImageMimeType(buffer) || 'application/octet-stream';
    return { buffer, mimeType };
  } catch (error) {
    if (error?.code === 'ENOENT') throw new HttpError(404, 'Uploaded image not found.');
    throw error;
  }
}

async function uploadLocal({ buffer, mimeType, folder }) {
  const ext = MIME_TO_EXT[mimeType];
  const filename = `${crypto.randomUUID()}.${ext}`;
  const dir = path.join(getUploadRootDir(), folder);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, filename), buffer);
  return {
    url: `/api/uploads/${folder}/${filename}`,
    key: `${folder}/${filename}`,
    storageProvider: 'local',
  };
}

async function uploadCloudinary({ buffer, mimeType, folder }) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new HttpError(503, 'Cloud image storage (Cloudinary) is not configured on the server.');
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const baseFolder = (process.env.CLOUDINARY_FOLDER || 'helpgrid').replace(/^\/+|\/+$/g, '');
  const targetFolder = `${baseFolder}/${folder}`;
  const signaturePayload = `folder=${targetFolder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signaturePayload).digest('hex');

  const formData = new FormData();
  formData.append('file', new Blob([buffer], { type: mimeType }), `upload.${MIME_TO_EXT[mimeType]}`);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('folder', targetFolder);
  formData.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
    method: 'POST',
    body: formData,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.secure_url) {
    throw new HttpError(502, body?.error?.message || 'Cloud image upload failed. Please try again.');
  }
  return {
    url: body.secure_url,
    key: body.public_id || `${targetFolder}/${crypto.randomUUID()}`,
    storageProvider: 'cloudinary',
  };
}

function hmacSha256(key, data, encoding) {
  return crypto.createHmac('sha256', key).update(data).digest(encoding);
}

async function uploadS3({ buffer, mimeType, folder }) {
  const endpoint = process.env.S3_ENDPOINT?.trim().replace(/\/$/, '');
  const bucket = process.env.S3_BUCKET?.trim();
  const region = (process.env.S3_REGION || 'auto').trim();
  const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();
  const publicUrl = process.env.S3_PUBLIC_URL?.trim().replace(/\/$/, '');
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !publicUrl) {
    throw new HttpError(503, 'Cloud image storage (S3/R2) is not configured on the server.');
  }
  const key = `${folder}/${crypto.randomUUID()}.${MIME_TO_EXT[mimeType]}`;
  const targetUrl = new URL(`${endpoint}/${bucket}/${key}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');

  const canonicalHeaders = `host:${targetUrl.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = ['PUT', targetUrl.pathname, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, crypto.createHash('sha256').update(canonicalRequest).digest('hex')].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign, 'hex');

  const response = await fetch(targetUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(buffer.length),
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body: buffer,
  });
  if (!response.ok) {
    throw new HttpError(502, `Cloud object upload failed (HTTP ${response.status}).`);
  }
  return {
    url: `${publicUrl}/${key}`,
    key,
    storageProvider: 's3',
  };
}

/**
 * Validates and stores an uploaded image using the configured STORAGE_PROVIDER
 * (`local` by default, or `cloudinary` / `s3` for cloud object storage).
 */
export async function uploadImage({ buffer, folder }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new HttpError(400, 'Select an image file to upload.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'Image must be 5 MB or smaller.');
  }
  const mimeType = detectImageMimeType(buffer);
  if (!mimeType || !MIME_TO_EXT[mimeType]) {
    throw new HttpError(400, 'Please upload a valid JPEG, PNG, WebP, or GIF image.');
  }
  const safeFolder = normalizeUploadFolder(folder);
  const provider = (process.env.STORAGE_PROVIDER || 'local').trim().toLowerCase();

  let stored;
  if (provider === 'cloudinary') stored = await uploadCloudinary({ buffer, mimeType, folder: safeFolder });
  else if (provider === 's3') stored = await uploadS3({ buffer, mimeType, folder: safeFolder });
  else if (provider === 'local') stored = await uploadLocal({ buffer, mimeType, folder: safeFolder });
  else throw new HttpError(503, `Unsupported STORAGE_PROVIDER "${provider}".`);

  return {
    ...stored,
    mimeType,
    size: buffer.length,
  };
}
