import { cities, localSearch, normalize, placeKey, fa, escapeHTML as esc, formatTime, formatDate, dateKey, condition, icon } from './cities.js';
import { storage, getWeather, getAir, weatherCache, airCache, searchPlaces, getSummaries } from './weather.js';
import { activities, activityWindows, airCategory, airAt, buildAlerts, packingList, solarTimes } from './insights.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const defaults = { unit: 'c', theme: 'auto', motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, alerts: { enabled: true, rain: 60, wind: 45, heat: 35, frost: 0, aqi: 120 } };
const savedSettings = storage.get('settings', {});
const settings = { ...defaults, ...savedSettings, alerts: { ...defaults.alerts, ...savedSettings.alerts } };
const validPlace = (place) => place && typeof place.name === 'string' && Number.isFinite(place.latitude) && Math.abs(place.latitude) <= 90 && Number.isFinite(place.longitude) && Math.abs(place.longitude) <= 180;
const state = {
  place: cities[0], weather: null, air: null, weatherSavedAt: null, airSavedAt: null, stale: false,
  favorites: storage.get('favorites', []).filter(validPlace).slice(0, 6), request: 0, search: 0, favoriteRequest: 0,
  activity: 'walk', activityDay: 0, activityDayAuto: true, chart: 'temperature', chartDay: -1, view: 'overview',
  trips: storage.get('trips', [cities[8], cities[3], cities[2]]).filter(validPlace).slice(0, 3), tripData: new Map(), tripSelected: '', travelDate: '', travelRequest: 0, travelSearch: 0,
  installPrompt: null, serviceWorker: null
};
const temp = (value) => Number.isFinite(value) ? Math.round(settings.unit === 'f' ? value * 9 / 5 + 32 : value) : null;
const tempText = (value) => `${fa(temp(value))}°`;
let toastTimer;
function toast(text) {
  $('#toast').textContent = text;
  $('#toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 5000);
}
function setStatus(text, error = false) {
  $('#search-status').textContent = text;
  $('#search-status').classList.toggle('error', error);
}
const isOld = (savedAt, minutes = 20) => !savedAt || Date.now() - savedAt > minutes * 60000;
const ageLabel = (savedAt) => savedAt ? `دریافت ${formatTime(Math.floor(savedAt / 1000), state.weather?.timezone || 'Asia/Tehran')}` : '—';

function applyAppearance() {
  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.body.dataset.theme = dark ? 'dark' : 'light';
  document.body.classList.toggle('reduced-motion', !settings.motion);
  $('#theme-toggle').innerHTML = icon(dark ? 'sun' : 'moon');
  $('#theme-toggle').setAttribute('aria-label', dark ? 'فعال‌کردن حالت روشن' : 'فعال‌کردن حالت تیره');
  $('#motion-toggle').textContent = `حرکت‌ها: ${settings.motion ? 'روشن' : 'خاموش'}`;
  $('meta[name="theme-color"]').content = dark ? '#142522' : '#edf7f2';
  $('#temperature-unit').textContent = settings.unit === 'f' ? '°F' : '°C';
}
function savePreferences() { storage.set('settings', settings); applyAppearance(); }
function setView(view, { hash = true } = {}) {
  if (!['overview', 'travel', 'map'].includes(view)) view = 'overview';
  state.view = view;
  $$('[data-view-panel]').forEach((panel) => panel.classList.toggle('active', panel.dataset.viewPanel === view));
  $$('.nav-item').forEach((button) => { button.classList.toggle('active', button.dataset.view === view); button.setAttribute('aria-current', button.dataset.view === view ? 'page' : 'false'); });
  if (hash && location.hash !== `#${view}`) history.replaceState(null, '', `#${view}`);
  if (view === 'travel') renderTravel();
  if (view === 'map') import('./map.js').then(({ initializeMap }) => initializeMap(state.place, state.favorites, (place) => { choosePlace(place); setView('overview'); }, settings.unit)).catch(() => toast('بارگذاری نقشه ممکن نشد.'));
}

function resetWeatherDisplay(place) {
  state.weather = null;
  state.air = null;
  state.weatherSavedAt = null;
  state.airSavedAt = null;
  state.stale = false;
  state.activityDay = 0;
  state.activityDayAuto = true;
  state.chartDay = -1;
  $('#city-name').textContent = place.name;
  $('#country-name').textContent = place.country || '';
  ['temperature', 'feels-like', 'humidity', 'wind', 'rain-chance', 'pressure', 'visibility', 'high-low', 'last-updated', 'sunrise', 'sunset', 'golden-morning', 'golden-evening', 'daylight'].forEach((id) => { $(`#${id}`).textContent = '—'; });
  $('#condition').textContent = 'در حال دریافت هوا…';
  $('#date-label').textContent = formatDate(Math.floor(Date.now() / 1000), 'Asia/Tehran');
  $('#updated-label').textContent = 'در حال ارتباط با سرویس هواشناسی…';
  $('#stale-chip').hidden = true;
  $('#forecast-chart').innerHTML = '';
  $('#daily-list').innerHTML = '<div class="empty-state">در حال دریافت پیش‌بینی…</div>';
  $('#planner-result').innerHTML = '<div class="empty-state">در حال دریافت داده برای برنامه‌ریزی…</div>';
  $('#alerts-list').innerHTML = '<div class="empty-state">در حال بررسی پیش‌بینی…</div>';
  $('#hero-icon').innerHTML = icon('cloud');
  renderAir();
  $('#share-button').disabled = true;
}

async function loadPlace(place, force = false) {
  if (!validPlace(place)) return;
  const request = ++state.request;
  const different = placeKey(place) !== placeKey(state.place) || !state.weather;
  state.place = place;
  storage.set('last-place', place);
  if (different) resetWeatherDisplay(place);
  $('#hero').classList.add('loading');
  $('#refresh-button').disabled = true;
  setStatus('در حال دریافت وضعیت هوا…');
  updateFavoriteButton();
  const cached = weatherCache(place);
  const cachedAir = airCache(place);
  if (cached) {
    state.weather = cached.data;
    state.weatherSavedAt = cached.savedAt;
    state.stale = isOld(cached.savedAt) || !navigator.onLine;
    renderWeather();
  }
  if (cachedAir) { state.air = cachedAir.data; state.airSavedAt = cachedAir.savedAt; renderAir(); }
  loadAir(place, request, force);
  try {
    if (!navigator.onLine) throw new Error('Offline');
    const record = await getWeather(place, { force });
    if (request !== state.request) return;
    state.weather = record.data;
    state.weatherSavedAt = record.savedAt;
    state.stale = isOld(record.savedAt);
    renderWeather();
    setStatus('');
  } catch {
    if (request !== state.request) return;
    if (cached) {
      state.stale = true;
      renderWeather();
      setStatus('دریافت دادهٔ تازه ممکن نشد؛ آخرین پیش‌بینی ذخیره‌شده نمایش داده شده است.', true);
    } else {
      $('#condition').textContent = 'داده در دسترس نیست';
      $('#updated-label').textContent = 'دکمهٔ به‌روزرسانی را برای تلاش دوباره بزنید.';
      $('#planner-result').innerHTML = '<div class="empty-state">برای پیشنهاد فعالیت، ابتدا دادهٔ آب‌وهوا را دریافت کنید.</div>';
      $('#daily-list').innerHTML = '<div class="empty-state">پیش‌بینی دریافت نشد.</div>';
      $('#alerts-list').innerHTML = '<div class="empty-state">برای ارزیابی هشدارها، دادهٔ تازه لازم است.</div>';
      setStatus('سرویس هواشناسی پاسخ نداد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید.', true);
    }
  } finally {
    if (request === state.request) {
      $('#hero').classList.remove('loading');
      $('#refresh-button').disabled = false;
      renderFavorites();
    }
  }
}
async function loadAir(place, request = state.request, force = false) {
  try {
    if (!navigator.onLine) throw new Error('Offline');
    const record = await getAir(place, { force });
    if (request !== state.request) return;
    state.air = record.data;
    state.airSavedAt = record.savedAt;
    renderAir();
    renderPlanner();
    renderAlerts();
    if (state.chart === 'uv') renderChart();
  } catch {
    if (request === state.request) { renderAir(true); renderPlanner(); }
  }
}
function choosePlace(place) {
  state.search++;
  $('#city-input').value = '';
  hideSuggestions();
  loadPlace(place);
}
function currentHourIndex(data = state.weather) {
  if (!data) return 0;
  const target = Math.max(data.current.time, Date.now() / 1000);
  if (target >= data.hourly.time.at(-1)) return data.hourly.time.length - 1;
  let index = data.hourly.time.findIndex((time) => time > target) - 1;
  if (index < 0) index = data.hourly.time.findIndex((time) => time >= target);
  return Math.max(0, index);
}
function renderWeather() {
  const data = state.weather;
  if (!data) return;
  const { current, daily, hourly, timezone } = data;
  const info = condition(current.weather_code, current.is_day);
  const hourIndex = currentHourIndex();
  $('#hero').dataset.weather = info.scene;
  $('#weather-orb').className = `weather-orb ${info.scene}`;
  $('#hero-icon').innerHTML = icon(info.icon);
  document.body.dataset.night = String(!current.is_day);
  $('#city-name').textContent = state.place.name;
  $('#country-name').textContent = state.place.country || '';
  $('#date-label').textContent = formatDate(current.time, timezone);
  $('#temperature').textContent = fa(temp(current.temperature_2m));
  $('#temperature-unit').textContent = settings.unit === 'f' ? '°F' : '°C';
  $('#condition').textContent = info.label;
  $('#high-low').textContent = `بیشینه ${tempText(daily.temperature_2m_max[0])} · کمینه ${tempText(daily.temperature_2m_min[0])}`;
  $('#feels-like').textContent = fa(temp(current.apparent_temperature));
  $('#humidity').textContent = fa(current.relative_humidity_2m);
  $('#wind').textContent = fa(current.wind_speed_10m);
  $('#rain-chance').textContent = fa(hourly.precipitation_probability[hourIndex]);
  $('#pressure').textContent = fa(current.surface_pressure);
  $('#visibility').textContent = Number.isFinite(hourly.visibility[hourIndex]) ? fa(hourly.visibility[hourIndex] / 1000, 1) : '—';
  $('#stale-chip').hidden = !state.stale;
  $('#last-updated').textContent = formatTime(current.time, timezone);
  $('#updated-label').textContent = `${formatDate(current.time, timezone, { weekday: undefined })} · ${ageLabel(state.weatherSavedAt)}${state.stale ? ' · دادهٔ ذخیره‌شده؛ ممکن است قدیمی باشد' : ' · پیش‌بینی مدل هواشناسی'}`;
  $('#share-button').disabled = false;
  $('.live-chip').innerHTML = `<i></i>${state.stale ? 'ذخیره‌شده' : 'همین حالا'}`;
  document.title = `هَوا — ${state.place.name}، ${temp(current.temperature_2m)}°`;
  renderPlanner(); renderDaily(); renderChart(); renderSolar(); renderAlerts();
}

function renderAir(failed = false) {
  const current = state.air?.current;
  const category = airCategory(current?.us_aqi);
  $('#aqi-value').textContent = fa(current?.us_aqi);
  $('#aqi-label').textContent = current ? category.label : failed || !navigator.onLine ? 'داده در دسترس نیست' : 'در حال دریافت…';
  $('#aqi-advice').textContent = current ? category.advice : 'برای دریافت کیفیت هوا، اتصال اینترنت را بررسی و به‌روزرسانی کنید.';
  $('#air-panel').style.setProperty('--aqi-color', category.color);
  $('#aqi-gauge').style.setProperty('--aqi-color', category.color);
  $('#aqi-gauge').style.setProperty('--aqi-angle', `${Math.min(300, current?.us_aqi || 0) / 300 * 270}deg`);
  $('#pollutants').innerHTML = [['PM2.5', current?.pm2_5], ['PM10', current?.pm10], ['NO₂', current?.nitrogen_dioxide]].map(([label, value]) => `<div class="pollutant"><small>${label}</small><b>${fa(value, 1)}</b><span>µg/m³</span></div>`).join('');
  const old = isOld(state.airSavedAt, 60) || !navigator.onLine || failed;
  const resolution = state.place.country_code === 'IR' ? 'حدود ۴۵ کیلومتر' : '۱۱ تا ۴۵ کیلومتر، بسته به منطقه';
  $('#air-source').innerHTML = `پیش‌بینی <a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noreferrer">CAMS · Open-Meteo</a> · وضوح ${resolution}${current ? ` · ${formatDate(current.time, state.air.timezone, { weekday: undefined })}، ${formatTime(current.time, state.air.timezone)}` : ''}${current && old ? ' · دادهٔ ذخیره‌شده' : ''}`;
}

function renderPlanner() {
  if (!state.weather) return;
  const data = state.weather;
  const usableAir = !isOld(state.airSavedAt, 180) ? state.air : null;
  let windows = activityWindows(data, usableAir, state.activity, state.activityDay);
  if (state.activityDayAuto && !windows.length && data.daily.time.length > 1) {
    state.activityDay = 1;
    windows = activityWindows(data, usableAir, state.activity, state.activityDay);
  }
  state.activityDayAuto = false;
  const dayAvailable = data.daily.time[state.activityDay];
  const activity = activities.find((item) => item.id === state.activity);
  const tabs = activities.map((item) => `<button type="button" role="tab" aria-selected="${item.id === state.activity}" class="${item.id === state.activity ? 'active' : ''}" data-activity="${item.id}">${icon(item.icon)}${item.title}</button>`).join('');
  $('#activity-tabs').innerHTML = tabs;
  const daySelect = `<select id="activity-day" class="chart-day-select" aria-label="روز برنامه‌ریزی">${data.daily.time.map((time, index) => `<option value="${index}" ${index === state.activityDay ? 'selected' : ''}>${index === 0 ? 'امروز' : index === 1 ? 'فردا' : formatDate(time, data.timezone, { day: undefined, month: undefined })}</option>`).join('')}</select>`;
  $('.planner-panel .panel-badge').outerHTML = `<span class="panel-badge">${daySelect}</span>`;
  if (state.stale && isOld(state.weatherSavedAt, 180)) {
    $('#planner-result').innerHTML = `<div class="empty-state">${icon('clock')}دادهٔ ذخیره‌شده بیش از سه ساعت عمر دارد؛ برای پیشنهاد معتبر، پیش‌بینی را به‌روز کن.</div>`;
    return;
  }
  if (!windows.length) {
    $('#planner-result').innerHTML = `<div class="empty-state">${icon('moon')}برای ${formatDate(dayAvailable, data.timezone, { day: undefined, month: undefined })} بازهٔ روشنِ باقی‌مانده‌ای پیدا نشد؛ روز دیگری را انتخاب کن.</div>`;
    return;
  }
  const best = windows[0];
  const label = best.score >= 75 ? 'زمان مناسب' : best.score >= 50 ? 'با احتیاط و توجه به شرایط' : 'شرایط چندان مناسب نیست';
  const missingAir = best.aqi === null && state.activity !== 'shirt';
  $('#planner-result').innerHTML = `<div class="planner-title-row"><h3>${formatTime(best.start, data.timezone)} تا ${formatTime(best.end, data.timezone)}</h3><span class="planner-score">امتیاز ${fa(best.score)} از ۱۰۰</span></div><p class="planner-description">${label} برای ${activity.title}؛ ${esc(activity.description)}.${best.missing ? ' بخشی از داده‌ها ناقص است و پیشنهاد قطعیت کمتری دارد.' : ''}${missingAir ? ' کیفیت هوا در این بازه بررسی نشده است.' : ''}</p><div class="planner-details"><span>${icon('sun')}${tempText(best.temperature)}</span><span>${icon('rain')}بارش ${fa(best.rain)}٪</span><span>${icon('wind')}باد ${fa(best.wind)} km/h</span>${state.activity !== 'shirt' ? `<span>${icon('leaf')}AQI ${fa(best.aqi)}</span>` : `<span>${icon('drop')}رطوبت ${fa(best.humidity)}٪</span>`}</div>${windows.length > 1 ? `<div class="planner-alternatives"><span>بازه‌های دیگر:</span>${windows.slice(1).map((item) => `<span>${formatTime(item.start, data.timezone)}–${formatTime(item.end, data.timezone)}</span>`).join('')}</div>` : ''}<p class="source-note">امتیاز با قواعد قابل توضیح از دما، بارش، باد، روشنایی روز${state.activity !== 'shirt' ? '، UV و آلودگی' : ' و رطوبت'} محاسبه می‌شود؛ پیش‌بینی ممکن است تغییر کند.</p>`;
}

function renderDaily() {
  if (!state.weather) return;
  const { daily, timezone } = state.weather;
  $('#daily-list').innerHTML = daily.time.map((time, index) => `<div class="day-row ${index === 0 ? 'today' : ''}"><button class="day-name" type="button" data-day="${index}" title="نمایش نمودار این روز">${index === 0 ? 'امروز' : index === 1 ? 'فردا' : formatDate(time, timezone, { day: undefined, month: undefined })}</button>${icon(condition(daily.weather_code[index]).icon)}<small>${fa(daily.precipitation_probability_max[index])}٪</small><span class="low">${tempText(daily.temperature_2m_min[index])}</span><span class="high">${tempText(daily.temperature_2m_max[index])}</span></div>`).join('');
  $('#chart-day').innerHTML = `<option value="-1">۱۲ ساعت آینده</option>${daily.time.map((time, index) => `<option value="${index}">${index === 0 ? 'امروز' : formatDate(time, timezone, { day: undefined, month: undefined })}</option>`).join('')}`;
  $('#chart-day').value = String(state.chartDay);
}
const chartFields = {
  temperature: { name: 'دما', unit: () => settings.unit === 'c' ? '°C' : '°F', field: 'temperature_2m', convert: temp },
  precipitation_probability: { name: 'احتمال بارش', unit: () => '٪', field: 'precipitation_probability' },
  wind_speed_10m: { name: 'سرعت باد', unit: () => 'km/h', field: 'wind_speed_10m' },
  relative_humidity_2m: { name: 'رطوبت', unit: () => '٪', field: 'relative_humidity_2m' },
  uv: { name: 'شاخص UV', unit: () => 'UV', field: 'uv_index' }
};
function renderChart() {
  const data = state.weather;
  if (!data) return;
  const meta = chartFields[state.chart];
  const chartWidth = Math.max(260, Math.round($('.chart-wrap').clientWidth));
  const chartLeft = 42, chartRight = chartWidth - 20, chartSpan = chartRight - chartLeft;
  $('#forecast-chart').setAttribute('viewBox', `0 0 ${chartWidth} 235`);
  let indices;
  if (state.chartDay < 0) {
    const start = currentHourIndex();
    indices = Array.from({ length: Math.min(12, data.hourly.time.length - start) }, (_, offset) => start + offset);
  } else {
    const key = dateKey(data.daily.time[state.chartDay], data.timezone);
    indices = data.hourly.time.map((time, index) => ({ time, index })).filter(({ time }) => dateKey(time, data.timezone) === key).map(({ index }) => index);
  }
  const values = indices.map((index) => {
    const raw = state.chart === 'uv' ? airAt(state.air, data.hourly.time[index], 'uv_index') : data.hourly[meta.field]?.[index];
    return Number.isFinite(raw) ? meta.convert ? meta.convert(raw) : raw : null;
  });
  const valid = values.filter(Number.isFinite);
  $$('#chart-tabs button').forEach((button) => { button.classList.toggle('active', button.dataset.chart === state.chart); button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(button.dataset.chart === state.chart)); });
  if (!valid.length) { $('#forecast-chart').innerHTML = `<text x="${chartWidth / 2}" y="110" text-anchor="middle" class="chart-label">دادهٔ این روز در دسترس نیست</text>`; $('#chart-legend').textContent = 'روز یا معیار دیگری را انتخاب کن.'; return; }
  const low = Math.min(...valid), high = Math.max(...valid), padding = state.chart === 'precipitation_probability' || state.chart === 'relative_humidity_2m' ? 0 : Math.max(1, (high - low) * .2);
  const min = padding ? low - padding : 0, max = padding ? high + padding : 100, span = Math.max(max - min, 1);
  const points = values.map((value, index) => Number.isFinite(value) ? { x: chartLeft + index / Math.max(values.length - 1, 1) * chartSpan, y: 185 - (value - min) / span * 145, value, index } : null);
  const segments = []; let segment = [];
  for (const point of points) { if (point) segment.push(point); else if (segment.length) { segments.push(segment); segment = []; } }
  if (segment.length) segments.push(segment);
  const grid = Array.from({ length: 4 }, (_, index) => { const y = 40 + index * 145 / 3, value = max - index * span / 3; return `<line class="chart-grid-line" x1="${chartLeft}" y1="${y}" x2="${chartRight}" y2="${y}"/><text x="21" y="${y + 4}" text-anchor="middle" class="chart-label">${fa(value, state.chart === 'uv' ? 1 : 0)}</text>`; }).join('');
  const graph = segments.map((items) => `<path class="chart-area" d="M${items[0].x},185 L${items.map((point) => `${point.x},${point.y}`).join(' L')} L${items.at(-1).x},185 Z"/><polyline class="chart-line" points="${items.map((point) => `${point.x},${point.y}`).join(' ')}"/>`).join('');
  const hitWidth = Math.max(12, chartSpan / Math.max(values.length - 1, 1));
  const dots = points.filter(Boolean).map((point) => `<circle class="chart-point" cx="${point.x}" cy="${point.y}" r="3"/><rect class="chart-hover" data-chart-point="${point.index}" x="${point.x - hitWidth / 2}" y="20" width="${hitWidth}" height="175" tabindex="0" role="button" aria-label="${formatTime(data.hourly.time[indices[point.index]], data.timezone)}، ${meta.name} ${fa(point.value, 1)} ${meta.unit()}"><title>${formatTime(data.hourly.time[indices[point.index]], data.timezone)} · ${fa(point.value, 1)} ${meta.unit()}</title></rect>`).join('');
  const labelEvery = Math.ceil(values.length / (chartWidth < 400 ? 4 : 6));
  const labels = points.map((point, index) => index % labelEvery === 0 ? `<text x="${chartLeft + index / Math.max(values.length - 1, 1) * chartSpan}" y="219" text-anchor="middle" class="chart-label">${formatTime(data.hourly.time[indices[index]], data.timezone)}</text>` : '').join('');
  $('#forecast-chart').innerHTML = `<defs><linearGradient id="chart-gradient" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#9fbea3" stop-opacity=".27"/><stop offset="1" stop-color="#9fbea3" stop-opacity=".01"/></linearGradient></defs>${grid}${graph}${labels}${dots}`;
  $('#forecast-chart').setAttribute('aria-label', `${meta.name}؛ کمینه ${fa(low, 1)}، بیشینه ${fa(high, 1)} ${meta.unit()}`);
  const legend = `<b>${meta.name} (${meta.unit()})</b><span>کمینه ${fa(low, 1)}</span><span>بیشینه ${fa(high, 1)}</span><span>برای جزئیات روی نمودار حرکت کن یا از Tab استفاده کن.</span>`;
  $('#chart-legend').innerHTML = legend;
  $$('#forecast-chart [data-chart-point]').forEach((element) => {
    const show = () => { const index = Number(element.dataset.chartPoint); $('#chart-legend').innerHTML = `<b>${formatTime(data.hourly.time[indices[index]], data.timezone)}</b><span>${meta.name}: ${fa(values[index], 1)} ${meta.unit()}</span><span>${formatDate(data.hourly.time[indices[index]], data.timezone)}</span>`; };
    element.addEventListener('pointerenter', show); element.addEventListener('focus', show); element.addEventListener('click', show);
  });
}

