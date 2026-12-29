import mongoose from 'mongoose';
import { createStore } from '../store.js';

export async function connectStore() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/helpgrid';
  // Persistent MongoDB is the default. The in-memory repository is only an explicit
  // development escape hatch and is never selected silently.
  const allowPreview = process.env.ALLOW_PREVIEW_FALLBACK === 'true' && process.env.NODE_ENV !== 'production';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500, connectTimeoutMS: 2500 });
    console.log(`[HelpGrid] MongoDB connected (${mongoose.connection.name})`);
    return createStore('mongodb');
  } catch (error) {
    if (!allowPreview) {
      throw new Error('MongoDB is required but unavailable. Check MONGODB_URI and ensure MongoDB is running.');
    }
    console.warn('[HelpGrid] Explicit preview fallback enabled: using non-persistent data.');
    return createStore('preview');
  }
}
