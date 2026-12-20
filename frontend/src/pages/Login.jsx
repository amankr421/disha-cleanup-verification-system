import api from '../utils/api';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { FiCheckCircle, FiEye, FiEyeOff, FiFeather } from 'react-icons/fi';

function AuthSplitLayout({ title, sub, note, leftTitle, leftCopy, highlights, leftBg, children }) {
  return (
    <div className="auth-shell">
      <div className="auth-frame">
        <div className="auth-left" style={{ backgroundImage: `url(${leftBg})` }}>
          <div className="auth-left-inner">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,.15)', border: '1px solid rgba(255,255,255,.22)', borderRadius: 999, padding: '8px 14px', marginBottom: 16, fontSize: 13, fontWeight: 700 }}>
              <FiFeather size={14} /> DISHA Ecosystem
            </div>
            <h2 style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.1, margin: '0 0 10px' }}>{leftTitle}</h2>
            <p style={{ maxWidth: 420, color: 'rgba(236,253,245,.92)', lineHeight: 1.8, fontSize: 15, marginBottom: 18 }}>{leftCopy}</p>

            <div style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
              {highlights.map((item) => (
                <div key={item} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.16)', borderRadius: 12, padding: '10px 12px', fontSize: 13 }}>
                  <FiCheckCircle size={14} style={{ marginTop: 2, flexShrink: 0 }} />
                  <span>{item}</span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.2)', borderRadius: 10, padding: '8px 12px', fontSize: 12, fontWeight: 700 }}>Realtime alerts</div>
              <div style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.2)', borderRadius: 10, padding: '8px 12px', fontSize: 12, fontWeight: 700 }}>ML verification</div>
              <div style={{ background: 'rgba(255,255,255,.14)', border: '1px solid rgba(255,255,255,.2)', borderRadius: 10, padding: '8px 12px', fontSize: 12, fontWeight: 700 }}>Community impact</div>
            </div>
          </div>
        </div>

        <div className="auth-right">
          <div className="auth-form-panel">
          <div className="auth-form-card">
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 52, background: 'linear-gradient(135deg,#16a34a,#15803d)', borderRadius: 14, marginBottom: 12 }}>
                <FiFeather size={24} color="#fff" />
              </div>
              <h1 style={{ fontSize: 24, fontWeight: 900, color: '#0f172a', marginBottom: 4 }}>{title}</h1>
              <p style={{ fontSize: 13, color: '#64748b' }}>{sub}</p>
            </div>

            {children}

            <div style={{ marginTop: 16, textAlign: 'center', fontSize: 12, color: '#64748b' }}>{note}</div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const { login, googleLogin } = useAuth();
  const navigate = useNavigate();

  const googleButton = React.useRef(null);
  React.useEffect(() => {
    const client_id = process.env.REACT_APP_GOOGLE_CLIENT_ID;
    if (!client_id || !googleButton.current) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => {
      if (!googleButton.current) return;
      const service = window.google.accounts.id;
      service.initialize({ client_id, callback: async ({ credential }) => {
        try { await googleLogin(credential); navigate('/dashboard'); }
        catch { toast.error('Google login failed'); }
      }});
      service.renderButton(googleButton.current, { theme: 'outline', size: 'large' });
    };
    document.head.appendChild(script);
    return () => script.remove();
  }, [googleLogin, navigate]);

  const handle = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(form.email, form.password);
      toast.success('Welcome back!');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login failed');
    } finally { setLoading(false); }
  };

  return (
    <AuthSplitLayout
      title="Welcome back"
      sub="Sign in to your DISHA account"
      note="Secure login powered by JWT and role-based access"
      leftTitle="Track real cleanup, not just uploads."
      leftCopy="Login to monitor your reports, get verification updates, and see your impact score move in real time."
      leftBg="https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=1400&q=80"
      highlights={[
        'Your own report timeline and status updates',
        'Reward points and badge progress visibility',
        'Notifications for claim, review, and verification',
      ]}
    >
      <form onSubmit={handle} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 6 }}>Email</label>
          <input className="input" type="email" required placeholder="you@example.com"
            value={form.email} onChange={e => setForm(p => ({ ...p, email: e.target.value }))} />
        </div>
        <div>
          <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 6 }}>Password</label>
          <div style={{ position: 'relative' }}>
            <input className="input" type={show ? 'text' : 'password'} required placeholder="••••••••"
              value={form.password} onChange={e => setForm(p => ({ ...p, password: e.target.value }))} style={{ paddingRight: 40 }} />
            <button type="button" onClick={() => setShow(!show)} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}>
              {show ? <FiEyeOff size={16}/> : <FiEye size={16}/>}
            </button>
          </div>
        </div>
        <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: 6, padding: '12px', justifyContent: 'center' }}>
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
        <p style={{ textAlign: 'center', fontSize: 13, color: '#94a3b8' }}>
          {process.env.REACT_APP_CLOUDFLARE === 'true' && <><Link to="/forgot-password">Forgot password?</Link><br /></>}
          Don't have an account? <Link to="/register" style={{ color: '#16a34a', fontWeight: 700, textDecoration: 'none' }}>Join DISHA</Link>
        </p>
      </form>
      <div ref={googleButton} />
    </AuthSplitLayout>
  );
}

