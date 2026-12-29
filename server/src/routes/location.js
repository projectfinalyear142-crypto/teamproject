import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../utils/http.js';
import { searchLocalities } from '../services/location.js';

const router = Router();
const searchLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

// Public because this is needed before registration. Only locality text is sent to the
// configured geocoder; exact GPS coordinates are never sent by this endpoint.
router.get('/search', searchLimiter, asyncHandler(async (req, res) => {
  const query = String(req.query.q || '').trim().slice(0, 180);
  const results = await searchLocalities(query);
  res.json({
    results,
    instruction: 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.',
    fallback: results.length === 0 ? 'No matching locality found. Try adding your city or state, or use My Current Location instead.' : null,
  });
}));

export default router;
