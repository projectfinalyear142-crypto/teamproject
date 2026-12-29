import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError } from '../utils/http.js';
import { MAX_IMAGE_BYTES, readLocalUpload, uploadImage } from '../services/storage.js';

const router = Router();
const uploadLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

router.post(
  '/image',
  requireAuth,
  uploadLimiter,
  express.raw({
    type: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/octet-stream'],
    limit: MAX_IMAGE_BYTES,
  }),
  asyncHandler(async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      throw new HttpError(400, 'Unsupported file type. Upload a JPEG, PNG, WebP, or GIF image.');
    }
    const stored = await uploadImage({ buffer: req.body, folder: req.query.folder });
    res.status(201).json(stored);
  }),
);

router.get('/:folder/:filename', asyncHandler(async (req, res) => {
  const { buffer, mimeType } = await readLocalUpload(req.params.folder, req.params.filename);
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(buffer);
}));

export default router;
