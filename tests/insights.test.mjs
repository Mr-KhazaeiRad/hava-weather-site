import test from 'node:test';
import assert from 'node:assert/strict';
import { activityWindows, airAt, airCategory, buildAlerts, packingList, solarTimes } from '../insights.js';
import { dateKey, localSearch, condition } from '../cities.js';

const start = Date.parse('2026-11-30T00:00:00Z') / 1000;
function fixture() {
  const times = Array.from({ length: 48 }, (_, i) => start + i * 3600);
  const fill = (value) => times.map(() => value);
  return { latitude: 35.69, longitude: 51.42, timezone: 'UTC',
    hourly: { time: times, temperature_2m: fill(20), precipitation_probability: fill(0), wind_speed_10m: fill(5), relative_humidity_2m: fill(35), is_day: times.map((_, i) => i % 24 >= 7 && i % 24 < 17 ? 1 : 0), weather_code: fill(0), wind_gusts_10m: fill(5) },
    daily: { time: [start, start + 86400], sunset: [start + 17 * 3600, start + 41 * 3600], temperature_2m_max: [20, 30], temperature_2m_min: [10, 20], precipitation_probability_max: [60, 0], precipitation_sum: [1, 0], wind_speed_10m_max: [30, 5], uv_index_max: [4, 7] }
  };
}
function airFixture(weather, aqi = 30) { return { hourly: { time: weather.hourly.time, us_aqi: weather.hourly.time.map(() => aqi), uv_index: weather.hourly.time.map(() => 1) } }; }

test('city search normalizes Persian characters and supports English aliases', () => {
  assert.equal(localSearch('شيراز')[0].name, 'شیراز');
  assert.equal(localSearch('tehran')[0].name, 'تهران');
  assert.equal(localSearch('خرم آباد')[0].name, 'خرم‌آباد');
});
test('calendar keys use each destination timezone, including DST changes', () => {
  const time = Date.parse('2026-11-30T22:00:00Z') / 1000;
  assert.equal(dateKey(time, 'Asia/Tehran'), '2026-12-01');
  assert.equal(dateKey(time, 'America/Toronto'), '2026-11-30');
  assert.equal(dateKey(Date.parse('2026-11-01T06:30:00Z') / 1000, 'America/New_York'), '2026-11-01');
});
test('missing AQI stays unavailable and is not reported as clean air', () => {
  assert.equal(airAt(null, start), null);
  assert.equal(airCategory(null).label, 'داده در دسترس نیست');
  assert.equal(airCategory(0).label, 'پاک');
  assert.equal(airCategory(151).label, 'ناسالم');
});
test('activity recommendations stay in daylight and do not overlap', () => {
  const weather = fixture();
  const windows = activityWindows(weather, airFixture(weather), 'walk', 0, start);
  assert.equal(windows.length, 3);
  assert.ok(windows.every((window) => window.start >= start + 7 * 3600 && window.end <= start + 17 * 3600));
  assert.ok(windows.every((a, i) => windows.every((b, j) => i === j || a.end <= b.start || a.start >= b.end)));
});
test('dangerous pollution and thunderstorms cap suitability', () => {
  const weather = fixture();
  assert.ok(activityWindows(weather, airFixture(weather, 180), 'bike', 0, start).every((window) => window.score <= 25));
  weather.hourly.weather_code.fill(95);
  assert.ok(activityWindows(weather, airFixture(weather), 'walk', 0, start).every((window) => window.score <= 25));
});
test('unknown air quality lowers confidence and past hours are excluded', () => {
  const weather = fixture();
  const windows = activityWindows(weather, null, 'walk', 0, start + 12 * 3600);
  assert.ok(windows.every((window) => window.missing && window.aqi === null && window.start >= start + 12 * 3600));
  assert.deepEqual(activityWindows(weather, null, 'walk', 0, start + 20 * 3600), []);
});
test('alerts use user thresholds, look forward 24 hours, and respect disabling', () => {
  const weather = fixture();
  weather.hourly.precipitation_probability[10] = 80;
  weather.hourly.wind_gusts_10m[12] = 60;
  const settings = { enabled: true, rain: 60, wind: 45, heat: 35, frost: 0, aqi: 120 };
  const alerts = buildAlerts(weather, airFixture(weather), settings, start + 8 * 3600);
  assert.deepEqual(alerts.map((item) => item.id), ['rain', 'wind']);
  assert.deepEqual(buildAlerts(weather, null, { ...settings, enabled: false }, start), []);
});
test('packing suggestions change with the chosen destination day', () => {
  const weather = fixture();
  assert.ok(packingList(weather, 0).includes('چتر یا بارانی'));
  assert.ok(packingList(weather, 0).includes('لباس گرم'));
  assert.ok(!packingList(weather, 1).includes('چتر یا بارانی'));
  assert.ok(packingList(weather, 1).includes('ضدآفتاب'));
});
test('missing temperatures never produce frost alerts', () => {
  const weather = fixture();
  weather.hourly.temperature_2m.fill(null);
  const alerts = buildAlerts(weather, null, { enabled: true, rain: 60, wind: 45, heat: 35, frost: 0, aqi: 120 }, start);
  assert.ok(!alerts.some((alert) => alert.id === 'frost' || alert.id === 'heat'));
});
test('solar calculation returns ordered golden hours and handles polar conditions', () => {
  const tehran = solarTimes(start, 35.69, 51.42);
  assert.ok(tehran.goldenMorningEnd < tehran.noon && tehran.noon < tehran.goldenEveningStart);
  assert.equal(solarTimes(Date.parse('2026-12-21T00:00:00Z') / 1000, 89, 0).goldenMorningEnd, null);
  assert.equal(condition(0, 0).icon, 'moon');
});
