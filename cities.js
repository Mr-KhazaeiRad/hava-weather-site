export const cities = [
  ['تهران', 35.6944, 51.4215, 'tehran|تهرون'], ['مشهد', 36.2605, 59.6168, 'mashhad'],
  ['اصفهان', 32.6546, 51.668, 'isfahan|esfahan'], ['شیراز', 29.5918, 52.5837, 'shiraz'],
  ['تبریز', 38.0962, 46.2738, 'tabriz'], ['کرج', 35.84, 50.9391, 'karaj'],
  ['قم', 34.6399, 50.8759, 'qom|ghom'], ['اهواز', 31.3183, 48.6706, 'ahvaz'],
  ['رشت', 37.2808, 49.5832, 'rasht'], ['یزد', 31.8974, 54.3569, 'yazd'],
  ['کیش', 26.4207, 53.9819, 'kish'], ['قزوین', 36.2688, 50.0041, 'qazvin'],
  ['کرمان', 30.2832, 57.0788, 'kerman'], ['کرمانشاه', 34.3142, 47.065, 'kermanshah'],
  ['همدان', 34.7992, 48.5146, 'hamedan|hamadan'], ['ارومیه', 37.5527, 45.0761, 'urmia|orumiyeh'],
  ['اردبیل', 38.2498, 48.2933, 'ardabil'], ['بندرعباس', 27.1865, 56.2808, 'bandar abbas'],
  ['بوشهر', 28.9234, 50.8203, 'bushehr'], ['زاهدان', 29.4963, 60.8629, 'zahedan'],
  ['سنندج', 35.3219, 46.9862, 'sanandaj'], ['ساری', 36.5633, 53.0601, 'sari'],
  ['گرگان', 36.8427, 54.4439, 'gorgan'], ['خرم‌آباد', 33.4878, 48.3558, 'khorramabad|خرم آباد'],
  ['اراک', 34.0917, 49.6892, 'arak'], ['زنجان', 36.6736, 48.4787, 'zanjan'],
  ['بیرجند', 32.8663, 59.2211, 'birjand'], ['بجنورد', 37.4747, 57.329, 'bojnurd'],
  ['ایلام', 33.6374, 46.4227, 'ilam'], ['شهرکرد', 32.3256, 50.8644, 'shahrekord'],
  ['یاسوج', 30.6682, 51.5879, 'yasuj'], ['سمنان', 35.5769, 53.3921, 'semnan'],
  ['چابهار', 25.2919, 60.643, 'chabahar'], ['قشم', 26.9581, 56.2719, 'qeshm'],
  ['کاشان', 33.9831, 51.4364, 'kashan'], ['نیشابور', 36.2133, 58.7958, 'neyshabur'],
  ['لاهیجان', 37.2072, 50.0039, 'lahijan'], ['رامسر', 36.9031, 50.6583, 'ramsar'],
  ['دبی', 25.2048, 55.2708, 'dubai', 'امارات متحده عربی', 'AE'],
  ['استانبول', 41.0082, 28.9784, 'istanbul', 'ترکیه', 'TR'],
  ['لندن', 51.5072, -0.1276, 'london', 'بریتانیا', 'GB'],
  ['پاریس', 48.8566, 2.3522, 'paris', 'فرانسه', 'FR'],
  ['برلین', 52.52, 13.405, 'berlin', 'آلمان', 'DE'],
  ['رم', 41.9028, 12.4964, 'rome|roma', 'ایتالیا', 'IT'],
  ['تورنتو', 43.6532, -79.3832, 'toronto', 'کانادا', 'CA'],
  ['سیدنی', -33.8688, 151.2093, 'sydney', 'استرالیا', 'AU'],
  ['نیویورک', 40.7128, -74.006, 'new york|newyork', 'آمریکا', 'US'],
  ['توکیو', 35.6762, 139.6503, 'tokyo', 'ژاپن', 'JP']
].map(([name, latitude, longitude, aliases, country = 'ایران', country_code = 'IR']) => ({ name, latitude, longitude, aliases: aliases.split('|'), country, country_code }));

export const normalize = (text) => text.toLocaleLowerCase('fa-IR').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ').trim();
export const placeKey = (place) => `${Number(place.latitude).toFixed(3)},${Number(place.longitude).toFixed(3)}`;
export function localSearch(query, extra = []) {
  const value = normalize(query);
  if (!value) return [];
  return [...extra, ...cities].filter((city, i, all) => all.findIndex((p) => placeKey(p) === placeKey(city)) === i)
    .map((city) => ({ city, score: Math.max(...[city.name, ...(city.aliases || [])].map((name) => {
      const candidate = normalize(name);
      return candidate === value ? 3 : candidate.startsWith(value) ? 2 : candidate.includes(value) ? 1 : 0;
    })) })).filter(({ score }) => score).sort((a, b) => b.score - a.score).map(({ city }) => city);
}

