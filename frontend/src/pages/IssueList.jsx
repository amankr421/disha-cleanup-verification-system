import React, { useEffect, useState, useCallback } from 'react';
import { FiSearch } from 'react-icons/fi';
import IssueCard from '../components/Issues/IssueCard';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';

const STATUSES   = ['', 'pending', 'in_progress', 'under_review', 'verified', 'rejected'];
const CATEGORIES = ['', 'garbage', 'water_pollution', 'air_pollution', 'deforestation', 'illegal_dumping', 'other'];

export default function IssueList() {
  const { user } = useAuth();
  const [issues, setIssues]   = useState([]);
  const [total, setTotal]     = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage]       = useState(1);
  const [scope, setScope]     = useState('all');
  const [filters, setFilters] = useState({ status: '', category: '', city: '', search: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) });
      const endpoint = scope === 'mine' ? '/issues/my' : '/issues';
      const res = await api.get(`${endpoint}?${params}`);
      setIssues(res.data.data);
      setTotal(res.data.total);
    } catch {} finally { setLoading(false); }
  }, [page, filters, scope]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!user && scope === 'mine') {
      setScope('all');
    }
  }, [user, scope]);

  const setFilter = (key, val) => { setFilters(p => ({ ...p, [key]: val })); setPage(1); };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 20px' }}>
      <h1 className="page-title">Environmental Issues</h1>
      <p className="page-sub">Browse public reports or track your own submissions</p>

      {user && (
        <div className="card" style={{ padding: 8, display: 'flex', gap: 8, marginBottom: 14, width: 'fit-content' }}>
          <button className={scope === 'all' ? 'btn btn-primary' : 'btn btn-secondary'} style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => { setScope('all'); setPage(1); }}>
            All Reports
          </button>
          <button className={scope === 'mine' ? 'btn btn-primary' : 'btn btn-secondary'} style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => { setScope('mine'); setPage(1); }}>
            My Reports
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="card" style={{ padding: '16px 20px', marginBottom: 24, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
          <FiSearch size={16} color="#94a3b8" />
          <input className="input" placeholder="Search title, city, region..." value={filters.search}
            onChange={e => setFilter('search', e.target.value)} style={{ border: 'none', padding: '4px 0', fontSize: 14 }} />
        </div>
        <input
          className="input"
          placeholder="City"
          value={filters.city}
          onChange={e => setFilter('city', e.target.value)}
          style={{ width: 160 }}
        />
        <select className="input" value={filters.status} onChange={e => setFilter('status', e.target.value)} style={{ width: 160 }}>
          {STATUSES.map(s => <option key={s} value={s}>{s ? s.replace('_',' ') : 'All Statuses'}</option>)}
        </select>
        <select className="input" value={filters.category} onChange={e => setFilter('category', e.target.value)} style={{ width: 180 }}>
          {CATEGORIES.map(c => <option key={c} value={c}>{c ? c.replace('_',' ') : 'All Categories'}</option>)}
        </select>
        <span style={{ fontSize: 13, color: '#94a3b8', whiteSpace: 'nowrap' }}>{total} issues found</span>
      </div>

      {/* Grid */}
      {loading
        ? <Spinner />
        : issues.length === 0
          ? <div className="empty-state"><div className="icon">🌍</div><h3>No issues found</h3><p>Try changing your filters</p></div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 20 }}>
              {issues.map(issue => <IssueCard key={issue._id} issue={issue} />)}
            </div>
      }

      {/* Pagination */}
      {total > 12 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 32 }}>
          <button className="btn btn-secondary" disabled={page === 1} onClick={() => setPage(p => p-1)}>← Prev</button>
          <span style={{ alignSelf: 'center', fontSize: 13, color: '#64748b' }}>Page {page} of {Math.ceil(total/12)}</span>
          <button className="btn btn-secondary" disabled={page >= Math.ceil(total/12)} onClick={() => setPage(p => p+1)}>Next →</button>
        </div>
      )}
    </div>
  );
}
