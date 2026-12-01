import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import app from '../src/app.js';

dotenv.config();

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(process.env.MONGO_URI);
  }
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('API Endpoints ЛР3 (Supertest)', () => {
  it('POST /api/eco/calculations/damage-277 повертає 200 та паспорт розрахунку для валідних даних', async () => {
    const res = await request(app)
      .post('/api/eco/calculations/damage-277')
      .send({
        station_id: 'KYIV-01',
        sourceName: 'ТЕЦ-5, котлоагрегат №2',
        volumetricFlowM3s: 12.5,
        o2MeasuredPct: 11,
        o2RefPct: 6,
        durationHours: 48,
        population: 2952301,
        settlementType: 'industrial',
        emissions: [{ pollutant: 'NO2', cMeasuredMgM3: 240, cLimitMgM3: 150 }],
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('totalDamageUah');
    expect(res.body.passport).toHaveProperty('method');
  });

  it('POST /api/eco/calculations/damage-277 повертає 422 при відʼємній концентрації або порожньому масиві викидів', async () => {
    const res = await request(app)
      .post('/api/eco/calculations/damage-277')
      .send({
        sourceName: '',
        volumetricFlowM3s: -5,
        durationHours: 10,
        population: 100000,
        settlementType: 'industrial',
        emissions: [],
      })
      .expect(422);

    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.fields)).toBe(true);
    expect(res.body.fields.length).toBeGreaterThan(0);
  });

  it('GET /api/eco/stations/KYIV-01/annual повертає річні показники та ІЗА', async () => {
    const res = await request(app).get('/api/eco/stations/KYIV-01/annual?year=2025').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body).toHaveProperty('stats');
    expect(res.body).toHaveProperty('iza');
  });
});