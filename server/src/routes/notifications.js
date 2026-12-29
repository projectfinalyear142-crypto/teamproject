import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError, sameId } from '../utils/http.js';
import { publicNotification } from '../utils/serializers.js';

const router = Router();
router.use(requireAuth);

router.get('/', asyncHandler(async (req, res) => {
  const notifications = (await req.app.locals.store.all('notifications'))
    .filter((notification) => sameId(notification.recipientId, req.user._id))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ notifications: notifications.map(publicNotification), unread: notifications.filter((item) => !item.readAt).length });
}));

router.patch('/:id/read', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const notification = await store.get('notifications', req.params.id);
  if (!notification || !sameId(notification.recipientId, req.user._id)) throw new HttpError(404, 'Notification not found.');
  const updated = await store.update('notifications', notification._id, { readAt: new Date() });
  res.json({ notification: publicNotification(updated) });
}));

router.post('/read-all', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const notifications = (await store.all('notifications')).filter((item) => sameId(item.recipientId, req.user._id) && !item.readAt);
  await Promise.all(notifications.map((item) => store.update('notifications', item._id, { readAt: new Date() })));
  res.json({ ok: true, count: notifications.length });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const notification = await store.get('notifications', req.params.id);
  if (!notification || !sameId(notification.recipientId, req.user._id)) throw new HttpError(404, 'Notification not found.');
  await store.remove('notifications', notification._id);
  res.json({ ok: true, id: String(notification._id) });
}));

export default router;
