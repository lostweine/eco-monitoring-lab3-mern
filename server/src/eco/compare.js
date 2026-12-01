import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const gdkData = JSON.parse(fs.readFileSync(path.join(__dirname, 'norms/gdk.json'), 'utf8'));

export function getGdkNorms() {
  return gdkData;
}

export function checkExceedance(pollutant, value, period = 'daily') {
  const norm = gdkData.pollutants[pollutant];
  if (!norm || !Number.isFinite(value)) return null;

  const limit = period === 'hourly' ? norm.gdk_mr : norm.gdk_sd;
  if (!limit) return null;

  const k = value / limit;
  return {
    pollutant,
    period,
    value: Number(value.toFixed(3)),
    limit,
    unit: norm.unit,
    ratioK: Number(k.toFixed(3)),
    exceeded: k > 1,
    source: norm.source,
  };
}