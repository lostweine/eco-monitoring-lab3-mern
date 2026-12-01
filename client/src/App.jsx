import React, { useState, useCallback } from 'react';
import StationDashboard from './components/StationDashboard';
import Damage277Form from './components/Damage277Form';
import './App.css';

export default function App() {
  const [station, setStation] = useState(null);
  const [annualStats, setAnnualStats] = useState(null);

  const handleAnnualLoaded = useCallback((st, stats) => {
    setStation(st);
    setAnnualStats(stats);
  }, []);

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>Система екологічного моніторингу та оцінки впливу на довкілля</h1>
        <p>Лабораторна робота №3 • Станція KYIV-01 • Варіант 3 (Наказ Мінекоенерго № 277)</p>
      </header>

      <StationDashboard stationId="KYIV-01" onAnnualLoaded={handleAnnualLoaded} />
      <Damage277Form station={station} annualStats={annualStats} />
    </div>
  );
}