import Decimal from 'decimal.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const norms277 = JSON.parse(fs.readFileSync(path.join(__dirname, '../norms/damage277.json'), 'utf8'));

export function getNorms277() {
  return norms277;
}

// Визначення територіального коефіцієнта Kt = Knas * Kf (Наказ № 277, додаток 1)
export function resolveKt(population, settlementType) {
  const nasItem =
    norms277.settlement_Knas.find((item) => population <= item.max_pop) ||
    norms277.settlement_Knas[norms277.settlement_Knas.length - 1];
  const fItem = norms277.settlement_Kf[settlementType] || norms277.settlement_Kf.residential;

  const Kt = new Decimal(nasItem.Knas).mul(fItem.Kf);
  return {
    Knas: nasItem.Knas,
    Kf: fItem.Kf,
    Kt: Number(Kt.toFixed(4)),
    nasLabel: nasItem.label,
    fLabel: fItem.label,
  };
}

// Розрахунок показника відносної небезпечності Ai (Наказ № 277, п. 5.3)
export function resolveAi(pollutantCode) {
  const item = norms277.pollutants_277[pollutantCode];
  if (!item || item.gdk_sd_mg_m3 === null || item.gdk_sd_mg_m3 <= 0) {
    return {
      Ai: 500,
      rule: 'Для речовин без встановленого ГДК/ОБРВ приймається Ai = 500 (п. 5.3)',
    };
  }
  const baseAi = new Decimal(1).div(item.gdk_sd_mg_m3);
  if (item.is_highly_toxic_or_carcinogen) {
    return {
      Ai: Number(baseAi.mul(10).toFixed(2)),
      rule: 'Для речовин 1 класу небезпеки / канцерогенів застосовується множник 10: Ai = 10 / ГДКсд (п. 5.3)',
    };
  }
  return {
    Ai: Number(baseAi.toFixed(2)),
    rule: 'Ai = 1 / ГДКсд (п. 5.3)',
  };
}

// Розрахунок Kзі за даними станції моніторингу (Частина А)
export function resolveKzi(pollutantCode, annualMeanUgm3) {
  const item = norms277.pollutants_277[pollutantCode];
  if (!item || !item.gdk_sd_mg_m3 || !Number.isFinite(annualMeanUgm3)) {
    return 1.0;
  }
  // Для CO annualMean у мг/м3, для інших у мкг/м3 -> переводимо в мг/м3
  const annualMeanMgm3 = pollutantCode === 'CO' ? annualMeanUgm3 : annualMeanUgm3 / 1000;
  const ratio = annualMeanMgm3 / item.gdk_sd_mg_m3;
  return ratio > 1 ? Number(ratio.toFixed(4)) : 1.0;
}

