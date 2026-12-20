import Brand from '../components/Shared/Brand';
import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FiMapPin, FiUsers, FiAward, FiCheckCircle, FiClock, FiBell, FiPlus } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import StatCard from '../components/Shared/StatCard';
import IssueCard from '../components/Issues/IssueCard';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';
import { formatDistanceToNow } from 'date-fns';

const BADGE_COLORS = { bronze: '#cd7f32', silver: '#94a3b8', gold: '#f59e0b', platinum: '#8b5cf6' };

export default function Dashboard() {
  const { user } = useAuth();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications() || {};
  const navigate = useNavigate();
  const [taggedIssues, setTaggedIssues] = useState([]);
  const [rewards, setRewards]   = useState([]);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/issues/tagged?limit=8'),
      api.get('/rewards/my'),
    ]).then(([iss, rew]) => {
      setTaggedIssues(iss.data.data || []);
      setRewards(rew.data.data || []);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [user._id]);

  const handleNotificationClick = async (notification) => {
    if (!notification) return;
    await markRead?.(notification._id);
    const issueId = notification?.data?.issueId;
    if (issueId) {
      navigate(`/issues/${issueId}`);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 20px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Brand size={38} markOnly />
          <div>
            <h1 className="page-title">Welcome back, {user.name?.split(' ')[0]} 👋</h1>
            <p className="page-sub">Here's your environmental impact at a glance</p>
          </div>
        </div>
        <Link to="/report" className="btn btn-primary"><FiPlus /> Report New Issue</Link>
      </div>

      {/* Stats */}
      <div className="grid-4" style={{ marginBottom: 28 }}>
        <StatCard icon="🗺️" label="Issues Reported"   value={user.stats?.issuesReported  || 0} color="#16a34a" />
        <StatCard icon="✅" label="Issues Resolved"   value={user.stats?.issuesResolved  || 0} color="#3b82f6" />
        <StatCard icon="🧹" label="Cleanups Done"     value={user.stats?.cleanupsDone    || 0} color="#8b5cf6" />
        <StatCard icon="⭐" label="Total Points"      value={user.stats?.totalPoints     || 0} color="#f59e0b" />
      </div>

      <div className="disha-stack" style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 24 }}>
        {/* Left: Tagged Issues */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#1e293b' }}>Issues Tagged To My Communities</h2>
            <Link to="/issues" style={{ fontSize: 13, color: '#16a34a', textDecoration: 'none', fontWeight: 600 }}>Browse all issues →</Link>
          </div>
          {taggedIssues.length === 0
            ? <div className="card" style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
                <FiMapPin size={32} style={{ marginBottom: 12 }} />
                <p style={{ fontWeight: 600, marginBottom: 8 }}>No tagged issues for your communities yet</p>
                <p style={{ fontSize: 13 }}>When someone tags your community in a new report, it will appear here.</p>
              </div>
            : <div style={{ display: 'grid', gap: 16 }}>
                {taggedIssues.slice(0, 4).map(issue => <IssueCard key={issue._id} issue={issue} />)}
              </div>
          }
        </div>

        {/* Right: Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Badges */}
          {user.badges?.length > 0 && (
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>🏅 My Badges</h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {user.badges.map((b, i) => (
                  <div key={i} title={b.description} style={{ display: 'flex', alignItems: 'center', gap: 6, background: `${BADGE_COLORS[b.type] || '#64748b'}18`, color: BADGE_COLORS[b.type] || '#64748b', borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700 }}>
                    <span style={{ width: 8, height: 8, background: BADGE_COLORS[b.type] || '#64748b', borderRadius: '50%' }} />
                    {b.name}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Progress to next badge */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>⚡ Progress</h3>
            {[['Bronze','#cd7f32',1000],['Silver','#94a3b8',5000],['Gold','#f59e0b',15000],['Platinum','#8b5cf6',50000]].map(([name, color, threshold]) => {
              const pts = user.stats?.totalPoints || 0;
              const earned = pts >= threshold;
              const pct = earned ? 100 : Math.min((pts / threshold) * 100, 100);
              return (
                <div key={name} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b', marginBottom: 4 }}>
                    <span style={{ color, fontWeight: 700 }}>{name}</span>
                    <span>{earned ? '✓ Earned' : `${pts}/${threshold} pts`}</span>
                  </div>
                  <div style={{ height: 6, background: '#f1f5f9', borderRadius: 999, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 999, transition: 'width .6s' }} />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Notifications */}
          <div className="card" style={{ padding: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>
                🔔 Notifications {unreadCount > 0 && <span style={{ background: '#ef4444', color: '#fff', borderRadius: 999, padding: '1px 7px', fontSize: 11, marginLeft: 4 }}>{unreadCount}</span>}
              </h3>
              {unreadCount > 0 && <button onClick={markAllRead} style={{ fontSize: 11, color: '#16a34a', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>Mark all read</button>}
            </div>
            {notifications?.length === 0
              ? <p style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: '16px 0' }}>No notifications yet</p>
              : (notifications || []).slice(0, 5).map(n => (
                  <div key={n._id} onClick={() => handleNotificationClick(n)} style={{ display: 'flex', gap: 10, padding: '8px 0', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', opacity: n.isRead ? 0.6 : 1 }}>
                    {!n.isRead && <div style={{ width: 7, height: 7, background: '#16a34a', borderRadius: '50%', marginTop: 5, flexShrink: 0 }} />}
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: n.isRead ? 400 : 600, color: '#1e293b' }}>{n.title}</div>
                      {n.message && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{n.message}</div>}
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>{formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}</div>
                    </div>
                  </div>
                ))
            }
          </div>

          {/* Recent points */}
          {rewards.length > 0 && (
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>💰 Recent Points</h3>
              {rewards.slice(0, 5).map(r => (
                <div key={r._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                  <span style={{ color: '#475569' }}>{r.description}</span>
                  <span style={{ color: '#16a34a', fontWeight: 700 }}>+{r.points}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
