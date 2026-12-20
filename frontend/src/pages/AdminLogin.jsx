import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FiFeather, FiEye, FiEyeOff, FiShield } from 'react-icons/fi';

import { useAuth } from '../context/AuthContext';

export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);

  const { user, login, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user?.role === 'platform_admin') {
      navigate('/admin', { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const loggedInUser = await login(email, password);
      if (loggedInUser.role !== 'platform_admin') {
        logout();
        toast.error('Access denied: platform admin credentials required');
        return;
      }
      toast.success('Admin login successful');
      navigate('/admin');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Admin login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#eef7f2', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div className="card" style={{ width: '100%', maxWidth: 430, padding: '38px 34px' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ width: 56, height: 56, borderRadius: 14, margin: '0 auto 12px', background: 'linear-gradient(135deg,#0f172a,#14532d)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FiShield size={28} color="#bbf7d0" />
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#0f172a' }}>Admin Access</h1>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#64748b' }}>Only platform admins can sign in here.</p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 6 }}>Admin Email</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.org" />
          </div>

          <div>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 6 }}>Password</label>
            <div style={{ position: 'relative' }}>
              <input
                className="input"
                type={show ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{ paddingRight: 42 }}
              />
              <button
                type="button"
                onClick={() => setShow((p) => !p)}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: '#94a3b8', cursor: 'pointer' }}
              >
                {show ? <FiEyeOff size={16} /> : <FiEye size={16} />}
              </button>
            </div>
          </div>

          <button className="btn btn-primary" type="submit" disabled={loading} style={{ justifyContent: 'center', padding: '12px' }}>
            {loading ? 'Signing in...' : 'Login to Admin Panel'}
          </button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 13 }}>
          <Link to="/login" style={{ color: '#16a34a', textDecoration: 'none', fontWeight: 600 }}>User Login</Link>
          <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Back to Home</Link>
        </div>
      </div>
    </div>
  );
}
