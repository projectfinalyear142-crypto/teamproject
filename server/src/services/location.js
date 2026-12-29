import { COMMUNITY_RADIUS_METERS } from '../constants.js';
import { HttpError } from '../utils/http.js';

const CITY_ONLY = new Set(['bangalore', 'bengaluru', 'hyderabad', 'vijayawada', 'chennai', 'mumbai', 'delhi', 'pune', 'kolkata', 'mysuru', 'mysore']);
const REGION_WORDS = new Set(['india', 'karnataka', 'telangana', 'andhra pradesh', 'tamil nadu', 'maharashtra', 'delhi']);
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

// Small deterministic fallback for preview/offline development. These are public, coarse
// bounding boxes, not residential coordinates or authoritative administrative boundaries.
const GAZETTEER = [
  { key: 'indiranagar|bangalore|india', locality: 'Indiranagar', city: 'Bangalore', lat: 12.9719, lon: 77.6412, box: [77.6300, 12.9600, 77.6540, 12.9820] },
  { key: 'btm layout|bangalore|india', locality: 'BTM Layout', city: 'Bangalore', lat: 12.9166, lon: 77.6101, box: [77.5980, 12.9050, 77.6230, 12.9280] },
  { key: 'madhapur|hyderabad|india', locality: 'Madhapur', city: 'Hyderabad', lat: 17.4483, lon: 78.3915, box: [78.3770, 17.4370, 78.4070, 17.4600] },
  { key: 'kukatpally|hyderabad|india', locality: 'Kukatpally', city: 'Hyderabad', lat: 17.4948, lon: 78.3996, box: [78.3820, 17.4810, 78.4180, 17.5100] },
];

const normalize = (value) => String(value || '').trim().toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ');
const splitQueryParts = (query) => String(query || '').split(',').map((part) => normalize(part)).filter(Boolean);
const localityKey = (locality, city, country = 'India') => {
  const normalizedCity = normalize(city);
  const canonicalCity = normalizedCity === 'bengaluru' ? 'bangalore' : normalizedCity;
  return `${normalize(locality)}|${canonicalCity}|${normalize(country)}`;
};

function boundingPolygon(box) {
  const [west, south, east, north] = box.map(Number);
  return { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] };
}

const MACRO_REGION_TYPES = new Set(['country', 'state', 'region', 'continent', 'state_district', 'county']);
const SPECIFIC_LOCALITY_KEYS = ['neighbourhood', 'quarter', 'suburb', 'residential', 'village', 'hamlet', 'locality', 'town', 'subdivision', 'borough', 'city_district'];
const IGNORED_FEATURE_CATEGORIES = new Set(['waterway', 'natural']);
const PREFERRED_SETTLEMENT_CATEGORIES = new Set(['place', 'boundary', 'landuse']);

function hasSpecificLocalityField(address = {}) {
  return SPECIFIC_LOCALITY_KEYS.some((key) => Boolean(address[key]));
}

function isReasonableLocalExtent(item) {
  if (!Array.isArray(item.boundingbox) || item.boundingbox.length !== 4) return true;
  const [south, north, west, east] = item.boundingbox.map(Number);
  if (![south, north, west, east].every(Number.isFinite)) return false;
  return Math.abs(north - south) <= 2 && Math.abs(east - west) <= 2;
}

function assertSpecificLocality(query, locality, city, resultType = '', address = null) {
  const queryParts = splitQueryParts(query);
  if (queryParts.length === 1 && CITY_ONLY.has(queryParts[0])) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
  const normalizedType = normalize(resultType);
  const hasSpecificField = address ? hasSpecificLocalityField(address) : true;
  if (!locality) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
  if (MACRO_REGION_TYPES.has(normalizedType) && !hasSpecificField) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
  if (normalizedType === 'city' && (!hasSpecificField || CITY_ONLY.has(normalize(locality)))) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
  if (city && normalize(locality) === normalize(city) && queryParts.length <= 1 && !hasSpecificField) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
}

function candidateFromGazetteer(item, query) {
  assertSpecificLocality(query, item.locality, item.city, 'suburb');
  return {
    placeId: `demo-${item.key}`,
    localityKey: item.key,
    localityName: item.locality,
    city: item.city,
    displayName: `${item.locality}, ${item.city}`,
    center: { latitude: item.lat, longitude: item.lon },
    boundary: boundingPolygon(item.box),
    boundarySource: 'preview-bounding-box',
    geocodeSource: 'preview-gazetteer',
  };
}

