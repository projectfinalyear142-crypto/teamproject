import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Crosshair, LockKeyhole, MapPin, Search, ShieldCheck, Sparkles, UsersRound } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import Logo from '../components/Logo';
import SkillTagsInput from '../components/SkillTagsInput';
import { Button } from '../components/UI';
import { useAuth } from '../context/AuthContext';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../constants';
import { api } from '../api/client';

const CITY_ONLY = new Set(['bangalore', 'bengaluru', 'hyderabad', 'vijayawada', 'chennai', 'mumbai', 'delhi', 'pune', 'kolkata']);

export default function AuthPage({ mode = 'login' }) {
  const isRegister = mode === 'register';
  const navigate = useNavigate();
  const { login, register, preview } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', areaLabel: '' });
  const [contributions, setContributions] = useState({ skilled: { enabled: false, skills: [] }, general: false });
  const [locationMethod, setLocationMethod] = useState('locality');
  const [localityQuery, setLocalityQuery] = useState('');
  const [localityResults, setLocalityResults] = useState([]);
  const [selectedLocality, setSelectedLocality] = useState(null);
  const [searching, setSearching] = useState(false);
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState('');
  const [locationError, setLocationError] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const update = (key, value) => { setForm((old) => ({ ...old, [key]: value })); setError(''); };
  const setLocationFeedback = (message, isError = false) => { setLocationMessage(message); setLocationError(isError); };

  const search = async () => {
    const query = localityQuery.trim();
    if (query.length < 2) { setLocationFeedback('Enter a locality, neighbourhood, or village to search.', true); return; }
    if (CITY_ONLY.has(query.toLowerCase())) { setLocationFeedback('Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.', true); return; }
    setSearching(true); setLocationFeedback(''); setSelectedLocality(null);
    try {
      const result = await api.get(`/location/search?q=${encodeURIComponent(query)}`);
      setLocalityResults(result.results || []);
      if (!result.results?.length) setLocationFeedback(result.fallback || 'No matching locality found. Try adding your city or state, or use My Current Location instead.', true);
    } catch (err) { setLocalityResults([]); setLocationFeedback(err.message, true); }
    finally { setSearching(false); }
  };
  const selectLocality = (place) => { setSelectedLocality(place); setLocationMethod('locality'); setLocationFeedback(`${place.displayName} selected. Neighbours who choose this same locality will share your community.`); setError(''); };
  const locate = () => {
    setLocationFeedback('');
    if (!navigator.geolocation) { setLocationFeedback('This browser does not support geolocation. Choose a known locality or use the demo location in preview mode.', true); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      setLocationMethod('gps');
      setLocationFeedback('GPS location received. Your individual community will have a 2 km radius; exact coordinates stay private.');
      setLocating(false);
    }, (geoError) => {
      setLocationFeedback(geoError.code === 1 ? 'Location permission was declined. Choose a known locality or allow location access in your browser settings.' : 'We could not retrieve your location. Try again or choose a known locality.', true);
      setLocating(false);
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  };
  const useDemoLocation = () => { setCoords({ latitude: 12.9718, longitude: 77.5948 }); setLocationMethod('gps'); setForm((old) => ({ ...old, areaLabel: old.areaLabel || 'Demo neighbourhood' })); setLocationFeedback('Demo GPS location selected. This is not your real address.'); };

  const finish = async (callback) => {
    setLoading(true); setError('');
    try { await callback(); navigate('/app'); } catch (err) { setError(err.message); } finally { setLoading(false); }
  };
  const submit = (event) => {
    event.preventDefault();
    if (!isRegister) { finish(() => login({ email: form.email, password: form.password })); return; }
    if (locationMethod === 'locality' && !selectedLocality) { setError('Search for and select your specific residential locality, or choose Use My Current Location.'); return; }
    if (locationMethod === 'gps' && !coords) { setError('Use My Current Location or select a recognized locality before continuing.'); return; }
    const location = locationMethod === 'locality'
      ? { locationMethod, localityPlaceId: selectedLocality.placeId, localityQuery }
      : { locationMethod, ...coords };
    finish(() => register({ ...form, ...location, contributions }));
  };
  const demoLogin = (account) => finish(() => login({ email: account.email, password: DEMO_PASSWORD }));

  return <div className="auth-page"><div className="auth-aside"><div className="auth-aside-top"><Logo light /><Link to="/" className="auth-back"><ArrowLeft size={15} />Back to home</Link></div><div className="auth-aside-copy"><p className="eyebrow">A LITTLE CLOSER TO EACH OTHER</p><h1>{isRegister ? <>Your neighbourhood<br /><span>starts with you.</span></> : <>Good to see<br /><span>you again.</span></>}</h1><p>{isRegister ? 'Create your own local circle and discover a more connected way to live.' : 'Your local circle is waiting. Sign in to see what’s happening around you.'}</p></div><div className="auth-aside-points"><div><span><UsersRound size={18} /></span><p><strong>People, not profiles</strong>Connect with real neighbours nearby.</p></div><div><span><ShieldCheck size={18} /></span><p><strong>Privacy is the default</strong>Your exact address is never public.</p></div><div><span><Sparkles size={18} /></span><p><strong>Help, your way</strong>Offer a skill, a hand, or simply ask.</p></div></div><div className="auth-aside-footer">© 2026 HelpGrid <span>Built for better neighbourhoods</span></div></div><div className="auth-main"><div className="auth-mobile-logo"><Logo /><Link to="/" className="auth-back"><ArrowLeft size={15} />Back to home</Link></div><div className="auth-form-wrap"><div className="auth-form-heading"><p className="eyebrow">{isRegister ? 'JOIN HELPGRID' : 'WELCOME BACK'}</p><h2>{isRegister ? 'Create your account' : 'Sign in to HelpGrid'}</h2><p>{isRegister ? 'A few details, then you’re part of the neighbourhood.' : 'Pick up right where you left off.'}</p></div><form className="auth-form" onSubmit={submit}>{isRegister && <label className="field"><span>Your name</span><input required minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="e.g. Asha Rao" /></label>}<label className="field"><span>Email address</span><input required type="email" autoComplete="email" value={form.email} onChange={(event) => update('email', event.target.value)} placeholder="you@example.com" /></label><label className="field"><span>Password {isRegister && <small>At least 8 characters</small>}</span><input required minLength={isRegister ? 8 : 1} maxLength={72} type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} value={form.password} onChange={(event) => update('password', event.target.value)} placeholder="••••••••" /></label>{isRegister && <><div className="location-setup"><div className="location-setup-heading"><span className="location-setup-icon"><MapPin size={18} /></span><div><strong>Choose how to find your community</strong><p>Select a known locality or use GPS for an individual 2 km circle.</p></div></div><div className="location-methods" role="group" aria-label="Community location method"><button type="button" className={locationMethod === 'locality' ? 'location-method-active' : ''} onClick={() => { setLocationMethod('locality'); setLocationFeedback(''); }}><MapPin size={17} /><span><strong>Known locality</strong><small>Join neighbours in the same recognised place</small></span></button><button type="button" className={locationMethod === 'gps' ? 'location-method-active' : ''} onClick={() => { setLocationMethod('gps'); setLocationFeedback(''); }}><Crosshair size={17} /><span><strong>Use My Current Location</strong><small>For remote or unmapped localities</small></span></button></div>{locationMethod === 'locality' ? <div className="locality-search"><label className="field"><span>Residential locality, neighbourhood, or village</span><div className="locality-search-row"><input value={localityQuery} onChange={(event) => { setLocalityQuery(event.target.value); setSelectedLocality(null); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } }} placeholder="e.g. Indiranagar, Bangalore" maxLength={180} /><Button type="button" variant="secondary" size="sm" onClick={search} loading={searching}><Search size={15} />Search</Button></div></label><p className="locality-instruction">Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.</p>{localityResults.length > 0 && <div className="locality-results" role="listbox" aria-label="Locality search results">{localityResults.map((place) => <button type="button" role="option" aria-selected={selectedLocality?.placeId === place.placeId} className={selectedLocality?.placeId === place.placeId ? 'locality-result-selected' : ''} key={place.placeId} onClick={() => selectLocality(place)}><MapPin size={15} /><span><strong>{place.displayName}</strong><small>{[place.localityName, place.city, place.localityType].filter(Boolean).join(' · ') || 'Shared locality community'}</small></span>{selectedLocality?.placeId === place.placeId && <Check size={15} />}</button>)}</div>}{selectedLocality && <div className="selected-locality"><Check size={16} /><div><strong>{selectedLocality.displayName}</strong><span>Same locality, same shared community. No duplicate is created.</span></div></div>}</div> : <div className="gps-selection"><label className="field"><span>Area label <small>Optional</small></span><input maxLength={80} value={form.areaLabel} onChange={(event) => update('areaLabel', event.target.value)} placeholder="e.g. A village or neighbourhood name" /><small className="field-help">Use a broad area name, not your street or home address.</small></label><Button type="button" variant={coords ? 'secondary' : 'primary'} size="sm" onClick={locate} loading={locating}><Crosshair size={16} />{coords ? 'GPS location received' : 'Use My Current Location'}</Button></div>}{preview && <button type="button" className="text-button demo-location-button" onClick={useDemoLocation}>Use a clearly labelled demo GPS location instead</button>}{locationMessage && <p className={`location-message ${locationError ? 'location-error' : 'location-success'}`}>{locationError ? <MapPin size={14} /> : <Check size={14} />}{locationMessage}</p>}<div className="location-privacy"><LockKeyhole size={14} />{locationMethod === 'locality' ? 'Locality boundaries guide visibility. A locality centre is never treated as your exact home location.' : 'Exact GPS coordinates are stored privately and never shown on public requests or notifications.'}</div></div><div className="contribution-setup"><div className="contribution-heading"><h3>How would you like to contribute?</h3><span>Optional</span></div><p>Choose either, both, or neither. You can still ask for help and share resources.</p><div className={`contribution-option ${contributions.skilled.enabled ? 'contribution-enabled' : ''}`}><button type="button" className="toggle-row" role="switch" aria-checked={contributions.skilled.enabled} onClick={() => setContributions((old) => ({ ...old, skilled: { ...old.skilled, enabled: !old.skilled.enabled } }))}><span className="toggle-icon"><Sparkles size={17} /></span><span><strong>Skilled assistance</strong></span><span className="toggle-switch"><i /></span></button>{contributions.skilled.enabled && <div className="auth-skills"><SkillTagsInput skills={contributions.skilled.skills} onChange={(skills) => setContributions((old) => ({ ...old, skilled: { ...old.skilled, skills } }))} /></div>}</div><div className={`contribution-option ${contributions.general ? 'contribution-enabled' : ''}`}><button type="button" className="toggle-row" role="switch" aria-checked={contributions.general} onClick={() => setContributions((old) => ({ ...old, general: !old.general }))}><span className="toggle-icon"><UsersRound size={17} /></span><span><strong>General assistance</strong></span><span className="toggle-switch"><i /></span></button></div></div></>}{error && <p className="form-error" role="alert">{error}</p>}<Button type="submit" size="lg" loading={loading} className="auth-submit">{isRegister ? 'Create my neighbourhood' : 'Sign in'}<ArrowRight size={17} /></Button></form><p className="auth-switch">{isRegister ? 'Already have an account?' : 'New to HelpGrid?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}<ArrowRight size={14} /></Link></p>{!isRegister && <div className="demo-access"><div className="demo-access-heading"><span>EXPLORE THE DEMO</span><i /></div><p>Use a seeded account to try the complete workflow. Password: <code>{DEMO_PASSWORD}</code></p><div className="demo-account-list">{DEMO_ACCOUNTS.map((account) => <button type="button" key={account.email} className="demo-account" onClick={() => demoLogin(account)} disabled={loading}><span className="demo-account-avatar">{account.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span><strong>{account.role}</strong><small>{account.name}</small></span><ArrowRight size={15} /></button>)}</div></div>}</div><div className="auth-legal">By continuing, you agree to be a good neighbour. <Link to="/#safety">Learn about privacy.</Link></div></div></div>;
}
