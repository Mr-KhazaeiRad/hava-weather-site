import { placeKey } from './cities.js';

const PREFIX = 'hava-v3:';
export const storage = {
  get(key, fallback = null) { try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; } },
  remove(key) { try { localStorage.removeItem(PREFIX + key); } catch { /* Private browsing can restrict storage. */ } }
};
const pending = new Map();
export async function fetchJSON(url, { timeout = 11000, retries = 1, signal } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeout);
    try {
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}`);
        error.status = response.status;
        throw error;
      }
      return await response.json();
    } catch (error) {
      if (signal?.aborted || attempt === retries || (error.status && error.status < 500)) throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
  }
}
export const weatherCache = (place) => storage.get(`weather:${placeKey(place)}`);
export const airCache = (place) => storage.get(`air:${placeKey(place)}`);

function saveRecord(kind, place, data) {
  const record = { data, savedAt: Date.now() };
  storage.set(`${kind}:${placeKey(place)}`, record);
  const key = `${kind}-keys`;
  const keys = [...storage.get(key, []).filter((item) => item !== placeKey(place)), placeKey(place)];
  while (keys.length > 10) storage.remove(`${kind}:${keys.shift()}`);
  storage.set(key, keys);
  return record;
}
async function requestOnce(key, callback) {
  if (pending.has(key)) return pending.get(key);
  const request = callback().finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
export function getWeather(place, { force = false } = {}) {
  const cached = weatherCache(place);
  if (!force && cached && Date.now() - cached.savedAt < 10 * 60 * 1000) return Promise.resolve(cached);
  return requestOnce(`weather:${placeKey(place)}`, async () => {
    const params = new URLSearchParams({
      latitude: place.latitude, longitude: place.longitude, timezone: 'auto', timeformat: 'unixtime', forecast_days: '7',
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,surface_pressure',
      hourly: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,cloud_cover,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max',
      temperature_unit: 'celsius', wind_speed_unit: 'kmh', precipitation_unit: 'mm'
    });
    const data = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${params}`);
    if (!data.current || !data.hourly?.time?.length || !data.daily?.time?.length) throw new Error('Incomplete forecast');
    return saveRecord('weather', place, data);
  });
}
export function getAir(place, { force = false } = {}) {
  const cached = airCache(place);
  if (!force && cached && Date.now() - cached.savedAt < 30 * 60 * 1000) return Promise.resolve(cached);
  return requestOnce(`air:${placeKey(place)}`, async () => {
    const params = new URLSearchParams({
      latitude: place.latitude, longitude: place.longitude, timezone: 'auto', timeformat: 'unixtime', forecast_days: '5',
      current: 'us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,uv_index',
      hourly: 'us_aqi,pm2_5,uv_index'
    });
    const data = await fetchJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`);
    if (!data.current) throw new Error('Incomplete air quality');
    return saveRecord('air', place, data);
  });
}

let lastNominatim = 0;
export async function searchPlaces(query) {
  const openParams = new URLSearchParams({ name: query, count: '6', language: 'fa', format: 'json' });
  const osmParams = new URLSearchParams({ q: query, format: 'jsonv2', addressdetails: '1', limit: '6', 'accept-language': 'fa' });
  const openRequest = fetchJSON(`https://geocoding-api.open-meteo.com/v1/search?${openParams}`, { retries: 0 }).then((data) => data.results || []);
  const osmRequest = (async () => {
    const delay = Math.max(0, lastNominatim + 1100 - Date.now());
    lastNominatim = Date.now() + delay;
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const data = await fetchJSON(`https://nominatim.openstreetmap.org/search?${osmParams}`, { retries: 0 });
    return data.filter((place) => place.addresstype !== 'sea').map((place) => ({
      name: place.address?.city || place.address?.town || place.address?.village || place.name || place.display_name.split(',')[0],
      latitude: Number(place.lat), longitude: Number(place.lon), country: place.address?.country || '',
      country_code: (place.address?.country_code || '').toUpperCase(), admin1: place.address?.state || ''
    }));
  })();
  const results = await Promise.any([openRequest, osmRequest].map((request) => request.then((places) => {
    if (!places.length) throw new Error('No matches');
    return places;
  })));
  return results.filter((place, index, list) => Number.isFinite(place.latitude) && Number.isFinite(place.longitude) && list.findIndex((item) => placeKey(item) === placeKey(place)) === index).slice(0, 6);
}

const summaryCache = new Map();
export async function getSummaries(places) {
  const missing = places.filter((place) => !summaryCache.has(placeKey(place)) || Date.now() - summaryCache.get(placeKey(place)).savedAt > 10 * 60 * 1000);
  if (missing.length) {
    const params = new URLSearchParams({
      latitude: missing.map((p) => p.latitude).join(','), longitude: missing.map((p) => p.longitude).join(','),
      current: 'temperature_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,precipitation', timeformat: 'unixtime', timezone: 'auto', forecast_days: '1'
    });
    const result = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${params}`, { timeout: 14000 });
    const list = Array.isArray(result) ? result : [result];
    missing.forEach((place, index) => { if (list[index]?.current) summaryCache.set(placeKey(place), { ...list[index], savedAt: Date.now() }); });
  }
  return places.map((place) => ({ place, data: summaryCache.get(placeKey(place)) || null }));
}
