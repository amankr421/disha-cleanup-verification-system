import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowRight,
  FiChevronLeft,
  FiChevronRight,
  FiCheckCircle,
  FiGlobe,
  FiLayers,
  FiStar,
  FiZap,
} from 'react-icons/fi';
import api from '../utils/api';
import FieldGuide from './FieldGuide';
import Platform from './Platform';

const STEPS = [
  {
    step: '01',
    title: 'Report the issue',
    desc: 'Take a photo, add the location, and submit the garbage spot in a few seconds.',
  },
  {
    step: '02',
    title: 'Claim and clean',
    desc: 'A community member accepts the issue and uploads an after-photo once the area is cleaned.',
  },
  {
    step: '03',
    title: 'Verify and reward',
    desc: 'DISHA checks the before/after pair, verifies the cleanup, and updates points and ranks.',
  },
];

const HERO_IMAGES = [
  'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1472396961693-142e6e269027?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1473448912268-2022ce9509d8?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1473773508845-188df298d2d1?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1502082553048-f009c37129b9?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1920&q=80',
  'https://images.unsplash.com/photo-1518173946687-a4c8892bbd9f?auto=format&fit=crop&w=1920&q=80',
];

export default function Home() {
  const [stats, setStats] = useState({ issues: null, communities: null, users: null });
  const [heroIndex, setHeroIndex] = useState(0);

  const goPrevSlide = () => setHeroIndex((prev) => (prev - 1 + HERO_IMAGES.length) % HERO_IMAGES.length);
  const goNextSlide = () => setHeroIndex((prev) => (prev + 1) % HERO_IMAGES.length);

  useEffect(() => {
    Promise.all([
      api.get('/issues?limit=1').catch(() => ({ data: { total: null } })),
      api.get('/communities?limit=3').catch(() => ({ data: { total: null } })),
      api.get('/rankings/users?limit=4').catch(() => ({ data: { total: null } })),
    ]).then(([issues, comms, ranks]) => {
      setStats({
        issues: issues.data.total ?? null,
        communities: comms.data.total ?? null,
        users: ranks.data.total ?? null,
        groups: comms.data.data || [],
        leaders: ranks.data.data || [],
      });
    });
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % HERO_IMAGES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="disha-home">
      <section className="soft-grid" style={{
        position: 'relative',
        overflow: 'hidden',
        background: 'linear-gradient(180deg, #052e16 0%, #0f3d22 58%, #f8fafc 58%, #f8fafc 100%)',
        padding: '28px 20px 88px',
      }}>
        <div
          key={heroIndex}
          className="hero-bg-slide"
          style={{
            position: 'absolute',
            inset: 0,
            backgroundImage: `url(${HERO_IMAGES[heroIndex]})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center center',
            opacity: 0.46,
            transform: 'scale(1.03)',
          }}
        />
        <div style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(circle at 18% 18%, rgba(74,222,128,.18), transparent 20%), radial-gradient(circle at 82% 16%, rgba(255,255,255,.10), transparent 18%)',
          backgroundSize: 'cover',
          backgroundPosition: 'center bottom',
          opacity: 1,
        }} />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(3,20,11,.72) 0%, rgba(4,33,18,.60) 36%, rgba(6,43,23,.54) 56%, rgba(248,250,252,.08) 62%, rgba(248,250,252,.16) 100%)', pointerEvents: 'none' }} />
        <div style={{ maxWidth: 1240, margin: '0 auto' }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 20,
            flexWrap: 'wrap',
            marginBottom: 38,
            color: '#f0fdf4',
            position: 'relative',
            zIndex: 3,
          }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 44, height: 44, borderRadius: 14, background: 'rgba(255,255,255,.18)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FiGlobe size={20} color="#dcfce7" />
              </div>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', textShadow: '0 2px 8px rgba(0,0,0,.36)' }}>Community cleanup platform</div>
                <div style={{ fontSize: 12, opacity: .96, color: '#ffffff', textShadow: '0 2px 8px rgba(0,0,0,.36)' }}>From report to verified impact</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link to="/issues" className="btn btn-secondary" style={{ background: 'rgba(255,255,255,.22)', color: '#fff', border: '1px solid rgba(255,255,255,.28)', fontWeight: 700 }}>
                Live Issues <FiArrowRight />
              </Link>
              <Link to="/register" className="btn btn-primary" style={{ background: '#4ade80', color: '#052e16', fontWeight: 800 }}>
                Join the cleanup movement <FiZap />
              </Link>
            </div>
          </div>

          <div style={{ position: 'absolute', right: 32, bottom: 34, zIndex: 4, display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={goPrevSlide}
              aria-label="Previous hero slide"
              className="hero-slide-btn"
            >
              <FiChevronLeft size={20} />
            </button>
            <button
              type="button"
              onClick={goNextSlide}
              aria-label="Next hero slide"
              className="hero-slide-btn"
            >
              <FiChevronRight size={20} />
            </button>
          </div>

          <div className="hero-main-grid" style={{ display: 'grid', gridTemplateColumns: '1.05fr .95fr', gap: 28, alignItems: 'center', minHeight: 'calc(100vh - 150px)', position: 'relative', zIndex: 1 }}>
            <div style={{
              color: '#fff',
              maxWidth: 740,
              padding: '8px 6px 6px',
              position: 'relative',
              zIndex: 2,
              animation: 'heroFadeUp .8s ease both',
            }}>
              <div className="pill" style={{ marginBottom: 18, background: 'rgba(255,255,255,.12)', borderColor: 'rgba(255,255,255,.14)', boxShadow: '0 10px 24px rgba(0,0,0,.12)' }}>
                🌿 Clean streets, verified results, visible progress
              </div>
              <h1 style={{ fontSize: 'clamp(40px, 6vw, 72px)', fontWeight: 950, lineHeight: 0.98, letterSpacing: '-0.04em', margin: '0 0 18px', textShadow: '0 8px 26px rgba(0,0,0,.24)' }}>
                Make cleanup action <span style={{ color: '#7CFFA6' }}>simple</span>, <br />
                <span style={{ color: '#CFFFD8' }}>tracked</span>, and <span style={{ color: '#FFE28A' }}>rewarded</span>.
              </h1>
              <p style={{ fontSize: 18, lineHeight: 1.8, maxWidth: 620, color: 'rgba(248,255,249,.96)', marginBottom: 24, textShadow: '0 4px 18px rgba(0,0,0,.16)' }}>
                DISHA helps citizens report environmental issues, discover people doing real cleanup work, and track verified outcomes through profile activity and transparent moderation.
              </p>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 24, animation: 'heroFadeUp .95s ease both' }}>
                <Link to="/report" className="btn btn-primary" style={{ padding: '14px 24px', fontSize: 16, background: '#4ade80', color: '#052e16', boxShadow: '0 12px 24px rgba(74,222,128,.22)' }}>
                  Report Cleanup Issue <FiArrowRight />
                </Link>
                <Link to="/leaderboard" className="btn btn-secondary" style={{ padding: '14px 24px', fontSize: 16, background: 'rgba(255,255,255,.14)', color: '#fff', border: '1px solid rgba(255,255,255,.22)', boxShadow: '0 12px 24px rgba(0,0,0,.12)' }}>
                  See Leaderboard <FiStar />
                </Link>
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', animation: 'heroFadeUp 1.1s ease both' }}>
                {['Geo-tagged reports', 'Public user profiles', 'Verified cleanup'].map((item) => (
                  <div key={item} className="pill" style={{ fontSize: 13, background: 'rgba(255,255,255,.08)', borderColor: 'rgba(255,255,255,.12)' }}>
                    <FiCheckCircle size={14} color="#86efac" /> {item}
                  </div>
                ))}
              </div>
            </div>

            <div className="card glass-card" style={{ padding: 22, borderRadius: 24, boxShadow: '0 20px 48px rgba(15,23,42,.14)', animation: 'floatCard 6s ease-in-out infinite', backdropFilter: 'blur(16px)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15, color: '#0f172a' }}>Why people use DISHA</div>
                  <div style={{ fontSize: 13, color: '#64748b' }}>A cleaner workflow for public cleanup</div>
                </div>
                <div style={{ width: 44, height: 44, borderRadius: 14, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <FiLayers size={18} color="#16a34a" />
                </div>
              </div>

              <div style={{ display: 'grid', gap: 14 }}>
                {[
                  ['Track a garbage spot from report to closure', '01'],
                  ['Let local communities take ownership', '02'],
                  ['Verify with before/after photos and score impact', '03'],
                  ['Reward genuine cleanup effort visibly', '04'],
                ].map(([text, no]) => (
                  <div key={text} style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: 14, borderRadius: 16, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ width: 34, height: 34, borderRadius: 12, background: 'linear-gradient(135deg,#16a34a,#22c55e)', color: '#fff', fontWeight: 800, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{no}</div>
                    <div>
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 14 }}>{text}</div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>Designed for everyday users and local cleanup groups.</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 30, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14, position: 'relative', zIndex: 1 }} className="grid-3">
            {[
              ['Issues reported', stats.issues, '🗺️'],
              ['Communities active', stats.communities, '🤝'],
              ['Leaderboard users', stats.users, '🏆'],
            ].map(([label, value, emoji]) => (
              <div key={label} className="card glass-card" style={{ padding: 18, borderRadius: 18, textAlign: 'center' }}>
                <div style={{ fontSize: 24 }}>{emoji}</div>
                <div style={{ fontSize: 28, fontWeight: 900, color: '#0f172a', marginTop: 8 }}>{value ?? '—'}</div>
                <div style={{ fontSize: 13, color: '#64748b' }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section style={{ padding: '72px 20px', background: '#f8fafc' }}>
        <div style={{ maxWidth: 1240, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', marginBottom: 34 }}>
            <div className="pill" style={{ background: '#dcfce7', borderColor: '#bbf7d0', color: '#166534', marginBottom: 14 }}>
              How it works
            </div>
            <h2 className="section-title">A cleaner process for every cleanup</h2>
            <p className="section-subtitle" style={{ maxWidth: 780, margin: '12px auto 0' }}>
              The platform is intentionally simple: report the issue, claim it through the community, verify the cleanup, and reward the result.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 20 }} className="grid-3">
            {STEPS.map((item) => (
              <div key={item.step} className="card" style={{ padding: 24, borderRadius: 20, minHeight: 220 }}>
                <div style={{ width: 52, height: 52, borderRadius: 16, background: '#dcfce7', color: '#166534', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 16, marginBottom: 18 }}>
                  {item.step}
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', marginBottom: 10 }}>{item.title}</h3>
                <p style={{ color: '#64748b', lineHeight: 1.8, fontSize: 14 }}>{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Platform leaders={stats.leaders} />

      <FieldGuide groups={stats.groups} leaders={stats.leaders} />
    </div>
  );
}
