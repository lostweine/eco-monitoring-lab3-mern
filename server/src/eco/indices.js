import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const aqiUa = JSON.parse(fs.readFileSync(path.join(__dirname, 'norms/aqi-ua.json'), 'utf8'));
const gdkData = JSON.parse(fs.readFileSync(path.join(__dirname, 'norms/gdk.json'), 'utf8'));

const HAZARD_COEFF = { 1: 1.7, 2: 1.3, 3: 1.0, 4: 0.9 };

// Індекс якості повітря за Наказом Міндовкілля від 24.03.2025 № 590
export function calculateAqi590(hourlyConcentrations) {
  const subIndices = {};
  let maxLevel = 0;
  let measuredCount = 0;

  for (const pollutant of aqiUa.required_pollutants) {
    const val = hourlyConcentrations[pollutant];
    if (!Number.isFinite(val)) {
      subIndices[pollutant] = null;
      continue;
    }
    measuredCount++;
    const bounds = aqiUa.thresholds[pollutant];
    let level = 6;
    for (let i = 0; i < bounds.length; i++) {
      if (val <= bounds[i]) {
        level = i + 1;
        break;
      }
    }
    const cat = aqiUa.categories.find((c) => c.level === level);
    subIndices[pollutant] = {
      value: Number(val.toFixed(2)),
      level,
      category: cat.name,
      color: cat.color,
    };
    if (level > maxLevel) {
      maxLevel = level;
    }
  }

  const overallCategory =
    maxLevel > 0
      ? aqiUa.categories.find((c) => c.level === maxLevel)
      : { level: 0, name: 'Недостатньо даних', color: '#95a5a6' };

  return {
    level: overallCategory.level,
    category: overallCategory.name,
    color: overallCategory.color,
    incomplete: measuredCount < aqiUa.required_pollutants.length,
    measuredCount,
    requiredCount: aqiUa.required_pollutants.length,
    subIndices,
    source: aqiUa.source,
    valid_from: aqiUa.valid_from,
  };
}

// Комплексний індекс забруднення атмосфери (ІЗА)
export function calculateIZA(annualMeans) {
  let izaSum = 0;
  const details = [];

  for (const [pollutant, meanVal] of Object.entries(annualMeans)) {
    const norm = gdkData.pollutants[pollutant];
    if (!norm || !norm.gdk_sd || !Number.isFinite(meanVal)) continue;

    const ki = HAZARD_COEFF[norm.hazard_class] || 1.0;
    const ratio = meanVal / norm.gdk_sd;
    const term = Math.pow(ratio, ki);
    izaSum += term;

    details.push({
      pollutant,
      annualMean: Number(meanVal.toFixed(3)),
      gdkSd: norm.gdk_sd,
      hazardClass: norm.hazard_class,
      ki,
      term: Number(term.toFixed(4)),
    });
  }

  let levelLabel = 'Низький (< 5)';
  if (izaSum >= 14) levelLabel = 'Дуже високий (>= 14)';
  else if (izaSum >= 7) levelLabel = 'Високий (7–13.9)';
  else if (izaSum >= 5) levelLabel = 'Підвищений (5–6.9)';

  return {
    iza: Number(izaSum.toFixed(3)),
    level: levelLabel,
    pollutantsCount: details.length,
    details,
  };
}