function candidateFromNominatim(item, query) {
  if (IGNORED_FEATURE_CATEGORIES.has(item.category)) return null;
  const address = item.address || {};
  const locality = address.neighbourhood || address.quarter || address.suburb || address.residential || address.village || address.hamlet || address.locality || address.town || address.subdivision || address.borough || address.city_district || item.name;
  const rawCity = address.city || (address.town && address.town !== locality ? address.town : '') || address.municipality || address.state_district || address.county || address.state || '';
  const city = rawCity;
  const country = address.country || 'India';
  const resultType = item.addresstype || item.type || '';
  assertSpecificLocality(query, locality, city, resultType, address);
  const lat = Number(item.lat);
  const lon = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    throw new HttpError(502, 'The geocoding service returned an invalid location.');
  }
  if (!isReasonableLocalExtent(item)) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
  const hasGeoPolygon = ['Polygon', 'MultiPolygon'].includes(item.geojson?.type) && item.geojson?.coordinates;
  const hasValidBox = Array.isArray(item.boundingbox) && item.boundingbox.length === 4 && item.boundingbox.every((n) => Number.isFinite(Number(n)));
  const boundary = hasGeoPolygon
    ? item.geojson
    : hasValidBox
      ? boundingPolygon([item.boundingbox[2], item.boundingbox[0], item.boundingbox[3], item.boundingbox[1]])
      : null;
  if (!boundary) throw new HttpError(422, 'This locality could not be bounded reliably. Please use My Current Location instead.');
  return {
    placeId: item.osm_type && item.osm_id ? `${item.osm_type}:${item.osm_id}` : String(item.place_id),
    providerPlaceId: String(item.place_id),
    osmType: item.osm_type,
    osmId: item.osm_id ? String(item.osm_id) : null,
    localityKey: localityKey(locality, city, country),
    localityName: locality,
    localityType: resultType || item.category || 'locality',
    city,
    displayName: item.display_name || `${locality}, ${city}`,
    center: { latitude: lat, longitude: lon },
    boundary,
    boundarySource: hasGeoPolygon ? 'geocoding-geojson' : 'geocoding-bounding-box',
    geocodeSource: 'nominatim',
    _rankScore: (PREFERRED_SETTLEMENT_CATEGORIES.has(item.category) ? 2 : 0) + (hasGeoPolygon ? 1 : 0) + (normalize(locality) === normalize(splitQueryParts(query)[0] || '') ? 2 : 0),
  };
}

async function nominatim(path) {
  const rawBase = (process.env.GEOCODING_BASE_URL || 'https://nominatim.openstreetmap.org').trim();
  let baseUrl;
  try {
    baseUrl = new URL(rawBase);
    if (!['http:', 'https:'].includes(baseUrl.protocol)) throw new Error('Invalid protocol');
  } catch {
    throw new HttpError(503, 'Geocoding service URL is missing or invalid. Check GEOCODING_BASE_URL or use My Current Location.');
  }
  const apiKey = process.env.GEOCODING_API_KEY?.trim();
  if (process.env.GEOCODING_REQUIRE_API_KEY === 'true' && !apiKey) {
    throw new HttpError(503, 'Geocoding API key is missing. Configure GEOCODING_API_KEY on the server or use My Current Location.');
  }
  const base = rawBase.replace(/\/$/, '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(process.env.GEOCODING_TIMEOUT_MS || 8000));
  try {
    const headers = {
      Accept: 'application/json',
      'Accept-Language': 'en',
      'User-Agent': process.env.GEOCODING_USER_AGENT || 'HelpGrid/1.0 (locality-selection)',
    };
    if (apiKey) {
      headers['X-API-Key'] = apiKey;
      headers.Authorization = `Bearer ${apiKey}`;
    }
    const response = await fetch(`${base}${path}`, { signal: controller.signal, headers });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new HttpError(502, 'Geocoding API key is missing, invalid, or access was denied by the geocoding service. Check server geocoding configuration or use My Current Location.');
      }
      if (response.status === 429) {
        throw new HttpError(503, 'Locality search is temporarily rate-limited by the geocoding service. Please wait a moment and try again, or use My Current Location.');
      }
      if (response.status >= 500) {
        throw new HttpError(503, 'The geocoding service is temporarily unavailable. Please try again shortly or use My Current Location.');
      }
      throw new HttpError(502, `The geocoding service returned an error (HTTP ${response.status}). Please try again or use My Current Location.`);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new HttpError(502, 'The geocoding service returned an invalid response. Please try again or use My Current Location.');
    }
    if (!Array.isArray(data)) {
      throw new HttpError(502, 'The geocoding service returned an unexpected format. Please try again or use My Current Location.');
    }
    return data;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error?.name === 'AbortError') {
      throw new HttpError(504, 'Locality search timed out while waiting for the geocoding service. Please try again or use My Current Location.');
    }
    throw new HttpError(503, 'Unable to reach the geocoding service. Check your connection or geocoding configuration, or use My Current Location.');
  } finally { clearTimeout(timeout); }
}

