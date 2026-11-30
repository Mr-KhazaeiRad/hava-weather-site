import { dateKey, fa, formatTime } from './cities.js';

export function airCategory(value) {
  if (!Number.isFinite(value)) return { label: 'داده در دسترس نیست', color: '#87958c', advice: 'برای این موقعیت، اطلاعات کیفیت هوا دریافت نشده است.' };
  if (value <= 50) return { label: 'پاک', color: '#329777', advice: 'کیفیت هوا برای فعالیت‌های معمول بیرون مناسب است.' };
  if (value <= 100) return { label: 'قابل قبول', color: '#b18a25', advice: 'افراد بسیار حساس، شدت فعالیت بیرون را با شرایط خود تنظیم کنند.' };
  if (value <= 150) return { label: 'ناسالم برای گروه‌های حساس', color: '#d9843c', advice: 'کودکان، سالمندان و افراد حساس بهتر است فعالیت طولانی و سنگین بیرون را کمتر کنند.' };
  if (value <= 200) return { label: 'ناسالم', color: '#d35860', advice: 'فعالیت طولانی یا سنگین در فضای باز را محدود کنید.' };
  if (value <= 300) return { label: 'بسیار ناسالم', color: '#9b65b4', advice: 'فعالیت بیرون را تا حد امکان کاهش دهید و وضعیت اعلام‌شدهٔ محلی را بررسی کنید.' };
  return { label: 'خطرناک', color: '#a44763', advice: 'از فعالیت بیرون پرهیز کنید و توصیه‌های نهادهای محلی را دنبال کنید.' };
}

export function airAt(air, time, field = 'us_aqi') {
  if (!air?.hourly?.time?.length) return null;
  const index = air.hourly.time.findIndex((hour) => hour >= time);
  if (index < 0 || Math.abs(air.hourly.time[index] - time) > 3600) return null;
  const value = air.hourly[field]?.[index];
  return Number.isFinite(value) ? value : null;
}

const radians = Math.PI / 180;
const julian = (date) => date.valueOf() / 86400000 - 0.5 + 2440588;
const fromJulian = (day) => Math.round((day + 0.5 - 2440588) * 86400);
export function solarTimes(dayUnix, latitude, longitude) {
  const days = julian(new Date((dayUnix + 12 * 3600) * 1000)) - 2451545;
  const west = -longitude * radians;
  const cycle = Math.round(days - 0.0009 - west / (2 * Math.PI));
  const transit = 0.0009 + west / (2 * Math.PI) + cycle;
  const mean = radians * (357.5291 + 0.98560028 * transit);
  const center = radians * (1.9148 * Math.sin(mean) + 0.02 * Math.sin(2 * mean) + 0.0003 * Math.sin(3 * mean));
  const ecliptic = mean + center + radians * 102.9372 + Math.PI;
  const declination = Math.asin(Math.sin(ecliptic) * Math.sin(radians * 23.4397));
  const noon = 2451545 + transit + 0.0053 * Math.sin(mean) - 0.0069 * Math.sin(2 * ecliptic);
  const cosine = (Math.sin(6 * radians) - Math.sin(latitude * radians) * Math.sin(declination)) / (Math.cos(latitude * radians) * Math.cos(declination));
  if (cosine < -1 || cosine > 1) return { goldenMorningEnd: null, goldenEveningStart: null, noon: fromJulian(noon) };
  const interval = Math.acos(cosine) / (2 * Math.PI);
  return { goldenMorningEnd: fromJulian(noon - interval), goldenEveningStart: fromJulian(noon + interval), noon: fromJulian(noon) };
}

