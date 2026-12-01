import express from 'express';
import { z } from 'zod';
import Station from '../models/Station.js';
import Measurement from '../models/Measurement.js';
import DailyStat from '../models/DailyStat.js';
import Alert from '../models/Alert.js';
import { annualStats } from '../eco/stats.js';
import { getGdkNorms } from '../eco/compare.js';
import { calculateAqi590, calculateIZA } from '../eco/indices.js';
import { calculateTotalDamage277, getNorms277 } from '../eco/variant3/damage277.js';

const router = express.Router();

// Схема валідації Zod для Варіанту 3 (Наказ № 277)
const damage277Schema = z.object({
  station_id: z.string().optional(),
  sourceName: z.string().min(2, 'Вкажіть назву стаціонарного джерела'),
  volumetricFlowM3s: z.number().positive('Обʼємна витрата газів має бути > 0'),
  o2MeasuredPct: z.number().min(0).max(20.9, 'Фактичний O2 має бути в межах 0..20.9%').nullable().optional(),
  o2RefPct: z.number().min(0).max(20.9, 'Регламентований O2 має бути в межах 0..20.9%').nullable().optional(),
  durationHours: z.number().positive('Тривалість порушення має бути > 0'),
  population: z.number().int().positive('Чисельність населення має бути додатним цілим числом'),
  settlementType: z.enum(['industrial', 'resort', 'residential']),
  emissions: z
    .array(
      z.object({
        pollutant: z.enum(['NO2', 'SO2', 'CO', 'PM10', 'BENZOPYRENE', 'UNKNOWN_SUBSTANCE']),
        cMeasuredMgM3: z.number().nonnegative('Концентрація не може бути відʼємною'),
        cLimitMgM3: z.number().nonnegative('Норматив ГДВ не може бути відʼємним'),
      })
    )
    .min(1, 'Потрібно вказати щонайменше одну забруднюючу речовину'),
});

// 1. Інформація про станцію та довідники
router.get('/stations/:stationId', async (req, res) => {
  try {
    const station = await Station.findOne({ station_id: req.params.stationId });
    if (!station) {
      return res.status(404).json({ success: false, error: 'Станцію не знайдено' });
    }
    res.json({ success: true, data: station, gdk: getGdkNorms(), norms277: getNorms277() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Річна статистика + ІЗА + перевищення (Частина А)
router.get('/stations/:stationId/annual', async (req, res) => {
  try {
    const { stationId } = req.params;
    const year = Number(req.query.year) || 2025;
    const gdk = getGdkNorms().pollutants;

    const dailyDocs = await DailyStat.find({
      station_id: stationId,
      day: { $regex: `^${year}-` },
    }).lean();

    const pollutantsList = ['PM2.5', 'PM10', 'NO2', 'SO2', 'O3', 'CO'];
    const statsByPollutant = {};
    const annualMeansMap = {};

    for (const p of pollutantsList) {
      const pDays = dailyDocs.filter((d) => d.pollutant === p);
      const stat = annualStats(pDays, { gdkSd: gdk[p]?.gdk_sd || null });
      statsByPollutant[p] = {
        ...stat,
        unit: gdk[p]?.unit || 'ug/m3',
        gdk_sd: gdk[p]?.gdk_sd || null,
        gdk_mr: gdk[p]?.gdk_mr || null,
      };
      if (stat.mean !== null) {
        annualMeansMap[p] = stat.mean;
      }
    }

    const iza = calculateIZA(annualMeansMap);
    const invalidCount = await Measurement.countDocuments({
      station_id: stationId,
      quality: 'invalid',
    });
    const alertsCount = await Alert.countDocuments({ station_id: stationId });

    res.json({
      success: true,
      station_id: stationId,
      year,
      stats: statsByPollutant,
      iza,
      diagnostics: {
        invalidMeasurementsRejected: invalidCount,
        totalAlertsRecorded: alertsCount,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Добові середні для графіка
router.get('/stations/:stationId/daily', async (req, res) => {
  try {
    const { stationId } = req.params;
    const pollutant = req.query.pollutant || 'PM2.5';
    const gdk = getGdkNorms().pollutants[pollutant];

    const records = await DailyStat.find({
      station_id: stationId,
      pollutant,
      complete: true,
    })
      .sort({ day: 1 })
      .select('day mean max8h hours -_id')
      .lean();

    res.json({
      success: true,
      pollutant,
      gdk_sd: gdk?.gdk_sd || null,
      unit: gdk?.unit || 'ug/m3',
      data: records,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Індекс якості повітря за Наказом № 590 на конкретну годину
router.get('/stations/:stationId/aqi', async (req, res) => {
  try {
    const { stationId } = req.params;
    const queryTime = req.query.time ? new Date(req.query.time) : null;

    const filter = { station_id: stationId, quality: 'valid' };
    if (queryTime && !isNaN(queryTime)) {
      filter.measurement_time = queryTime;
    }

    const measurement = await Measurement.findOne(filter).sort({ measurement_time: -1 }).lean();
    if (!measurement) {
      return res.status(404).json({ success: false, error: 'Валідних вимірювань не знайдено' });
    }

    const concentrations = {
      'PM2.5': measurement.pollutants.PM2_5,
      PM10: measurement.pollutants.PM10,
      NO2: measurement.pollutants.NO2,
      SO2: measurement.pollutants.SO2,
      O3: measurement.pollutants.O3,
    };

    const aqi = calculateAqi590(concentrations);
    res.json({
      success: true,
      station_id: stationId,
      measurement_time: measurement.measurement_time,
      aqi,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Розрахунковий endpoint Варіанту 3 (Наказ № 277) з валідацією 422 та паспортом
router.post('/calculations/damage-277', async (req, res) => {
  const parsed = damage277Schema.safeParse(req.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return res.status(422).json({
      success: false,
      error: 'Помилка валідації вхідних даних',
      fields: fieldErrors,
    });
  }

  try {
    const payload = parsed.data;
    const stationAnnualMeans = {};

    // Підтягуємо річні середні зі станції (Частина А) для обчислення коефіцієнта Kзі
    if (payload.station_id) {
      const dailyDocs = await DailyStat.find({
        station_id: payload.station_id,
        complete: true,
      }).lean();

      for (const p of ['NO2', 'SO2', 'CO', 'PM10']) {
        const pDays = dailyDocs.filter((d) => d.pollutant === p);
        const st = annualStats(pDays);
        if (st.mean !== null) {
          stationAnnualMeans[p] = st.mean;
        }
      }
    }

    const result = calculateTotalDamage277({
      ...payload,
      stationAnnualMeans,
    });

    return res.status(200).json(result);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

export default router;