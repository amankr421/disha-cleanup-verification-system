import Brand from '../components/Shared/Brand';
import React from 'react';
import { Link } from 'react-router-dom';
export default function NotFound() {
  return (
    <div style={{ minHeight:'60vh', display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column', gap:16, textAlign:'center', padding:20 }}>
      <div style={{ display: 'inline-block' }}><Brand size={72} markOnly /></div>
      <h1 style={{ fontSize:32, fontWeight:900, color:'#1e293b' }}>404 — Page Not Found</h1>
      <p style={{ color:'#64748b', fontSize:16 }}>Looks like this page got lost in the forest.</p>
      <Link to="/" className="btn btn-primary" style={{ padding:'12px 28px', fontSize:15 }}>Back to Home</Link>
    </div>
  );
}
