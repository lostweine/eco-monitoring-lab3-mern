export function dailyMean(hourlyValues, { minHours = 18 } = {}) {
  const valid = hourlyValues.filter((v) => Number.isFinite(v));
  if (valid.length < minHours) {
    return { value: null, n: valid.length, complete: false };
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return { value: sum / valid.length, n: valid.length, complete: true };
}

// Максимальне ковзне 8-годинне середнє за добу (для O3 та CO)
export function maxRolling8h(hourly24, { minValidInWindow = 6 } = {}) {
  if (!Array.isArray(hourly24) || hourly24.length < 8) {
    return { value: null, complete: false };
  }
  let maxAvg = null;
  let validWindows = 0;

  for (let i = 0; i <= hourly24.length - 8; i++) {
    const windowSlice = hourly24.slice(i, i + 8).filter((v) => Number.isFinite(v));
    if (windowSlice.length >= minValidInWindow) {
      validWindows++;
      const avg = windowSlice.reduce((a, b) => a + b, 0) / windowSlice.length;
      if (maxAvg === null || avg > maxAvg) {
        maxAvg = avg;
      }
    }
  }
  // Для валідної доби потрібно щонайменше 18 з 24 валідних 8-годинних вікон
  const complete = validWindows >= 13;
  return { value: complete ? maxAvg : null, validWindows, complete };
}

export function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return null;
  const idx = (p / 100) * (sortedValues.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sortedValues[lower];
  return sortedValues[lower] + (sortedValues[upper] - sortedValues[lower]) * (idx - lower);
}

export function annualStats(dailyRecords, { totalDaysInYear = 365, minCompleteness = 0.9, gdkSd = null } = {}) {
  const validDays = dailyRecords
    .filter((d) => d.complete && Number.isFinite(d.mean))
    .map((d) => d.mean)
    .sort((a, b) => a - b);

  const completenessRatio = validDays.length / totalDaysInYear;
  const isComplete = completenessRatio >= minCompleteness;

  if (validDays.length === 0) {
    return {
      mean: null,
      median: null,
      min: null,
      max: null,
      p90_4: null,
      p98: null,
      exceedanceDays: 0,
      validDays: 0,
      completenessPct: 0,
      complete: false,
    };
  }

  const sum = validDays.reduce((a, b) => a + b, 0);
  const mean = sum / validDays.length;
  const median = percentile(validDays, 50);
  const p90_4 = percentile(validDays, 90.4);
  const p98 = percentile(validDays, 98);
  const exceedanceDays = gdkSd ? validDays.filter((v) => v > gdkSd).length : 0;

  return {
    mean: Number(mean.toFixed(3)),
    median: Number(median.toFixed(3)),
    min: Number(validDays[0].toFixed(3)),
    max: Number(validDays[validDays.length - 1].toFixed(3)),
    p90_4: Number(p90_4.toFixed(3)),
    p98: Number(p98.toFixed(3)),
    exceedanceDays,
    validDays: validDays.length,
    completenessPct: Number((completenessRatio * 100).toFixed(1)),
    complete: isComplete,
  };
}