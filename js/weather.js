// Weather by city, from Open-Meteo. No key, no account. It learns a city or a rounded position, and nothing about the clothes.
import { dayKey, fromKey } from './engine.js';

const REACH = 15; // days ahead that a forecast covers, today not counted
const ask = async (host, path, query) => {
  const res = await fetch(`https://${host}.open-meteo.com/v1/${path}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`weather ${res.status}`);
  return res.json();
};
const text = v => typeof v === 'string' ? v.slice(0, 80) : '', part = v => Math.round(v * 100) / 100;
export const addDays = (key, n) => { const d = fromKey(key); d.setDate(d.getDate() + n); return dayKey(d); };
export const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5);

// Cities whose name starts with what was typed, the biggest first.
export async function findCity(name) {
  const q = String(name || '').trim(); if (q.length < 2) return [];
  const { results } = await ask('geocoding-api', 'search', { name: q, count: 6, language: 'en', format: 'json' });
  return (Array.isArray(results) ? results : []).filter(r => Number.isFinite(r?.latitude) && Number.isFinite(r?.longitude) && r.name).slice(0, 5)
    .map(r => ({ name: text(r.name), region: text(r.country_code === 'US' ? r.admin1 : r.country), lat: part(r.latitude), lon: part(r.longitude), ...(r.timezone && { zone: text(r.timezone) }) }));
}
// A city from settings, a backup file or another phone, or null when it isn't one.
export const saneCity = c => Number.isFinite(c?.lat) && Number.isFinite(c?.lon) ? { name: text(c.name), region: text(c.region), lat: c.lat, lon: c.lon, ...(c.zone && { zone: text(c.zone) }) } : null;

// What a day feels like while people are out: 8 AM to 8 PM, in Fahrenheit, and the highest chance of rain in those hours.
export function byDay(hourly) {
  const out = {}, times = Array.isArray(hourly?.time) ? hourly.time : [];
  times.forEach((t, n) => {
    const hour = +String(t).slice(11, 13), day = String(t).slice(0, 10), feels = hourly.apparent_temperature?.[n], rain = hourly.precipitation_probability?.[n];
    if (hour < 8 || hour > 20) return;
    const d = out[day] ||= { all: [], rain: 0 }; if (Number.isFinite(feels)) d.all.push(feels); if (Number.isFinite(rain)) d.rain = Math.max(d.rain, rain);
  });
  return Object.fromEntries(Object.entries(out).filter(([, d]) => d.all.length).map(([k, d]) => [k, { temp: Math.round(d.all.reduce((a, b) => a + b) / d.all.length), rain: Math.round(d.rain) }]));
}
const PLACE = c => ({ latitude: c.lat, longitude: c.lon, temperature_unit: 'fahrenheit', timezone: 'auto' });

// Beyond the forecast: the same week in the last three years, as one temperature.
async function usual(city, from, to) {
  const years = await Promise.all([1, 2, 3].map(async back => {
    const shift = key => { const d = fromKey(key); d.setFullYear(d.getFullYear() - back); return dayKey(d); };
    return byDay((await ask('archive-api', 'archive', { ...PLACE(city), start_date: shift(addDays(from, -2)), end_date: shift(addDays(to, 2)), hourly: 'apparent_temperature' })).hourly);
  }));
  const all = years.flatMap(y => Object.values(y).map(d => d.temp)); if (!all.length) throw new Error('no history');
  return Math.round(all.reduce((a, b) => a + b) / all.length);
}

// Every day of a stay: { '2027-01-05': { temp, rain } }, with `usual: true` where no forecast reaches yet. Days gone by are left out.
export async function cityWeather(city, start, days, today = dayKey(new Date())) {
  const all = Array.from({ length: days }, (_, n) => addDays(start, n)), last = addDays(today, REACH), near = all.filter(d => d >= today && d <= last), far = all.filter(d => d > last);
  const forecast = days => ask('api', 'forecast', { ...PLACE(city), start_date: days[0], end_date: days.at(-1), hourly: 'apparent_temperature,precipitation_probability' }).then(r => byDay(r.hourly));
  const [soon, typical] = await Promise.all([
    near.length ? forecast(near).catch(e => { // east of here the last day can be one too far for the service
      if (near.length < 2 || near.at(-1) !== last) throw e; return forecast(near.slice(0, -1)); }) : {},
    far.length ? usual(city, far[0], far.at(-1)) : null,
  ]);
  const out = {}; for (const d of near) { const w = soon[d] || out[addDays(d, -1)]; if (w) out[d] = w; } for (const d of far) out[d] = { temp: typical, rain: 0, usual: true };
  if (!Object.keys(out).length) throw new Error('no weather');
  return out;
}
// Today in one place, and what yesterday felt like there.
export async function dayAhead(place, today = dayKey(new Date())) {
  const before = addDays(today, -1), days = byDay((await ask('api', 'forecast', { ...PLACE({ lat: part(place.lat), lon: part(place.lon) }), start_date: before, end_date: today, hourly: 'apparent_temperature,precipitation_probability' })).hourly);
  if (!days[today]) throw new Error('no weather'); return { ...days[today], before: days[before]?.temp ?? null };
}
// A day in a few words. Rain counts most, then real cold and heat, then a jump from yesterday.
export function dayWords({ temp, rain = 0, before = null }) {
  if (rain >= 50) return temp < 20 ? 'Snow likely today' : temp < 50 ? 'A cold, wet day' : 'Rain likely today';
  if (temp < 20) return 'Bitterly cold today'; if (temp >= 95) return 'A very hot day';
  if (before != null && before - temp >= 15 && temp < 62) return 'Much colder today'; if (before != null && temp - before >= 15 && temp >= 50) return 'Much warmer today'; // 20° is not warm, whatever came before
  return temp < 33 ? 'A freezing day' : temp < 50 ? 'A chilly day' : temp < 62 ? 'A cool day' : temp < 75 ? 'A mild day' : temp < 86 ? 'A warm day' : 'A hot day';
}
// Kilometers between two places, to tell home from away.
export function apartKm(a, b) {
  const r = Math.PI / 180, h = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