// Розрахунок збитків за однією речовиною (концентраційний метод, Наказ № 277)
export function calculateSinglePollutantDamage({
  pollutant,
  cMeasuredMgM3,
  cLimitMgM3,
  o2MeasuredPct,
  o2RefPct,
  volumetricFlowM3s,
  durationHours,
  population,
  settlementType,
  annualMeanStationUgm3 = null,
  minWageUah = norms277.min_wage_uah,
}) {
  // 1. Приведення фактичної концентрації до регламентованого вмісту O2 (якщо задано O2)
  // C_прив = C_вим * (21 - O2_регл) / (21 - O2_вим)
  let cNormalized = new Decimal(cMeasuredMgM3);
  let o2Factor = new Decimal(1);

  if (
    o2MeasuredPct !== null &&
    o2MeasuredPct !== undefined &&
    o2RefPct !== null &&
    o2RefPct !== undefined
  ) {
    if (o2MeasuredPct >= 21 || o2RefPct >= 21) {
      throw new Error('Вміст кисню O2 не може бути >= 21%');
    }
    o2Factor = new Decimal(21).minus(o2RefPct).div(new Decimal(21).minus(o2MeasuredPct));
    cNormalized = cNormalized.mul(o2Factor);
  }

  // 2. Перевищення концентрації (мг/м3)
  const deltaC = cNormalized.minus(cLimitMgM3);
  if (deltaC.lte(0)) {
    return {
      pollutant,
      cNormalizedMgM3: Number(cNormalized.toFixed(4)),
      deltaCMgM3: 0,
      massTonnes: '0.000000',
      damageUah: '0.00',
      exceeded: false,
    };
  }

  // 3. Маса наднормативного викиду mi (т):
  // mi = deltaC (мг/м3) * qv (м3/с) * T (год) * 3600 (с/год) * 10^-9 (т/мг) = deltaC * qv * T * 3.6e-6
  const massTonnes = deltaC
    .mul(volumetricFlowM3s)
    .mul(durationHours)
    .mul(new Decimal('3.6e-6'));

  // 4. Коефіцієнти Ai, Kt, Kzi
  const { Ai, rule: aiRule } = resolveAi(pollutant);
  const { Knas, Kf, Kt } = resolveKt(population, settlementType);
  const Kzi = resolveKzi(pollutant, annualMeanStationUgm3);

  // 5. Формула (16): З = mi * 1.1 * П * Ai * Kt * Kzi
  const baseWage = new Decimal(minWageUah).mul(norms277.wage_multiplier);
  const damage = massTonnes.mul(baseWage).mul(Ai).mul(Kt).mul(Kzi);

  return {
    pollutant,
    pollutantName: norms277.pollutants_277[pollutant]?.name || pollutant,
    cMeasuredMgM3,
    cNormalizedMgM3: Number(cNormalized.toFixed(4)),
    cLimitMgM3,
    deltaCMgM3: Number(deltaC.toFixed(4)),
    o2Factor: Number(o2Factor.toFixed(4)),
    massTonnes: massTonnes.toFixed(6, Decimal.ROUND_HALF_UP),    Ai,
    aiRule,
    Knas,
    Kf,
    Kt,
    Kzi,
    damageUah: damage.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString(),
    exceeded: true,
  };
}

// Пакетний розрахунок за списком викидів джерела + формування паспорта розрахунку
export function calculateTotalDamage277(input) {
  const {
    sourceName,
    volumetricFlowM3s,
    o2MeasuredPct,
    o2RefPct,
    durationHours,
    population,
    settlementType,
    emissions,
    stationAnnualMeans = {},
  } = input;

  let totalDamage = new Decimal(0);
  let totalMass = new Decimal(0);

  const items = emissions.map((em) => {
    const res = calculateSinglePollutantDamage({
      pollutant: em.pollutant,
      cMeasuredMgM3: em.cMeasuredMgM3,
      cLimitMgM3: em.cLimitMgM3,
      o2MeasuredPct,
      o2RefPct,
      volumetricFlowM3s,
      durationHours,
      population,
      settlementType,
      annualMeanStationUgm3: stationAnnualMeans[em.pollutant] ?? null,
    });

    totalDamage = totalDamage.plus(res.damageUah);
    totalMass = totalMass.plus(res.massTonnes);
    return res;
  });

  return {
    success: true,
    data: {
      sourceName,
      totalMassTonnes: totalMass.toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toString(),
      totalDamageUah: totalDamage.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toString(),
      items,
    },
    passport: {
      method: 'Наказ Мінекоенерго від 28.04.2020 № 277, концентраційний метод, формула (16)',
      inputs: {
        sourceName,
        volumetricFlowM3s,
        o2MeasuredPct,
        o2RefPct,
        durationHours,
        population,
        settlementType,
      },
      constants: {
        min_wage_uah: norms277.min_wage_uah,
        wage_multiplier: norms277.wage_multiplier,
        base_1_1_P: Number(new Decimal(norms277.min_wage_uah).mul(1.1).toFixed(2)),
      },
      norms_version: norms277.version,
      norms_source: norms277.source,
    },
  };
}