import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiAward, FiChevronRight, FiInfo, FiTrendingUp, FiUsers } from 'react-icons/fi';
import { io } from 'socket.io-client';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';

const MEDAL = ['🥇', '🥈', '🥉'];
const BADGE_COLORS = { bronze: '#cd7f32', silver: '#94a3b8', gold: '#f59e0b', platinum: '#8b5cf6' };
const POINT_HINTS = [
  'Verified cleanups and issue resolution',
  'Reporting real environmental issues',
  'Community participation and activity',
];

function RankRow({ rank, entity, type }) {
  const name = entity?.entityId?.name || '—';
  const username = entity?.entityId?.username;
  const pts = entity?.scores?.totalScore || 0;
  const avatar = entity?.entityId?.avatar;
  const badges = entity?.entityId?.badges || [];
  const isTop = rank <= 3;
  const href = type === 'user'
    ? `/profile/${username || entity?.entityId?._id}`
    : `/communities/${entity?.entityId?.slug || entity?.entityId?._id}`;

  return (
    <Link
      to={href}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '14px 16px',
        background: isTop ? (rank === 1 ? '#fef9c3' : rank === 2 ? '#f8fafc' : '#fff7ed') : '#fff',
        borderBottom: '1px solid #f1f5f9',
        transition: 'background .15s, transform .15s',
        textDecoration: 'none',
        color: 'inherit',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = '#f0fdf4';
        e.currentTarget.style.transform = 'translateX(2px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = isTop ? (rank === 1 ? '#fef9c3' : rank === 2 ? '#f8fafc' : '#fff7ed') : '#fff';
        e.currentTarget.style.transform = 'translateX(0)';
      }}
    >
      <div style={{ width: 36, textAlign: 'center', fontWeight: 800, fontSize: isTop ? 20 : 15, color: isTop ? undefined : '#94a3b8' }}>
        {rank <= 3 ? MEDAL[rank - 1] : rank}
      </div>
      <div style={{ width: 42, height: 42, borderRadius: type === 'user' ? '50%' : '10px', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#16a34a', fontSize: 15, flexShrink: 0, overflow: 'hidden' }}>
        {avatar ? <img src={avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : name?.[0]}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b' }}>{name}</div>
          {type === 'user' && username && <span style={{ fontSize: 12, color: '#94a3b8' }}>@{username}</span>}
        </div>
        <div style={{ display: 'flex', gap: 4, marginTop: 3, flexWrap: 'wrap' }}>
          {badges.slice(0, 3).map((b, i) => (
            <span key={i} style={{ fontSize: 10, fontWeight: 700, color: BADGE_COLORS[b.type] || '#64748b', background: `${BADGE_COLORS[b.type] || '#64748b'}18`, borderRadius: 999, padding: '1px 6px' }}>
              {b.type}
            </span>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontWeight: 800, fontSize: 16, color: '#16a34a' }}>{pts.toLocaleString()}</div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>points</div>
        </div>
        <FiChevronRight size={16} color="#cbd5e1" />
      </div>
    </Link>
  );
}

export default function Leaderboard() {
  const [tab, setTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [communities, setComm] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchRankings = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [u, c] = await Promise.all([api.get('/rankings/users?limit=30'), api.get('/rankings/communities?limit=30')]);
      setUsers(u.data.data || []);
      setComm(c.data.data || []);
    } catch {}
    finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchRankings();

    const socket = io(process.env.REACT_APP_API_URL?.replace('/api', '') || 'http://localhost:5000');
    socket.on('leaderboardUpdated', () => {
      fetchRankings({ silent: true });
    });

    return () => socket.disconnect();
  }, []);

  const data = tab === 'users' ? users : communities;

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: '32px 20px' }}>
      <div style={{ textAlign: 'center', marginBottom: 22 }}>
        <h1 className="page-title">🏆 Leaderboard</h1>
        <p className="page-sub">Top eco-warriors and communities making a difference. Tap a user row to open their public profile.</p>
      </div>

      <div className="card" style={{ padding: 18, marginBottom: 18, background: 'linear-gradient(135deg, #f8fafc 0%, #ecfdf5 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div style={{ width: 38, height: 38, borderRadius: 12, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FiInfo size={18} color="#16a34a" />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#0f172a' }}>How points are earned</div>
            <div style={{ fontSize: 13, color: '#64748b' }}>Rankings follow reward points from real cleanup activity.</div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {POINT_HINTS.map((item) => (
            <span key={item} className="badge badge-green" style={{ padding: '7px 12px' }}>
              <FiTrendingUp size={12} /> {item}
            </span>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 18 }} className="grid-3">
        {[
          ['Reward points', 'Ranks are ordered by total reward points.'],
          ['Tap a user', 'Open the public profile and view cleanup activity.'],
          ['Track progress', 'Discover the most active contributors and groups.'],
        ].map(([title, desc]) => (
          <div key={title} className="card" style={{ padding: 16, borderRadius: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <FiAward size={16} color="#16a34a" />
              <div style={{ fontWeight: 800, color: '#0f172a', fontSize: 14 }}>{title}</div>
            </div>
            <div style={{ fontSize: 13, color: '#64748b', lineHeight: 1.7 }}>{desc}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 12, padding: 4, marginBottom: 24, gap: 4 }}>
        {[['users', '👤 Top Users'], ['communities', '🏘️ Top Communities']].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{
              flex: 1,
              padding: '10px',
              borderRadius: 9,
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 13,
              background: tab === key ? '#fff' : 'transparent',
              color: tab === key ? '#16a34a' : '#64748b',
              boxShadow: tab === key ? '0 1px 3px rgba(0,0,0,.1)' : '',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {loading
        ? <Spinner />
        : <div className="card" style={{ overflow: 'hidden' }}>
            {data.length === 0
              ? <div className="empty-state" style={{ padding: 48 }}><div className="icon">🏅</div><h3>No rankings yet</h3></div>
              : data.map((entity, i) => <RankRow key={entity._id} rank={i + 1} entity={entity} type={tab === 'users' ? 'user' : 'community'} />)
            }
          </div>
      }
    </div>
  );
}
