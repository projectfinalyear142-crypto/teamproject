import { Router } from 'express';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { asyncHandler, HttpError, idOf, parseBody, sameId } from '../utils/http.js';
import { adminDecisionSchema, adminRequestSchema } from '../validators.js';
import { notify } from '../services/domain.js';
import { publicReport, publicUser } from '../utils/serializers.js';

const router = Router();
router.use(requireAuth, requireAdmin);

router.get('/overview', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const [users, requests, resources, reports] = await Promise.all([
    store.all('users'), store.all('requests'), store.all('resources'), store.all('reports'),
  ]);
  const categories = Object.entries(requests.reduce((acc, request) => {
    acc[request.category] = (acc[request.category] || 0) + 1;
    return acc;
  }, {})).map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count);
  res.json({
    stats: {
      members: users.filter((user) => user.role !== 'admin').length,
      openRequests: requests.filter((request) => ['open', 'accepted', 'in_progress'].includes(request.status)).length,
      completedRequests: requests.filter((request) => request.status === 'completed').length,
      pendingReports: reports.filter((report) => ['pending', 'under_review'].includes(report.status)).length,
      resources: resources.length,
    },
    categories,
  });
}));

router.get('/moderation-queue', asyncHandler(async (req, res) => {
  const store = req.app.locals.store;
  const reports = (await store.all('reports')).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const queue = await Promise.all(reports.map(async (report) => {
    const [request, reporter, reportedUser] = await Promise.all([
      store.get('requests', report.requestId), store.get('users', report.reporterId), store.get('users', report.reportedUserId),
    ]);
    return {
      ...publicReport(report),
      request: request ? { id: idOf(request), title: request.title, description: request.description, status: request.status, category: request.category, createdAt: request.createdAt } : null,
      reporter: publicUser(reporter), reportedUser: publicUser(reportedUser),
    };
  }));
  res.json({ reports: queue });
}));

router.patch('/reports/:id', asyncHandler(async (req, res) => {
  const input = parseBody(adminDecisionSchema, req.body);
  const store = req.app.locals.store;
  const report = await store.get('reports', req.params.id);
  if (!report) throw new HttpError(404, 'Report not found.');
  const request = await store.get('requests', report.requestId);
  if (input.action === 'suspend_user') {
    const reported = await store.get('users', report.reportedUserId);
    if (reported?.role === 'admin') throw new HttpError(409, 'An administrator account cannot be suspended through this action.');
  }
  const actionStatus = input.action === 'dismiss' ? 'dismissed' : input.action === 'request_clarification' ? 'under_review' : 'action_taken';
  const updated = await store.update('reports', report._id, { status: actionStatus, adminDecision: input.action, adminNote: input.note });
  if (input.action === 'remove_request' && request) {
    await store.update('requests', request._id, { status: 'cancelled', cancelledAt: new Date(), outcome: 'removed_by_admin' });
  }
  if (input.action === 'suspend_user') await store.update('users', report.reportedUserId, { accountStatus: 'suspended' });
  await store.insert('moderationHistory', { reportId: report._id, requestId: report.requestId, actorId: req.user._id, action: input.action, note: input.note });
  await notify(store, report.reportedUserId, { requestId: report.requestId, type: 'moderation_update', title: 'An update about a HelpGrid report', body: 'An administrator reviewed a report. You can contact the moderation team to explain or appeal.' });
  await notify(store, report.reporterId, { requestId: report.requestId, type: 'moderation_update', title: 'Your report was reviewed', body: 'The moderation team recorded a decision.' });
  res.json({ report: publicReport(updated) });
}));

router.patch('/requests/:id/moderation', asyncHandler(async (req, res) => {
  const input = parseBody(adminRequestSchema, req.body);
  const store = req.app.locals.store;
  const request = await store.get('requests', req.params.id);
  if (!request) throw new HttpError(404, 'Request not found.');
  if (input.action === 'restore' && request.outcome !== 'removed_by_admin') throw new HttpError(409, 'Only an admin-removed request can be restored.');
  const patch = input.action === 'remove'
    ? { status: 'cancelled', cancelledAt: new Date(), outcome: 'removed_by_admin' }
    : { status: 'open', cancelledAt: null, outcome: '' };
  const updated = await store.update('requests', request._id, patch);
  await store.insert('moderationHistory', { requestId: request._id, actorId: req.user._id, action: `${input.action}_request`, note: input.note });
  await notify(store, request.requesterId, { requestId: request._id, type: 'moderation_update', title: `Your request was ${input.action === 'remove' ? 'removed' : 'restored'} by moderation`, body: input.note });
  res.json({ request: { id: idOf(updated), status: updated.status, outcome: updated.outcome } });
}));

router.get('/moderation-history', asyncHandler(async (req, res) => {
  const history = (await req.app.locals.store.all('moderationHistory')).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ history: history.map((item) => ({ ...item, id: idOf(item), reportId: idOf(item.reportId), requestId: idOf(item.requestId), actorId: idOf(item.actorId) })) });
}));

export default router;
