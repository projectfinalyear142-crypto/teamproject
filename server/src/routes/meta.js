import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/http.js';
import { CATEGORIES, RESOURCE_CATEGORIES } from '../constants.js';

const router = Router();
router.get('/health', (req, res) => {
  const store = req.app.locals.store;
  res.json({ status: 'ok', service: 'helpgrid-api', database: store.mode, persistent: store.persistent, preview: store.mode === 'preview' });
});
router.get('/meta', requireAuth, asyncHandler(async (req, res) => {
  res.json({ categories: CATEGORIES, resourceCategories: RESOURCE_CATEGORIES, radiusMeters: 2000, skillInput: 'free-text-tags' });
}));
export default router;