function renderSolar() {
  const { daily, timezone, current } = state.weather;
  const rise = daily.sunrise[0], set = daily.sunset[0];
  const solar = solarTimes(daily.time[0], state.place.latitude, state.place.longitude);
  $('#sunrise').textContent = rise ? formatTime(rise, timezone) : 'ناموجود';
  $('#sunset').textContent = set ? formatTime(set, timezone) : 'ناموجود';
  $('#golden-morning').textContent = rise && solar.goldenMorningEnd ? `${formatTime(rise, timezone)}–${formatTime(solar.goldenMorningEnd, timezone)}` : 'ناموجود';
  $('#golden-morning').title = solar.goldenEveningStart && set ? `ساعت طلایی عصر: ${formatTime(solar.goldenEveningStart, timezone)} تا ${formatTime(set, timezone)}` : '';
  $('#golden-evening').textContent = solar.goldenEveningStart && set ? `${formatTime(solar.goldenEveningStart, timezone)}–${formatTime(set, timezone)}` : 'ناموجود';
  const seconds = daily.daylight_duration[0];
  $('#daylight').textContent = Number.isFinite(seconds) ? `${fa(Math.floor(seconds / 3600))} ساعت و ${fa(Math.floor(seconds % 3600 / 60))} دقیقه` : '—';
  const progress = rise && set ? Math.max(0, Math.min(1, (current.time - rise) / (set - rise))) : .5;
  $('#sun-position').style.left = `${8 + progress * 84}%`;
  $('#sun-position').style.top = `${75 - Math.sin(progress * Math.PI) * 65}px`;
}

