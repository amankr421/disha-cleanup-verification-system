import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { FiUsers, FiCheckCircle, FiMapPin } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import IssueCard from '../components/Issues/IssueCard';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';

export default function CommunityDetail() {
  const { id } = useParams();
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const [community, setCommunity] = useState(null);
  const [issues, setIssues]       = useState([]);
  const [loading, setLoading]     = useState(true);

  const load = async () => {
    try {
      const [commRes, issRes] = await Promise.all([
        api.get(`/communities/${id}`),
        api.get(`/issues?limit=6`),
      ]);
      setCommunity(commRes.data.data);
      setIssues(issRes.data.data || []);
    } catch { navigate('/communities'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [id]);

  const handleJoin = async () => {
    if (!user) return toast.error('Please log in first');
    try {
      await api.post(`/communities/${id}/join`);
      updateUser((await api.get('/auth/me')).data.user);
      toast.success('Joined!'); load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  const handleLeave = async () => {
    try {
      await api.post(`/communities/${id}/leave`);
      updateUser((await api.get('/auth/me')).data.user);
      toast.success('Left community'); load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
  };

  if (loading) return <Spinner />;
  if (!community) return null;

  const isMember = user && community.members?.some(m => (m.user?._id||m.user) === user._id);
  const isAdmin  = user && (community.admin?._id === user._id || user._id === community.admin);

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 20px' }}>
      {/* Header */}
      <div className="card" style={{ padding: '28px', marginBottom: 24, display: 'flex', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
        <div style={{ width: 64, height: 64, borderRadius: 16, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 26, color: '#16a34a', flexShrink: 0 }}>
          {community.avatar ? <img src={community.avatar} alt="" style={{ width:'100%', height:'100%', borderRadius:16, objectFit:'cover' }}/> : community.name?.[0]}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <h1 style={{ fontSize: 24, fontWeight: 900, color: '#1e293b' }}>{community.name}</h1>
            {community.isVerified && <FiCheckCircle size={18} color="#16a34a"/>}
          </div>
          <p style={{ color: '#64748b', fontSize: 14, marginBottom: 12, lineHeight: 1.6 }}>{community.description}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
            <span style={{ display:'flex', alignItems:'center', gap:4, color:'#64748b' }}><FiUsers size={12}/>{community.stats?.totalMembers||0} members</span>
            <span style={{ display:'flex', alignItems:'center', gap:4, color:'#64748b' }}>✓ {community.stats?.cleanupsCompleted||0} cleanups</span>
            {community.regions?.map(r => <span key={r} style={{ background:'#f1f5f9', color:'#475569', borderRadius:999, padding:'2px 8px', fontWeight:600 }}>{r}</span>)}
          </div>
        </div>
        <div style={{ display:'flex', gap:8 }}>
          {user && !isMember && !isAdmin && <button onClick={handleJoin} className="btn btn-primary">Join Community</button>}
          {user && isMember && !isAdmin && <button onClick={handleLeave} className="btn btn-secondary">Leave</button>}
          {isAdmin && <span style={{ padding:'8px 16px', borderRadius:10, background:'#f0fdf4', color:'#16a34a', fontWeight:700, fontSize:13 }}>✓ Your Community</span>}
        </div>
      </div>

      <div className="disha-stack" style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 24 }}>
        {/* Issues */}
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Related Issues</h2>
          {issues.length === 0
            ? <div className="empty-state"><div className="icon">🗺️</div><h3>No issues yet</h3></div>
            : <div style={{ display: 'grid', gap: 16 }}>{issues.map(i => <IssueCard key={i._id} issue={i}/>)}</div>
          }
        </div>

        {/* Members sidebar */}
        <div>
          <div className="card" style={{ padding: '20px', marginBottom: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>👥 Members</h3>
            {community.members?.slice(0,8).map(m => (
              <div key={m._id||m.user?._id} style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 0', borderBottom:'1px solid #f1f5f9' }}>
                <div style={{ width:32, height:32, borderRadius:'50%', background:'#dcfce7', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, color:'#16a34a', fontSize:12 }}>
                  {m.user?.avatar ? <img src={m.user.avatar} alt="" style={{width:'100%',height:'100%',borderRadius:'50%',objectFit:'cover'}}/> : m.user?.name?.[0]}
                </div>
                <div>
                  <div style={{ fontSize:13, fontWeight:600 }}>{m.user?.name}</div>
                  <div style={{ fontSize:11, color:'#94a3b8', textTransform:'capitalize' }}>{m.role}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>📊 Stats</h3>
            {[['Issues Handled', community.stats?.issuesHandled||0], ['Cleanups Done', community.stats?.cleanupsCompleted||0], ['Total Points', community.stats?.totalPoints||0], ['Global Rank', community.stats?.rank ? `#${community.stats.rank}` : 'N/A']].map(([k,v]) => (
              <div key={k} style={{ display:'flex', justifyContent:'space-between', padding:'6px 0', borderBottom:'1px solid #f1f5f9', fontSize:13 }}>
                <span style={{ color:'#64748b' }}>{k}</span>
                <span style={{ fontWeight:700 }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
