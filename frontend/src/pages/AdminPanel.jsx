import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { FiShield, FiUsers, FiMapPin, FiCheckCircle, FiXCircle, FiClock } from 'react-icons/fi';

import Spinner from '../components/Shared/Spinner';
import StatCard from '../components/Shared/StatCard';
import api from '../utils/api';

const STATUS_COLORS = {
  pending: '#d97706',
  in_progress: '#2563eb',
  under_review: '#7c3aed',
  verified: '#16a34a',
  rejected: '#dc2626',
  closed: '#64748b',
};

const ROLE_OPTIONS = ['user', 'community_admin', 'ngo', 'platform_admin'];

const statusChipStyle = (status) => ({
  background: `${STATUS_COLORS[status] || '#64748b'}20`,
  color: STATUS_COLORS[status] || '#64748b',
  borderRadius: 999,
  padding: '4px 10px',
  fontSize: 12,
  fontWeight: 700,
  textTransform: 'capitalize',
});

export default function AdminPanel() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');

  const [overview, setOverview] = useState(null);
  const [issues, setIssues] = useState([]);
  const [deletedIssues, setDeletedIssues] = useState([]);
  const [users, setUsers] = useState([]);
  const [communities, setCommunities] = useState([]);

  const [issueQuery, setIssueQuery] = useState({ status: 'under_review', search: '' });
  const [issueMode, setIssueMode] = useState('active');

  const [savingUserId, setSavingUserId] = useState('');
  const [userDrafts, setUserDrafts] = useState({});

  const [savingCommunityId, setSavingCommunityId] = useState('');

  const tabs = useMemo(
    () => [
      { id: 'overview', label: 'Overview' },
      { id: 'issues', label: 'Issue Review' },
      { id: 'users', label: 'Users' },
      { id: 'communities', label: 'Communities' },
    ],
    []
  );

  const loadOverview = async () => {
    const res = await api.get('/admin/overview');
    setOverview(res.data.data);
  };

  const loadIssues = async () => {
    const params = {
      status: issueQuery.status || undefined,
      search: issueQuery.search || undefined,
      limit: 40,
    };
    const res = await api.get('/admin/issues', { params });
    setIssues(res.data.data || []);
  };

  const loadDeletedIssues = async () => {
    const params = {
      search: issueQuery.search || undefined,
      limit: 40,
    };
    const res = await api.get('/admin/issues/deleted', { params });
    setDeletedIssues(res.data.data || []);
  };

  const loadUsers = async () => {
    const res = await api.get('/admin/users', { params: { limit: 100 } });
    const list = res.data.data || [];
    setUsers(list);

    const drafts = {};
    list.forEach((u) => {
      drafts[u._id] = { role: u.role, isActive: !!u.isActive, isVerified: !!u.isVerified };
    });
    setUserDrafts(drafts);
  };

  const loadCommunities = async () => {
    const res = await api.get('/admin/communities', { params: { limit: 100 } });
    setCommunities(res.data.data || []);
  };

  const loadAll = async () => {
    try {
      await Promise.all([loadOverview(), loadIssues(), loadDeletedIssues(), loadUsers(), loadCommunities()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleIssueReview = async (issueId, status) => {
    const note = window.prompt(`Add review note for ${status}:`, `Manual review set to ${status}`);
    if (note === null) return;

    try {
      await api.patch(`/admin/issues/${issueId}/review`, { status, note });
      toast.success(`Issue marked as ${status}`);
      await Promise.all([loadIssues(), loadOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Review update failed');
    }
  };

  const handleSoftDeleteIssue = async (issueId) => {
    const reason = window.prompt('Reason for deleting this report:', 'Spam or irrelevant content');
    if (reason === null) return;
    try {
      await api.patch(`/admin/issues/${issueId}/delete`, { reason });
      toast.success('Issue moved to deleted list');
      await Promise.all([loadIssues(), loadDeletedIssues(), loadOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete action failed');
    }
  };

  const handleRestoreIssue = async (issueId) => {
    try {
      await api.patch(`/admin/issues/${issueId}/restore`);
      toast.success('Issue restored');
      await Promise.all([loadIssues(), loadDeletedIssues(), loadOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Restore failed');
    }
  };

  const handlePermanentDeleteIssue = async (issueId) => {
    const confirm = window.confirm('Permanently delete this report and all images? This cannot be undone.');
    if (!confirm) return;
    try {
      await api.delete(`/admin/issues/${issueId}/purge`);
      toast.success('Issue permanently deleted');
      await Promise.all([loadDeletedIssues(), loadOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Permanent delete failed');
    }
  };

  const handleUserDraftChange = (userId, key, value) => {
    setUserDrafts((prev) => ({
      ...prev,
      [userId]: {
        ...prev[userId],
        [key]: value,
      },
    }));
  };

  const saveUser = async (userId) => {
    setSavingUserId(userId);
    try {
      await api.patch(`/admin/users/${userId}`, userDrafts[userId]);
      toast.success('User updated');
      await Promise.all([loadUsers(), loadOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'User update failed');
    } finally {
      setSavingUserId('');
    }
  };

  const updateCommunity = async (communityId, updates) => {
    setSavingCommunityId(communityId);
    try {
      await api.patch(`/admin/communities/${communityId}`, updates);
      toast.success('Community updated');
      await Promise.all([loadCommunities(), loadOverview()]);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Community update failed');
    } finally {
      setSavingCommunityId('');
    }
  };

  if (loading) return <Spinner />;

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '28px 20px 36px' }}>
      <div className="card" style={{ padding: '20px 22px', marginBottom: 18, background: 'linear-gradient(120deg,#052e16,#14532d)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <div style={{ width: 38, height: 38, borderRadius: 10, background: '#22c55e22', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FiShield color="#86efac" size={20} />
          </div>
          <h1 style={{ margin: 0, fontSize: 24, color: '#ecfdf5', fontWeight: 900 }}>Super Admin Panel</h1>
        </div>
        <p style={{ margin: 0, color: '#bbf7d0', fontSize: 13 }}>Full control center for reports, users, communities, and manual ML review overrides.</p>
      </div>

      <div className="card" style={{ padding: 8, display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={activeTab === t.id ? 'btn btn-primary' : 'btn btn-secondary'}
            style={{ padding: '8px 14px', fontSize: 13 }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <>
          <div className="grid-4" style={{ marginBottom: 16 }}>
            <StatCard icon="📌" label="Total Reports" value={overview?.stats?.totalIssues || 0} color="#2563eb" />
            <StatCard icon="⏳" label="Under Review" value={overview?.stats?.underReviewIssues || 0} color="#7c3aed" />
            <StatCard icon="✅" label="Verified" value={overview?.stats?.verifiedIssues || 0} color="#16a34a" />
            <StatCard icon="🗑️" label="Deleted Reports" value={overview?.stats?.deletedIssues || 0} color="#dc2626" />
          </div>

          <div className="disha-stack" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0, marginBottom: 12, fontSize: 15 }}>Manual Review Queue</h3>
              {(overview?.reviewQueue || []).length === 0 && <p style={{ fontSize: 13, color: '#64748b' }}>No issues in review queue.</p>}
              {(overview?.reviewQueue || []).map((i) => (
                <div key={i._id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{i.title}</div>
                    <span style={statusChipStyle(i.status)}>{i.status.replace('_', ' ')}</span>
                  </div>
                  <div style={{ color: '#64748b', fontSize: 12, marginTop: 5 }}>{i.reporter?.name || 'Unknown'} • {i.location?.city || 'Unknown city'}</div>
                  {i.aiAdvisory && <div style={{ color: '#64748b', fontSize: 12 }}>Advisory only · Manual review required · {i.aiAdvisory.observation} · {i.aiAdvisory.reason}</div>}
                </div>
              ))}
            </div>

            <div className="card" style={{ padding: 16 }}>
              <h3 style={{ marginTop: 0, marginBottom: 12, fontSize: 15 }}>Recent Reports</h3>
              {(overview?.recentIssues || []).length === 0 && <p style={{ fontSize: 13, color: '#64748b' }}>No recent reports.</p>}
              {(overview?.recentIssues || []).map((i) => (
                <div key={i._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', padding: '8px 0' }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{i.title}</div>
                  <span style={statusChipStyle(i.status)}>{i.status.replace('_', ' ')}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {activeTab === 'issues' && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button
              className={issueMode === 'active' ? 'btn btn-primary' : 'btn btn-secondary'}
              style={{ padding: '8px 12px' }}
              onClick={async () => {
                setIssueMode('active');
                await loadIssues();
              }}
            >
              Active Reports
            </button>
            <button
              className={issueMode === 'deleted' ? 'btn btn-primary' : 'btn btn-secondary'}
              style={{ padding: '8px 12px' }}
              onClick={async () => {
                setIssueMode('deleted');
                await loadDeletedIssues();
              }}
            >
              Deleted Reports
            </button>
          </div>

          <div className="disha-stack" style={{ display: 'grid', gridTemplateColumns: '180px 1fr auto', gap: 10, marginBottom: 14 }}>
            <select
              className="input"
              value={issueQuery.status}
              onChange={(e) => setIssueQuery((prev) => ({ ...prev, status: e.target.value }))}
              disabled={issueMode === 'deleted'}
            >
              <option value="">All Statuses</option>
              <option value="pending">pending</option>
              <option value="in_progress">in_progress</option>
              <option value="under_review">under_review</option>
              <option value="verified">verified</option>
              <option value="rejected">rejected</option>
              <option value="closed">closed</option>
            </select>
            <input
              className="input"
              placeholder="Search by title, city, region..."
              value={issueQuery.search}
              onChange={(e) => setIssueQuery((prev) => ({ ...prev, search: e.target.value }))}
            />
            <button className="btn btn-primary" onClick={() => (issueMode === 'active' ? loadIssues() : loadDeletedIssues())}>Apply</button>
          </div>

          {issueMode === 'active' && issues.length === 0 && <div className="empty-state" style={{ padding: 24 }}><h3>No matching issues</h3></div>}
          {issueMode === 'deleted' && deletedIssues.length === 0 && <div className="empty-state" style={{ padding: 24 }}><h3>No deleted issues</h3></div>}

          {(issueMode === 'active' ? issues : deletedIssues).map((issue) => {
            const afterImage = issue.afterImages?.[issue.afterImages.length - 1]?.url;
            return (
              <div key={issue._id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{issue.title}</div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                      {issue.reporter?.name || 'Unknown'} • {issue.location?.city || 'Unknown city'}
                    </div>
                  </div>
                  <span style={statusChipStyle(issue.status)}>{issue.status.replace('_', ' ')}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '12px 0' }}>
                  <div style={{ border: '1px solid #f1f5f9', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ padding: '6px 10px', fontSize: 12, fontWeight: 700, background: '#f8fafc' }}>Before</div>
                    {issue.beforeImage?.url ? (
                      <img src={issue.beforeImage.url} alt="before" style={{ width: '100%', height: 160, objectFit: 'cover' }} />
                    ) : (
                      <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 12 }}>No image</div>
                    )}
                  </div>
                  <div style={{ border: '1px solid #f1f5f9', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ padding: '6px 10px', fontSize: 12, fontWeight: 700, background: '#f8fafc' }}>After</div>
                    {afterImage ? (
                      <img src={afterImage} alt="after" style={{ width: '100%', height: 160, objectFit: 'cover' }} />
                    ) : (
                      <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 12 }}>No after image</div>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12, color: '#64748b' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><FiClock /> score: {issue.mlVerification?.confidenceScore == null ? '—' : (issue.mlVerification.confidenceScore * 100).toFixed(1) + '%'}</span>
                    {issue.aiAdvisory && <span>Advisory only · {issue.status === 'under_review' ? 'Manual review required' : 'See final decision'} · {issue.aiAdvisory.observation} · {issue.aiAdvisory.reason}</span>}
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><FiMapPin /> {issue.category}</span>
                    {issueMode === 'deleted' && <span>Deleted: {issue.deletedAt ? new Date(issue.deletedAt).toLocaleString() : 'N/A'}</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {issueMode === 'active' ? (
                      <>
                        <button className="btn btn-primary" style={{ padding: '8px 12px' }} onClick={() => handleIssueReview(issue._id, 'verified')}><FiCheckCircle /> Verify</button>
                        <button className="btn btn-danger" style={{ padding: '8px 12px' }} onClick={() => handleIssueReview(issue._id, 'rejected')}><FiXCircle /> Reject</button>
                        <button className="btn btn-secondary" style={{ padding: '8px 12px' }} onClick={() => handleSoftDeleteIssue(issue._id)}>Move to Deleted</button>
                      </>
                    ) : (
                      <>
                        <button className="btn btn-secondary" style={{ padding: '8px 12px' }} onClick={() => handleRestoreIssue(issue._id)}>Restore</button>
                        <button className="btn btn-danger" style={{ padding: '8px 12px' }} onClick={() => handlePermanentDeleteIssue(issue._id)}>Permanent Delete</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeTab === 'users' && (
        <div className="card" style={{ padding: 16, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: 12, color: '#64748b' }}>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Name</th>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Email</th>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Role</th>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Active</th>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Verified</th>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Points</th>
                <th style={{ padding: '10px 8px', borderBottom: '1px solid #e2e8f0' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const draft = userDrafts[u._id] || { role: u.role, isActive: !!u.isActive, isVerified: !!u.isVerified };
                return (
                  <tr key={u._id}>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9', fontWeight: 600 }}>{u.name}</td>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>{u.email}</td>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9' }}>
                      <select className="input" value={draft.role} onChange={(e) => handleUserDraftChange(u._id, 'role', e.target.value)}>
                        {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9' }}>
                      <input type="checkbox" checked={draft.isActive} onChange={(e) => handleUserDraftChange(u._id, 'isActive', e.target.checked)} />
                    </td>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9' }}>
                      <input type="checkbox" checked={draft.isVerified} onChange={(e) => handleUserDraftChange(u._id, 'isVerified', e.target.checked)} />
                    </td>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9', fontWeight: 700 }}>{u.stats?.totalPoints || 0}</td>
                    <td style={{ padding: '10px 8px', borderBottom: '1px solid #f1f5f9' }}>
                      <button className="btn btn-primary" style={{ padding: '8px 12px' }} disabled={savingUserId === u._id} onClick={() => saveUser(u._id)}>
                        {savingUserId === u._id ? 'Saving...' : 'Save'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'communities' && (
        <div className="card" style={{ padding: 16 }}>
          {communities.length === 0 && <div className="empty-state" style={{ padding: 24 }}><h3>No communities found</h3></div>}

          <div style={{ display: 'grid', gap: 10 }}>
            {communities.map((c) => (
              <div key={c._id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{c.name}</div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>
                      <FiUsers style={{ verticalAlign: 'middle' }} /> {c.stats?.totalMembers || 0} members • Admin: {c.admin?.name || 'N/A'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span className={c.isVerified ? 'badge badge-green' : 'badge badge-orange'}>{c.isVerified ? 'verified' : 'unverified'}</span>
                    <span className={c.isActive ? 'badge badge-blue' : 'badge badge-red'}>{c.isActive ? 'active' : 'inactive'}</span>
                  </div>
                </div>
                <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-secondary"
                    style={{ padding: '8px 12px' }}
                    disabled={savingCommunityId === c._id}
                    onClick={() => updateCommunity(c._id, { isVerified: !c.isVerified })}
                  >
                    {c.isVerified ? 'Mark Unverified' : 'Mark Verified'}
                  </button>
                  <button
                    className={c.isActive ? 'btn btn-danger' : 'btn btn-primary'}
                    style={{ padding: '8px 12px' }}
                    disabled={savingCommunityId === c._id}
                    onClick={() => updateCommunity(c._id, { isActive: !c.isActive })}
                  >
                    {c.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