function renderAlerts() {
  if (!state.weather) return;
  if (state.stale && isOld(state.weatherSavedAt, 180)) { $('#alerts-list').innerHTML = '<div class="empty-state">دادهٔ هشدارها قدیمی است؛ پیش‌بینی را به‌روزرسانی کن.</div>'; return; }
  const alerts = buildAlerts(state.weather, !isOld(state.airSavedAt, 180) ? state.air : null, settings.alerts);
  $('#alerts-list').innerHTML = alerts.length ? alerts.map((alert) => `<div class="alert-item">${icon(alert.icon)}<div><b>${alert.title}</b><p>${esc(alert.text)}</p></div></div>`).join('') + '<p class="source-note">پیشنهاد شخصی از مدل پیش‌بینی؛ هشدار رسمی سازمان هواشناسی نیست.</p>' : `<div class="empty-state">${icon(settings.alerts.enabled ? 'check' : 'bell')}${settings.alerts.enabled ? 'با آستانه‌های انتخابی، هشداری برای ۲۴ ساعت آینده پیدا نشد.' : 'هشدارها خاموش هستند. از تنظیمات فعالشان کن.'}</div>`;
  if (settings.alerts.enabled && !state.stale && 'Notification' in window && Notification.permission === 'granted' && alerts.length && !document.hidden) {
    const key = `${placeKey(state.place)}:${dateKey(Date.now() / 1000, state.weather.timezone)}:${alerts.map((item) => `${item.id}:${item.time}`).join(',')}`;
    if (storage.get('last-notification') !== key) {
      const body = alerts.slice(0, 2).map((item) => `${item.title}: ${item.text}`).join('\n');
      const options = { body, icon: 'icon-192.png', tag: 'hava-weather-alerts' };
      const send = state.serviceWorker ? state.serviceWorker.showNotification(`هَوا · ${state.place.name}`, options) : Promise.resolve().then(() => new Notification(`هَوا · ${state.place.name}`, options));
      send.then(() => storage.set('last-notification', key)).catch(() => {});
    }
  }
}

