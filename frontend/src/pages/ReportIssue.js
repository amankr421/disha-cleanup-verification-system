import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleMap, useJsApiLoader, Marker } from '@react-google-maps/api';
import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import toast from 'react-hot-toast';
import { FiUpload, FiMapPin, FiX } from 'react-icons/fi';
import api from '../utils/api';

const CATEGORIES = ['garbage','water_pollution','air_pollution','deforestation','illegal_dumping','other'];
const SEVERITIES  = ['low','medium','high','critical'];
const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };

const CATEGORY_LABELS = {
  garbage: 'Garbage',
  water_pollution: 'Water pollution',
  air_pollution: 'Air pollution',
  deforestation: 'Deforestation',
  illegal_dumping: 'Illegal dumping',
  other: 'Other',
};

const SEVERITY_LABELS = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

function OSMClickHandler({ onPick }) {
  useMapEvents({
    click(e) {
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

export default function ReportIssue() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: '', description: '', category: 'garbage', severity: 'medium', address: '', city: '', district: '', region: '' });
  const [coords, setCoords]             = useState(null);
  const [beforeImage, setBeforeImage]   = useState(null);
  const [preview, setPreview]           = useState(null);
  const [communities, setCommunities]   = useState([]);
  const [allComms, setAllComms]         = useState([]);
  const [loading, setLoading]           = useState(false);
  const fileRef = useRef();

  const mapsKey = (process.env.REACT_APP_GOOGLE_MAPS_KEY || '').trim();
  const { isLoaded, loadError } = useJsApiLoader({ googleMapsApiKey: mapsKey });
  const useGoogleMap = Boolean(mapsKey) && !loadError;

  // Load communities
  useEffect(() => {
    api.get('/communities?limit=50').then(r => setAllComms(r.data.data||[])).catch(()=>{});
  }, []);

  const onMapClick = useCallback((e) => {
    setCoords({ lat: e.latLng.lat(), lng: e.latLng.lng() });
  }, []);

  const handleLocate = () => {
    navigator.geolocation?.getCurrentPosition(p => setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => toast.error('Location access denied'));
  };

  const handleFile = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 10*1024*1024) return toast.error('Image must be under 10MB');
    setBeforeImage(f);
    setPreview(URL.createObjectURL(f));
  };

  const toggleCommunity = (id) => {
    setCommunities(prev => prev.includes(id) ? prev.filter(c=>c!==id) : [...prev, id]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!beforeImage) return toast.error('Before image is required');
    if (!coords)      return toast.error('Please pin the location on the map');
    setLoading(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k,v]) => fd.append(k, v));
      fd.append('lat', coords.lat);
      fd.append('lng', coords.lng);
      fd.append('image', beforeImage);
      if (communities.length) fd.append('taggedCommunities', JSON.stringify(communities));
      const res = await api.post('/issues', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Issue reported successfully! 🎉');
      navigate(`/issues/${res.data.data._id}`);
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to report issue'); }
    finally { setLoading(false); }
  };

  return (
    <div style={{ maxWidth: 1180, margin: '0 auto', padding: '36px 22px 48px' }}>
      <div style={{ marginBottom: 22 }}>
        <h1 className="page-title" style={{ fontSize: 30, marginBottom: 6 }}>Report Environmental Issue</h1>
        <p className="page-sub" style={{ fontSize: 15, maxWidth: 720, marginBottom: 0 }}>Document a pollution or environmental problem with geo-tagged evidence, clear details, and a before image.</p>
      </div>

      <form onSubmit={handleSubmit}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.08fr .92fr', gap: 28, alignItems: 'start' }}>
          {/* Left */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="card" style={{ padding: '26px 24px' }}>
              <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 16 }}>📝 Issue Details</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>Title *</label>
                  <input className="input" required placeholder="e.g. Garbage dumped near Ganga river bank" value={form.title} onChange={e => setForm(p=>({...p,title:e.target.value}))} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>Description *</label>
                  <textarea className="input" required rows={5} placeholder="Example: Waste is piling up beside the market road, the smell is strong, and the area needs urgent cleaning." value={form.description} onChange={e => setForm(p=>({...p,description:e.target.value}))} style={{ resize: 'vertical', minHeight: 120 }} />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>Category</label>
                    <select className="input" value={form.category} onChange={e => setForm(p=>({...p,category:e.target.value}))}>
                      {CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>Severity</label>
                    <select className="input" value={form.severity} onChange={e => setForm(p=>({...p,severity:e.target.value}))}>
                      {SEVERITIES.map(s => <option key={s} value={s}>{SEVERITY_LABELS[s]}</option>)}
                    </select>
                  </div>
                </div>
                {['city','district','region'].map(k => (
                  <div key={k}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>{k.charAt(0).toUpperCase()+k.slice(1)}</label>
                    <input
                      className="input"
                      placeholder={k === 'city' ? 'e.g. Gaya' : k === 'district' ? 'e.g. Patna' : 'e.g. Bihar'}
                      value={form[k]}
                      onChange={e => setForm(p=>({...p,[k]:e.target.value}))}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Before Image */}
            <div className="card" style={{ padding: '26px 24px' }}>
              <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 16 }}>📷 Before Image *</h3>
              {preview
                ? <div style={{ position: 'relative' }}>
                    <img src={preview} alt="preview" style={{ width: '100%', borderRadius: 14, maxHeight: 280, objectFit: 'cover' }} />
                    <button type="button" onClick={() => { setPreview(null); setBeforeImage(null); }}
                      style={{ position: 'absolute', top: 8, right: 8, background: '#ef4444', border: 'none', borderRadius: '50%', width: 28, height: 28, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                      <FiX size={14}/>
                    </button>
                  </div>
                : <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '32px 20px', border: '2px dashed #dcfce7', borderRadius: 10, cursor: 'pointer', background: '#f0fdf4' }}>
                    <FiUpload size={28} color="#16a34a" style={{ marginBottom: 8 }}/>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#16a34a' }}>Click to upload before image</span>
                    <span style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>Example: garbage pile, polluted water, dumping site</span>
                    <span style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>JPG, PNG, WebP — max 10MB</span>
                    <input type="file" ref={fileRef} accept="image/*" onChange={handleFile} style={{ display: 'none' }} />
                  </label>
              }
            </div>

            {/* Tag Communities */}
            {allComms.length > 0 && (
              <div className="card" style={{ padding: '26px 24px' }}>
                <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 10 }}>🏘️ Tag Communities</h3>
                <p style={{ fontSize: 12, color: '#94a3b8', marginBottom: 12 }}>Example: tag a local cleanup group to notify them instantly</p>
                <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 2 }}>
                  {allComms.map(c => (
                    <label key={c._id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '6px 8px', borderRadius: 8, background: communities.includes(c._id) ? '#f0fdf4' : 'transparent' }}>
                      <input type="checkbox" checked={communities.includes(c._id)} onChange={() => toggleCommunity(c._id)} />
                      <span style={{ fontSize: 13, fontWeight: communities.includes(c._id) ? 600 : 400 }}>{c.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Map */}
          <div>
            <div className="card" style={{ padding: '26px 24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ fontSize: 16, fontWeight: 800 }}>📍 Pin Location *</h3>
                <button type="button" onClick={handleLocate} className="btn btn-secondary" style={{ padding: '6px 14px', fontSize: 12 }}>
                  <FiMapPin size={12}/> Use My Location
                </button>
              </div>
              {coords && <p style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>📌 {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}</p>}
              <div style={{ height: 470, borderRadius: 16, overflow: 'hidden', background: '#f1f5f9' }}>
                {useGoogleMap && isLoaded
                  ? <GoogleMap mapContainerStyle={{ width: '100%', height: '100%' }} center={coords || DEFAULT_CENTER} zoom={coords ? 14 : 5} onClick={onMapClick}>
                      {coords && <Marker position={coords} />}
                    </GoogleMap>
                  : <MapContainer
                      center={coords || DEFAULT_CENTER}
                      zoom={coords ? 14 : 5}
                      style={{ width: '100%', height: '100%' }}
                    >
                      <TileLayer
                        attribution='&copy; OpenStreetMap contributors'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      <OSMClickHandler onPick={setCoords} />
                      {coords && (
                        <CircleMarker center={coords} radius={8} pathOptions={{ color: '#16a34a', fillColor: '#16a34a', fillOpacity: 0.9 }} />
                      )}
                    </MapContainer>
                }
              </div>
              {!useGoogleMap && (
                <p style={{ fontSize: 11, color: '#64748b', marginTop: 8 }}>
                  Google Maps key invalid/missing, using OpenStreetMap fallback.
                </p>
              )}
              <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>
                Click on the map to pin the exact issue location. Example: near bus stand, river bank, market road.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 18, padding: '16px', fontSize: 15, justifyContent: 'center', borderRadius: 14, boxShadow: '0 12px 24px rgba(22,163,74,.18)' }}
            >
              {loading ? 'Submitting…' : '🚀 Submit Issue Report'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
