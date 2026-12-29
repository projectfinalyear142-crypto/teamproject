import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { Models } from './models/index.js';
import { idOf } from './utils/http.js';

const collections = Object.keys(Models);
const clone = (value) => value === undefined ? value : structuredClone(value);

function memoryStore() {
  const data = Object.fromEntries(collections.map((name) => [name, []]));
  const matches = (item, filter) => Object.entries(filter).every(([key, value]) => idOf(item[key]) === idOf(value));
  return {
    mode: 'preview',
    persistent: false,
    data,
    async all(name) { return clone(data[name]); },
    async get(name, id) { return clone(data[name].find((item) => idOf(item) === idOf(id)) || null); },
    async findOne(name, filter) { return clone(data[name].find((item) => matches(item, filter)) || null); },
    async insert(name, value) {
      const now = new Date();
      const item = { _id: value._id || randomUUID(), ...clone(value), createdAt: value.createdAt || now, updatedAt: value.updatedAt || now };
      data[name].push(item);
      return clone(item);
    },
    async update(name, id, patch) {
      const index = data[name].findIndex((item) => idOf(item) === idOf(id));
      if (index < 0) return null;
      data[name][index] = { ...data[name][index], ...clone(patch), _id: data[name][index]._id, updatedAt: new Date() };
      return clone(data[name][index]);
    },
    async remove(name, id) {
      const index = data[name].findIndex((item) => idOf(item) === idOf(id));
      if (index >= 0) data[name].splice(index, 1);
    },
    async atomicAccept(requestId, helperId) {
      const request = data.requests.find((item) => idOf(item) === idOf(requestId)
        && item.status === 'open' && !item.acceptedHelperId);
      if (!request) return null;
      request.status = 'accepted';
      request.acceptedHelperId = helperId;
      request.acceptedAt = new Date();
      request.updatedAt = new Date();
      return clone(request);
    },
    async atomicReserveResource(resourceId, userId) {
      const resource = data.resources.find((item) => idOf(item) === idOf(resourceId)
        && idOf(item.ownerId) !== idOf(userId)
        && ['open', 'available'].includes(item.status)
        && !item.currentInterestedUserId);
      if (!resource) return null;
      resource.status = 'interested';
      resource.currentInterestedUserId = userId;
      resource.updatedAt = new Date();
      return clone(resource);
    },
  };
}

function mongoStore() {
  return {
    mode: 'mongodb',
    persistent: true,
    async all(name) { return Models[name].find({}).lean(); },
    async get(name, id) {
      if (!mongoose.isValidObjectId(id)) return null;
      return Models[name].findById(id).lean().catch(() => null);
    },
    async findOne(name, filter) { return Models[name].findOne(filter).lean(); },
    async insert(name, value) {
      const doc = await Models[name].create(value);
      return doc.toObject();
    },
    async update(name, id, patch) {
      if (!mongoose.isValidObjectId(id)) return null;
      return Models[name].findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after', runValidators: true }).lean();
    },
    async remove(name, id) {
      if (mongoose.isValidObjectId(id)) await Models[name].findByIdAndDelete(id);
    },
    async atomicAccept(requestId, helperId) {
      if (!mongoose.isValidObjectId(requestId)) return null;
      return Models.requests.findOneAndUpdate(
        { _id: requestId, status: 'open', acceptedHelperId: null },
        { $set: { status: 'accepted', acceptedHelperId: helperId, acceptedAt: new Date() } },
        { returnDocument: 'after', runValidators: true },
      ).lean();
    },
    async atomicReserveResource(resourceId, userId) {
      if (!mongoose.isValidObjectId(resourceId) || !mongoose.isValidObjectId(userId)) return null;
      return Models.resources.findOneAndUpdate(
        {
          _id: resourceId,
          ownerId: { $ne: userId },
          status: { $in: ['open', 'available'] },
          currentInterestedUserId: null,
        },
        { $set: { status: 'interested', currentInterestedUserId: userId } },
        { returnDocument: 'after', runValidators: true },
      ).lean();
    },
  };
}

export function createStore(mode) {
  return mode === 'mongodb' ? mongoStore() : memoryStore();
}
