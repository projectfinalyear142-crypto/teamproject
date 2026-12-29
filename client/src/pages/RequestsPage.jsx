import { useCallback, useEffect, useMemo, useState } from 'react';
import { Filter, Plus, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { AI_CATEGORIES, CATEGORIES } from '../constants';
import RequestCard from '../components/RequestCard';
import CreateRequestModal from '../components/CreateRequestModal';
import { Button, EmptyState, ErrorState, LoadingState } from '../components/UI';
import { HandHeart } from 'lucide-react';

export default function RequestsPage({ mine = false }) {
  const { community } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [aiCategory, setAiCategory] = useState(() => (AI_CATEGORIES.includes(searchParams.get('aiCategory')) ? searchParams.get('aiCategory') : ''));
  const [urgency, setUrgency] = useState('');
  const [showCreate, setShowCreate] = useState(searchParams.get('new') === 'true');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await api.get(`/requests?scope=${mine ? 'mine' : 'discover'}`); setRequests(result.requests); }
    catch (err) { setError(err.message); } finally { setLoading(false); }
  }, [mine]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (searchParams.get('new') === 'true') setShowCreate(true); }, [searchParams]);
  useEffect(() => {
    const paramAi = searchParams.get('aiCategory') || '';
    if (AI_CATEGORIES.includes(paramAi)) setAiCategory(paramAi);
  }, [searchParams]);
  const closeCreate = () => { setShowCreate(false); if (searchParams.has('new')) { searchParams.delete('new'); setSearchParams(searchParams, { replace: true }); } };
  const filtered = useMemo(() => requests.filter((request) => {
    if (!mine && request.status !== 'open') return false;
    const matchesSearch = !search || `${request.title} ${request.description} ${request.category} ${request.aiClassification?.category || ''} ${(request.aiClassification?.keywords || []).join(' ')}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (!category || request.category === category) && (!aiCategory || request.aiClassification?.category === aiCategory) && (!urgency || request.urgency === urgency);
  }), [requests, mine, search, category, aiCategory, urgency]);
  const active = requests.filter((request) => ['open', 'accepted', 'in_progress'].includes(request.status)).length;
  return <div className="requests-page"><div className="page-intro-row"><div><p className="eyebrow">{mine ? 'YOUR ACTIVITY' : 'NEIGHBOURS WITHIN REACH'}</p><h2>{mine ? 'Your requests, all in one place.' : 'A little help goes a long way.'}</h2><p>{mine ? 'Track every request, coordinate with your helper, and keep your history.' : `Discover requests that match your skills and ${community?.communityType === 'locality' ? 'your shared locality.' : 'your individual 2 km circle.'}`}</p></div><Button onClick={() => setShowCreate(true)}><Plus size={17} />Ask for help</Button></div><div className="request-summary-strip"><div><strong>{requests.length}</strong><span>{mine ? 'total requests' : 'requests you can see'}</span></div><div><strong>{active}</strong><span>currently active</span></div><div className="summary-strip-note"><Sparkles size={17} /><span>{mine ? 'You can have multiple active requests.' : 'You choose which requests to accept. No auto-assignment.'}</span></div></div><div className="filter-toolbar"><label className="search-field"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search requests…" aria-label="Search requests" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search">×</button>}</label><div className="filter-selects"><label className="select-with-icon"><Sparkles size={15} /><select value={aiCategory} onChange={(event) => setAiCategory(event.target.value)} aria-label="Filter by AI category"><option value="">All AI categories</option>{AI_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label><label className="select-with-icon"><Filter size={15} /><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter by category"><option value="">All categories</option>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label><label className="select-with-icon"><SlidersHorizontal size={15} /><select value={urgency} onChange={(event) => setUrgency(event.target.value)} aria-label="Filter by urgency"><option value="">Any urgency</option><option>Low</option><option>Normal</option><option>High</option><option>Urgent</option></select></label></div></div>{loading ? <LoadingState label="Finding requests in your circle…" /> : error ? <ErrorState message={error} onRetry={load} /> : filtered.length ? <div className="request-grid">{filtered.map((request) => <RequestCard key={request.id} request={request} />)}</div> : <EmptyState icon={HandHeart} title={search || category || aiCategory || urgency ? 'No requests match those filters' : mine ? 'Your request history starts here' : 'Your circle is quiet right now'} description={search || category || aiCategory || urgency ? 'Try a different search or clear a filter.' : mine ? 'Create a request whenever you need a hand. You can have more than one active request.' : community?.communityType === 'locality' ? 'New requests will appear here when neighbours in your locality need your kind of help.' : 'New requests will appear here when neighbours within 2 km need your kind of help.'} action={!search && !category && !aiCategory && !urgency && <Button onClick={() => setShowCreate(true)}><Plus size={16} />Ask for help</Button>} />}{showCreate && <CreateRequestModal onClose={closeCreate} onCreated={() => { closeCreate(); load(); }} />}</div>;
}
