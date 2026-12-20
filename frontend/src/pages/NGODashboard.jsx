import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { FiDownload } from 'react-icons/fi';
import Spinner from '../components/Shared/Spinner';
import StatCard from '../components/Shared/StatCard';
import api from '../utils/api';

const PIE_COLORS = ['#16a34a','#3b82f6','#f59e0b','#ef4444','#8b5cf6'];

export default function NGODashboard() {
  const [data, setData]     = useState(null);
  const [regional, setReg]  = useState([]);
  const [ml, setML]         = useState({});
  const [reports, setRep]   = useState([]);
  const [loading, setLoad]  = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/ngo/dashboard'),
      api.get('/ngo/regional-stats'),
      api.get('/ngo/ml-stats'),
      api.get('/ngo/reports?limit=20'),
    ]).then(([d,r,m,rep]) => {
      setData(d.data.data);
      setReg(r.data.data || []);
      setML(m.data.data || {});
      setRep(rep.data.data || []);
    }).catch(()=>{}).finally(() => setLoad(false));
  }, []);

  const downloadCSV = () => {
    const headers = ['Title','Status','City','Reporter','Date','ML Score'];
    const rows = reports.map(r => [r.title, r.status, r.location?.city||'', r.reporter?.name||'', r.updatedAt?.split('T')[0]||'', r.mlVerification?.confidenceScore ?? '']);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type:'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='disha_verified_reports.csv'; a.click();
  };

  if (loading) return <Spinner />;

  const stats = data?.stats || {};

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 20px' }}>
      <h1 className="page-title">NGO / Authority Dashboard</h1>
      <p className="page-sub">Monitor verified environmental impact and community performance</p>

      {/* Stats */}
      <div className="grid-4" style={{ marginBottom: 28 }}>
        <StatCard icon="🗺️" label="Total Issues"      value={stats.totalIssues||0}      color="#3b82f6" />
        <StatCard icon="✅" label="Verified Cleanups"  value={stats.verifiedIssues||0}   color="#16a34a" />
        <StatCard icon="⏳" label="Pending Issues"     value={stats.pendingIssues||0}    color="#f59e0b" />
        <StatCard icon="🏘️" label="Active Communities" value={stats.totalCommunities||0} color="#8b5cf6" />
      </div>

      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:24, marginBottom:24 }}>
        {/* Regional Bar Chart */}
        <div className="card" style={{ padding:'20px' }}>
          <h3 style={{ fontSize:15, fontWeight:700, marginBottom:16 }}>📊 Issues by Region</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={regional.slice(0,8)} margin={{ top:0, right:10, bottom:20, left:0 }}>
              <XAxis dataKey="_id" tick={{ fontSize:11 }} angle={-30} textAnchor="end" />
              <YAxis tick={{ fontSize:11 }} />
              <Tooltip />
              <Bar dataKey="total"    fill="#3b82f6" name="Total"    radius={[4,4,0,0]} />
              <Bar dataKey="verified" fill="#16a34a" name="Verified" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* ML Stats */}
        <div className="card" style={{ padding:'20px' }}>
          <h3 style={{ fontSize:15, fontWeight:700, marginBottom:16 }}>🤖 ML Verification Stats</h3>
          <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
            {[
              ['Avg Confidence', ml.avgConfidence == null ? '—' : `${(ml.avgConfidence*100).toFixed(1)}%`, '#16a34a'],
              ['Total Verified', ml.totalVerified||0, '#3b82f6'],
              ['High Confidence (≥90%)', ml.highConfidence||0, '#22c55e'],
              ['Low Confidence (<75%)', ml.lowConfidence||0, '#f59e0b'],
              ['Manual Overrides', ml.manualOverrides||0, '#8b5cf6'],
            ].map(([label, val, color]) => (
              <div key={label} style={{ display:'flex', justifyContent:'space-between', padding:'8px 12px', background:'#f8fafc', borderRadius:8, fontSize:13 }}>
                <span style={{ color:'#64748b' }}>{label}</span>
                <span style={{ fontWeight:800, color }}>{val}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Top Communities */}
      {data?.topCommunities?.length > 0 && (
        <div className="card" style={{ padding:'20px', marginBottom:24 }}>
          <h3 style={{ fontSize:15, fontWeight:700, marginBottom:14 }}>🏆 Top Communities</h3>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))', gap:12 }}>
            {data.topCommunities.map((c,i) => (
              <div key={c._id} style={{ background:'#f0fdf4', borderRadius:10, padding:'14px 16px' }}>
                <div style={{ fontWeight:700, fontSize:14, marginBottom:4 }}>#{i+1} {c.entityId?.name}</div>
                <div style={{ fontSize:12, color:'#64748b' }}>{c.entityId?.stats?.cleanupsCompleted||0} cleanups</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Verified Reports Table */}
      <div className="card" style={{ padding:'20px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
          <h3 style={{ fontSize:15, fontWeight:700 }}>📋 Verified Reports</h3>
          <button onClick={downloadCSV} className="btn btn-secondary" style={{ padding:'8px 16px', fontSize:13 }}>
            <FiDownload size={13}/> Export CSV
          </button>
        </div>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
            <thead>
              <tr style={{ background:'#f8fafc', borderBottom:'2px solid #e2e8f0' }}>
                {['Title','City','Reporter','ML Score','Date'].map(h => (
                  <th key={h} style={{ padding:'10px 12px', textAlign:'left', fontWeight:700, color:'#64748b' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reports.map(r => (
                <tr key={r._id} style={{ borderBottom:'1px solid #f1f5f9' }}>
                  <td style={{ padding:'10px 12px', color:'#1e293b', fontWeight:600 }}>{r.title}</td>
                  <td style={{ padding:'10px 12px', color:'#64748b' }}>{r.location?.city||'—'}</td>
                  <td style={{ padding:'10px 12px', color:'#64748b' }}>{r.reporter?.name||'—'}</td>
                  <td style={{ padding:'10px 12px' }}>
                    <span style={{ color: r.mlVerification?.confidenceScore>=0.4 ? '#16a34a' : '#d97706', fontWeight:700 }}>
                      {r.mlVerification?.confidenceScore != null ? `${(r.mlVerification.confidenceScore*100).toFixed(1)}%` : '—'}
                    </span>
                  </td>
                  <td style={{ padding:'10px 12px', color:'#94a3b8' }}>{r.updatedAt?.split('T')[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {reports.length === 0 && <div className="empty-state" style={{ padding:32 }}><h3>No verified reports yet</h3></div>}
        </div>
      </div>
    </div>
  );
}
