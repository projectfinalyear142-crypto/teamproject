import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, parseBody } from '../utils/http.js';
import { classifySchema } from '../validators.js';
import { classifyCommunityRequest, classifyRequest } from '../services/classifier.js';

const router = Router();
router.use(requireAuth);
router.post('/classify-request', asyncHandler(async (req, res) => {
  const { title, description, requestType, requiredSkills } = parseBody(classifySchema, req.body);
  const [result, communityClassification] = await Promise.all([
    classifyRequest(title, description),
    classifyCommunityRequest({ title, description, requestType, requiredSkills }),
  ]);
  res.json({ classification: result, communityClassification });
}));

export default router;
