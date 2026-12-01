import { describe, it, expect } from 'vitest';
import {
  calculateSinglePollutantDamage,
  calculateTotalDamage277,
  resolveAi,
} from '../src/eco/variant3/damage277.js';

describe('Модуль розрахунку збитків за Наказом Мінекоенерго № 277 (Варіант 3)', () => {
  it('має точно збігатися з ручним розрахунком для діоксиду азоту (NO2)', () => {
    const result = calculateSinglePollutantDamage({
      pollutant: 'NO2',
      cMeasuredMgM3: 240,
      cLimitMgM3: 150,
      o2MeasuredPct: 11,
      o2RefPct: 6,
      volumetricFlowM3s: 12.5,
      durationHours: 48,
      population: 2952301,
      settlementType: 'industrial',
      annualMeanStationUgm3: 44.0,
    });

    // Ручний розрахунок:
    // 1. C_прив = 240 * (21 - 6) / (21 - 11) = 360.0 мг/м3
    // 2. deltaC = 360.0 - 150.0 = 210.0 мг/м3
    // 3. m_i = 210.0 * 12.5 * 48 * 3.6e-6 = 0.453600 т
    // 4. З = 0.4536 * 9511.70 * 25 * 2.25 * 1.1 = 266960.1285 -> 266960.13 грн
    expect(result.cNormalizedMgM3).toBe(360);
    expect(result.deltaCMgM3).toBe(210);
    expect(result.massTonnes).toBe('0.453600');
    expect(result.Ai).toBe(25);
    expect(result.Kt).toBe(2.25);
    expect(result.Kzi).toBe(1.1);
    expect(result.damageUah).toBe('266960.13');
  });

  it('повертає 0.00 грн, якщо приведена концентрація не перевищує норматив ГДВ', () => {
    const result = calculateSinglePollutantDamage({
      pollutant: 'SO2',
      cMeasuredMgM3: 100,
      cLimitMgM3: 150,
      o2MeasuredPct: 6,
      o2RefPct: 6,
      volumetricFlowM3s: 10,
      durationHours: 24,
      population: 500000,
      settlementType: 'residential',
    });

    expect(result.exceeded).toBe(false);
    expect(result.massTonnes).toBe('0.000000');
    expect(result.damageUah).toBe('0.00');
  });

  it('застосовує Ai = 500 для речовин без ГДК та множник 10 для канцерогенів (п. 5.3)', () => {
    const unknown = resolveAi('UNKNOWN_SUBSTANCE');
    expect(unknown.Ai).toBe(500);

    const carcinogen = resolveAi('BENZOPYRENE');
    expect(carcinogen.Ai).toBe(10000000);
  });

  it('коректно підсумовує збитки для кількох речовин і формує паспорт розрахунку', () => {
    const batch = calculateTotalDamage277({
      sourceName: 'ТЕЦ-5, димова труба №1',
      volumetricFlowM3s: 12.5,
      o2MeasuredPct: 11,
      o2RefPct: 6,
      durationHours: 48,
      population: 2952301,
      settlementType: 'industrial',
      stationAnnualMeans: { NO2: 44.0, SO2: 20.0 },
      emissions: [
        { pollutant: 'NO2', cMeasuredMgM3: 240, cLimitMgM3: 150 },
        { pollutant: 'SO2', cMeasuredMgM3: 300, cLimitMgM3: 250 },
      ],
    });

    expect(batch.success).toBe(true);
    expect(batch.passport.method).toContain('277');
    expect(Number(batch.data.totalDamageUah)).toBeGreaterThan(266960.13);
  });
});