export const activities = [
  { id: 'walk', title: 'پیاده‌روی', icon: 'walk', description: 'هوای ملایم، آلودگی کمتر و بارش کم' },
  { id: 'bike', title: 'دوچرخه‌سواری', icon: 'bike', description: 'باد آرام و مسیر بدون بارش' },
  { id: 'camera', title: 'عکاسی', icon: 'camera', description: 'نور نزدیک طلوع و غروب با هوای مناسب' },
  { id: 'shirt', title: 'خشک‌کردن لباس', icon: 'shirt', description: 'هوای خشک، روشنایی روز و باد ملایم' }
];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const validMax = (values) => values.filter(Number.isFinite).length ? Math.max(...values.filter(Number.isFinite)) : null;
export function activityWindows(weather, air, activity, dayIndex = 0, now = Date.now() / 1000) {
  if (!weather?.hourly || !weather.daily?.time?.[dayIndex]) return [];
  const { hourly: h, timezone } = weather;
  const key = dateKey(weather.daily.time[dayIndex], timezone);
  const sun = solarTimes(weather.daily.time[dayIndex], weather.latitude, weather.longitude);
  const candidates = [];
  for (let i = 0; i < h.time.length - 1; i++) {
    if (h.time[i] < now - 900 || dateKey(h.time[i], timezone) !== key || dateKey(h.time[i + 1], timezone) !== key) continue;
    if (h.time[i + 1] - h.time[i] !== 3600 || !Number.isFinite(h.temperature_2m[i]) || !Number.isFinite(h.temperature_2m[i + 1])) continue;
    if (!h.is_day[i] || !h.is_day[i + 1]) continue;
    const sunset = weather.daily.sunset?.[dayIndex];
    if (Number.isFinite(sunset) && h.time[i + 1] + 3600 > sunset) continue;
    const temperature = (h.temperature_2m[i] + h.temperature_2m[i + 1]) / 2;
    const rain = validMax([h.precipitation_probability[i], h.precipitation_probability[i + 1]]);
    const wind = validMax([h.wind_speed_10m[i], h.wind_speed_10m[i + 1]]);
    const humidity = validMax([h.relative_humidity_2m[i], h.relative_humidity_2m[i + 1]]);
    const aqi = validMax([airAt(air, h.time[i]), airAt(air, h.time[i + 1])]);
    const uv = validMax([airAt(air, h.time[i], 'uv_index'), airAt(air, h.time[i + 1], 'uv_index')]);
    let score = 100 - Math.max(0, Math.abs(temperature - 20) - 5) * 2;
    score -= (rain ?? 50) * 0.65 + Math.max(0, (wind ?? 20) - 12) * (activity === 'bike' ? 2.1 : 1.2);
    if (activity !== 'shirt') score -= Math.max(0, (aqi ?? 70) - 50) * 0.45 + Math.max(0, (uv ?? 3) - 3) * 3;
    if (activity === 'shirt') score -= Math.max(0, (humidity ?? 60) - 40) * 0.55 + Math.max(0, 18 - temperature);
    if (activity === 'camera') {
      const midpoint = h.time[i] + 3600;
      const distance = Math.min(Math.abs(midpoint - (sun.goldenMorningEnd ?? midpoint)), Math.abs(midpoint - (sun.goldenEveningStart ?? midpoint))) / 3600;
      score -= Math.min(distance, 6) * 7;
    }
    const storm = [h.weather_code[i], h.weather_code[i + 1]].some((code) => code >= 95);
    if (storm || temperature >= 40 || temperature <= -10 || (wind ?? 0) >= 60 || (activity !== 'shirt' && (aqi ?? 0) > 150)) score = Math.min(score, 25);
    const missing = [rain, wind, humidity, ...(activity === 'shirt' ? [] : [aqi, uv])].some((value) => value === null);
    candidates.push({ start: h.time[i], end: h.time[i + 1] + 3600, score: Math.round(clamp(score, 0, 100)), temperature, rain, wind, humidity, aqi, uv, missing, storm });
  }
  const sorted = candidates.sort((a, b) => b.score - a.score || a.start - b.start);
  const result = [];
  for (const item of sorted) {
    if (result.every((chosen) => item.end <= chosen.start || item.start >= chosen.end)) result.push(item);
    if (result.length === 3) break;
  }
  return result;
}

export function buildAlerts(weather, air, settings, now = Date.now() / 1000) {
  if (!weather?.hourly || !settings.enabled) return [];
  const h = weather.hourly;
  const indices = h.time.map((time, index) => ({ time, index })).filter(({ time }) => time >= now - 900 && time < now + 24 * 3600);
  const tests = [
    ['rain', 'rain', 'احتمال بارش', (i) => Number.isFinite(h.precipitation_probability[i]) && h.precipitation_probability[i] >= settings.rain, (i) => `احتمال بارش ${fa(h.precipitation_probability[i])}٪ است.`],
    ['wind', 'wind', 'باد شدید', (i) => Number.isFinite(h.wind_gusts_10m[i]) && h.wind_gusts_10m[i] >= settings.wind, (i) => `تندباد تا ${fa(h.wind_gusts_10m[i])} کیلومتر بر ساعت پیش‌بینی شده است.`],
    ['heat', 'sun', 'گرمای زیاد', (i) => Number.isFinite(h.temperature_2m[i]) && h.temperature_2m[i] >= settings.heat, (i) => `دما به ${fa(h.temperature_2m[i])} درجهٔ سانتی‌گراد می‌رسد.`],
    ['frost', 'snow', 'احتمال یخبندان', (i) => Number.isFinite(h.temperature_2m[i]) && h.temperature_2m[i] <= settings.frost, (i) => `دمای هوا ${fa(h.temperature_2m[i])} درجهٔ سانتی‌گراد پیش‌بینی شده است.`],
    ['air', 'leaf', 'کیفیت هوای نامناسب', (i) => (airAt(air, h.time[i]) ?? -1) >= settings.aqi, (i) => `شاخص کیفیت هوا حدود ${fa(airAt(air, h.time[i]))} پیش‌بینی شده است.`],
    ['storm', 'storm', 'احتمال رعدوبرق', (i) => h.weather_code[i] >= 95, () => 'برای فعالیت در فضای باز، پیش‌بینی رعدوبرق را در نظر بگیرید.']
  ];
  return tests.flatMap(([id, icon, title, predicate, message]) => {
    const match = indices.find(({ index }) => predicate(index));
    return match ? [{ id, icon, title, time: match.time, text: `${formatTime(match.time, weather.timezone)} · ${message(match.index)}` }] : [];
  });
}

export function packingList(weather, dayIndex) {
  const d = weather.daily;
  const items = new Set(['بطری آب', 'کفش راحت']);
  if ((d.precipitation_probability_max[dayIndex] ?? 0) >= 35 || (d.precipitation_sum[dayIndex] ?? 0) > 0.5) items.add('چتر یا بارانی');
  if (d.temperature_2m_min[dayIndex] < 12) items.add('لباس گرم');
  if (d.temperature_2m_min[dayIndex] < 2) items.add('کلاه و دستکش');
  if (d.temperature_2m_max[dayIndex] > 26 || d.uv_index_max[dayIndex] >= 3) { items.add('ضدآفتاب'); items.add('عینک آفتابی'); }
  if (d.wind_speed_10m_max[dayIndex] >= 25) items.add('بادگیر');
  return [...items];
}
