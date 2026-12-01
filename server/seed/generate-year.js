import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Station from '../src/models/Station.js';
import Measurement from '../src/models/Measurement.js';
import DailyStat from '../src/models/DailyStat.js';
import Alert from '../src/models/Alert.js';
import { classifyQuality } from '../src/eco/units.js';
import { dailyMean, maxRolling8h } from '../src/eco/stats.js';
import { getGdkNorms, checkExceedance } from '../src/eco/compare.js';

dotenv.config();

const args = process.argv.slice(2);
const stationArgIdx = args.indexOf('--station');
const yearArgIdx = args.indexOf('--year');
const STATION_ID = stationArgIdx !== -1 ? args[stationArgIdx + 1] : 'KYIV-01';
const YEAR = yearArgIdx !== -1 ? Number(args[yearArgIdx + 1]) : 2025;

// Детермінований генератор псевдовипадкових чисел для відтворюваності ряду
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function runSeed() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Підключено до БД. Починаємо генерацію річного ряду...');

  // 1. Створюємо або оновлюємо станцію (м. Київ, населення 2 952 301 осіб)
  await Station.findOneAndUpdate(
    { station_id: STATION_ID },
    {
      station_id: STATION_ID,
      station_name: 'Київ-Центральна (Станція моніторингу №1)',
      city: 'Київ',
      population: 2952301,
      settlement_type: 'industrial',
      coordinates: { lat: 50.4501, lon: 30.5234 },
    },
    { upsert: true, new: true }
  );

  // Очищаємо старі дані для цієї станції
  await Measurement.deleteMany({ station_id: STATION_ID });
  await DailyStat.deleteMany({ station_id: STATION_ID });
  await Alert.deleteMany({ station_id: STATION_ID });

  const rand = mulberry32(20250113);
  const gdk = getGdkNorms().pollutants;

  const startUtc = Date.UTC(YEAR, 0, 1, 0, 0, 0);
  const totalHours = 8760;

  // Багатоденні блоки пропусків (імітація технічного обслуговування сенсора)
  const outageHours = new Set();
  for (let h = 1400; h < 1472; h++) outageHours.add(h); // 3 доби у лютому
  for (let h = 5100; h < 5196; h++) outageHours.add(h); // 4 доби у серпні

  // Епізоди пікового забруднення (несприятливі метеоумови / смог)
  const isPeakEpisode = (h) =>
    (h >= 420 && h <= 468) ||
    (h >= 2150 && h <= 2190) ||
    (h >= 6800 && h <= 6850) ||
    (h >= 8100 && h <= 8140);

  const measurementsBatch = [];
  const alertsBatch = [];
  const invalidCounters = { 'PM2.5': 0, PM10: 0, NO2: 0, SO2: 0, O3: 0, CO: 0 };

  for (let h = 0; h < totalHours; h++) {
    const timestamp = new Date(startUtc + h * 3600 * 1000);
    const dayOfYear = Math.floor(h / 24);
    const hourOfDay = h % 24;

    // Випадкові пропуски (~7% годин) або планове обслуговування
    if (outageHours.has(h) || rand() < 0.06) {
      measurementsBatch.push({
        station_id: STATION_ID,
        measurement_time: timestamp,
        quality: 'invalid',
        invalid_reasons: ['Missing sensor reading'],
        pollutants: { PM2_5: null, PM10: null, NO2: null, SO2: null, O3: null, CO: null },
      });
      continue;
    }

    // Сезонність (взимку більше PM/SO2/CO через опалення, влітку більше O3)
    const winterFactor = 1 + 0.35 * Math.cos((2 * Math.PI * dayOfYear) / 365);
    const summerFactor = 1 - 0.4 * Math.cos((2 * Math.PI * dayOfYear) / 365);
    // Добовий хід (ранковий і вечірній піки транспорту о 8:00 та 19:00)
    const trafficFactor =
      1 + 0.25 * Math.exp(-Math.pow(hourOfDay - 8, 2) / 8) + 0.3 * Math.exp(-Math.pow(hourOfDay - 19, 2) / 10);
    const peakMult = isPeakEpisode(h) ? 2.6 : 1.0;

    let pm25 = (14 + rand() * 10) * winterFactor * trafficFactor * peakMult;
    let pm10 = pm25 * (1.55 + rand() * 0.3);
    let no2 = (32 + rand() * 18) * trafficFactor * peakMult; // середньорічна ~43-46 мкг/м3 (> ГДКсд 40 для перевірки Kзі > 1)
    let so2 = (16 + rand() * 12) * winterFactor * peakMult;
    let o3 = (45 + rand() * 25) * summerFactor * (1 + 0.3 * Math.sin(((hourOfDay - 6) * Math.PI) / 12));
    let co = (0.8 + rand() * 0.7) * winterFactor * trafficFactor * peakMult;

    // Вносимо ~0.4% аномальних/некоректних викидів сенсора для тестування очищення
    const reasons = [];
    if (rand() < 0.002) {
      pm25 = -5.4;
      reasons.push('Negative PM2.5');
    }
    if (rand() < 0.002) {
      no2 = 4500;
      reasons.push('NO2 above physical limit');
    }

    const checks = {
      'PM2.5': classifyQuality(pm25, gdk['PM2.5'].physical_max),
      PM10: classifyQuality(pm10, gdk.PM10.physical_max),
      NO2: classifyQuality(no2, gdk.NO2.physical_max),
      SO2: classifyQuality(so2, gdk.SO2.physical_max),
      O3: classifyQuality(o3, gdk.O3.physical_max),
      CO: classifyQuality(co, gdk.CO.physical_max),
    };

    let rowQuality = 'valid';
    for (const [pol, q] of Object.entries(checks)) {
      if (q === 'invalid') {
        rowQuality = 'invalid';
        invalidCounters[pol]++;
      }
    }

    const cleanRow = {
      station_id: STATION_ID,
      measurement_time: timestamp,
      quality: rowQuality,
      invalid_reasons: reasons,
      pollutants: {
        PM2_5: Number(pm25.toFixed(2)),
        PM10: Number(pm10.toFixed(2)),
        NO2: Number(no2.toFixed(2)),
        SO2: Number(so2.toFixed(2)),
        O3: Number(o3.toFixed(2)),
        CO: Number(co.toFixed(3)),
      },
    };
    measurementsBatch.push(cleanRow);

    // Перевірка годинних перевищень ГДК м.р. для валідних записів
    if (rowQuality === 'valid') {
      const mapVals = {
        PM10: cleanRow.pollutants.PM10,
        NO2: cleanRow.pollutants.NO2,
        SO2: cleanRow.pollutants.SO2,
        O3: cleanRow.pollutants.O3,
        CO: cleanRow.pollutants.CO,
      };
      for (const [pol, val] of Object.entries(mapVals)) {
        const exc = checkExceedance(pol, val, 'hourly');
        if (exc && exc.exceeded) {
          alertsBatch.push({
            station_id: STATION_ID,
            timestamp,
            period: 'hourly',
            pollutant: pol,
            value: exc.value,
            limit: exc.limit,
            ratioK: exc.ratioK,
          });
        }
      }
    }
  }

  await Measurement.insertMany(measurementsBatch);
  console.log(`Збережено ${measurementsBatch.length} годинних записів. Відкинуто invalid за речовинами:`, invalidCounters);

  // Групування за місцевою добою Europe/Kyiv та обчислення добових агрегатів
  const kyivFormatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const byDay = new Map();
  for (const m of measurementsBatch) {
    const dayStr = kyivFormatter.format(m.measurement_time);
    if (!byDay.has(dayStr)) byDay.set(dayStr, []);
    byDay.get(dayStr).push(m);
  }

  const dailyStatsBatch = [];
  const polKeys = [
    { key: 'PM2.5', field: 'PM2_5' },
    { key: 'PM10', field: 'PM10' },
    { key: 'NO2', field: 'NO2' },
    { key: 'SO2', field: 'SO2' },
    { key: 'O3', field: 'O3' },
    { key: 'CO', field: 'CO' },
  ];

  for (const [dayStr, rows] of byDay.entries()) {
    for (const { key, field } of polKeys) {
      const hourlySeries = rows.map((r) => (r.quality === 'valid' ? r.pollutants[field] : null));
      const dMean = dailyMean(hourlySeries, { minHours: 18 });
      const r8h = key === 'O3' || key === 'CO' ? maxRolling8h(hourlySeries) : { value: null };

      dailyStatsBatch.push({
        station_id: STATION_ID,
        day: dayStr,
        pollutant: key,
        mean: dMean.value !== null ? Number(dMean.value.toFixed(3)) : null,
        max8h: r8h.value !== null ? Number(r8h.value.toFixed(3)) : null,
        hours: dMean.n,
        complete: dMean.complete,
      });

      if (dMean.complete && dMean.value !== null) {
        const excDaily = checkExceedance(key, dMean.value, 'daily');
        if (excDaily && excDaily.exceeded) {
          alertsBatch.push({
            station_id: STATION_ID,
            timestamp: new Date(`${dayStr}T12:00:00Z`),
            period: 'daily',
            pollutant: key,
            value: excDaily.value,
            limit: excDaily.limit,
            ratioK: excDaily.ratioK,
          });
        }
      }
    }
  }

  await DailyStat.insertMany(dailyStatsBatch);
  if (alertsBatch.length > 0) {
    await Alert.insertMany(alertsBatch);
  }

  console.log(`Збережено ${dailyStatsBatch.length} добових агрегатів та ${alertsBatch.length} перевищень (alerts).`);
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error(err);
  process.exit(1);
});