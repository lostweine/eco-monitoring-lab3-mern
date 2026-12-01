import React, { useState, useEffect } from 'react';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/eco';

export default function Damage277Form({ station, annualStats }) {
  const [sourceName, setSourceName] = useState('ТЕЦ-5 (м. Київ), димова труба №1');
  const [volumetricFlowM3s, setVolumetricFlowM3s] = useState(12.5);
  const [o2MeasuredPct, setO2MeasuredPct] = useState(11);
  const [o2RefPct, setO2RefPct] = useState(6);
  const [durationHours, setDurationHours] = useState(48);
  const [population, setPopulation] = useState(2952301);
  const [settlementType, setSettlementType] = useState('industrial');

  const [emissions, setEmissions] = useState([
    { pollutant: 'NO2', cMeasuredMgM3: 240, cLimitMgM3: 150 },
    { pollutant: 'SO2', cMeasuredMgM3: 320, cLimitMgM3: 250 },
  ]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState([]);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (station) {
      setPopulation(station.population);
      setSettlementType(station.settlement_type);
    }
  }, [station]);

  const handleEmissionChange = (index, field, value) => {
    setEmissions((prev) =>
      prev.map((row, idx) =>
        idx === index ? { ...row, [field]: field === 'pollutant' ? value : Number(value) } : row
      )
    );
  };

  const addEmissionRow = () => {
    setEmissions((prev) => [...prev, { pollutant: 'CO', cMeasuredMgM3: 450, cLimitMgM3: 300 }]);
  };

  const removeEmissionRow = (index) => {
    setEmissions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setFieldErrors([]);
    setResult(null);

    try {
      const response = await axios.post(`${API_URL}/calculations/damage-277`, {
        station_id: station?.station_id || 'KYIV-01',
        sourceName,
        volumetricFlowM3s: Number(volumetricFlowM3s),
        o2MeasuredPct: o2MeasuredPct === '' ? null : Number(o2MeasuredPct),
        o2RefPct: o2RefPct === '' ? null : Number(o2RefPct),
        durationHours: Number(durationHours),
        population: Number(population),
        settlementType,
        emissions,
      });
      setResult(response.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Помилка виконання розрахунку');
      setFieldErrors(err.response?.data?.fields || []);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card variant-card">
      <h2>Варіант 3: Розрахунок збитків від наднормативних викидів (Наказ № 277)</h2>
      <p className="muted-text">
        Параметри населення ({population.toLocaleString('uk-UA')}) та типу населеного пункту ({settlementType}), 
        а також річні середні концентрації для розрахунку Kзі підтягуються зі станції {station?.station_id || 'KYIV-01'}.
      </p>

      <form onSubmit={handleSubmit} className="eco-form">
        <div className="form-grid">
          <div className="form-group">
            <label>Стаціонарне джерело викидів *</label>
            <input
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Обʼємна витрата газів qᵥ (м³/с) *</label>
            <input
              type="number"
              step="0.1"
              value={volumetricFlowM3s}
              onChange={(e) => setVolumetricFlowM3s(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Тривалість порушення T (год) *</label>
            <input
              type="number"
              step="1"
              value={durationHours}
              onChange={(e) => setDurationHours(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Фактичний вміст O₂ (%)</label>
            <input
              type="number"
              step="0.1"
              value={o2MeasuredPct}
              onChange={(e) => setO2MeasuredPct(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Регламентований вміст O₂ (%)</label>
            <input
              type="number"
              step="0.1"
              value={o2RefPct}
              onChange={(e) => setO2RefPct(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Чисельність населення (зі станції)</label>
            <input
              type="number"
              value={population}
              onChange={(e) => setPopulation(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Тип населеного пункту</label>
            <select value={settlementType} onChange={(e) => setSettlementType(e.target.value)}>
              <option value="industrial">Промисловий центр (Kф = 1.25)</option>
              <option value="residential">Звичайна забудова (Kф = 1.0)</option>
              <option value="resort">Курортна зона (Kф = 1.65)</option>
            </select>
          </div>
        </div>

        <h4>Забруднюючі речовини у викидах джерела</h4>
        {emissions.map((em, idx) => (
          <div key={idx} className="emission-row">
            <select
              value={em.pollutant}
              onChange={(e) => handleEmissionChange(idx, 'pollutant', e.target.value)}
            >
              <option value="NO2">NO₂ (Діоксид азоту)</option>
              <option value="SO2">SO₂ (Діоксид сірки)</option>
              <option value="CO">CO (Оксид вуглецю)</option>
              <option value="PM10">PM10 (Тверді частки)</option>
              <option value="BENZOPYRENE">Бенз(а)пірен (канцероген, ×10)</option>
              <option value="UNKNOWN_SUBSTANCE">Речовина без ГДК (Ai = 500)</option>
            </select>
            <input
              type="number"
              step="0.1"
              placeholder="C вим (мг/м³)"
              value={em.cMeasuredMgM3}
              onChange={(e) => handleEmissionChange(idx, 'cMeasuredMgM3', e.target.value)}
            />
            <input
              type="number"
              step="0.1"
              placeholder="C норм ГДВ (мг/м³)"
              value={em.cLimitMgM3}
              onChange={(e) => handleEmissionChange(idx, 'cLimitMgM3', e.target.value)}
            />
            <span className="hint-span">
              Річна сер. станції: {annualStats?.[em.pollutant]?.mean ?? '—'}
            </span>
            {emissions.length > 1 && (
              <button type="button" className="btn btn-delete" onClick={() => removeEmissionRow(idx)}>
                ✕
              </button>
            )}
          </div>
        ))}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={addEmissionRow}>
            + Додати речовину
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Обчислення...' : 'Розрахувати збитки'}
          </button>
        </div>
      </form>

      {error && (
        <div className="error-banner">
          <strong>{error}</strong>
          {fieldErrors.length > 0 && (
            <ul>
              {fieldErrors.map((f, i) => (
                <li key={i}>{f.field}: {f.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {result && (
        <div className="result-box">
          <h3>Результат розрахунку збитків (Success)</h3>
          <p className="total-damage">
            Загальна маса наднормативних викидів: <strong>{result.data.totalMassTonnes} т</strong> | 
            Загальний розмір збитків: <strong>{Number(result.data.totalDamageUah).toLocaleString('uk-UA')} грн</strong>
          </p>

          <div className="table-wrapper">
            <table className="eco-table">
              <thead>
                <tr>
                  <th>Речовина</th>
                  <th>C прив (мг/м³)</th>
                  <th>ΔC (мг/м³)</th>
                  <th>Маса mᵢ (т)</th>
                  <th>Aᵢ</th>
                  <th>Kт</th>
                  <th>Kзі</th>
                  <th>Збитки (грн)</th>
                </tr>
              </thead>
              <tbody>
                {result.data.items.map((item, i) => (
                  <tr key={i}>
                    <td>{item.pollutantName}</td>
                    <td>{item.cNormalizedMgM3}</td>
                    <td>{item.deltaCMgM3}</td>
                    <td>{item.massTonnes}</td>
                    <td>{item.Ai}</td>
                    <td>{item.Kt}</td>
                    <td>{item.Kzi}</td>
                    <td><strong>{Number(item.damageUah).toLocaleString('uk-UA')}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="passport-box">
            <h4>Паспорт розрахунку (для верифікації)</h4>
            <pre>{JSON.stringify(result.passport, null, 2)}</pre>
          </div>
        </div>
      )}
    </div>
  );
}