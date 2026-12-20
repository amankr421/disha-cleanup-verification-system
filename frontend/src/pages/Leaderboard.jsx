import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiAward, FiChevronRight, FiUsers, FiFlag, FiCheckCircle, FiZap, FiGift } from 'react-icons/fi';
import { cloudMode, subscribe } from '../utils/cloud';
import { io } from 'socket.io-client';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';

const MEDAL = ['🥇', '🥈', '🥉'];
const BADGE_COLORS = { bronze: '#cd7f32', silver: '#94a3b8', gold: '#f59e0b', platinum: '#8b5cf6' };
const POINT_RULES = [
  { icon: <FiFlag size={14} />, action: 'Issue report', points: 10 },
  { icon: <FiCheckCircle size={14} />, action: 'Issue resolved', points: 50 },
  { icon: <FiZap size={14} />, action: 'ML verified cleanup', points: 100 },
  { icon: <FiUsers size={14} />, action: 'Join community', points: 5 },
  { icon: <FiGift size={14} />, action: 'First report bonus', points: 25 },
];

function RankRow({ rank, entity, type, isMonthly = false }) {
  const name = entity?.entityId?.name || entity?.name || '—';
  const username = entity?.entityId?.username || entity?.username;
  const pts = isMonthly 
    ? (entity?.scores?.monthlyScore || entity?.monthlyPoints || entity?.stats?.monthlyPoints || 0)
    : (entity?.scores?.totalScore || entity?.stats?.totalPoints || 0);
  const avatar = entity?.entityId?.avatar || entity?.avatar;
  const badges = entity?.entityId?.badges || entity?.badges || [];
  const isTop = rank <= 3;
  const href = type === 'user'
    ? `/profile/${username || entity?.entityId?._id || entity?._id}`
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
          <div style={{ fontSize: 11, color: '#94a3b8' }}>{isMonthly ? 'monthly pts' : 'points'}</div>
        </div>
        <FiChevronRight size={16} color="#cbd5e1" />
      </div>
    </Link>
  );
}

export default function Leaderboard() {
  const [tab, setTab] = useState('lifetime'); // 'lifetime', 'monthly'
  const [users, setUsers] = useState([]);
  const [monthlyUsers, setMonthlyUsers] = useState([]);
  const [monthlyWinners, setMonthlyWinners] = useState([]);
  const [communities, setComm] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchRankings = async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [u, c, m, w] = await Promise.all([
        api.get('/rankings/users?limit=30'),
        api.get('/rankings/communities?limit=30'),
        api.get('/rankings/monthly?limit=30'),
        api.get('/rankings/monthly-winners?limit=12'),
      ]);
      setUsers(u.data.data || []);
      setComm(c.data.data || []);
      setMonthlyUsers(m.data.data || []);
      setMonthlyWinners(w.data.data || []);
    } catch (err) {
      console.error('Ranking fetch error:', err);
    }
    finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchRankings();

    if (cloudMode) return subscribe(() => fetchRankings({ silent: true }));
    const socket = io(process.env.REACT_APP_API_URL?.replace('/api', '') || 'http://localhost:5000');
    socket.on('leaderboardUpdated', () => {
      fetchRankings({ silent: true });
    });

    return () => socket.disconnect();
  }, []);

  const data = tab === 'lifetime' ? users : tab === 'communities' ? communities : monthlyUsers;
  const latestWinnersMonth = monthlyWinners?.[0]
    ? new Date(monthlyWinners[0].year, (monthlyWinners[0].month || 1) - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })
    : null;

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '32px 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 18, flexWrap: 'wrap' }}>
        <h1 className="page-title" style={{ margin: 0 }}>🏆 Leaderboard Arena</h1>
        <div style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>Compete monthly. Build your legacy.</div>
      </div>

      <div style={{ display: 'flex', background: '#f1f5f9', borderRadius: 12, padding: 4, marginBottom: 24, gap: 4 }}>
        {[['lifetime', '👤 Lifetime Ranking'], ['monthly', '📊 Monthly Challenge'], ['communities', '🏘️ Communities']].map(([key, label]) => (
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
        : <>
            <div className="disha-stack" style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(360px, 1fr)', gap: 16, marginBottom: 24 }}>
              <div className="card" style={{ padding: 18, background: 'linear-gradient(150deg, #ffffff 0%, #f8fffb 100%)', border: '1px solid #dcfce7' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#065f46' }}>How To Earn Points</h2>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#16a34a', background: '#dcfce7', borderRadius: 999, padding: '4px 8px' }}>Rules</span>
                </div>
                <div style={{ display: 'grid', gap: 8 }}>
                  {POINT_RULES.map((rule) => (
                    <div key={rule.action} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#1f2937', fontWeight: 700 }}>
                        <span style={{ width: 26, height: 26, borderRadius: 8, background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a' }}>{rule.icon}</span>
                        {rule.action}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 800, color: '#166534', background: '#dcfce7', borderRadius: 999, padding: '4px 10px' }}>
                        +{rule.points}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card" style={{ padding: 18, background: 'linear-gradient(135deg, #fff7ed 0%, #fef3c7 100%)', border: '1px solid #fcd34d' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#9a3412' }}>🏆 Last Month Winners</h2>
                  {latestWinnersMonth && <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e', background: '#ffedd5', borderRadius: 999, padding: '4px 8px' }}>{latestWinnersMonth}</span>}
                </div>

                {monthlyWinners.length > 0 ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    {monthlyWinners.slice(0, 3).map((winner) => {
                      const awardEmoji = winner.rank === 1 ? '🥇' : winner.rank === 2 ? '🥈' : '🥉';
                      const awardText = winner.rank === 1 ? 'Champion' : winner.rank === 2 ? 'Runner-up' : 'Third Place';
                      return (
                        <div key={winner._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#fff', border: '1px solid #fed7aa', borderRadius: 10, padding: '10px 12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ fontSize: 22 }}>{awardEmoji}</div>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 800, color: '#1f2937' }}>{winner.userId?.name || winner.username || 'User'}</div>
                              <div style={{ fontSize: 11, color: '#6b7280' }}>{awardText}</div>
                            </div>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 900, color: '#b45309' }}>{(winner.monthlyPoints || 0).toLocaleString()} pts</div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ background: '#fff', border: '1px dashed #f59e0b', borderRadius: 10, padding: 12, color: '#9a3412', fontSize: 13 }}>
                    Winners will appear here after the first monthly reset.
                  </div>
                )}
              </div>
            </div>

            <div className="card" style={{ overflow: 'hidden' }}>
              {data.length === 0
                ? <div className="empty-state" style={{ padding: 48 }}><div className="icon">🏅</div><h3>No rankings yet</h3></div>
                : data.map((entity, i) => <RankRow key={entity._id} rank={i + 1} entity={entity} type={tab === 'communities' ? 'community' : 'user'} isMonthly={tab === 'monthly'} />)
              }
            </div>
          </>
      }
    </div>
  );
}
