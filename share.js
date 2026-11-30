import { condition, fa, formatDate } from './cities.js';

export async function createWeatherCard(weather, place, unit = 'c') {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 1080, 1350);
  gradient.addColorStop(0, '#1d4942');
  gradient.addColorStop(1, '#152e2b');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1080, 1350);
  context.strokeStyle = '#b8d4a51c';
  context.lineWidth = 2;
  [260, 400, 550].forEach((radius) => { context.beginPath(); context.arc(160, 390, radius, 0, Math.PI * 2); context.stroke(); });
  context.direction = 'rtl';
  context.textAlign = 'right';
  context.fillStyle = '#b7d0a5';
  context.font = '700 62px Vazirmatn, Tahoma';
  context.fillText('هَوا', 940, 145);
  context.fillStyle = '#aac1ac';
  context.font = '26px Vazirmatn, Tahoma';
  context.fillText(formatDate(weather.current.time, weather.timezone), 940, 215);
  context.fillStyle = '#edf3df';
  context.font = '600 76px Vazirmatn, Tahoma';
  context.fillText(place.name, 940, 410, 830);
  context.font = '30px Vazirmatn, Tahoma';
  context.fillStyle = '#b4c7ae';
  context.fillText(place.country || '', 940, 470, 830);
  const convert = (temperature) => unit === 'c' ? temperature : temperature * 9 / 5 + 32;
  context.fillStyle = '#f1f5e7';
  context.font = '500 230px Vazirmatn, Tahoma';
  context.fillText(`${fa(convert(weather.current.temperature_2m))}°`, 940, 770);
  context.font = '500 45px Vazirmatn, Tahoma';
  context.fillStyle = '#cbdcbe';
  context.fillText(condition(weather.current.weather_code, weather.current.is_day).label, 940, 850);
  context.font = '27px Vazirmatn, Tahoma';
  context.fillStyle = '#aac0a6';
  context.fillText(`بیشینه ${fa(convert(weather.daily.temperature_2m_max[0]))}°   ·   کمینه ${fa(convert(weather.daily.temperature_2m_min[0]))}°`, 940, 930);
  context.strokeStyle = '#c5d8b622';
  context.beginPath(); context.moveTo(140, 1020); context.lineTo(940, 1020); context.stroke();
  context.font = '28px Vazirmatn, Tahoma';
  context.fillText(`رطوبت ${fa(weather.current.relative_humidity_2m)}٪     ·     باد ${fa(weather.current.wind_speed_10m)} کیلومتر بر ساعت`, 940, 1090);
  context.font = '23px Vazirmatn, Tahoma';
  context.fillStyle = '#79977e';
  context.fillText(`دادهٔ Open-Meteo · ${unit === 'c' ? 'سانتی‌گراد' : 'فارنهایت'}`, 940, 1210);
  context.fillText('ساخته‌شده توسط محمد خزائی راد', 940, 1260);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Image failed')), 'image/png'));
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
