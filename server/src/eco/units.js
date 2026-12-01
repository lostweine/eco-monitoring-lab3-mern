const MOLAR_MASS = {
  NO2: 46.0055,
  SO2: 64.066,
  O3: 48.0,
  CO: 28.01,
};

// Перерахунок ppb -> мкг/м3 (за 25°C та 1 атм, Vm = 24.45 л/моль)
export function ppbToUgm3(ppb, pollutant) {
  const M = MOLAR_MASS[pollutant];
  if (!M) throw new Error(`Невідома молярна маса для ${pollutant}`);
  return (ppb * M) / 24.45;
}

// Перерахунок мкг/м3 -> мг/м3 (для CO)
export function ugm3ToMgm3(ugm3) {
  return ugm3 / 1000;
}

// Перевірка якості вимірювання за фізичними межами
export function classifyQuality(value, physicalMax) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'invalid';
  }
  if (value < 0 || value > physicalMax) {
    return 'invalid';
  }
  return 'valid';
}