import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, MessageCircle, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { Avatar, Badge, EmptyState, ErrorState, LoadingState } from '../components/UI';

export default function MessagesPage() {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => { setLoading(true); try { const result = await api.get('/requests?scope=mine'); setRequests(result.requests.filter((request) => request.acceptedHelperId)); } catch (err) { setError(err.message); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);
  return <div className="messages-page"><div className="page-intro-row"><div><p className="eyebrow">PRIVATE CONVERSATIONS</p><h2>Good communication makes good help.</h2><p>Messages live inside accepted requests, visible only to the requester and helper.</p></div></div><div className="message-privacy-banner"><ShieldCheck size={18} /><span>Only request participants can read these conversations. Exact location sharing is a separate, consent-based step.</span></div>{loading ? <LoadingState label="Opening your conversations…" /> : error ? <ErrorState message={error} onRetry={load} /> : requests.length ? <div className="conversation-list">{requests.map((request) => <Link to={`/app/requests/${request.id}`} className="conversation-card" key={request.id}><Avatar name={request.isOwn ? request.acceptedHelper?.name || 'Helper' : request.requester?.name || 'Neighbour'} size="lg" /><div className="conversation-copy"><div><h3>{request.title}</h3><Badge tone={request.status === 'completed' ? 'neutral' : 'green'}>{request.status.replace('_', ' ')}</Badge></div><p>{request.isOwn ? `With ${request.acceptedHelper?.name || 'your helper'}` : `With ${request.requester?.name || 'the requester'}`} · {request.category}</p><small>Open the request to read and send messages</small></div><ArrowUpRight size={19} /></Link>)}</div> : <EmptyState icon={MessageCircle} title="No conversations yet" description="Once you accept a request or a neighbour accepts yours, you can coordinate here." action={<Link to="/app/requests" className="button button-primary button-sm">Discover help<ArrowUpRight size={15} /></Link>} />}</div>;
}