function cached(key) {
  const value = cache.get(key);
  return value && value.expires > Date.now() ? value.result : null;
}
function remember(key, result) { cache.set(key, { result, expires: Date.now() + CACHE_TTL }); return result; }

function rejectCityOnlyQuery(query) {
  const parts = splitQueryParts(query);
  if (parts.length && CITY_ONLY.has(parts[0]) && parts.slice(1).every((part) => REGION_WORDS.has(part))) {
    assertSpecificLocality(query, query, query, 'city', {});
  }
}

function mapAndRankCandidates(results, query) {
  let rejectedCity = false;
  const seenPlaceIds = new Set();
  const candidates = results.map((item) => {
    try {
      const candidate = candidateFromNominatim(item, query);
      if (!candidate || seenPlaceIds.has(candidate.placeId)) return null;
      seenPlaceIds.add(candidate.placeId);
      return candidate;
    } catch (error) {
      if (error.status === 400) { rejectedCity = true; return null; }
      if (error.status === 422) return null;
      throw error;
    }
  }).filter(Boolean);
  candidates.sort((a, b) => b._rankScore - a._rankScore);
  const cleaned = candidates.map(({ _rankScore, ...rest }) => {
    remember(`place:${rest.placeId}`, rest);
    return rest;
  });
  return { candidates: cleaned, rejectedCity };
}

export async function searchLocalities(query) {
  const clean = String(query || '').trim();
  if (clean.length < 2) return [];
  rejectCityOnlyQuery(clean);
  const cacheKey = `search:${normalize(clean)}`;
  const hit = cached(cacheKey);
  if (hit) return hit;

  const queryParts = splitQueryParts(clean);
  const buildSearchPath = (term) => {
    const params = new URLSearchParams({ q: term, format: 'jsonv2', addressdetails: '1', polygon_geojson: '1', limit: '8' });
    return `/search?${params.toString()}`;
  };

  let results = await nominatim(buildSearchPath(clean));
  let { candidates, rejectedCity } = mapAndRankCandidates(results, clean);

  // If a detailed multi-part query (e.g. "Locality, City, State") yields no matches,
  // retry once with the first two parts ("Locality, City") in case the state/mandal wording differed.
  if (!candidates.length && !rejectedCity && queryParts.length >= 3) {
    const rawParts = clean.split(',').map((part) => part.trim()).filter(Boolean);
    if (rawParts.length >= 3) {
      const simplerQuery = `${rawParts[0]}, ${rawParts[1]}`;
      results = await nominatim(buildSearchPath(simplerQuery));
      ({ candidates, rejectedCity } = mapAndRankCandidates(results, simplerQuery));
    }
  }

  if (!candidates.length && rejectedCity) {
    throw new HttpError(400, 'Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.');
  }
  return remember(cacheKey, candidates);
}