function updateFavoriteButton() {
  const saved = state.favorites.some((place) => placeKey(place) === placeKey(state.place));
  $('#favorite-button').innerHTML = icon('heart');
  $('#favorite-button').classList.toggle('active', saved);
  $('#favorite-button').setAttribute('aria-pressed', String(saved));
  $('#favorite-button').setAttribute('aria-label', saved ? 'حذف از شهرهای من' : 'افزودن به شهرهای من');
}
async function renderFavorites() {
  const request = ++state.favoriteRequest;
  $('#favorites-strip').hidden = !state.favorites.length;
  const render = (summaries = []) => {
    $('#favorites-list').innerHTML = state.favorites.map((place, index) => {
      const data = summaries.find((item) => placeKey(item.place) === placeKey(place))?.data || weatherCache(place)?.data;
      return `<div class="favorite-chip ${placeKey(place) === placeKey(state.place) ? 'active' : ''}"><button class="favorite-select" type="button" data-favorite="${index}">${icon(condition(data?.current?.weather_code, data?.current?.is_day).icon)}${esc(place.name)}<b>${data?.current ? tempText(data.current.temperature_2m) : '—'}</b></button>${index ? `<button class="remove-favorite" type="button" data-move-favorite="${index}" title="انتقال به اول فهرست" aria-label="انتقال ${esc(place.name)} به اول فهرست">⇢</button>` : ''}<button class="remove-favorite" type="button" data-remove-favorite="${index}" aria-label="حذف ${esc(place.name)}">×</button></div>`;
    }).join('');
  };
  render();
  if (navigator.onLine && state.favorites.length) {
    try { const data = await getSummaries(state.favorites); if (request === state.favoriteRequest) render(data); } catch { /* Cached temperatures remain available. */ }
  }
}
function persistFavorites() { storage.set('favorites', state.favorites); updateFavoriteButton(); renderFavorites(); }

