import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../context/NotificationContext';
import api from '../../utils/api';
import {
  FiFeather, FiMapPin, FiUsers, FiAward, FiBell,
  FiUser, FiLogOut, FiPlus, FiMenu, FiX, FiShield, FiHome, FiLayers, FiSearch, FiSettings
} from 'react-icons/fi';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { unreadCount }  = useNotifications() || {};
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchRef = useRef(null);

  const handleLogout = () => { logout(); navigate('/'); setUserMenu(false); setOpen(false); };
  const closeMenus = () => {
    setUserMenu(false);
    setOpen(false);
  };

  useEffect(() => {
    const delay = setTimeout(async () => {
      const q = searchTerm.trim().replace(/^@+/, '');
      if (q.length < 2) {
        setSearchResults([]);
        setSearchLoading(false);
        return;
      }

      setSearchLoading(true);
      try {
        const res = await api.get(`/users/search?username=${encodeURIComponent(q)}`);
        setSearchResults(res.data.data || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 250);

    return () => clearTimeout(delay);
  }, [searchTerm]);

  useEffect(() => {
    const closeOnOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchResults([]);
      }
    };

    document.addEventListener('mousedown', closeOnOutside);
    return () => document.removeEventListener('mousedown', closeOnOutside);
  }, []);

  const goToProfile = (username) => {
    setSearchTerm('');
    setSearchResults([]);
    navigate(`/profile/${username}`);
  };

  const navLink = ({ isActive }) => ({
    fontWeight: isActive ? 700 : 600,
    color: isActive ? '#065f46' : '#334155',
    textDecoration: 'none',
    fontSize: 13,
    padding: '9px 12px',
    borderRadius: 999,
    background: isActive ? 'linear-gradient(135deg,#dcfce7,#bbf7d0)' : 'transparent',
    transition: 'all .22s ease',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    border: isActive ? '1px solid #86efac' : '1px solid transparent',
  });

  return (
    <nav style={{ background: 'linear-gradient(180deg, rgba(255,255,255,.96), rgba(248,250,252,.92))', backdropFilter: 'blur(14px)', borderBottom: '1px solid rgba(226,232,240,.9)', position: 'sticky', top: 0, zIndex: 100, boxShadow: '0 8px 26px rgba(15,23,42,.06)' }}>
      <div style={{ maxWidth: 1420, margin: '0 auto', padding: '0 14px', minHeight: 78, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>

        {/* Logo */}
        <Link to="/" onClick={closeMenus} style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', flexShrink: 0, paddingRight: 6 }}>
          <div style={{ background: 'linear-gradient(135deg,#16a34a,#15803d)', borderRadius: 12, padding: '7px 10px', display: 'flex', alignItems: 'center', boxShadow: '0 6px 14px rgba(22,163,74,.28)' }}>
            <FiFeather size={20} color="#fff" />
          </div>
          <div>
            <span style={{ fontWeight: 900, fontSize: 20, color: '#1e293b', display: 'block', lineHeight: 1 }}>DISHA</span>
            <span style={{ fontSize: 11, color: '#16a34a', fontWeight: 600 }}>Cleanups that count</span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flex: 1, justifyContent: 'flex-start', minWidth: 0 }} className="desktop-nav">
          <NavLink to="/"            style={navLink}><FiHome size={14}/> Home</NavLink>
          <NavLink to="/issues"      style={navLink}><FiMapPin size={14}/> Issues</NavLink>
          <NavLink to="/communities" style={navLink}><FiUsers size={14}/> Communities</NavLink>
          <NavLink to="/leaderboard" style={navLink}><FiAward size={14}/> Leaderboard</NavLink>
          <NavLink to="/report"      style={navLink}><FiLayers size={14}/> Report</NavLink>
          {user?.role === 'ngo' || user?.role === 'platform_admin'
            ? <NavLink to="/ngo" style={navLink}>NGO</NavLink> : null}
          {user?.role === 'platform_admin'
            ? <NavLink to="/admin" style={navLink}><FiShield size={14}/> Admin</NavLink> : null}
        </div>

        <div ref={searchRef} style={{ position: 'relative', width: 300, marginLeft: 6 }} className="desktop-nav">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', border: '1px solid #dbeafe', borderRadius: 14, padding: '9px 11px', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.7)' }}>
            <FiSearch size={15} color="#94a3b8" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search username or name..."
              style={{ border: 'none', outline: 'none', background: 'transparent', width: '100%', fontSize: 13, color: '#0f172a' }}
            />
          </div>
          {(searchTerm.trim().length >= 2 || searchLoading) && (
            <div style={{ position: 'absolute', top: 44, left: 0, right: 0, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 12px 24px rgba(15,23,42,.12)', overflow: 'hidden', zIndex: 250 }}>
              {searchLoading ? (
                <div style={{ padding: '12px 14px', fontSize: 12, color: '#64748b' }}>Searching...</div>
              ) : searchResults.length === 0 ? (
                <div style={{ padding: '12px 14px', fontSize: 12, color: '#64748b' }}>No user found</div>
              ) : (
                searchResults.map((u) => (
                  <button
                    key={u._id}
                    onClick={() => goToProfile(u.username)}
                    style={{ width: '100%', border: 'none', background: 'transparent', textAlign: 'left', padding: '10px 14px', display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer' }}
                  >
                    <div style={{ width: 30, height: 30, borderRadius: '50%', background: '#dcfce7', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, overflow: 'hidden' }}>
                      {u.avatar ? <img src={u.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : u.name?.[0]}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{u.name}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>@{u.username}</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Side */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {user ? (
            <>
              <Link to="/report" className="btn btn-primary" style={{ padding: '9px 16px', fontSize: 13, borderRadius: 999, boxShadow: '0 6px 16px rgba(22,163,74,.26)' }}>
                <FiPlus /> Report
              </Link>
              <Link to="/dashboard" title="Notifications" style={{ position: 'relative', color: '#475569', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 40, height: 40, borderRadius: 999, background: '#f8fafc', border: '1px solid #dbeafe' }}>
                <FiBell size={20} />
                {unreadCount > 0 && (
                  <span style={{ position: 'absolute', top: -4, right: -4, background: '#ef4444', color: '#fff', borderRadius: '50%', width: 16, height: 16, fontSize: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>
              <div style={{ position: 'relative' }}>
                <button onClick={() => setUserMenu(!userMenu)} style={{ background: '#f8fafc', border: '1px solid #dbeafe', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, padding: 4, borderRadius: 999, boxShadow: '0 2px 8px rgba(15,23,42,.06)' }}>
                  {user.avatar
                    ? <img src={user.avatar} alt="" style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover' }} />
                    : <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'linear-gradient(135deg,#16a34a,#22c55e)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700, fontSize: 13 }}>{user.name?.[0]?.toUpperCase()}</div>
                  }
                </button>
                {userMenu && (
                  <div style={{ position: 'absolute', right: 0, top: 48, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 10, minWidth: 220, boxShadow: '0 16px 32px rgba(15,23,42,.12)', zIndex: 200 }}>
                    <div style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9', marginBottom: 4 }}>
                      <div style={{ fontWeight: 800, fontSize: 14, color: '#0f172a' }}>{user.name}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>@{user.username || 'user'} · {user.stats?.totalPoints || 0} pts</div>
                    </div>
                    <Link to={`/profile/${user.username || user._id}`} onClick={closeMenus} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, textDecoration: 'none', color: '#1e293b', fontSize: 13 }}><FiUser size={14}/> Profile</Link>
                    <Link to="/dashboard" onClick={closeMenus} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, textDecoration: 'none', color: '#1e293b', fontSize: 13 }}><FiBell size={14}/> Dashboard</Link>
                    <Link to="/settings" onClick={closeMenus} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, textDecoration: 'none', color: '#1e293b', fontSize: 13 }}><FiSettings size={14}/> Settings</Link>
                    {user?.role === 'platform_admin' && (
                      <Link to="/admin" onClick={closeMenus} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, textDecoration: 'none', color: '#1e293b', fontSize: 13 }}><FiShield size={14}/> Admin Panel</Link>
                    )}
                    <button onClick={handleLogout} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 12, background: '#fef2f2', border: 'none', cursor: 'pointer', color: '#ef4444', fontSize: 13, marginTop: 4 }}><FiLogOut size={14}/> Logout</button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Link to="/login"    className="btn btn-secondary" style={{ padding: '9px 16px', fontSize: 13 }}>Login</Link>
              <Link to="/register" className="btn btn-primary"   style={{ padding: '9px 16px', fontSize: 13 }}>Join DISHA</Link>
            </>
          )}
          <button onClick={() => setOpen(!open)} style={{ background: '#f8fafc', border: '1px solid #dbeafe', cursor: 'pointer', display: 'none', width: 42, height: 42, borderRadius: 12 }} className="mobile-menu-btn">
            {open ? <FiX size={22}/> : <FiMenu size={22}/>}
          </button>
        </div>
      </div>

      {open && (
        <div className="mobile-nav" style={{ display: 'none', borderTop: '1px solid #e2e8f0', background: '#fff' }}>
          <div style={{ maxWidth: 1240, margin: '0 auto', padding: '12px 20px 18px', display: 'grid', gap: 8 }}>
            <NavLink to="/" onClick={closeMenus} style={navLink}><FiHome size={14}/> Home</NavLink>
            <NavLink to="/issues" onClick={closeMenus} style={navLink}><FiMapPin size={14}/> Issues</NavLink>
            <NavLink to="/communities" onClick={closeMenus} style={navLink}><FiUsers size={14}/> Communities</NavLink>
            <NavLink to="/leaderboard" onClick={closeMenus} style={navLink}><FiAward size={14}/> Leaderboard</NavLink>
            <NavLink to="/report" onClick={closeMenus} style={navLink}><FiLayers size={14}/> Report Cleanup</NavLink>
            {!user ? (
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <Link to="/login" onClick={closeMenus} className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>Login</Link>
                <Link to="/register" onClick={closeMenus} className="btn btn-primary" style={{ flex: 1, justifyContent: 'center' }}>Join DISHA</Link>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </nav>
  );
}