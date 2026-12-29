import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Crosshair, Home, LockKeyhole, MapPin, Pencil, Search, ShieldCheck, Sparkles, Star, Trash2, UserRound, UsersRound, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SkillTagsInput from '../components/SkillTagsInput';
import { Avatar, Badge, Button, formatDate } from '../components/UI';

export default function ProfilePage() {
  const { user, community, preview, refresh, setUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const residentialSectionRef = useRef(null);
  const rawReturnTo = searchParams.get('returnTo') || '';
  const returnTo = rawReturnTo.startsWith('/app/resources') ? rawReturnTo : '';
  const [contributions, setContributions] = useState(user?.contributions || { skilled: { enabled: false, skills: [] }, general: false });
  const [areaLabel, setAreaLabel] = useState(user?.areaLabel || '');
  const [locationMethod, setLocationMethod] = useState(community?.communityType === 'locality' ? 'locality' : 'gps');
  const [localityQuery, setLocalityQuery] = useState('');
  const [localityResults, setLocalityResults] = useState([]);
  const [selectedLocality, setSelectedLocality] = useState(null);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pendingLocation, setPendingLocation] = useState(null);
  const [locationMessage, setLocationMessage] = useState('');
  const [locationError, setLocationError] = useState(false);
  const [residential, setResidential] = useState({ address: '', notes: '', latitude: null, longitude: null });
  const [hasSavedResidential, setHasSavedResidential] = useState(false);
  const [residentialSaving, setResidentialSaving] = useState(false);
  const [residentialLocating, setResidentialLocating] = useState(false);
  const [residentialError, setResidentialError] = useState('');
  const [reviewsData, setReviewsData] = useState({ ratingSummary: { averageRating: 0, totalReviews: 0 }, reviewsReceived: [] });
  useEffect(() => {
    if (user) { setContributions(user.contributions); setAreaLabel(user.areaLabel || ''); }
    if (community) setLocationMethod(community.communityType === 'locality' ? 'locality' : 'gps');
  }, [user, community]);
  useEffect(() => {
    api.get('/users/me/reviews').then((result) => setReviewsData(result)).catch(() => {});
    api.get('/users/me/residential-location').then((result) => {
      if (result.residentialLocation) {
        setResidential({
          address: result.residentialLocation.address || '',
          notes: result.residentialLocation.notes || '',
          latitude: result.residentialLocation.latitude ?? null,
          longitude: result.residentialLocation.longitude ?? null,
        });
        setHasSavedResidential(true);
      }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (location.hash === '#private-residential-location' || returnTo) {
      residentialSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash, returnTo]);
  const feedback = (message, isError = false) => { setLocationMessage(message); setLocationError(isError); };
  const save = async (event) => {
    event.preventDefault(); setSaving(true);
    try { const result = await api.patch('/users/me/contributions', contributions); setUser(result.user); toast('Your contribution preferences are up to date.'); }
    catch (err) { toast(err.message, 'error'); } finally { setSaving(false); }
  };
  const search = async () => {
    const query = localityQuery.trim();
    if (query.length < 2) { feedback('Enter a locality, neighbourhood, or village to search.', true); return; }
    setSearching(true); setSelectedLocality(null); setPendingLocation(null);
    try {
      const result = await api.get(`/location/search?q=${encodeURIComponent(query)}`);
      setLocalityResults(result.results || []);
      if (!result.results?.length) feedback(result.fallback || 'No matching locality found. Try adding your city or state, or use My Current Location instead.', true);
      else feedback('');
    } catch (err) { setLocalityResults([]); feedback(err.message, true); } finally { setSearching(false); }
  };
  const selectLocality = (place) => {
    setSelectedLocality(place); setLocationMethod('locality');
    setPendingLocation({ locationMethod: 'locality', localityPlaceId: place.placeId, localityQuery });
    feedback(`${place.displayName} selected. Confirm below to move to this shared locality.`);
  };
  const locate = () => {
    feedback('');
    if (!navigator.geolocation) { feedback('Geolocation is not supported by this browser. Choose a known locality instead.', true); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition((position) => {
      setPendingLocation({ locationMethod: 'gps', latitude: position.coords.latitude, longitude: position.coords.longitude });
      setLocationMethod('gps'); feedback('New GPS location received. Review and confirm the change below.'); setLocating(false);
    }, (error) => { feedback(error.code === 1 ? 'Permission declined. Your existing location was not changed.' : 'We could not retrieve a new location. Your existing location was not changed.', true); setLocating(false); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 });
  };
  const useDemoLocation = () => { setPendingLocation({ locationMethod: 'gps', latitude: 12.9721, longitude: 77.5951 }); setLocationMethod('gps'); feedback('Demo GPS location ready. Confirm to move your individual community centre.'); };
  const confirmLocation = async () => {
    if (!pendingLocation) return;
    setSaving(true);
    try {
      await api.patch('/users/me/location', { ...pendingLocation, areaLabel, confirm: true });
      await refresh(); setPendingLocation(null); setSelectedLocality(null); feedback('Your location and community were updated. No duplicate community was created.'); toast('Location and community updated.');
    } catch (err) { toast(err.message, 'error'); } finally { setSaving(false); }
  };
  const saveResidential = async (event) => {
    event.preventDefault();
    setResidentialError('');
    const hasCoords = Number.isFinite(residential.latitude) && Number.isFinite(residential.longitude);
    if (!residential.address.trim() && !hasCoords) {
      setResidentialError('Enter your exact residential pickup address or attach GPS coordinates.');
      return;
    }
    setResidentialSaving(true);
    try {
      const payload = {
        address: residential.address.trim(),
        notes: residential.notes.trim(),
        ...(hasCoords ? { latitude: residential.latitude, longitude: residential.longitude } : {}),
      };
      const result = await api.put('/users/me/residential-location', payload);
      setHasSavedResidential(true);
      setResidential({
        address: result.residentialLocation?.address || '',
        notes: result.residentialLocation?.notes || '',
        latitude: result.residentialLocation?.latitude ?? null,
        longitude: result.residentialLocation?.longitude ?? null,
      });
      toast('Private residential location saved. Your community location was not changed.');
      if (returnTo) navigate(returnTo);
    } catch (err) {
      setResidentialError(err.message);
    } finally {
      setResidentialSaving(false);
    }
  };
  const deleteResidential = async () => {
    setResidentialSaving(true);
    setResidentialError('');
    try {
      await api.delete('/users/me/residential-location');
      setResidential({ address: '', notes: '', latitude: null, longitude: null });
      setHasSavedResidential(false);
      toast('Private residential location removed. Your community location remains unchanged.');
    } catch (err) {
      setResidentialError(err.message);
    } finally {
      setResidentialSaving(false);
    }
  };
  const attachResidentialGps = () => {
    setResidentialError('');
    if (!navigator.geolocation) {
      setResidentialError('Geolocation is not supported by this browser. Enter your residential pickup address above instead.');
      return;
    }
    setResidentialLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setResidential((old) => ({ ...old, latitude: position.coords.latitude, longitude: position.coords.longitude }));
        setResidentialLocating(false);
      },
      (geoErr) => {
        setResidentialError(geoErr.code === 1 ? 'Location permission was declined. You can still type your residential address above.' : 'Could not retrieve GPS coordinates. Type your residential address above.');
        setResidentialLocating(false);
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 },
    );
  };
  const isLocality = community?.communityType === 'locality';
  return <div className="profile-page"><div className="page-intro-row"><div><p className="eyebrow">YOUR ACCOUNT</p><h2>A profile that reflects your choices.</h2><p>Update how you participate, manage your community and private residential locations separately, and stay in control.</p></div></div><div className="profile-grid"><section className="profile-card profile-identity"><div className="profile-cover" /><div className="profile-identity-content"><Avatar name={user?.name} size="xl" /><div className="profile-name-row"><div><h3>{user?.name}</h3><p>{user?.email}</p></div><Badge tone="green" dot>Active member</Badge></div><div className="profile-detail-list"><div><span><UserRound size={16} />Member since</span><strong>{user?.createdAt ? new Date(user.createdAt).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : 'Recently'}</strong></div><div><span><MapPin size={16} />Approximate area</span><strong>{user?.areaLabel || 'Your neighbourhood'}</strong></div><div><span><ShieldCheck size={16} />Community type</span><strong>{isLocality ? 'Shared locality' : 'Individual · private'}</strong></div></div></div></section><section className="profile-card contribution-profile"><div className="profile-card-heading"><div><p className="eyebrow">YOUR CONTRIBUTION</p><h3>How would you like to show up?</h3></div><Pencil size={18} /></div><p className="profile-card-description">Both options are optional. Choosing neither never limits your ability to ask for help or share resources.</p><form onSubmit={save}><div className={`profile-toggle ${contributions.skilled.enabled ? 'profile-toggle-active' : ''}`}><button type="button" className="toggle-row" role="switch" aria-checked={contributions.skilled.enabled} onClick={() => setContributions((old) => ({ ...old, skilled: { ...old.skilled, enabled: !old.skilled.enabled } }))}><span className="toggle-icon"><Sparkles size={18} /></span><span><strong>Skilled assistance</strong></span><span className="toggle-switch"><i /></span></button>{contributions.skilled.enabled && <div className="profile-skills"><SkillTagsInput skills={contributions.skilled.skills} onChange={(skills) => setContributions((old) => ({ ...old, skilled: { ...old.skilled, skills } }))} /></div>}</div><div className={`profile-toggle ${contributions.general ? 'profile-toggle-active' : ''}`}><button type="button" className="toggle-row" role="switch" aria-checked={contributions.general} onClick={() => setContributions((old) => ({ ...old, general: !old.general }))}><span className="toggle-icon"><UsersRound size={18} /></span><span><strong>General assistance</strong></span><span className="toggle-switch"><i /></span></button></div><Button type="submit" loading={saving}><Check size={16} />Save preferences</Button></form></section><section className="profile-card location-profile"><div className="profile-card-heading"><div><p className="eyebrow">KNOWN COMMUNITY LOCATION</p><h3>{isLocality ? 'Your shared locality' : 'Your individual community'}</h3></div><LockKeyhole size={18} /></div><div className="location-radius-display"><div className="mini-radius"><span /><i /><b>{isLocality ? 'Locality' : '2 km'}</b></div><div><strong>{isLocality ? 'Same locality, same community.' : 'One circle. Yours alone.'}</strong><p>{isLocality ? `${community?.localityName || 'Recognised locality'}${community?.city ? `, ${community.city}` : ''} · Boundary-based visibility` : 'Centre: your registered residential location · Radius: 2,000 metres'}<br />Community ID: <code>{community?.id?.slice(0, 8) || '—'}</code></p></div></div><div className="location-methods" role="group" aria-label="Location update method"><button type="button" className={locationMethod === 'locality' ? 'location-method-active' : ''} onClick={() => { setLocationMethod('locality'); setPendingLocation(null); }}><MapPin size={16} /><span><strong>Known locality</strong><small>Join a shared recognised place</small></span></button><button type="button" className={locationMethod === 'gps' ? 'location-method-active' : ''} onClick={() => { setLocationMethod('gps'); setPendingLocation(null); }}><Crosshair size={16} /><span><strong>Use My Current Location</strong><small>Keep an individual 2 km circle</small></span></button></div>{locationMethod === 'locality' ? <div className="locality-search"><label className="field"><span>Find a new residential locality</span><div className="locality-search-row"><input value={localityQuery} onChange={(event) => { setLocalityQuery(event.target.value); setSelectedLocality(null); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); search(); } }} placeholder="e.g. Madhapur, Hyderabad" maxLength={180} /><Button type="button" variant="secondary" size="sm" onClick={search} loading={searching}><Search size={15} />Search</Button></div></label><p className="locality-instruction">Enter the specific locality, neighbourhood, or village where you actually live, not just your city name.</p>{localityResults.length > 0 && <div className="locality-results" role="listbox" aria-label="Locality update results">{localityResults.map((place) => <button type="button" role="option" aria-selected={selectedLocality?.placeId === place.placeId} className={selectedLocality?.placeId === place.placeId ? 'locality-result-selected' : ''} key={place.placeId} onClick={() => selectLocality(place)}><MapPin size={15} /><span><strong>{place.displayName}</strong><small>{[place.localityName, place.city, place.localityType].filter(Boolean).join(' · ') || 'Shared locality community'}</small></span>{selectedLocality?.placeId === place.placeId && <Check size={15} />}</button>)}</div>}</div> : <div className="gps-selection"><label className="field"><span>Area label <small>Publicly approximate</small></span><input value={areaLabel} onChange={(event) => setAreaLabel(event.target.value)} maxLength={80} placeholder="e.g. Central neighbourhood" /></label><p className="field-help">Never enter a street address here. This label is what neighbours see.</p><div className="location-update-actions"><Button variant="secondary" onClick={locate} loading={locating}><Crosshair size={16} />Use My Current Location</Button>{preview && <button type="button" className="text-button" onClick={useDemoLocation}>Use demo GPS location</button>}</div></div>}{pendingLocation && <div className="location-confirm"><div><strong>Confirm this location change?</strong><p>{pendingLocation.locationMethod === 'locality' ? 'You will join the selected shared locality. Other members’ communities will not be changed.' : 'This updates your individual community centre. It does not create a duplicate on future updates.'}</p></div><div><Button size="sm" onClick={confirmLocation} loading={saving}>Confirm update</Button><Button size="sm" variant="quiet" onClick={() => setPendingLocation(null)}>Cancel</Button></div></div>}{locationMessage && <p className={`location-message ${locationError ? 'location-error' : 'location-success'}`}>{locationError ? <X size={14} /> : <Check size={14} />}{locationMessage}</p>}<div className="location-privacy"><LockKeyhole size={14} />{isLocality ? 'Your locality is public as an approximate area. A locality centre is never treated as your exact home location.' : 'Your exact coordinates are never included in public request or resource responses.'}</div></section><section id="private-residential-location" ref={residentialSectionRef} className="profile-card location-profile residential-location-card"><div className="profile-card-heading"><div><p className="eyebrow">RESOURCE PICKUP ONLY</p><h3>Private Residential Location (Optional)</h3></div><Home size={18} /></div>{returnTo && <div className="privacy-note"><MapPin size={17} /><p>Add your private residential pickup location below. Once saved, you will return to confirm and share it with the interested neighbour without changing your community location.</p></div>}<p className="profile-card-description">Stored separately from your Known Community Location. Only shared when you explicitly confirm sharing pickup details for a specific Residential Pickup resource offer.</p><form className="request-form" onSubmit={saveResidential}><label className="field"><span>Exact residential address or pickup location</span><textarea rows={3} maxLength={300} value={residential.address} onChange={(event) => { setResidential((old) => ({ ...old, address: event.target.value })); setResidentialError(''); }} placeholder="Enter your house/flat number, building, street, or exact pickup location" /></label><label className="field"><span>Pickup notes <small>Optional</small></span><input maxLength={300} value={residential.notes} onChange={(event) => setResidential((old) => ({ ...old, notes: event.target.value }))} placeholder="e.g. Ring bell at Gate 2 or call on arrival" /></label><div className="location-update-actions"><Button type="button" variant="secondary" size="sm" onClick={attachResidentialGps} loading={residentialLocating}><Crosshair size={15} />{Number.isFinite(residential.latitude) ? 'Update GPS coordinates' : 'Attach GPS coordinates (Optional)'}</Button>{Number.isFinite(residential.latitude) && <Button type="button" variant="quiet" size="sm" onClick={() => setResidential((old) => ({ ...old, latitude: null, longitude: null }))}>Clear coordinates</Button>}</div>{Number.isFinite(residential.latitude) && Number.isFinite(residential.longitude) && <p className="muted-small">Attached coordinates: {residential.latitude.toFixed(5)}, {residential.longitude.toFixed(5)}</p>}{residentialError && <p className="form-error" role="alert">{residentialError}</p>}<div className="residential-location-actions"><Button type="submit" loading={residentialSaving}><Check size={16} />{returnTo ? 'Save & return to share' : 'Save Private Location'}</Button>{hasSavedResidential && <Button type="button" variant="quiet-danger" loading={residentialSaving} onClick={deleteResidential}><Trash2 size={15} />Delete Private Location</Button>}</div></form><div className="location-privacy"><LockKeyhole size={14} />Never displayed publicly, never used for community membership or help requests, and never shared automatically.</div></section><section className="profile-card member-reviews-card"><div className="profile-card-heading"><div><p className="eyebrow">HELPER FEEDBACK</p><h3>Your ratings & reviews</h3></div><div className="rating-summary-pill"><Star size={16} className="star-filled" fill="currentColor" /><strong>{reviewsData.ratingSummary?.totalReviews ? reviewsData.ratingSummary.averageRating : '—'}</strong><span>({reviewsData.ratingSummary?.totalReviews || 0} review{reviewsData.ratingSummary?.totalReviews === 1 ? '' : 's'})</span></div></div>{reviewsData.reviewsReceived?.length ? <div className="review-list">{reviewsData.reviewsReceived.map((review) => <article className="review-card" key={review.id}><div className="review-card-top"><div className="stars-row" aria-label={`${review.rating} out of 5 stars`}>{[1, 2, 3, 4, 5].map((value) => <Star key={value} size={15} className={value <= review.rating ? 'star-filled' : 'star-empty'} fill="currentColor" />)}</div><small className="muted-small">{formatDate(review.createdAt, true)}</small></div>{review.comment ? <p className="review-comment">{review.comment}</p> : <p className="muted-small">Rated without a written comment.</p>}<div className="review-card-footer"><span>From <strong>{review.reviewer?.name || 'Neighbour'}</strong></span>{review.request?.id && <Link to={`/app/requests/${review.request.id}`} className="text-button">{review.request.title} <ArrowUpRight size={13} /></Link>}</div></article>)}</div> : <p className="muted-small">No helper reviews received yet. Completed help requests can be reviewed by the requester.</p>}<div className="profile-reviews-footer"><Link to="/app/activity" className="text-button">Open My Activity history <ArrowUpRight size={14} /></Link></div></section><section className="profile-card privacy-explainer"><span className="privacy-explainer-icon"><ShieldCheck size={23} /></span><div><p className="eyebrow">PRIVACY, IN PLAIN ENGLISH</p><h3>You decide what “nearby” means.</h3><p>Recognised localities connect people who selected the same place. GPS communities connect people within 2 km of the requester. These checks happen on the server, never just in the browser.</p><p>When someone accepts your request, you can explicitly share an exact GPS location with that helper for a limited time. Revoke it whenever you want.</p></div></section></div></div>;
}
