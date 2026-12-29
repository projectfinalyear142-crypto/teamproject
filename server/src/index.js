import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectStore } from './config/db.js';
import { seedStore } from './seed.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import aiRoutes from './routes/ai.js';
import requestRoutes from './routes/requests.js';
import resourceRoutes from './routes/resources.js';
import notificationRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';
import metaRoutes from './routes/meta.js';
import locationRoutes from './routes/location.js';
import uploadRoutes from './routes/uploads.js';
import { errorHandler, notFound } from './middleware/error.js';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../.env') });
dotenv.config({ path: path.resolve(here, '../../.env'), override: false });

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error('JWT_SECRET must be set to a long random value in production.');
}

const app = express();
const port = Number(process.env.PORT || 5000);
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  credentials: true,
  origin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',').map((value) => value.trim()) : true,
}));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

const store = await connectStore();
app.locals.store = store;
if (store.mode === 'preview' || process.env.SEED_DEMO_DATA === 'true') {
  const seeded = await seedStore(store);
  if (seeded) console.log(`[HelpGrid] Demo data loaded in ${store.mode} mode.`);
}

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/location', locationRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api', metaRoutes);

const clientDist = path.resolve(here, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}
app.use(notFound);
app.use(errorHandler);

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`[HelpGrid] API listening on port ${port} (${store.mode}; persistent=${store.persistent})`);
});

async function shutdown() {
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export { app, store };
