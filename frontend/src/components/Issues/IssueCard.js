import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FiMapPin, FiClock, FiThumbsUp, FiMessageCircle, FiUser } from 'react-icons/fi';
import { formatDistanceToNow } from 'date-fns';

const STATUS_COLORS = {
  pending: '#d97706',
  in_progress: '#2563eb',
  under_review: '#7c3aed',
  verified: '#16a34a',
  rejected: '#dc2626',
  closed: '#64748b',
};

const CATEGORY_LABEL = {
  garbage: 'Garbage',
  water_pollution: 'Water',
  air_pollution: 'Air',
  deforestation: 'Forest',
  illegal_dumping: 'Dumping',
  other: 'Other',
};

export default function IssueCard({ issue }) {
  const navigate = useNavigate();
  const color = STATUS_COLORS[issue.status] || '#64748b';

  const openIssue = () => navigate(`/issues/${issue._id}`);
  const openReporter = (event) => {
    event.stopPropagation();
    const key = issue.reporter?.username || issue.reporter?._id;
    if (key) navigate(`/profile/${key}`);
  };

  return (
    <div
      className="card"
      style={{ overflow: 'hidden', transition: 'box-shadow .2s, transform .2s', cursor: 'pointer' }}
      onClick={openIssue}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,.12)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = ''; e.currentTarget.style.transform = ''; }}
    >
      <div style={{ height: 180, background: '#f1f5f9', overflow: 'hidden', position: 'relative' }}>
        {issue.beforeImage?.url
          ? <img src={issue.beforeImage.url} alt="issue" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 40 }}>I</div>
        }
        <span style={{ position: 'absolute', top: 10, right: 10, background: color, color: '#fff', borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 700, textTransform: 'capitalize' }}>
          {issue.status?.replace('_', ' ')}
        </span>
        {issue.mlVerification?.isVerified && (
          <span style={{ position: 'absolute', top: 10, left: 10, background: '#16a34a', color: '#fff', borderRadius: 999, padding: '3px 10px', fontSize: 11, fontWeight: 700 }}>
            ML Verified
          </span>
        )}
      </div>

      <div style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
          <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 999, background: '#f1f5f9', color: '#475569', fontWeight: 700 }}>{CATEGORY_LABEL[issue.category] || 'Other'}</span>
          <h3 style={{ fontWeight: 700, fontSize: 15, color: '#1e293b', lineHeight: 1.3, flex: 1 }}>{issue.title}</h3>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#64748b', marginBottom: 8 }}>
          <FiMapPin size={11} />
          <span>{issue.location?.city || issue.location?.address || 'Location not specified'}</span>
        </div>

        {issue.reporter && (
          <button onClick={openReporter} style={{ border: 'none', background: 'transparent', color: '#16a34a', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, padding: 0, cursor: 'pointer', marginBottom: 10 }}>
            <FiUser size={11} /> @{issue.reporter.username || issue.reporter.name}
          </button>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: '#94a3b8' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><FiThumbsUp size={11} />{issue.upvotes?.length || 0}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><FiMessageCircle size={11} />{issue.comments?.length || 0}</span>
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11, color: '#94a3b8' }}>
            <FiClock size={10} />{formatDistanceToNow(new Date(issue.createdAt), { addSuffix: true })}
          </span>
        </div>
      </div>
    </div>
  );
}