export function Register() {
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '', confirmPassword: '' });
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();
  const passwordsMismatch = form.confirmPassword.length > 0 && form.password !== form.confirmPassword;

  const handle = async (e) => {
    e.preventDefault();
    if (form.password.length < 6) return toast.error('Password must be at least 6 characters');
    if (form.password !== form.confirmPassword) return toast.error('Passwords do not match');
    setLoading(true);
    try {
      await register(form.name, form.username, form.email, form.password);
      toast.success('Account created! Welcome to DISHA 🌿');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registration failed');
    } finally { setLoading(false); }
  };

  return (
    <AuthSplitLayout
      title="Join DISHA"
      sub="Create your account and start cleanup action"
      note="By signing up, you can report issues and track verified impact"
      leftTitle="Turn local concern into visible change."
      leftCopy="Build your profile, report environmental issues, and collaborate with communities that actually solve them."
      leftBg="https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=1400&q=80"
      highlights={[
        'Quick photo-first issue reporting flow',
        'Community-powered cleanup coordination',
        'Verified results with points and leaderboard ranking',
      ]}
    >
      <form onSubmit={handle} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {[['Name','text','Full name','name'],['Username','text','unique_username','username'],['Email','email','you@example.com','email'],['Password','password','Min. 6 characters','password'],['Confirm Password','password','Re-enter password','confirmPassword']].map(([label,type,placeholder,key]) => (
          <div key={key}>
            <label style={{ fontSize: 13, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 6 }}>{label}</label>
            <input className="input" type={type} required placeholder={placeholder}
              value={form[key]} onChange={e => setForm(p => ({ ...p, [key]: e.target.value }))} />
          </div>
        ))}
        {passwordsMismatch && <p style={{ margin: 0, fontSize: 12, color: '#dc2626' }}>Password and Confirm Password must match.</p>}
        <button className="btn btn-primary" type="submit" disabled={loading || passwordsMismatch} style={{ marginTop: 6, padding: '12px', justifyContent: 'center' }}>
          {loading ? 'Creating account...' : 'Create Account'}
        </button>
        <p style={{ textAlign: 'center', fontSize: 13, color: '#94a3b8' }}>
          Already a member? <Link to="/login" style={{ color: '#16a34a', fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
        </p>
      </form>
    </AuthSplitLayout>
  );
}

export default Login;

export function Recovery({ reset }) {
  const [token] = useState(() => window.location.hash.slice(1));
  const [message, setMessage] = useState('');
  const navigate = useNavigate();
  React.useEffect(() => {
    if (reset && window.location.hash) window.history.replaceState(null, '', window.location.pathname);
  }, [reset]);
  async function submit(event) {
    event.preventDefault();
    const value = event.currentTarget.elements.valueField.value;
    try {
      const res = reset ? await api.post('/auth/reset-password', {token,password:value}) : await api.post('/auth/forgot-password',{email:value});
      if(reset) { localStorage.removeItem('disha_token'); toast.success(res.data.message); navigate('/login'); }
      else setMessage(res.data.message);
    } catch (e) { setMessage(e.response?.data?.message || 'Email recovery unavailable'); }
  }
  return <div className="card" style={{maxWidth:420,margin:'60px auto',padding:24}}>
    <h2>{reset?'Reset password':'Forgot password?'}</h2>
    <form onSubmit={submit}>
      <input className="input" name="valueField" type={reset?'password':'email'} placeholder={reset?'New password':'Email'} autoComplete={reset?'new-password':'email'} required />
      <button type="submit" className="btn btn-primary" style={{margin:'16px 0'}}>{reset?'Save password':'Send reset link'}</button>
    </form>
    <p role="status">{message}</p><Link to="/login">Back to login</Link>
  </div>;
}
