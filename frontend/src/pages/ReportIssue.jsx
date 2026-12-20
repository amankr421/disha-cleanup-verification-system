import './cloud-layout.css';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { GoogleMap, useJsApiLoader, Marker, Autocomplete } from '@react-google-maps/api';
import { MapContainer, TileLayer, CircleMarker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import toast from 'react-hot-toast';
import { FiUpload, FiMapPin, FiX, FiSearch } from 'react-icons/fi';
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

const GOOGLE_MAP_LIBRARIES = ['places'];

const parseAddressFromComponents = (components = []) => {
  const byType = (type) => components.find((c) => c.types?.includes(type))?.long_name || '';
  return {
    city: byType('locality') || byType('sublocality') || byType('administrative_area_level_3'),
    district: byType('administrative_area_level_2') || byType('administrative_area_level_3'),
    region: byType('administrative_area_level_1') || byType('state'),
    postalCode: byType('postal_code'),
  };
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
  const [form, setForm] = useState({ title: '', description: '', category: 'garbage', severity: 'medium', address: '', city: '', district: '', region: '', postalCode: '' });
  const [coords, setCoords]             = useState(null);
  const [beforeImage, setBeforeImage]   = useState(null);
  const [preview, setPreview]           = useState(null);
  const [communities, setCommunities]   = useState([]);
  const [allComms, setAllComms]         = useState([]);
  const [loading, setLoading]           = useState(false);
  const [geoLoading, setGeoLoading]     = useState(false);
  const [searchInput, setSearchInput]   = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [googleRuntimeError, setGoogleRuntimeError] = useState(false);
  const fileRef = useRef();
  const searchBoxRef = useRef(null);

  const mapsKey = (process.env.REACT_APP_GOOGLE_MAPS_KEY || '').trim();
  const { isLoaded, loadError } = useJsApiLoader({ googleMapsApiKey: mapsKey, libraries: GOOGLE_MAP_LIBRARIES });
  const useGoogleMap = Boolean(mapsKey) && !loadError && !googleRuntimeError;

  useEffect(() => {
    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      setGoogleRuntimeError(true);
      toast.error('Google Maps authorization failed. Switched to fallback map mode.');
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
    };
    return () => {
      window.gm_authFailure = prevAuthFailure;
    };
  }, []);

  // Load communities
  useEffect(() => {
    api.get('/communities?limit=50').then(r => setAllComms(r.data.data||[])).catch(()=>{});
  }, []);

  const reverseGeocodeGoogle = useCallback(async (lat, lng) => {
    try {
      if (!window.google?.maps) return null;
      const geocoder = new window.google.maps.Geocoder();
      const result = await geocoder.geocode({ location: { lat, lng } });
      const first = result?.results?.[0] || result?.[0] || null;
      if (!first) return null;
      const parsed = parseAddressFromComponents(first.address_components || []);
      return {
        address: first.formatted_address || '',
        ...parsed,
      };
    } catch {
      return null;
    }
  }, []);

  const reverseGeocodeOSM = useCallback(async (lat, lng) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
      const data = await res.json();
      const a = data?.address || {};
      return {
        address: data?.display_name || '',
        city: a.city || a.town || a.village || a.hamlet || '',
        district: a.county || a.state_district || '',
        region: a.state || a.region || '',
        postalCode: a.postcode || '',
      };
    } catch {
      return null;
    }
  }, []);

  const fillAddressFromCoords = useCallback(async (lat, lng) => {
    setGeoLoading(true);

    // Try Google first (if available), then fall back to OSM for missing data.
    const googleDetails = useGoogleMap ? await reverseGeocodeGoogle(lat, lng) : null;
    const osmDetails = await reverseGeocodeOSM(lat, lng);
    const merged = {
      address: googleDetails?.address || osmDetails?.address || '',
      city: googleDetails?.city || osmDetails?.city || '',
      district: googleDetails?.district || osmDetails?.district || '',
      region: googleDetails?.region || osmDetails?.region || '',
      postalCode: googleDetails?.postalCode || osmDetails?.postalCode || '',
    };

    if (merged.address || merged.city || merged.district || merged.region) {
      setForm((prev) => ({
        ...prev,
        address: merged.address || prev.address,
        city: merged.city || prev.city,
        district: merged.district || prev.district,
        region: merged.region || prev.region,
        postalCode: merged.postalCode || prev.postalCode,
      }));
    }

    setGeoLoading(false);
  }, [reverseGeocodeGoogle, reverseGeocodeOSM, useGoogleMap]);

  const pickLocation = useCallback(async (nextCoords) => {
    setCoords(nextCoords);
    await fillAddressFromCoords(nextCoords.lat, nextCoords.lng);
  }, [fillAddressFromCoords]);

  const onMapClick = useCallback(async (e) => {
    await pickLocation({ lat: e.latLng.lat(), lng: e.latLng.lng() });
  }, [pickLocation]);

  const handleLocate = () => {
    navigator.geolocation?.getCurrentPosition(
      async (p) => {
        await pickLocation({ lat: p.coords.latitude, lng: p.coords.longitude });
        toast.success('Location added and details autofilled');
      },
      () => toast.error('Location access denied')
    );
  };

  const onGooglePlaceChanged = async () => {
    const place = searchBoxRef.current?.getPlace?.();
    const lat = place?.geometry?.location?.lat?.();
    const lng = place?.geometry?.location?.lng?.();
    if (typeof lat !== 'number' || typeof lng !== 'number') return;

    const parsed = parseAddressFromComponents(place.address_components || []);
    setCoords({ lat, lng });
    setForm((prev) => ({
      ...prev,
      address: place.formatted_address || prev.address,
      city: parsed.city || prev.city,
      district: parsed.district || prev.district,
      region: parsed.region || prev.region,
      postalCode: parsed.postalCode || prev.postalCode,
    }));
    toast.success('Location selected from search');
  };

  const handleOSMSearch = async () => {
    const query = searchInput.trim();
    if (!query) return;
    setSearchLoading(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(query)}&limit=1`);
      const data = await res.json();
      if (!data?.length) {
        toast.error('No location found');
        setSearchLoading(false);
        return;
      }
      const first = data[0];
      const lat = Number(first.lat);
      const lng = Number(first.lon);
      await pickLocation({ lat, lng });
      toast.success('Location selected from search');
    } catch {
      toast.error('Search failed');
    } finally {
      setSearchLoading(false);
    }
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
        <div className="disha-report" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.08fr) minmax(0,.92fr)', gap: 28, alignItems: 'start' }}>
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
                {['city', 'district', 'region', 'postalCode'].map(k => (
                  <div key={k}>
                    <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>{k.charAt(0).toUpperCase()+k.slice(1)}</label>
                    <input
                      className="input"
                      placeholder={k === 'city' ? 'e.g. Gaya' : k === 'district' ? 'e.g. Patna' : k === 'region' ? 'e.g. Bihar' : 'e.g. 823001'}
                      value={form[k]}
                      onChange={e => setForm(p=>({...p,[k]:e.target.value}))}
                    />
                  </div>
                ))}
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>Address (Auto-filled)</label>
                  <input
                    className="input"
                    placeholder="Auto-filled from map click, current location, or search"
                    value={form.address}
                    onChange={e => setForm(p=>({...p,address:e.target.value}))}
                  />
                </div>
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
              <div style={{ marginBottom: 10 }}>
                {useGoogleMap && isLoaded ? (
                  <Autocomplete
                    onLoad={(autocomplete) => { searchBoxRef.current = autocomplete; }}
                    onPlaceChanged={onGooglePlaceChanged}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '8px 10px' }}>
                      <FiSearch size={14} color="#64748b" />
                      <input
                        className="input"
                        placeholder="Search location (area, road, landmark)"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        style={{ border: 'none', boxShadow: 'none', padding: 0, background: 'transparent' }}
                      />
                    </div>
                  </Autocomplete>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '8px 10px', flex: 1 }}>
                      <FiSearch size={14} color="#64748b" />
                      <input
                        className="input"
                        placeholder="Search location (fallback mode)"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        style={{ border: 'none', boxShadow: 'none', padding: 0, background: 'transparent' }}
                      />
                    </div>
                    <button type="button" className="btn btn-secondary" style={{ padding: '8px 12px', fontSize: 12 }} onClick={handleOSMSearch} disabled={searchLoading}>
                      {searchLoading ? 'Searching…' : 'Search'}
                    </button>
                  </div>
                )}
              </div>
              {coords && <p style={{ fontSize: 12, color: '#64748b', marginBottom: 8 }}>📌 {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}</p>}
              {geoLoading && <p style={{ fontSize: 12, color: '#16a34a', marginBottom: 8 }}>Fetching location details…</p>}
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
                      <OSMClickHandler onPick={pickLocation} />
                      {coords && (
                        <CircleMarker center={coords} radius={8} pathOptions={{ color: '#16a34a', fillColor: '#16a34a', fillOpacity: 0.9 }} />
                      )}
                    </MapContainer>
                }
              </div>
              {!useGoogleMap && (
                <p style={{ fontSize: 11, color: '#64748b', marginTop: 8 }}>
                  Google Maps unavailable (missing key / billing / referrer restriction). Using OpenStreetMap fallback.
                </p>
              )}
              <p style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>
                Use My Location, search a place, or click on the map to auto-fill address, city, district, and region.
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
