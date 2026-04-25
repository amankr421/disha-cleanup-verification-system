import React from 'react';
import { Link } from 'react-router-dom';
import { FiUsers, FiCheckCircle, FiStar } from 'react-icons/fi';

export default function CommunityCard({ community, onJoin, isMember }) {
  return (
    <div className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: 14, minHeight: 255 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 60, height: 60, borderRadius: 16, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 28, color: '#16a34a', flexShrink: 0 }}>
          {community.avatar
            ? <img src={community.avatar} alt="" style={{ width: '100%', height: '100%', borderRadius: 16, objectFit: 'cover' }} />
            : community.name?.[0]?.toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Link to={`/communities/${community._id}`} style={{ fontWeight: 800, fontSize: 33/2, color: '#0f172a', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {community.name}
            </Link>
            {community.isVerified && <FiCheckCircle size={14} color="#16a34a" />}
          </div>
          <div style={{ fontSize: 15/1.2, color: '#64748b', marginTop: 2 }}>
            {community.type?.replace('_', ' ')}
            {community.regions?.length > 0 && ` · ${community.regions.slice(0,2).join(', ')}`}
          </div>
        </div>
        {community.stats?.rank <= 10 && community.stats?.rank > 0 && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 3, background: '#fef9c3', color: '#a16207', borderRadius: 999, padding: '2px 8px', fontSize: 11, fontWeight: 700 }}>
            <FiStar size={11}/>#{community.stats.rank}
          </span>
        )}
      </div>
      <p style={{ fontSize: 16/1.2, color: '#475569', lineHeight: 1.65, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: 60 }}>
        {community.description}
      </p>

      {!isMember && (
        <div style={{ fontSize: 12, color: '#0f766e', background: '#ecfeff', border: '1px solid #bae6fd', borderRadius: 10, padding: '8px 10px' }}>
          Join this community to collaborate on cleanup drives and faster issue resolution in your area.
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: '#94a3b8' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><FiUsers size={12}/>{community.stats?.totalMembers || 0} members</span>
          <span>✓ {community.stats?.cleanupsCompleted || 0} cleanups</span>
        </div>
        {onJoin && !isMember && (
          <button onClick={() => onJoin(community._id)} className="btn btn-primary" style={{ padding: '8px 18px', fontSize: 14, fontWeight: 700 }}>
            Join
          </button>
        )}
        {isMember && (
          <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 600 }}>✓ Member</span>
        )}
      </div>
    </div>
  );
}