function hideSuggestions(target = '#suggestions') { $(target).classList.remove('show'); $(target).innerHTML = ''; }
function showSuggestions(places, target = '#suggestions', choose = choosePlace) {
  const box = $(target);
  box.innerHTML = '';
  places.forEach((place) => {
    const button = document.createElement('button');
    button.className = 'suggestion'; button.type = 'button'; button.setAttribute('role', 'option');
    button.innerHTML = `<span>${esc(place.name)}</span><small>${esc([place.admin1, place.country].filter(Boolean).join('، '))}</small>`;
    button.addEventListener('click', () => { hideSuggestions(target); choose(place); });
    box.append(button);
  });
  box.classList.toggle('show', places.length > 0);
}
async function submitSearch(event, travel = false) {
  event.preventDefault();
  const input = $(travel ? '#travel-input' : '#city-input');
  const query = input.value.trim();
  if (!query) { toast('نام یک شهر را وارد کن.'); return; }
  const request = travel ? ++state.travelSearch : ++state.search;
  const button = event.target.querySelector('button[type="submit"]');
  const initialText = button.textContent;
  const target = travel ? '#travel-suggestions' : '#suggestions';
  const choose = travel ? addTrip : choosePlace;
  const local = localSearch(query, state.favorites);
  const exact = local.find((place) => [place.name, ...(place.aliases || [])].some((name) => normalize(name) === normalize(query)));
  if (exact) { choose(exact); hideSuggestions(target); input.value = ''; return; }
  button.disabled = true; button.textContent = '…';
  if (!travel) setStatus('در حال جست‌وجوی شهر…');
  try {
    const places = await searchPlaces(query);
    if (request !== (travel ? state.travelSearch : state.search)) return;
    if (places.length === 1) { choose(places[0]); input.value = ''; }
    else { showSuggestions(places, target, choose); if (!travel) setStatus('شهر موردنظر را انتخاب کن.'); }
  } catch {
    if (request !== (travel ? state.travelSearch : state.search)) return;
    if (local.length === 1) choose(local[0]);
    else if (local.length) showSuggestions(local, target, choose);
    else toast('جست‌وجوی آنلاین در دسترس نیست؛ املای نام یا اتصال اینترنت را بررسی کن.');
    if (!travel) setStatus(local.length ? 'از فهرست داخلی شهرها استفاده شد.' : 'جست‌وجوی آنلاین پاسخ نداد.', !local.length);
  } finally { button.disabled = false; button.textContent = initialText; }
}

