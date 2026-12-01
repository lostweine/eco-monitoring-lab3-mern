import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/eco';

export default function StationDashboard({ stationId, onAnnualLoaded }) {
  const [station, setStation] = useState(null);
  const [annualData, setAnnualData] = useState(null);
  const [aqiData, setAqiData] = useState(null);
  const [selectedPollutant, setSelectedPollutant] = useState('PM2.5');
  const [dailySeries, setDailySeries] = useState({ data: [], gdk_sd: null, unit: 'ug/m3' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function loadStationOverview() {
      try {
        setLoading(true);
        setError(null);
        const [stRes, annRes, aqiRes] = await Promise.all([
          axios.get(`${API_URL}/stations/${stationId}`),
          axios.get(`${API_URL}/stations/${stationId}/annual?year=2025`),
          axios.get(`${API_URL}/stations/${stationId}/aqi`),
        ]);
        setStation(stRes.data.data);
        setAnnualData(annRes.data);
        setAqiData(aqiRes.data);

        if (onAnnualLoaded) {
          onAnnualLoaded(stRes.data.data, annRes.data.stats);
        }
      } catch (err) {
        setError(err.response?.data?.error || 'Не вдалося завантажити дані станції');
      } finally {
        setLoading(false);
      }
    }
    loadStationOverview();
  }, [stationId, onAnnualLoaded]);

  useEffect(() => {
    async function loadDailyChart() {
      try {
        const res = await axios.get(
          `${API_URL}/stations/${stationId}/daily?pollutant=${encodeURIComponent(selectedPollutant)}`
        );
        setDailySeries(res.data);
      } catch (err) {
        console.error(err);
      }
    }
    loadDailyChart();
  }, [stationId, selectedPollutant]);

  if (loading) return <div className="card">Завантаження річної статистики станції...</div>;
  if (error) return <div className="error-banner">{error}</div>;

  const statsEntries = Object.entries(annualData?.stats || {});

  return (
    <div className="dashboard-block">
      <div className="station-top-grid">
        <div className="card">
          <h3>Паспорт станції моніторингу</h3>
          <p><strong>Код / Назва:</strong> {station.station_id} — {station.station_name}</p>
          <p><strong>Місто:</strong> {station.city} (населення: {station.population.toLocaleString('uk-UA')} осіб)</p>
          <p><strong>Тип зони:</strong> {station.settlement_type}</p>
          <p>
            <strong>Річний ІЗА:</strong> {annualData.iza.iza} — <em>{annualData.iza.level}</em>
          </p>
          <p className="muted-text">
            Відкинуто invalid-вимірювань при очищенні: {annualData.diagnostics.invalidMeasurementsRejected} | 
            Зафіксовано перевищень (alerts): {annualData.diagnostics.totalAlertsRecorded}
          </p>
        </div>

        {aqiData && (
          <div className="card aqi-card">
            <h3>Індекс якості повітря (Наказ Міндовкілля № 590)</h3>
            <div
              className="aqi-badge"
              style={{ backgroundColor: aqiData.aqi.color, color: '#111' }}
            >
              Рівень {aqiData.aqi.level}: {aqiData.aqi.category}
            </div>
            <p className="muted-text">
              Час вимірювання: {new Date(aqiData.measurement_time).toLocaleString('uk-UA')}
            </p>
            <div className="subindices-list">
              {Object.entries(aqiData.aqi.subIndices).map(([pol, info]) =>
                info ? (
                  <span key={pol} className="sub-pill" style={{ borderColor: info.color }}>
                    {pol}: {info.value} ({info.category})
                  </span>
                ) : null
              )}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h3>Річні агреговані показники (2025 рік)</h3>
        <div className="table-wrapper">
          <table className="eco-table">
            <thead>
              <tr>
                <th>Речовина</th>
                <th>Од. вим.</th>
                <th>Середнє</th>
                <th>Медіана</th>
                <th>Min / Max</th>
                <th>P90.4 / P98</th>
                <th>ГДК с.д.</th>
                <th>Діб &gt; ГДК</th>
                <th>Повнота</th>
              </tr>
            </thead>
            <tbody>
              {statsEntries.map(([pol, st]) => (
                <tr key={pol}>
                  <td><strong>{pol}</strong></td>
                  <td>{st.unit === 'mg/m3' ? 'мг/м³' : 'мкг/м³'}</td>
                  <td>{st.mean ?? '—'}</td>
                  <td>{st.median ?? '—'}</td>
                  <td>{st.min ?? '—'} / {st.max ?? '—'}</td>
                  <td>{st.p90_4 ?? '—'} / {st.p98 ?? '—'}</td>
                  <td>{st.gdk_sd ?? '—'}</td>
                  <td>{st.exceedanceDays}</td>
                  <td>{st.completenessPct}% {st.complete ? '✅' : '⚠️'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="chart-header">
          <h3>Динаміка добових середніх концентрацій (2025 рік)</h3>
          <select
            value={selectedPollutant}
            onChange={(e) => setSelectedPollutant(e.target.value)}
          >
            {statsEntries.map(([pol]) => (
              <option key={pol} value={pol}>{pol}</option>
            ))}
          </select>
        </div>

        <div style={{ width: '100%', height: 320 }}>
          <ResponsiveContainer>
            <LineChart data={dailySeries.data} margin={{ top: 15, right: 25, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="day" tick={{ fontSize: 11 }} minTickGap={25} />
              <YAxis />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="mean"
                name={`Добове середнє (${selectedPollutant})`}
                stroke="#1b5e20"
                dot={false}
                strokeWidth={2}
              />
              {dailySeries.gdk_sd && (
                <ReferenceLine
                  y={dailySeries.gdk_sd}
                  stroke="#d32f2f"
                  strokeDasharray="6 4"
                  label={{
                    value: `ГДК с.д. = ${dailySeries.gdk_sd}`,
                    fill: '#d32f2f',
                    position: 'insideTopRight',
                  }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}