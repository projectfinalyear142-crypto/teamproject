import { COMMUNITY_RADIUS_METERS } from '../constants.js';

export function toRadians(degrees) {
  return degrees * Math.PI / 180;
}

/** Great-circle distance in metres. Coordinates are { latitude, longitude }. */
export function haversineMeters(a, b) {
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const earthRadius = 6371000;
  const dLat = toRadians(Number(b.latitude) - Number(a.latitude));
  const dLon = toRadians(Number(b.longitude) - Number(a.longitude));
  const lat1 = toRadians(Number(a.latitude));
  const lat2 = toRadians(Number(b.latitude));
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function isValidCoordinates(value) {
  return value && Number.isFinite(Number(value.latitude)) && Number.isFinite(Number(value.longitude))
    && Number(value.latitude) >= -90 && Number(value.latitude) <= 90
    && Number(value.longitude) >= -180 && Number(value.longitude) <= 180;
}

export function withinCommunity(a, b, radius = COMMUNITY_RADIUS_METERS) {
  return haversineMeters(a, b) <= radius;
}

// Deliberately coarse: never return a precise distance or coordinates publicly.
export function approximateDistance(meters) {
  if (!Number.isFinite(meters)) return 'Nearby area';
  if (meters < 250) return 'Very nearby';
  if (meters < 750) return 'A short walk away';
  if (meters < 1500) return 'Within your local area';
  return 'Within 2 km';
}
