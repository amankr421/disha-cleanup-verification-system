// Spinner.js
import React from 'react';
export default function Spinner({ fullPage }) {
  if (fullPage) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f0fdf4' }}>
      <div className="spinner" />
    </div>
  );
  return <div className="spinner" />;
}
