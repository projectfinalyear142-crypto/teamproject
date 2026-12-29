import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Boxes, CheckCircle2, CircleHelp, Clock3, Compass, HandHeart, MapPin, Plus, ShieldCheck, Sparkles, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { AI_CATEGORY_META, LEGACY_TO_AI_CATEGORY } from '../constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import CategoryIcon from '../components/CategoryIcon';
import RequestCard from '../components/RequestCard';
import CreateRequestModal from '../components/CreateRequestModal';
import CreateResourceModal from '../components/CreateResourceModal';
import { Badge, Button, EmptyState, ErrorState, LoadingState, timeAgo } from '../components/UI';

function getAiCategory(request) {
  return request.aiClassification?.category || LEGACY_TO_AI_CATEGORY[request.category] || 'Other / Needs Review';
}

function getAiSlug(category) {
  return AI_CATEGORY_META[category]?.slug || category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function LocalCircle({ user, community }) {
  const isLocality = community?.communityType === 'locality';
  return <div className="local-circle-card"><div className="local-circle-copy"><Badge tone="green" dot>{isLocality ? 'YOUR SHARED LOCALITY' : 'YOUR INDIVIDUAL CIRCLE'}</Badge><h2>{isLocality ? <>Your locality,<br /><span>your people.</span></> : <>Your neighbourhood,<br /><span>your circle.</span></>}</h2><p>{isLocality ? 'You and your neighbours selected the same recognised locality. Requests stay within this shared community.' : 'Help travels better when it doesn’t have to travel far. Your circle connects you with people within 2 km of you.'}</p><Link to="/app/profile" className="circle-link">Manage your location<ArrowUpRight size={15} /></Link></div><div className="dashboard-circle" aria-label={isLocality ? 'Abstract illustration of your shared locality community' : 'Abstract illustration of your private 2 kilometre community circle'}><div className="dashboard-ring dashboard-ring-outer" /><div className="dashboard-ring dashboard-ring-mid" /><div className="dashboard-ring dashboard-ring-inner" /><span className="dashboard-circle-center"><MapPin size={21} /></span><span className="dashboard-node node-a"><UsersRound size={15} /></span><span className="dashboard-node node-b"><HandHeart size={15} /></span><span className="dashboard-node node-c"><Sparkles size={15} /></span><span className="dashboard-radius">{isLocality ? 'Locality' : '2 km'}</span></div><div className="local-circle-footer"><ShieldCheck size={14} />{isLocality ? 'Boundary-based visibility' : 'Exact location private'} · {user?.areaLabel || 'Your neighbourhood'}</div></div>;
}

export default function Dashboard() {
  const { user, community } = useAuth();
  const { toast } = useToast();
  const [requests, setRequests] = useState([]);
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [selectedAiCategory, setSelectedAiCategory] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [requestResult, resourceResult] = await Promise.all([api.get('/requests?scope=all'), api.get('/resources')]);
      setRequests(requestResult.requests || []);
      setResources(resourceResult.resources || resourceResult.circle || []);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const nearby = useMemo(() => requests.filter((request) => !request.isOwn && request.status === 'open'), [requests]);
  const openCommunityRequests = useMemo(() => requests.filter((request) => request.status === 'open'), [requests]);
  const ownActive = useMemo(() => requests.filter((request) => request.isOwn && ['open', 'accepted', 'in_progress'].includes(request.status)), [requests]);
  const completed = useMemo(() => requests.filter((request) => request.isOwn && request.status === 'completed').length, [requests]);

  const aiCategoryGroups = useMemo(() => {
    const grouped = new Map();
    for (const request of openCommunityRequests) {
      const aiCategory = getAiCategory(request);
      if (!grouped.has(aiCategory)) grouped.set(aiCategory, []);
      grouped.get(aiCategory).push(request);
    }
    return Array.from(grouped.entries())
      .map(([category, items]) => {
        const keywordSet = new Set();
        for (const item of items) {
          for (const kw of item.aiClassification?.keywords || []) {
            if (keywordSet.size < 6) keywordSet.add(kw);
          }
        }
        return {
          category,
          count: items.length,
          description: AI_CATEGORY_META[category]?.description || 'Open community assistance requests in this category.',
          items,
          keywords: Array.from(keywordSet),
        };
      })
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        if (a.category === 'Other / Needs Review') return 1;
        if (b.category === 'Other / Needs Review') return -1;
        return a.category.localeCompare(b.category);
      });
  }, [openCommunityRequests]);

  const selectedCategoryGroup = useMemo(
    () => aiCategoryGroups.find((group) => group.category === selectedAiCategory) || null,
    [aiCategoryGroups, selectedAiCategory],
  );

  useEffect(() => {
    if (selectedAiCategory && !selectedCategoryGroup) setSelectedAiCategory(null);
  }, [selectedAiCategory, selectedCategoryGroup]);

  const categoryStats = useMemo(() => {
    const activeRequests = requests.filter((request) => ['open', 'accepted', 'in_progress'].includes(request.status));
    const counts = activeRequests.reduce((acc, request) => {
      const aiCategory = getAiCategory(request);
      acc[aiCategory] = (acc[aiCategory] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [requests]);

  const firstName = user?.name?.split(' ')[0] || 'neighbour';
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return <div className="dashboard-page">
    <div className="dashboard-welcome"><div><p className="eyebrow">YOUR LOCAL PULSE</p><h2>Good morning, {firstName}<span className="heading-period">.</span></h2><p>Here’s what’s happening in your corner of the world.</p></div><div className="dashboard-actions"><Button variant="secondary" onClick={() => setModal('resource')}><Boxes size={16} />Share a resource</Button><Button onClick={() => setModal('request')}><Plus size={17} />Ask for help</Button></div></div>
    <div className="stats-grid"><div className="stat-card"><span className="stat-icon stat-icon-blue"><Compass size={19} /></span><div><strong>{nearby.length}</strong><span>open requests nearby</span></div><Link to="/app/requests" aria-label="View nearby requests"><ArrowUpRight size={17} /></Link></div><div className="stat-card"><span className="stat-icon stat-icon-orange"><Clock3 size={19} /></span><div><strong>{ownActive.length}</strong><span>active requests from you</span></div><Link to="/app/activity" aria-label="View your active requests"><ArrowUpRight size={17} /></Link></div><div className="stat-card"><span className="stat-icon stat-icon-green"><CheckCircle2 size={19} /></span><div><strong>{completed}</strong><span>requests completed</span></div><span className="stat-footnote">Your impact</span></div><div className="stat-card"><span className="stat-icon stat-icon-purple"><Boxes size={19} /></span><div><strong>{resources.length}</strong><span>resources in your circle</span></div><Link to="/app/resources" aria-label="View resources"><ArrowUpRight size={17} /></Link></div></div>
    <LocalCircle user={user} community={community} />
    <div className="dashboard-main-grid"><div className="dashboard-primary">
      <section className="section-block" aria-labelledby="ai-community-needs-heading">
        <div className="section-block-heading">
          <div>
            <p className="eyebrow">AI-IDENTIFIED COMMUNITY NEEDS</p>
            <h3 id="ai-community-needs-heading">Neighbours who could use a hand</h3>
          </div>
          <Link to="/app/requests" className="section-link">See all<ArrowRight size={15} /></Link>
        </div>

        {selectedCategoryGroup ? (
          <div className="ai-category-detail-panel">
            <div className="ai-category-detail-header">
              <button type="button" className="back-button" onClick={() => setSelectedAiCategory(null)}>
                <ArrowLeft size={16} />All categories
              </button>
              <Link to={`/app/requests?aiCategory=${encodeURIComponent(selectedCategoryGroup.category)}`} className="section-link">
                Open in Discover<ArrowUpRight size={15} />
              </Link>
            </div>
            <div className="ai-category-detail-banner">
              <span className={`category-icon category-${getAiSlug(selectedCategoryGroup.category)}`}>
                <CategoryIcon category={selectedCategoryGroup.category} size={21} />
              </span>
              <div className="ai-category-detail-copy">
                <div className="ai-category-title-row">
                  <h4>{selectedCategoryGroup.category}</h4>
                  <Badge tone="blue">{selectedCategoryGroup.count} open request{selectedCategoryGroup.count === 1 ? '' : 's'}</Badge>
                </div>
                <p>{selectedCategoryGroup.description}</p>
                {selectedCategoryGroup.keywords.length > 0 && (
                  <div className="chip-row">
                    {selectedCategoryGroup.keywords.map((kw) => <span className="skill-chip" key={kw}>{kw}</span>)}
                  </div>
                )}
              </div>
            </div>
            <div className="request-list">
              {selectedCategoryGroup.items.map((request) => <RequestCard key={request.id} request={request} compact />)}
            </div>
          </div>
        ) : aiCategoryGroups.length ? (
          <div className="ai-category-grid">
            {aiCategoryGroups.map((group) => (
              <button
                type="button"
                className="ai-category-card"
                key={group.category}
                onClick={() => setSelectedAiCategory(group.category)}
              >
                <div className="ai-category-card-top">
                  <span className={`category-icon category-${getAiSlug(group.category)}`}>
                    <CategoryIcon category={group.category} size={20} />
                  </span>
                  <Badge tone="blue">{group.count} request{group.count === 1 ? '' : 's'}</Badge>
                </div>
                <div className="ai-category-card-body">
                  <h4>{group.category}</h4>
                  <p className="ai-category-description">{group.description}</p>
                </div>
                <ul className="ai-category-preview-list">
                  {group.items.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <span>{item.title}</span>
                      <small>{timeAgo(item.createdAt)}</small>
                    </li>
                  ))}
                </ul>
                <span className="ai-category-card-footer">
                  View {group.count} open request{group.count === 1 ? '' : 's'}
                  <ArrowRight size={14} />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={HandHeart}
            title="A quiet moment in your circle"
            description="There are no open requests matching your preferences right now. You can still share a resource or post a request."
            action={<Button variant="secondary" size="sm" onClick={() => setModal('resource')}>Share a resource</Button>}
          />
        )}
      </section>
    </div><aside className="dashboard-secondary"><section className="side-card pulse-card"><div className="section-block-heading"><div><p className="eyebrow">COMMUNITY PULSE</p><h3>What’s needed locally</h3></div><span className="pulse-live"><i />Live</span></div>{categoryStats.length ? <div className="category-bars">{categoryStats.map(([category, count]) => <div className="category-bar-row" key={category}><div><span>{category}</span><strong>{count}</strong></div><div className="category-bar-track"><span style={{ width: `${Math.max(12, (count / categoryStats[0][1]) * 100)}%` }} /></div></div>)}</div> : <p className="muted-small">Your local activity will appear here.</p>}<p className="pulse-note"><UsersRound size={14} />AI-grouped needs you’re eligible to see.</p></section><section className="side-card safety-mini"><span className="safety-mini-icon"><ShieldCheck size={19} /></span><div><strong>Good to know</strong><p>Only the accepted helper can request your exact location—and only after you say yes.</p><Link to="/app/profile">Your privacy controls<ArrowUpRight size={14} /></Link></div></section></aside></div>
    <section className="section-block your-requests-block"><div className="section-block-heading"><div><p className="eyebrow">ACTIVE REQUESTS</p><h3>Your active requests</h3></div><Link to="/app/activity" className="section-link">My Activity<ArrowRight size={15} /></Link></div>{ownActive.length ? <div className="request-list request-list-three">{ownActive.slice(0, 3).map((request) => <RequestCard key={request.id} request={request} compact />)}</div> : <EmptyState icon={CircleHelp} title="No active requests right now" description="When you ask for help, your open and active requests appear here. Completed and cancelled requests are kept in My Activity." action={<Button size="sm" onClick={() => setModal('request')}>Create a request</Button>} />}</section>
    {modal === 'request' && <CreateRequestModal onClose={() => setModal(null)} onCreated={() => { load(); toast('Your request is live in your local circle.'); }} />}{modal === 'resource' && <CreateResourceModal onClose={() => setModal(null)} onCreated={load} />}
  </div>;
}
