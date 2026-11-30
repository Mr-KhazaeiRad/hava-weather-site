import { cities, condition, escapeHTML, fa, formatTime, icon, placeKey } from './cities.js';
import { fetchJSON, getSummaries } from './weather.js';

let map;
let markers;
let radar;
let radarData;
let refreshID = 0;
let onChoose;
let places = [];
let temperatureUnit = 'c';
const status = (text) => { document.querySelector('#map-status').textContent = text; };

export function initializeMap(place, favorites, choose, unit = 'c') {
  onChoose = choose;
  temperatureUnit = unit;
  places = [place, ...favorites, ...cities.filter((city) => ['تهران', 'مشهد', 'شیراز', 'تبریز', 'رشت', 'اصفهان', 'اهواز', 'یزد', 'کرمان', 'بندرعباس', 'کرمانشاه', 'ساری'].includes(city.name))]
    .filter((item, index, all) => all.findIndex((p) => placeKey(p) === placeKey(item)) === index).slice(0, 20);
  if (!window.L) { status('کتابخانهٔ نقشه بارگذاری نشد؛ صفحه را تازه‌سازی کنید.'); return; }
  if (!map) {
    map = window.L.map('weather-map', { scrollWheelZoom: false, minZoom: 2 }).setView([place.latitude, place.longitude], 5);
    const tiles = window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
    }).addTo(map);
    tiles.on('tileerror', () => status('بعضی کاشی‌های نقشه در دسترس نیستند؛ دادهٔ شهرها همچنان قابل انتخاب است.'));
    markers = window.L.layerGroup().addTo(map);
    map.on('click', (event) => {
      const { lat, lng } = event.latlng.wrap();
      const selected = { name: 'موقعیت روی نقشه', country: `${fa(lat, 2)}° ، ${fa(lng, 2)}°`, latitude: Number(lat.toFixed(4)), longitude: Number(lng.toFixed(4)) };
      const content = document.createElement('div');
      content.className = 'map-popup';
      const label = document.createElement('b');
      label.textContent = 'آب‌وهوای این نقطه';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'نمایش پیش‌بینی';
      button.addEventListener('click', () => onChoose(selected));
      content.append(label, document.createElement('br'), button);
      window.L.popup().setLatLng(event.latlng).setContent(content).openOn(map);
    });
    document.querySelector('#map-layer').addEventListener('change', updateMap);
    document.querySelector('#map-refresh').addEventListener('click', updateMap);
  }
  requestAnimationFrame(() => map.invalidateSize());
  updateMap();
}

export async function updateMap() {
  if (!map) return;
  const request = ++refreshID;
  const layer = document.querySelector('#map-layer').value;
  if (radar) { map.removeLayer(radar); radar = null; }
  status('در حال دریافت وضعیت شهرها…');
  try {
    const summaries = await getSummaries(places);
    if (request !== refreshID) return;
    markers.clearLayers();
    summaries.forEach(({ place, data }) => {
      const current = data?.current;
      const info = current ? condition(current.weather_code, current.is_day) : null;
      const displayTemperature = current ? temperatureUnit === 'f' ? current.temperature_2m * 9 / 5 + 32 : current.temperature_2m : null;
      let text = current ? `${fa(displayTemperature)}°${temperatureUnit.toUpperCase()}` : '—';
      let color = '#8bae8d';
      if (layer === 'rain') {
        text = `${fa(current?.precipitation, 1)} mm`;
        color = (current?.precipitation ?? 0) > 2 ? '#c77a65' : (current?.precipitation ?? 0) > 0 ? '#b6a05e' : '#8bae8d';
      } else if (layer === 'wind') {
        const direction = Number.isFinite(current?.wind_direction_10m) ? (current.wind_direction_10m + 180) % 360 : 0;
        text = `${fa(current?.wind_speed_10m)} <span style="display:inline-block;transform:rotate(${direction}deg)">↑</span>`;
        color = (current?.wind_speed_10m ?? 0) >= 35 ? '#c77a65' : (current?.wind_speed_10m ?? 0) >= 20 ? '#b6a05e' : '#8bae8d';
      }
      const bubble = `<div class="map-marker-bubble" style="border-color:${color}">${icon(layer === 'wind' ? 'wind' : layer === 'rain' ? 'rain' : info?.icon || 'pin')}<b>${text}</b></div>`;
      const marker = window.L.marker([place.latitude, place.longitude], {
        icon: window.L.divIcon({ className: 'map-weather-marker', html: bubble, iconSize: [75, 34], iconAnchor: [37, 17] }), title: place.name
      }).addTo(markers);
      const content = document.createElement('div');
      content.className = 'map-popup';
      content.innerHTML = `<b>${escapeHTML(place.name)}</b><br><small>${current ? `${escapeHTML(info.label)} · ${fa(displayTemperature)}°${temperatureUnit.toUpperCase()}` : 'داده در دسترس نیست'}</small>${layer === 'wind' && current ? `<br><small>جهت مبدأ باد: ${fa(current.wind_direction_10m)}°</small>` : ''}<br>`;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'نمایش در داشبورد';
      button.addEventListener('click', () => onChoose(place));
      content.append(button);
      marker.bindPopup(content);
    });
    status('برای پیش‌بینی، روی یک شهر یا نقطهٔ نقشه بزنید.');
    if (layer === 'radar') await addRadar(request);
  } catch {
    if (request === refreshID) status('دریافت دادهٔ نقشه ممکن نشد؛ اتصال اینترنت را بررسی و تازه‌سازی کنید.');
  }
}

async function addRadar(request) {
  status('در حال دریافت آخرین تصویر رادار…');
  try {
    if (!radarData || Date.now() - radarData.savedAt > 5 * 60000) {
      radarData = { ...(await fetchJSON('https://api.rainviewer.com/public/weather-maps.json', { timeout: 7000, retries: 0 })), savedAt: Date.now() };
    }
    if (request !== refreshID) return;
    const frame = radarData.radar?.past?.at(-1);
    if (!frame?.path || !/^https:\/\/[a-z0-9.-]+\.rainviewer\.com$/i.test(radarData.host)) throw new Error('Radar unavailable');
    radar = window.L.tileLayer(`${radarData.host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`, {
      opacity: 0.6, maxNativeZoom: 7, maxZoom: 18, attribution: '<a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">RainViewer</a>'
    }).addTo(map);
    radar.on('tileerror', () => status('تصویر رادار در این اتصال در دسترس نیست.'));
    status(`رادار ${formatTime(frame.time)} · پوشش رادار در همهٔ مناطق، از جمله ایران، تضمین نمی‌شود؛ نبود رنگ به معنی نبود بارش نیست.`);
  } catch {
    if (request === refreshID) status('سرویس رادار در این اتصال در دسترس نیست؛ از لایهٔ بارش فعلی شهرها استفاده کنید.');
  }
}