async function locate() {
  if (!navigator.geolocation) { toast('مرورگر شما موقعیت‌یابی را پشتیبانی نمی‌کند.'); return; }
  const button = $('#locate-button');
  button.disabled = true;
  toast('برای نمایش هوای اطراف، اجازهٔ موقعیت مکانی را تأیید کن.');
  navigator.geolocation.getCurrentPosition((position) => {
    button.disabled = false;
    const { latitude, longitude } = position.coords;
    const nearest = [...cities].sort((a, b) => Math.hypot(a.latitude - latitude, a.longitude - longitude) - Math.hypot(b.latitude - latitude, b.longitude - longitude))[0];
    const near = Math.hypot(nearest.latitude - latitude, nearest.longitude - longitude) < .16;
    const place = { name: near ? `نزدیک ${nearest.name}` : 'موقعیت من', latitude, longitude, country: near ? nearest.country : '', country_code: near ? nearest.country_code : '' };
    choosePlace(place); setView('overview');
  }, (error) => {
    button.disabled = false;
    toast(error.code === 1 ? 'دسترسی به موقعیت مجاز نشد؛ می‌توانی شهر را جست‌وجو کنی.' : 'موقعیت پیدا نشد؛ نام شهر را وارد کن.');
  }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
}

function addTrip(place) {
  if (state.trips.some((item) => placeKey(item) === placeKey(place))) { toast('این شهر در فهرست سفر هست.'); return; }
  if (state.trips.length >= 3) { toast('حداکثر سه مقصد را مقایسه کن؛ ابتدا یکی را حذف کن.'); return; }
  state.trips.push(place);
  storage.set('trips', state.trips);
  $('#travel-input').value = '';
  hideSuggestions('#travel-suggestions');
  renderTravel();
}
function fillTravelDates() {
  const today = dateKey(Date.now() / 1000, 'Asia/Tehran');
  const start = Date.parse(`${today}T12:00:00Z`) / 1000;
  const options = Array.from({ length: 7 }, (_, index) => { const time = start + index * 86400; return { key: dateKey(time, 'UTC'), label: `${index === 0 ? 'امروز · ' : index === 1 ? 'فردا · ' : ''}${formatDate(time, 'UTC', { weekday: undefined })}` }; });
  if (!options.some((item) => item.key === state.travelDate)) state.travelDate = options[0].key;
  $('#travel-day').innerHTML = options.map((item) => `<option value="${item.key}" ${item.key === state.travelDate ? 'selected' : ''}>${item.label}</option>`).join('');
}
async function renderTravel() {
  const request = ++state.travelRequest;
  fillTravelDates();
  $('#travel-chips').innerHTML = state.trips.map((place, index) => `<span class="travel-chip">${icon('pin')}${esc(place.name)}<button type="button" data-remove-trip="${index}" aria-label="حذف مقصد ${esc(place.name)}">×</button></span>`).join('');
  if (!state.trips.length) {
    $('#compare-grid').innerHTML = '<div class="empty-state">برای شروع، یک مقصد به فهرست اضافه کن.</div>';
    $('#packing-list').innerHTML = '<div class="empty-state">مقصدی انتخاب نشده است.</div>';
    $('#packing-tip').textContent = '';
    return;
  }
  $('#compare-grid').innerHTML = '<div class="empty-state">در حال دریافت آب‌وهوای مقصدها…</div>';
  const results = await Promise.allSettled(state.trips.map(async (place) => {
    try {
      if (!navigator.onLine) throw new Error('Offline');
      return { place, record: await getWeather(place), stale: false };
    } catch {
      const record = weatherCache(place);
      return { place, record, stale: true };
    }
  }));
  if (request !== state.travelRequest) return;
  state.tripData.clear();
  results.forEach((result) => { if (result.status === 'fulfilled') state.tripData.set(placeKey(result.value.place), result.value); });
  renderComparison();
}
function tripDay(data) { return data?.daily?.time.findIndex((time) => dateKey(time, data.timezone) === state.travelDate) ?? -1; }
function renderComparison() {
  const available = state.trips.map((place) => {
    const item = state.tripData.get(placeKey(place));
    const data = item?.record?.data;
    const index = tripDay(data);
    const score = index >= 0 && !item.stale ? 100 - Math.abs((data.daily.temperature_2m_max[index] + data.daily.temperature_2m_min[index]) / 2 - 21) * 2 - (data.daily.precipitation_probability_max[index] || 0) * .45 - Math.max(0, data.daily.wind_speed_10m_max[index] - 15) : -Infinity;
    return { place, item, data, index, score };
  });
  const best = available.filter((item) => Number.isFinite(item.score)).sort((a, b) => b.score - a.score)[0];
  if (!available.some((item) => placeKey(item.place) === state.tripSelected && item.index >= 0)) state.tripSelected = best ? placeKey(best.place) : available.find((item) => item.index >= 0) ? placeKey(available.find((item) => item.index >= 0).place) : '';
  $('#travel-title').textContent = `مقایسه برای ${$('#travel-day').selectedOptions[0]?.textContent || 'روز انتخابی'}`;
  $('#compare-grid').innerHTML = available.map(({ place, item, data, index }) => {
    if (!data || index < 0) return `<article class="compare-city"><h3>${esc(place.name)}</h3><div class="empty-state">${!data ? 'دریافت پیش‌بینی ممکن نشد.' : 'تاریخ انتخابی در پیش‌بینی این شهر نیست.'}</div></article>`;
    const d = data.daily;
    const info = condition(d.weather_code[index]);
    return `<article class="compare-city ${state.tripSelected === placeKey(place) ? 'selected' : ''}" tabindex="0" role="button" data-trip-key="${placeKey(place)}" aria-label="فهرست وسایل سفر به ${esc(place.name)}"><span class="best-badge">${item.stale ? 'دادهٔ ذخیره‌شده' : best && placeKey(best.place) === placeKey(place) && available.length > 1 ? 'مناسب‌تر برای گشت‌وگذار' : 'پیش‌بینی روز انتخابی'}</span><h3>${esc(place.name)}</h3><small>${esc(place.country || '')}</small>${icon(info.icon)}<div class="compare-temp">${tempText(d.temperature_2m_max[index])}</div><p class="compare-condition">${info.label}</p><hr><div class="compare-stat"><span>کمینهٔ دما</span><b>${tempText(d.temperature_2m_min[index])}</b></div><div class="compare-stat"><span>احتمال بارش</span><b>${fa(d.precipitation_probability_max[index])}٪</b></div><div class="compare-stat"><span>بیشترین باد</span><b>${fa(d.wind_speed_10m_max[index])} km/h</b></div><div class="compare-stat"><span>شاخص UV</span><b>${fa(d.uv_index_max[index], 1)}</b></div></article>`;
  }).join('');
  renderPacking();
}
function renderPacking() {
  const item = state.tripData.get(state.tripSelected);
  const data = item?.record?.data;
  const index = tripDay(data);
  if (!data || index < 0) { $('#packing-list').innerHTML = '<div class="empty-state">برای فهرست وسایل، پیش‌بینی یکی از مقصدها لازم است.</div>'; $('#packing-tip').textContent = ''; return; }
  const key = `${state.tripSelected}:${state.travelDate}`;
  const checked = storage.get(`packing:${key}`, []);
  $('#packing-list').innerHTML = packingList(data, index).map((name) => `<label class="packing-item"><input type="checkbox" data-packing="${esc(name)}" ${checked.includes(name) ? 'checked' : ''}><span>${name}</span></label>`).join('');
  $('#packing-tip').textContent = `برای ${item.place.name} · ${$('#travel-day').selectedOptions[0]?.textContent || ''}. این پیشنهاد از دما، بارش، باد و UV محاسبه شده است.${item.stale ? ' پیش‌بینی ذخیره‌شده است؛ پیش از حرکت به‌روز کن.' : ''}`;
}

function openSettings() {
  $('#unit-select').value = settings.unit;
  $('#theme-select').value = settings.theme;
  $('#alerts-enabled').checked = settings.alerts.enabled;
  ['rain', 'wind', 'heat', 'frost', 'aqi'].forEach((key) => { $(`#threshold-${key}`).value = settings.alerts[key]; });
  const permission = 'Notification' in window ? Notification.permission : 'unsupported';
  $('#notify-button').disabled = permission === 'granted' || permission === 'denied' || permission === 'unsupported';
  $('#notification-status').textContent = permission === 'granted' ? 'اعلان فعال است و هنگام استفاده از برنامه، هشدارها بررسی می‌شوند.' : permission === 'denied' ? 'اعلان در تنظیمات مرورگر بسته شده است؛ برای فعال‌کردن، مجوز این سایت را تغییر بده.' : permission === 'unsupported' ? 'این مرورگر اعلان را پشتیبانی نمی‌کند؛ هشدارهای داخل برنامه در دسترس‌اند.' : 'اعلان هنگام بازبودن برنامه بررسی می‌شود؛ ارسال هنگام بسته‌بودن برنامه به سرویس سرور نیاز دارد.';
  $('#settings-dialog').showModal();
}
function connectivity() {
  $('#connection-pill').classList.toggle('offline', !navigator.onLine);
  $('#connection-pill span').textContent = navigator.onLine ? 'آنلاین' : 'آفلاین';
  $('#offline-banner').hidden = navigator.onLine;
}
async function installApp() {
  if (state.installPrompt) {
    const prompt = state.installPrompt;
    state.installPrompt = null;
    await prompt.prompt();
    return;
  }
  const standalone = matchMedia('(display-mode: standalone)').matches;
  toast(standalone ? 'هَوا روی دستگاهت نصب شده است.' : /iPhone|iPad/.test(navigator.userAgent) ? 'در Safari، دکمهٔ اشتراک‌گذاری و سپس Add to Home Screen را انتخاب کن.' : 'در منوی مرورگر، «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کن.');
}
async function shareWeather() {
  if (!state.weather) return;
  const button = $('#share-button'); button.disabled = true;
  try {
    const { createWeatherCard, downloadBlob } = await import('./share.js');
    const blob = await createWeatherCard(state.weather, state.place, settings.unit);
    const file = new File([blob], 'hava-weather.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] }) && navigator.userActivation?.isActive) await navigator.share({ title: `هَوا · ${state.place.name}`, files: [file] });
    else { downloadBlob(blob, 'hava-weather.png'); toast('کارت آب‌وهوا برای اشتراک‌گذاری دانلود شد.'); }
  } catch (error) { if (error.name !== 'AbortError') toast('ساخت کارت ممکن نشد؛ دوباره تلاش کن.'); }
  finally { button.disabled = false; }
}

function bindEvents() {
  $$('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  $$('[data-view-link]').forEach((link) => link.addEventListener('click', (event) => { event.preventDefault(); setView(link.dataset.viewLink); }));
  window.addEventListener('hashchange', () => setView(location.hash.slice(1), { hash: false }));
  $('#search-form').addEventListener('submit', (event) => submitSearch(event));
  $('#travel-form').addEventListener('submit', (event) => submitSearch(event, true));
  [['#city-input', '#suggestions', choosePlace], ['#travel-input', '#travel-suggestions', addTrip]].forEach(([inputID, target, choose]) => {
    const input = $(inputID);
    input.addEventListener('input', () => { const matches = localSearch(input.value, state.favorites); if (normalize(input.value).length >= 2 && matches.length) showSuggestions(matches.slice(0, 6), target, choose); else hideSuggestions(target); });
    input.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideSuggestions(target); if (event.key === 'ArrowDown' && $(target).classList.contains('show')) { event.preventDefault(); $(target).querySelector('button')?.focus(); } });
  });
  document.addEventListener('click', (event) => { if (!event.target.closest('.search-card')) hideSuggestions(); if (!event.target.closest('.travel-search')) hideSuggestions('#travel-suggestions'); });
  $$('[data-city]').forEach((button) => button.addEventListener('click', () => choosePlace(localSearch(button.dataset.city)[0])));
  $('#refresh-button').addEventListener('click', () => loadPlace(state.place, true));
  $('#retry-button').addEventListener('click', () => loadPlace(state.place, true));
  $('#air-refresh').addEventListener('click', async () => { $('#air-refresh').disabled = true; try { await loadAir(state.place, state.request, true); } finally { $('#air-refresh').disabled = false; } });
  $('#locate-button').addEventListener('click', locate);
  $('#map-locate').addEventListener('click', locate);
  $('#favorite-button').addEventListener('click', () => {
    const existing = state.favorites.findIndex((place) => placeKey(place) === placeKey(state.place));
    if (existing >= 0) state.favorites.splice(existing, 1);
    else if (state.favorites.length < 6) state.favorites.push({ ...state.place });
    else { toast('حداکثر شش شهر ذخیره می‌شود؛ ابتدا یکی را حذف کن.'); return; }
    persistFavorites();
  });
  $('#favorites-list').addEventListener('click', (event) => {
    const select = event.target.closest('[data-favorite]'), remove = event.target.closest('[data-remove-favorite]'), move = event.target.closest('[data-move-favorite]');
    if (select) choosePlace(state.favorites[Number(select.dataset.favorite)]);
    if (remove) { state.favorites.splice(Number(remove.dataset.removeFavorite), 1); persistFavorites(); }
    if (move) { const [place] = state.favorites.splice(Number(move.dataset.moveFavorite), 1); state.favorites.unshift(place); persistFavorites(); }
  });
  $('#activity-tabs').addEventListener('click', (event) => { const button = event.target.closest('[data-activity]'); if (button) { state.activity = button.dataset.activity; renderPlanner(); } });
  $('#planner-panel').addEventListener('change', (event) => { if (event.target.id === 'activity-day') { state.activityDay = Number(event.target.value); state.activityDayAuto = false; renderPlanner(); } });
  $('#chart-tabs').addEventListener('click', (event) => { const button = event.target.closest('[data-chart]'); if (button) { state.chart = button.dataset.chart; renderChart(); } });
  $('#chart-day').addEventListener('change', (event) => { state.chartDay = Number(event.target.value); renderChart(); });
  $('#daily-list').addEventListener('click', (event) => { const button = event.target.closest('[data-day]'); if (button) { state.chartDay = Number(button.dataset.day); $('#chart-day').value = String(state.chartDay); renderChart(); $('.chart-panel').scrollIntoView({ block: 'center', behavior: settings.motion ? 'smooth' : 'instant' }); } });
  $('#travel-day').addEventListener('change', (event) => { state.travelDate = event.target.value; renderComparison(); });
  $('#travel-chips').addEventListener('click', (event) => { const button = event.target.closest('[data-remove-trip]'); if (button) { state.trips.splice(Number(button.dataset.removeTrip), 1); storage.set('trips', state.trips); renderTravel(); } });
  const selectTrip = (event) => { const card = event.target.closest('[data-trip-key]'); if (card) { state.tripSelected = card.dataset.tripKey; renderComparison(); } };
  $('#compare-grid').addEventListener('click', selectTrip);
  $('#compare-grid').addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectTrip(event); } });
  $('#packing-list').addEventListener('change', () => storage.set(`packing:${state.tripSelected}:${state.travelDate}`, $$('#packing-list input:checked').map((input) => input.dataset.packing)));
  $('#settings-button').addEventListener('click', openSettings);
  $('#open-alert-settings').addEventListener('click', openSettings);
  $('#settings-dialog').addEventListener('click', (event) => { if (event.target === $('#settings-dialog')) $('#settings-dialog').close(); });
  $('#settings-form').addEventListener('submit', (event) => {
    if (event.submitter?.id !== 'save-settings') return;
    settings.unit = $('#unit-select').value;
    settings.theme = $('#theme-select').value;
    settings.alerts.enabled = $('#alerts-enabled').checked;
    ['rain', 'wind', 'heat', 'frost', 'aqi'].forEach((key) => { const value = Number($(`#threshold-${key}`).value); if (Number.isFinite(value)) settings.alerts[key] = value; });
    savePreferences(); renderWeather(); renderFavorites(); if (state.tripData.size) renderComparison(); toast('تنظیمات ذخیره شد.');
  });
  $('#theme-toggle').addEventListener('click', () => { settings.theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark'; savePreferences(); });
  $('#motion-toggle').addEventListener('click', () => { settings.motion = !settings.motion; savePreferences(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyAppearance);
  $('#notify-button').addEventListener('click', async () => { if (!('Notification' in window)) return; const permission = await Notification.requestPermission(); $('#notification-status').textContent = permission === 'granted' ? 'اعلان مرورگر فعال شد؛ پس از ذخیره، هشدارهای برنامه بررسی می‌شوند.' : 'مجوز اعلان داده نشد؛ هشدارهای داخل برنامه فعال می‌مانند.'; $('#notify-button').disabled = permission !== 'default'; });
  $('#install-app').addEventListener('click', installApp);
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); state.installPrompt = event; });
  window.addEventListener('appinstalled', () => { state.installPrompt = null; toast('هَوا نصب شد.'); });
  $('#share-button').addEventListener('click', shareWeather);
  window.addEventListener('offline', () => { connectivity(); if (state.weather) { state.stale = true; renderWeather(); renderAir(); } });
  window.addEventListener('online', () => { connectivity(); loadPlace(state.place, true); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine && isOld(state.weatherSavedAt, 15)) loadPlace(state.place); });
}