export async function resolveLocality(placeId, query = '') {
  if (!placeId) throw new HttpError(400, 'Select a recognized locality or use My Current Location.');
  if (placeId.startsWith('demo-')) {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_OFFLINE_GAZETTEER !== 'true') throw new HttpError(400, 'Please search for a verified locality or use My Current Location.');
    const item = GAZETTEER.find((entry) => `demo-${entry.key}` === placeId);
    if (!item) throw new HttpError(400, 'That locality selection is no longer available. Search again.');
    return candidateFromGazetteer(item, query || item.locality);
  }
  const cacheKey = `place:${placeId}`;
  const hit = cached(cacheKey);
  if (hit) return hit;
  try {
    const osmMatch = /^(node|way|relation):(\d+)$/.exec(String(placeId));
    const params = osmMatch
      ? new URLSearchParams({ osm_ids: `${osmMatch[1][0].toUpperCase()}${osmMatch[2]}`, format: 'jsonv2', addressdetails: '1', polygon_geojson: '1' })
      : new URLSearchParams({ place_ids: String(placeId), format: 'jsonv2', addressdetails: '1', polygon_geojson: '1' });
    const results = await nominatim(`/lookup?${params.toString()}`);
    if (!results[0]) throw new HttpError(422, 'This locality could not be identified reliably. Please use My Current Location instead.');
    const candidate = candidateFromNominatim(results[0], query || results[0].display_name);
    if (!candidate) throw new HttpError(422, 'This locality could not be identified reliably. Please use My Current Location instead.');
    return remember(cacheKey, candidate);
  } catch (error) {
    if (error.status) throw error;
    throw new HttpError(503, 'Locality verification is unavailable. Please use My Current Location instead.');
  }
}

export async function findOrCreateLocalityCommunity(store, candidate) {
  const existing = await store.findOne('communities', { localityKey: candidate.localityKey });
  if (existing) return { community: existing, created: false };
  const values = {
    communityType: 'locality', ownerId: null, localityKey: candidate.localityKey,
    localityName: candidate.localityName, city: candidate.city, areaLabel: candidate.displayName.slice(0, 180),
    center: candidate.center, boundary: candidate.boundary, boundarySource: candidate.boundarySource,
    geocodeSource: candidate.geocodeSource, geocodePlaceId: candidate.placeId, radiusMeters: null,
  };
  try { return { community: await store.insert('communities', values), created: true }; }
  catch (error) {
    // A concurrent registration may have created the same shared locality.
    if (error.code === 11000) return { community: await store.findOne('communities', { localityKey: candidate.localityKey }), created: false };
    throw error;
  }
}

export async function findOrCreateIndividualCommunity(store, userId, center, areaLabel = 'Your neighbourhood') {
  const existing = await store.findOne('communities', { ownerId: userId });
  if (existing) {
    const community = await store.update('communities', existing._id, { communityType: 'individual', center, radiusMeters: COMMUNITY_RADIUS_METERS, areaLabel });
    return { community, created: false };
  }
  const community = await store.insert('communities', {
    communityType: 'individual', ownerId: userId, localityName: null, city: null,
    areaLabel, center, radiusMeters: COMMUNITY_RADIUS_METERS, boundary: null, boundarySource: 'gps-radius', geocodeSource: 'browser-geolocation',
  });
  return { community, created: true };
}

export async function resolveCommunitySelection(store, userId, input) {
  if (input.locationMethod === 'locality') {
    const candidate = await resolveLocality(input.localityPlaceId, input.localityQuery || input.areaLabel);
    const result = await findOrCreateLocalityCommunity(store, candidate);
    return { ...result, candidate, precision: 'locality_center', center: candidate.center, areaLabel: candidate.displayName.slice(0, 180) };
  }
  if (!Number.isFinite(Number(input.latitude)) || !Number.isFinite(Number(input.longitude))) {
    throw new HttpError(400, 'Use My Current Location or select a recognized locality before continuing.');
  }
  const center = { latitude: Number(input.latitude), longitude: Number(input.longitude) };
  const result = await findOrCreateIndividualCommunity(store, userId, center, input.areaLabel || 'Your neighbourhood');
  return { ...result, precision: 'gps', center, areaLabel: input.areaLabel || 'Your neighbourhood' };
}

export function communityBoundaryContains(community, point) {
  if (!community?.boundary || !point) return false;
  const polygons = community.boundary.type === 'Polygon' ? [community.boundary.coordinates] : community.boundary.type === 'MultiPolygon' ? community.boundary.coordinates : [];
  const x = Number(point.longitude); const y = Number(point.latitude);
  return polygons.some((polygon) => {
    const ring = polygon[0] || [];
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = Number(ring[i][0]); const yi = Number(ring[i][1]);
      const xj = Number(ring[j][0]); const yj = Number(ring[j][1]);
      const intersects = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || Number.EPSILON) + xi);
      if (intersects) inside = !inside;
    }
    return inside;
  });
}

export function clearLocationCache() { cache.clear(); }
export function isCityOnlyQuery(value) { return CITY_ONLY.has(normalize(value)); }
export { localityKey };
