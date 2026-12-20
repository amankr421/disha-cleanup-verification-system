import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { FiMapPin, FiClock, FiUser, FiUpload, FiMessageCircle, FiAlertCircle, FiThumbsUp } from 'react-icons/fi';import { formatDistanceToNow, format } from 'date-fns';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import Spinner from '../components/Shared/Spinner';
import api from '../utils/api';

const STATUS_COLOR = { pending:'#d97706', in_progress:'#2563eb', under_review:'#7c3aed', verified:'#16a34a', rejected:'#dc2626', closed:'#64748b' };

export default function IssueDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [issue, setIssue]           = useState(null);
  const [loading, setLoading]       = useState(true);
  const [uploading, setUploading]   = useState(false);
  const [claiming, setClaiming]     = useState(false);
  const [releasing, setReleasing]   = useState(false);
  const [comment, setComment]       = useState('');
  const [activeImg, setActiveImg]   = useState('before');
  const [likeLoading, setLikeLoading] = useState(false);

  useEffect(() => {
    api.get(`/issues/${id}`).then(r => setIssue(r.data.data)).catch(() => navigate('/issues')).finally(() => setLoading(false));
  }, [id, navigate]);

  const handleAfterUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post(`/issues/${id}/after-image`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setIssue(res.data.data);
      toast.success(process.env.REACT_APP_CLOUDFLARE === 'true' ? res.data.message : 'After image uploaded! ML verification triggered 🤖');
    } catch (err) { toast.error(err.response?.data?.message || 'Upload failed'); }
    finally { setUploading(false); }
  };

  const handleToggleLike = async () => {
    if (!user) return toast.error('Please login to like issues');
    setLikeLoading(true);
    try {
      const res = await api.post(`/issues/${id}/upvote`);
      setIssue((prev) => {
        const currentUpvotes = prev.upvotes || [];
        const hasLiked = currentUpvotes.some((v) => (typeof v === 'string' ? v : v?._id) === user._id);
        const nextUpvotes = hasLiked
          ? currentUpvotes.filter((v) => (typeof v === 'string' ? v : v?._id) !== user._id)
          : [...currentUpvotes, user._id];
        return { ...prev, upvotes: nextUpvotes };
      });
      toast.success(res.data.liked ? 'Issue liked' : 'Like removed');
    } catch {
      toast.error('Unable to update like');
    } finally {
      setLikeLoading(false);
    }
  };

  const handleComment = async () => {
    if (!comment.trim()) return;
    try {
      await api.post(`/issues/${id}/comment`, { text: comment });
      setIssue(prev => ({ ...prev, comments: [...(prev.comments||[]), { user: { name: user.name }, text: comment, createdAt: new Date() }] }));
      setComment('');
    } catch { toast.error('Failed to add comment'); }
  };

  const handleClaim = async () => {
    setClaiming(true);
    try {
      const res = await api.post(`/issues/${id}/claim`);
      setIssue(res.data.data);
      toast.success(res.data.message || 'Issue claimed successfully');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to claim issue');
    } finally {
      setClaiming(false);
    }
  };

  const handleRelease = async () => {
    setReleasing(true);
    try {
      const res = await api.post(`/issues/${id}/release`);
      setIssue(res.data.data);
      toast.success(res.data.message || 'Claim released successfully');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to release claim');
    } finally {
      setReleasing(false);
    }
  };

  if (loading) return <Spinner />;
  if (!issue)  return null;

  const normalizedUserCommunityIds = (user?.communities || [])
    .map((community) => (typeof community === 'string' ? community : community?._id || community))
    .filter(Boolean)
    .map(String);

  const isTaggedMember = issue.taggedCommunities?.some((tc) => {
    const communityId = tc.community?._id || tc.community;
    return communityId && normalizedUserCommunityIds.includes(String(communityId));
  });

  const isPrivilegedRole = ['platform_admin', 'ngo'].includes(user?.role) || (user?.role === 'community_admin' && isTaggedMember);
  const isAssignedVolunteer = user && issue.assignedVolunteer?._id === user._id;
  const isReporter = user && issue.reporter?._id === user._id;
  const canRelease = !!user && !!issue.assignedVolunteer && ['pending', 'in_progress'].includes(issue.status) && (isAssignedVolunteer || isPrivilegedRole);
  const canClaim = !!user && isTaggedMember && !issue.assignedVolunteer && ['pending', 'in_progress'].includes(issue.status);
  const canUpload = !['verified','rejected','closed'].includes(issue.status) && (
    isPrivilegedRole ||
    isAssignedVolunteer ||
    (!issue.assignedVolunteer && isReporter && !issue.taggedCommunities?.length)
  );
  const canViewDetailedLocation = !!issue.assignedVolunteer && !!user && (isAssignedVolunteer || isPrivilegedRole || isReporter);
  const fallbackPostalCode = issue.location?.address?.match(/\b\d{6}\b/)?.[0] || '';
  const addressCode = issue.location?.postalCode || fallbackPostalCode;
  const detailedLocation = [
    issue.location?.address,
    issue.location?.city,
    issue.location?.district,
    issue.location?.region,
    addressCode ? `PIN ${addressCode}` : null,
  ].filter(Boolean).join(', ');
  const mapsLink = issue.location?.coordinates
    ? `https://www.google.com/maps?q=${issue.location.coordinates.lat},${issue.location.coordinates.lng}`
    : null;
  const mlScore    = issue.mlVerification?.confidenceScore;
  const color      = STATUS_COLOR[issue.status] || '#64748b';

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 20px' }}>
      <button onClick={() => navigate(-1)} style={{ background: 'none', border: 'none', color: '#16a34a', fontWeight: 600, cursor: 'pointer', fontSize: 14, marginBottom: 20 }}>← Back</button>

      <div className="disha-stack" style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 24 }}>
        {/* Main */}
        <div>
          <div className="card" style={{ overflow: 'hidden', marginBottom: 20 }}>
            {/* Image viewer */}
            <div style={{ position: 'relative', background: '#0f172a', minHeight: 300 }}>
              {activeImg === 'before' && issue.beforeImage?.url
                ? <img src={issue.beforeImage.url} alt="before" style={{ width: '100%', maxHeight: 400, objectFit: 'contain' }} />
                : activeImg !== 'before' && issue.afterImages?.[activeImg - 1]?.url
                ? <img src={issue.afterImages[activeImg-1].url} alt="after" style={{ width: '100%', maxHeight: 400, objectFit: 'contain' }} />
                : <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569' }}>No image</div>
              }
              <div style={{ position: 'absolute', bottom: 12, left: 12, display: 'flex', gap: 8 }}>
                <button onClick={() => setActiveImg('before')} style={{ padding: '4px 12px', borderRadius: 999, background: activeImg === 'before' ? '#16a34a' : 'rgba(0,0,0,.5)', color: '#fff', border: 'none', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>Before</button>
                {(issue.afterImages||[]).map((_, i) => (
                  <button key={i} onClick={() => setActiveImg(i+1)} style={{ padding: '4px 12px', borderRadius: 999, background: activeImg === i+1 ? '#16a34a' : 'rgba(0,0,0,.5)', color: '#fff', border: 'none', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}>After {issue.afterImages.length>1?i+1:''}</button>
                ))}
              </div>
            </div>

            <div style={{ padding: '20px 24px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                <h1 style={{ fontSize: 22, fontWeight: 800, color: '#1e293b', lineHeight: 1.2 }}>{issue.title}</h1>
                <span style={{ background: color, color: '#fff', borderRadius: 999, padding: '4px 12px', fontSize: 12, fontWeight: 700, flexShrink: 0, textTransform: 'capitalize' }}>
                  {issue.status?.replace('_', ' ')}
                </span>
              </div>
              <p style={{ color: '#475569', fontSize: 14, lineHeight: 1.7, marginBottom: 16 }}>{issue.description}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 13, color: '#64748b' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><FiMapPin size={13}/>{issue.location?.city || issue.location?.address || 'Unknown'}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><FiClock size={13}/>{formatDistanceToNow(new Date(issue.createdAt), { addSuffix: true })}</span>
                <button
                  onClick={() => navigate(`/profile/${issue.reporter?.username || issue.reporter?._id}`)}
                  style={{ display: 'flex', alignItems: 'center', gap: 4, border: 'none', background: 'transparent', color: '#16a34a', cursor: 'pointer', fontSize: 13, fontWeight: 700, padding: 0 }}
                >
                  <FiUser size={13}/> @{issue.reporter?.username || issue.reporter?.name}
                </button>
                <span style={{ background: '#f1f5f9', borderRadius: 999, padding: '2px 10px', fontWeight: 600 }}>{issue.category?.replace('_',' ')}</span>
              </div>

              <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button className="btn btn-secondary" onClick={handleToggleLike} disabled={likeLoading}>
                  <FiThumbsUp size={14} /> {likeLoading ? 'Updating...' : `Like (${issue.upvotes?.length || 0})`}
                </button>
                {canClaim && (
                  <button className="btn btn-primary" onClick={handleClaim} disabled={claiming}>
                    {claiming ? 'Claiming…' : 'Claim This Cleanup'}
                  </button>
                )}
              </div>

              {issue.assignedVolunteer && (
                <div style={{ marginTop: 14, fontSize: 13, color: '#334155', background: '#f8fafc', borderRadius: 10, padding: '8px 12px', display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <strong>Assigned Member:</strong>
                  <span>{issue.assignedVolunteer.name}</span>
                </div>
              )}

              {canViewDetailedLocation && detailedLocation && (
                <div style={{ marginTop: 14, fontSize: 13, color: '#334155', background: '#ecfeff', border: '1px solid #a5f3fc', borderRadius: 10, padding: '10px 12px' }}>
                  <strong style={{ display: 'block', marginBottom: 4 }}>Detailed Cleanup Address</strong>
                  <div style={{ lineHeight: 1.5 }}>{detailedLocation}</div>
                  {addressCode && <div style={{ marginTop: 4, fontWeight: 700 }}>Address Code / PIN: {addressCode}</div>}
                  {mapsLink && (
                    <a href={mapsLink} target="_blank" rel="noreferrer" style={{ display: 'inline-block', marginTop: 6, color: '#0f766e', fontWeight: 700, textDecoration: 'none' }}>
                      Open exact location on map
                    </a>
                  )}
                </div>
              )}

              {canRelease && (
                <div style={{ marginTop: 10 }}>
                  <button className="btn btn-secondary" onClick={handleRelease} disabled={releasing}>
                    {releasing ? 'Releasing…' : 'Release Claim'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Upload after image */}
          {canUpload && (
            <div className="card" style={{ padding: '20px 24px', marginBottom: 20, border: '2px dashed #dcfce7' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8, color: '#16a34a' }}>📸 Upload After Image</h3>
              <p style={{ fontSize: 13, color: '#64748b', marginBottom: 14 }}>
                {isAssignedVolunteer
                  ? 'Upload your cleanup proof to trigger ML verification.'
                  : 'Upload a photo of the cleaned location to trigger ML verification.'}
              </p>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 20px', background: '#16a34a', color: '#fff', borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 600, opacity: uploading ? 0.6 : 1 }}>
                <FiUpload size={15}/> {uploading ? 'Uploading…' : 'Choose After Image'}
                <input type="file" accept="image/*" onChange={handleAfterUpload} disabled={uploading} style={{ display: 'none' }} />
              </label>
            </div>
          )}

          {/* Comments */}
          <div className="card" style={{ padding: '20px 24px' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 16 }}>💬 Comments ({issue.comments?.length || 0})</h3>
            {(issue.comments||[]).map((c, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid #f1f5f9' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#16a34a', fontSize: 13, flexShrink: 0 }}>{c.user?.name?.[0]}</div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button onClick={() => navigate(`/profile/${c.user?.username || c.user?._id}`)} style={{ border: 'none', background: 'transparent', padding: 0, margin: 0, color: '#16a34a', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                      @{c.user?.username || c.user?.name}
                    </button>
                    <span style={{ color: '#94a3b8', fontWeight: 400, fontSize: 11 }}>{formatDistanceToNow(new Date(c.createdAt), { addSuffix: true })}</span>
                  </div>
                  <div style={{ fontSize: 14, color: '#475569', marginTop: 3 }}>{c.text}</div>
                </div>
              </div>
            ))}
            {user && (
              <div style={{ display: 'flex', gap: 10 }}>
                <input className="input" placeholder="Add a comment…" value={comment} onChange={e => setComment(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleComment()} style={{ flex: 1 }} />
                <button className="btn btn-primary" onClick={handleComment} style={{ flexShrink: 0 }}>Post</button>
              </div>
            )}
          </div>
        </div>

        {/* Sidebar */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* ML Verification */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>🤖 ML Verification</h3>
            {issue.mlVerification?.confidenceScore > 0
              ? <>
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                      <span style={{ color: '#64748b' }}>Confidence Score</span>
                      <span style={{ fontWeight: 700, color: mlScore >= 0.4 ? '#16a34a' : '#d97706' }}>{(mlScore * 100).toFixed(1)}%</span>
                    </div>
                    <div style={{ height: 8, background: '#f1f5f9', borderRadius: 999 }}>
                      <div style={{ height: '100%', width: `${mlScore*100}%`, background: mlScore >= 0.4 ? '#16a34a' : '#f59e0b', borderRadius: 999 }} />
                    </div>
                  </div>
                  <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Garbage Detected</span>
                      <span style={{ fontWeight: 600 }}>{issue.mlVerification.garbageDetected ? '✅ Yes' : '❌ No'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Clean Area</span>
                      <span style={{ fontWeight: 600 }}>{issue.mlVerification.cleanAreaConfirmed ? '✅ Confirmed' : '❌ No'}</span>
                    </div>
                  </div>
                </>
              : <p style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', padding: '12px 0' }}>{issue.afterImages?.length && process.env.REACT_APP_CLOUDFLARE === 'true' ? (issue.status === 'under_review' ? 'Manual review required. No automated score.' : 'See final review status.') : 'Awaiting after image for ML verification'}</p>
            }
          </div>

          {/* Tagged Communities */}
          {issue.taggedCommunities?.length > 0 && (
            <div className="card" style={{ padding: '20px' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>🏘️ Tagged Communities</h3>
              {issue.taggedCommunities.map(tc => (
                <div key={tc._id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid #f1f5f9', fontSize: 13 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#16a34a', fontSize: 13 }}>
                    {tc.community?.name?.[0]}
                  </div>
                  <span style={{ flex: 1, fontWeight: 600 }}>{tc.community?.name}</span>
                  {tc.isAccepted && <span style={{ color: '#16a34a', fontSize: 11, fontWeight: 700 }}>✓ Accepted</span>}
                </div>
              ))}
            </div>
          )}

          {/* Status History */}
          <div className="card" style={{ padding: '20px' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>📋 Status History</h3>
            {(issue.statusHistory||[]).map((h, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 10, paddingBottom: 10, borderBottom: i < issue.statusHistory.length-1 ? '1px solid #f1f5f9' : 'none' }}>
                <div style={{ width: 8, height: 8, background: STATUS_COLOR[h.status]||'#64748b', borderRadius: '50%', marginTop: 5, flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, textTransform: 'capitalize', color: STATUS_COLOR[h.status]||'#64748b' }}>{h.status?.replace('_',' ')}</div>
                  {h.note && <div style={{ fontSize: 12, color: '#94a3b8' }}>{h.note}</div>}
                  <div style={{ fontSize: 11, color: '#cbd5e1' }}>{format(new Date(h.changedAt), 'dd MMM yyyy, HH:mm')}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
