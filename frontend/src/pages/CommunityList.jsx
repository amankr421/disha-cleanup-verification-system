import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiPlus, FiSearch } from 'react-icons/fi';
import CommunityCard from '../components/Community/CommunityCard';
import Spinner from '../components/Shared/Spinner';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';

export function CommunityList() {
  const { user } = useAuth();
  const [communities, setCommunities] = useState([]);
  const [total, setTotal]     = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [type, setType]       = useState('');
  const [page, setPage]       = useState(1);

  const load = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page, limit: 12, ...(search && { search }), ...(type && { type }) });
      const res = await api.get(`/communities?${params}`);
      setCommunities(res.data.data || []);
      setTotal(res.data.total || 0);
    } catch {} finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [page, search, type]);

  const handleJoin = async (id) => {
    if (!user) return toast.error('Please log in to join communities');
    try {
      await api.post(`/communities/${id}/join`);
      toast.success('Joined community! 🎉');
      load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to join'); }
  };

  const userCommunityIds = user?.communities?.map(c => c._id || c) || [];

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title">Communities</h1>
          <p className="page-sub">Join or create communities to drive environmental action</p>
        </div>
        {user && <Link to="/communities/new" className="btn btn-primary"><FiPlus /> Create Community</Link>}
      </div>

      <div className="card" style={{ padding: '14px 18px', marginBottom: 24, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 200 }}>
          <FiSearch size={15} color="#94a3b8"/>
          <input className="input" placeholder="Search communities…" value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }} style={{ border: 'none', padding: '4px 0', fontSize: 14 }} />
        </div>
        <select className="input" value={type} onChange={e => { setType(e.target.value); setPage(1); }} style={{ width: 200 }}>
          <option value="">All Types</option>
          <option value="location_based">Location Based</option>
          <option value="region_independent">Region Independent</option>
          <option value="ngo_linked">NGO Linked</option>
        </select>
        <span style={{ fontSize: 13, color: '#94a3b8' }}>{total} communities</span>
      </div>

      <div className="card" style={{ padding: '18px 20px', marginBottom: 22, background: 'linear-gradient(120deg, #f0fdf4 0%, #ecfeff 100%)', border: '1px solid #d1fae5' }}>
        <div style={{ fontSize: 17, fontWeight: 800, color: '#14532d', marginBottom: 8 }}>Why join a community?</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 10, fontSize: 13, color: '#475569' }}>
          <div>✓ Local volunteers claim and resolve reports faster</div>
          <div>✓ Track real cleanups and impact score together</div>
          <div>✓ Collaborate on drives, alerts, and verification flow</div>
        </div>
      </div>

      {loading
        ? <Spinner />
        : communities.length === 0
          ? <div className="empty-state"><div className="icon">🏘️</div><h3>No communities found</h3></div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(420px,1fr))', gap: 22 }}>
              {communities.map(c => <CommunityCard key={c._id} community={c} onJoin={handleJoin} isMember={userCommunityIds.includes(c._id)} />)}
            </div>
      }

      {total > 12 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 32 }}>
          <button className="btn btn-secondary" disabled={page===1} onClick={() => setPage(p=>p-1)}>← Prev</button>
          <span style={{ alignSelf: 'center', fontSize: 13, color: '#64748b' }}>Page {page} of {Math.ceil(total/12)}</span>
          <button className="btn btn-secondary" disabled={page>=Math.ceil(total/12)} onClick={() => setPage(p=>p+1)}>Next →</button>
        </div>
      )}
    </div>
  );
}

export function CreateCommunity() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name:'', description:'', type:'region_independent', isPublic: true });
  const [regions, setRegions] = useState('');
  const [tags, setTags]       = useState('');
  const [loading, setLoading] = useState(false);

  const handle = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = { ...form, regions: regions.split(',').map(r=>r.trim()).filter(Boolean), tags: tags.split(',').map(t=>t.trim()).filter(Boolean) };
      const res = await api.post('/communities', payload);
      toast.success('Community created! 🎉');
      navigate(`/communities/${res.data.data._id}`);
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to create'); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ maxWidth: 600, margin: '0 auto', padding: '32px 20px' }}>
      <h1 className="page-title">Create Community</h1>
      <p className="page-sub">Build a group to coordinate environmental action</p>
      <div className="card" style={{ padding: '28px' }}>
        <form onSubmit={handle} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {[['Community Name','text','name','Clean Delhi Warriors'],['Description','textarea','description','Our mission is to…']].map(([label,type,key,ph]) => (
            <div key={key}>
              <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 5 }}>{label} *</label>
              {type==='textarea'
                ? <textarea className="input" required rows={3} placeholder={ph} value={form[key]} onChange={e => setForm(p=>({...p,[key]:e.target.value}))} style={{ resize:'vertical' }} />
                : <input className="input" required type={type} placeholder={ph} value={form[key]} onChange={e => setForm(p=>({...p,[key]:e.target.value}))} />
              }
            </div>
          ))}
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 5 }}>Type</label>
            <select className="input" value={form.type} onChange={e => setForm(p=>({...p,type:e.target.value}))}>
              <option value="region_independent">Region Independent</option>
              <option value="location_based">Location Based</option>
              <option value="ngo_linked">NGO Linked</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 5 }}>Regions (comma-separated)</label>
            <input className="input" placeholder="Delhi, Mumbai, Chandigarh" value={regions} onChange={e => setRegions(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 5 }}>Tags (comma-separated)</label>
            <input className="input" placeholder="cleanup, rivers, recycling" value={tags} onChange={e => setTags(e.target.value)} />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.isPublic} onChange={e => setForm(p=>({...p,isPublic:e.target.checked}))} />
            Public community (anyone can join)
          </label>
          <button type="submit" disabled={loading} className="btn btn-primary" style={{ padding: '12px', justifyContent: 'center', marginTop: 4 }}>
            {loading ? 'Creating…' : '🚀 Create Community'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default CommunityList;