function decorate() {
  $('#settings-button').innerHTML = icon('settings');
  $('#share-button').innerHTML = icon('share');
  $('#refresh-button').innerHTML = icon('refresh');
  ['sun', 'drop', 'wind', 'rain', 'compass', 'globe'].forEach((name, index) => { $$('.metric-icon')[index].innerHTML = icon(name); });
  $$('.nav-item').forEach((button) => button.insertAdjacentHTML('afterbegin', icon(button.dataset.view === 'overview' ? 'sun' : button.dataset.view === 'travel' ? 'bag' : 'map')));
}

decorate(); applyAppearance(); connectivity(); bindEvents();
let lastChartWidth = 0;
if ('ResizeObserver' in window) new ResizeObserver((entries) => {
  const width = Math.round(entries[0].contentRect.width);
  if (width > 0 && width !== lastChartWidth) { lastChartWidth = width; requestAnimationFrame(renderChart); }
}).observe($('.chart-wrap'));
const lastPlace = storage.get('last-place');
loadPlace(validPlace(lastPlace) ? lastPlace : cities[0]);
setView(location.hash.slice(1) || 'overview', { hash: false });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).then((registration) => { state.serviceWorker = registration; }).catch(() => {});
setInterval(() => { if (!document.hidden && navigator.onLine && isOld(state.weatherSavedAt, 15)) loadPlace(state.place); }, 60000);