export const fa = (value, digits = 0) => Number.isFinite(Number(value)) && value !== null ? Number(value).toLocaleString('fa-IR', { maximumFractionDigits: digits }) : '—';
export const escapeHTML = (text) => String(text ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
export const formatTime = (unix, timezone = 'Asia/Tehran') => Number.isFinite(unix) ? new Intl.DateTimeFormat('fa-IR', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(unix * 1000)) : '—';
export const formatDate = (unix, timezone = 'Asia/Tehran', options = {}) => Number.isFinite(unix) ? new Intl.DateTimeFormat('fa-IR', { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long', ...options }).format(new Date(unix * 1000)) : '—';
export function dateKey(unix, timezone = 'Asia/Tehran') {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(unix * 1000));
  const part = (type) => parts.find((item) => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function condition(code, isDay = 1) {
  if (code === 0) return { label: isDay ? 'آفتابی' : 'صاف', scene: 'clear', icon: isDay ? 'sun' : 'moon' };
  if (code === 1 || code === 2) return { label: code === 1 ? 'عمدتاً صاف' : 'نیمه‌ابری', scene: 'partly', icon: isDay ? 'partly' : 'moon' };
  if (code === 3) return { label: 'ابری', scene: 'cloudy', icon: 'cloud' };
  if ([45, 48].includes(code)) return { label: 'مه‌آلود', scene: 'fog', icon: 'fog' };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: 'نم‌نم باران', scene: 'rain', icon: 'rain' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { label: 'بارانی', scene: 'rain', icon: 'rain' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: 'برفی', scene: 'snow', icon: 'snow' };
  if ([95, 96, 99].includes(code)) return { label: 'رعدوبرقی', scene: 'storm', icon: 'storm' };
  return { label: 'نامشخص', scene: 'cloudy', icon: 'cloud' };
}

const paths = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M20.5 13A8.6 8.6 0 0 1 11 3.5 8.7 8.7 0 1 0 20.5 13Z"/>',
  cloud: '<path d="M6 19a4.5 4.5 0 1 1 .6-9 6 6 0 0 1 11.6 2A3.5 3.5 0 1 1 18 19Z"/>',
  partly: '<path d="M15 2v1m7 6h-1m-2-5-1 1"/><circle cx="14" cy="9" r="4"/><path d="M5 20a4 4 0 0 1 0-8 5 5 0 0 1 9.7 1.4A3.3 3.3 0 1 1 16 20Z"/>',
  rain: '<path d="M5 15a4 4 0 0 1 0-8 5 5 0 0 1 9.7 1.4A3.3 3.3 0 1 1 16 15ZM8 18l-1 3m6-3-1 3m6-3-1 3"/>',
  snow: '<path d="M5 14a4 4 0 0 1 0-8 5 5 0 0 1 9.7 1.4A3.3 3.3 0 1 1 16 14ZM8 17v5m-2-2.5h4m6-2.5v5m-2-2.5h4"/>',
  storm: '<path d="M5 14a4 4 0 0 1 0-8 5 5 0 0 1 9.7 1.4A3.3 3.3 0 1 1 16 14ZM13 15l-3 4h3l-1 4 5-6h-4l1-2"/>',
  fog: '<path d="M5 13a4 4 0 0 1 0-8 5 5 0 0 1 9.7 1.4A3.3 3.3 0 1 1 16 13ZM3 17h18M6 21h12"/>',
  wind: '<path d="M3 8h12a3 3 0 1 0-3-3M2 12h17a3 3 0 1 1-3 3M4 16h5a3 3 0 1 1-3 3"/>',
  drop: '<path d="M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13Z"/><path d="M8 15a4 4 0 0 0 4 4"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  heart: '<path d="m12 21-8-8C-1 7 6-1 12 6c6-7 13 1 8 7Z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  chart: '<path d="M3 3v18h18M6 15l4-5 4 3 6-8"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15"/>',
  walk: '<circle cx="14" cy="4" r="2"/><path d="m7 21 3-6 1-5 3 4 4 1M8 10l4-3 3 2m-5 6 5 3 1 4"/>',
  bike: '<circle cx="5" cy="17" r="4"/><circle cx="19" cy="17" r="4"/><path d="m5 17 5-10 5 10H5m5-10h5m0-4h3l2 8"/>',
  camera: '<rect x="2" y="6" width="20" height="15" rx="3"/><path d="m7 6 2-3h6l2 3"/><circle cx="12" cy="13" r="4"/>',
  shirt: '<path d="m8 3-6 4 3 5 3-2v12h8V10l3 2 3-5-6-4a4 4 0 0 1-8 0Z"/>',
  arrow: '<path d="m9 5 7 7-7 7M3 12h13"/>',
  refresh: '<path d="M20 7a9 9 0 1 0 1 9M20 2v6h-6"/>',
  share: '<path d="M12 16V2m-5 5 5-5 5 5M4 13v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  bag: '<rect x="3" y="7" width="18" height="15" rx="3"/><path d="M8 7V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3M8 7v15m8-15v15"/>',
  leaf: '<path d="M20 3C5 1 0 12 7 18S23 14 20 3ZM4 22 16 8"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sunrise: '<path d="M2 20h20M4 16h16M6 16a6 6 0 0 1 12 0M12 2v5m-3-3 3-3 3 3M3 8l2 2m14 0 2-2"/>',
  sunset: '<path d="M2 20h20M4 16h16M6 16a6 6 0 0 1 12 0M12 1v6m-3-3 3 3 3-3M3 8l2 2m14 0 2-2"/>',
  alert: '<path d="m10.3 3.7-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.3l-8-14a2 2 0 0 0-3.4 0ZM12 9v4m0 4h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>'
};
export const icon = (name, className = '') => `<svg class="icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.sun}</svg>`;
