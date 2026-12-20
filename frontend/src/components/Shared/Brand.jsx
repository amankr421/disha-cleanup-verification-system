import React from 'react';

export default function Brand({ dark = false, size = 42, markOnly = false }) {
  const mark = <img src={dark ? '/disha-dark.svg' : '/disha.svg'} alt={markOnly ? 'DISHA' : ''}
    width={size} height={size} style={{ display: 'block', flex: 'none' }} />;
  if (markOnly) return mark;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, textAlign: 'left', lineHeight: 1 }}>
      {mark}
      <span>
        <span style={{ display: 'block', color: dark ? '#fff' : '#103d32', fontSize: 21, fontWeight: 800, letterSpacing: '.045em' }}>DISHA</span>
        <span style={{ display: 'block', color: dark ? '#c5e9cc' : '#167248', fontSize: 11, fontWeight: 600, marginTop: 4 }}>Cleanups that count</span>
      </span>
    </span>
  );
}
