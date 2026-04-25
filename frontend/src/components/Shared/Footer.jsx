import React from 'react';
import { Link } from 'react-router-dom';
import { FiFeather, FiArrowRight, FiMapPin, FiUsers, FiAward, FiShield, FiMail } from 'react-icons/fi';

export default function Footer() {
  return (
    <footer style={{ background: 'linear-gradient(180deg,#0f172a 0%, #111827 100%)', color: '#94a3b8', padding: '64px 20px 28px', marginTop: 'auto', borderTop: '1px solid #1f2937' }}>
      <div style={{ maxWidth: 1240, margin: '0 auto' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr .9fr .9fr 1fr', gap: 28, alignItems: 'start' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <div style={{ background: 'linear-gradient(135deg,#16a34a,#22c55e)', borderRadius: 12, padding: '8px 10px', display: 'inline-flex' }}>
                <FiFeather size={18} color="#fff" />
              </div>
              <span style={{ fontWeight: 900, fontSize: 20, color: '#f8fafc' }}>DISHA</span>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.8, maxWidth: 460, color: '#cbd5e1' }}>
              Digital Intelligence for Sustainable Human Action. Report garbage, coordinate cleanup, verify impact with images, and turn local action into visible progress.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 20 }}>
              <Link to="/report" className="btn btn-primary" style={{ padding: '10px 16px', fontSize: 13 }}>
                <FiArrowRight /> Start Cleanup
              </Link>
              <Link to="/issues" className="btn btn-secondary" style={{ padding: '10px 16px', fontSize: 13, background: '#1f2937', color: '#f8fafc' }}>
                <FiMapPin /> Browse Issues
              </Link>
            </div>
          </div>

          <div>
            <h4 style={{ color: '#f1f5f9', fontWeight: 800, marginBottom: 14, fontSize: 14 }}>Platform</h4>
            {[
              ['Issues', '/issues', FiMapPin],
              ['Communities', '/communities', FiUsers],
              ['Leaderboard', '/leaderboard', FiAward],
              ['Report Cleanup', '/report', FiArrowRight],
            ].map(([label, to, Icon]) => (
              <Link key={to} to={to} style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', textDecoration: 'none', fontSize: 14, marginBottom: 10 }}>
                <Icon size={14} /> {label}
              </Link>
            ))}
          </div>

          <div>
            <h4 style={{ color: '#f1f5f9', fontWeight: 800, marginBottom: 14, fontSize: 14 }}>For Roles</h4>
            {[
              ['Community Members', '/communities', FiUsers],
              ['NGO / Authority', '/ngo', FiShield],
              ['Super Admin', '/admin-login', FiShield],
            ].map(([label, to, Icon]) => (
              <Link key={to} to={to} style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#cbd5e1', textDecoration: 'none', fontSize: 14, marginBottom: 10 }}>
                <Icon size={14} /> {label}
              </Link>
            ))}
          </div>

          <div>
            <h4 style={{ color: '#f1f5f9', fontWeight: 800, marginBottom: 14, fontSize: 14 }}>What DISHA Does</h4>
            <div style={{ display: 'grid', gap: 12 }}>
              {[
                'Geo-tagged issue reporting with photo evidence',
                'Cleanup verification with before/after comparison',
                'Community assignment and real-time notifications',
                'Rewards, badges, and impact tracking',
              ].map((item) => (
                <div key={item} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>
                  <FiMail size={14} color="#22c55e" style={{ marginTop: 4 }} />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginTop: 34, borderTop: '1px solid #1f2937', paddingTop: 22, fontSize: 12, color: '#94a3b8' }}>
          <span>© {new Date().getFullYear()} DISHA Platform. Built for cleaner streets and measurable cleanup.</span>
          <span>Report. Verify. Improve.</span>
        </div>
      </div>
    </footer>
  );
}