import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FiMapPin, FiEdit2, FiSave, FiUsers } from 'react-icons/fi';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import IssueCard from '../components/Issues/IssueCard';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';

const BADGE_COLORS = { bronze: '#cd7f32', silver: '#94a3b8', gold: '#f59e0b', platinum: '#8b5cf6', special: '#14b8a6' };
const TAB_CONFIG = [
  { key: 'reported', label: 'Reported' },
  { key: 'solved', label: 'Solved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'activity', label: 'Activity Feed' },
];

export default function Profile() {
  const { id } = useParams();
  const { user, updateUser } = useAuth();

  const [profile, setProfile] = useState(null);
  const [reportedIssues, setReportedIssues] = useState([]);
  const [solvedIssues, setSolvedIssues] = useState([]);
  const [rejectedIssues, setRejectedIssues] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [activeTab, setActiveTab] = useState('reported');
  const [followLoading, setFollowLoading] = useState(false);

  const targetId = id || user?.username || user?._id;
  const isOwn = useMemo(() => {
    if (!user || !profile) return !id;
    return String(user._id || '') === String(profile._id || '')
      || (user.username && profile.username && user.username === profile.username);
  }, [id, profile, user]);

  const isFollowing = useMemo(() => {
    if (!user || !profile || isOwn) return false;
    return (profile.followers || []).some((f) => f._id === user._id);
  }, [user, profile, isOwn]);

  useEffect(() => {
    if (!targetId) return;
    setLoading(true);
    Promise.all([
      api.get(`/users/${targetId}/profile`),
      api.get(`/users/${targetId}/issues?type=reported`),
      api.get(`/users/${targetId}/issues?type=solved`),
      api.get(`/users/${targetId}/issues?type=rejected`),
      api.get(`/users/${targetId}/activity`),
    ]).then(([p, reported, solved, rejected, feed]) => {
      const nextProfile = p.data.data;
      setProfile(nextProfile);
      setReportedIssues(reported.data.data || []);
      setSolvedIssues(solved.data.data || []);
      setRejectedIssues(rejected.data.data || []);
      setActivity(feed.data.data || []);
      setForm({
        name: nextProfile.name,
        username: nextProfile.username,
        bio: nextProfile.bio || '',
        city: nextProfile.location?.city || '',
      });
    }).catch(() => {
      setProfile(null);
    }).finally(() => setLoading(false));
  }, [targetId]);

  const handleSave = async () => {
    try {
      const res = await api.patch('/users/profile', {
        name: form.name,
        username: form.username,
        bio: form.bio,
        location: { city: form.city },
      });
      setProfile((prev) => ({ ...prev, ...res.data.data }));
      updateUser({ name: form.name, username: res.data.data.username });
      setEditing(false);
      toast.success('Profile updated!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update');
    }
  };

  const toggleFollow = async () => {
    if (!profile || !user || isOwn) return;
    setFollowLoading(true);
    try {
      if (isFollowing) {
        await api.delete(`/users/${profile.username || profile._id}/follow`);
      } else {
        await api.post(`/users/${profile.username || profile._id}/follow`);
      }

      const refreshed = await api.get(`/users/${profile.username || profile._id}/profile`);
      setProfile(refreshed.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update follow status');
    } finally {
      setFollowLoading(false);
    }
  };

  if (loading) return <Spinner />;
  if (!profile) return <div className="empty-state"><div className="icon">U</div><h3>User not found</h3></div>;

  const issuesByTab = {
    reported: reportedIssues,
    solved: solvedIssues,
    rejected: rejectedIssues,
  };

  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: '32px 20px' }}>
      <div className="card" style={{ padding: '28px', marginBottom: 24 }}>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ width: 86, height: 86, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 30, color: '#16a34a', overflow: 'hidden', flexShrink: 0 }}>
            {profile.avatar ? <img src={profile.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : profile.name?.[0]}
          </div>

          <div style={{ flex: 1 }}>
            {editing ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 440 }}>
                <input className="input" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Full name" />
                <input className="input" value={form.username} onChange={(e) => setForm((p) => ({ ...p, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') }))} placeholder="Username" />
                <textarea className="input" rows={2} value={form.bio} onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))} placeholder="Short bio" style={{ resize: 'vertical' }} />
                <input className="input" value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} placeholder="City" />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary" onClick={handleSave} style={{ padding: '8px 16px', fontSize: 13 }}><FiSave size={13} /> Save</button>
                  <button className="btn btn-secondary" onClick={() => setEditing(false)} style={{ padding: '8px 16px', fontSize: 13 }}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4, flexWrap: 'wrap' }}>
                  <h1 style={{ fontSize: 23, fontWeight: 900, color: '#1e293b' }}>{profile.name}</h1>
                  <span style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>@{profile.username}</span>
                  {isOwn && <button onClick={() => setEditing(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#16a34a' }}><FiEdit2 size={16} /></button>}
                </div>
                {profile.bio
                  ? <p style={{ color: '#64748b', fontSize: 14, marginBottom: 8 }}>{profile.bio}</p>
                  : isOwn
                    ? <p style={{ color: '#94a3b8', fontSize: 14, marginBottom: 8 }}>No bio added yet. Click Edit Bio to add one.</p>
                    : null}
                {profile.location?.city && <p style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: '#94a3b8' }}><FiMapPin size={12} />{profile.location.city}</p>}

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <span className="badge badge-blue"><FiUsers size={12} /> {profile.statsSummary?.followersCount || 0} followers</span>
                  <span className="badge badge-grey">{profile.statsSummary?.followingCount || 0} following</span>
                  {isOwn && (
                    <button className="btn btn-secondary" onClick={() => setEditing(true)} style={{ padding: '7px 14px', fontSize: 12 }}>
                      <FiEdit2 size={13} /> Edit Bio
                    </button>
                  )}
                  {!isOwn && user && (
                    <button className={isFollowing ? 'btn btn-secondary' : 'btn btn-primary'} onClick={toggleFollow} disabled={followLoading} style={{ padding: '7px 14px', fontSize: 12 }}>
                      {followLoading ? 'Please wait...' : isFollowing ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 12 }}>
            {[
              ['R', 'Reported', profile.statsSummary?.reportedCount || 0],
              ['S', 'Solved', profile.statsSummary?.solvedCount || 0],
              ['X', 'Rejected', profile.statsSummary?.rejectedCount || 0],
              ['P', 'Points', profile.stats?.totalPoints || 0],
            ].map(([emoji, label, val]) => (
              <div key={label} style={{ textAlign: 'center', background: '#f0fdf4', borderRadius: 10, padding: '10px 14px', minWidth: 100 }}>
                <div style={{ fontSize: 20 }}>{emoji}</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#16a34a' }}>{val}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>{label}</div>
              </div>
            ))}
          </div>
        </div>

        {profile.badges?.length > 0 && (
          <div style={{ marginTop: 20, borderTop: '1px solid #f1f5f9', paddingTop: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: '#475569' }}>Badges</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {profile.badges.map((b, i) => (
                <div key={`${b.name}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6, background: `${BADGE_COLORS[b.type] || '#64748b'}18`, color: BADGE_COLORS[b.type] || '#64748b', borderRadius: 999, padding: '5px 14px', fontSize: 12, fontWeight: 700 }}>
                  <span style={{ width: 8, height: 8, background: BADGE_COLORS[b.type] || '#64748b', borderRadius: '50%' }} />
                  {b.name}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {TAB_CONFIG.map((tab) => (
          <button
            key={tab.key}
            className={activeTab === tab.key ? 'btn btn-primary' : 'btn btn-secondary'}
            onClick={() => setActiveTab(tab.key)}
            style={{ padding: '8px 16px', fontSize: 13 }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'activity' ? (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 12 }}>Activity Feed</h3>
          {activity.length === 0 ? (
            <div className="empty-state" style={{ padding: '20px 0' }}><h3>No activity yet</h3></div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {activity.map((item) => (
                <div key={`${item.type}-${item.issueId}-${item.at}`} style={{ border: '1px solid #f1f5f9', borderRadius: 12, padding: '10px 12px', background: '#fff' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{item.label}</div>
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{item.title}</div>
                  {item.source && <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Decision by: {item.source === 'admin' ? 'admin' : 'ml'}</div>}
                  {item.reason && <div style={{ fontSize: 11, color: '#b45309', marginTop: 2 }}>Reason: {item.reason}</div>}
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 6 }}>{formatDistanceToNow(new Date(item.at), { addSuffix: true })}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 16 }}>{TAB_CONFIG.find((t) => t.key === activeTab)?.label} Issues</h2>
          {(issuesByTab[activeTab] || []).length === 0
            ? <div className="empty-state"><div className="icon">I</div><h3>No issues in this section</h3></div>
            : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 20 }}>
                {(issuesByTab[activeTab] || []).map((i) => <IssueCard key={i._id} issue={i} />)}
              </div>
          }
        </>
      )}
    </div>
  );
}
