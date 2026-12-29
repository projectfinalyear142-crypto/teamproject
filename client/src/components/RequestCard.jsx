import { ArrowUpRight, Clock3, MapPin, UsersRound } from 'lucide-react';
import { Link } from 'react-router-dom';
import CategoryIcon from './CategoryIcon';
import { Avatar, Badge, timeAgo } from './UI';

const statusTone = { open: 'green', accepted: 'blue', in_progress: 'purple', completed: 'neutral', cancelled: 'red', expired: 'neutral' };
const statusLabel = { open: 'Open', accepted: 'Accepted', in_progress: 'In Progress', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired' };
const urgencyTone = { Urgent: 'red', High: 'orange', Normal: 'neutral', Low: 'neutral' };

export default function RequestCard({ request, compact = false }) {
  return <Link to={`/app/requests/${request.id}`} className={`request-card ${compact ? 'request-card-compact' : ''}`}>
    <div className="request-card-top">
      <span className={`category-icon category-${request.category.toLowerCase().replaceAll(' ', '-')}`}><CategoryIcon category={request.category} size={20} /></span>
      <div className="request-card-badges"><Badge tone={statusTone[request.status] || 'neutral'} dot>{statusLabel[request.status] || request.status.replace('_', ' ')}</Badge>{request.urgency !== 'Normal' && <Badge tone={urgencyTone[request.urgency]}>{request.urgency}</Badge>}</div>
      <ArrowUpRight className="card-arrow" size={18} aria-hidden="true" />
    </div>
    <div className="request-card-content">
      <p className="request-category">{request.category}</p>
      <h3>{request.title}</h3>
      {!compact && <p className="request-description">{request.description}</p>}
      {request.requiredSkills?.length > 0 && <div className="chip-row">{request.requiredSkills.map((skill) => <span className="skill-chip" key={skill}>{skill}</span>)}</div>}
    </div>
    <div className="request-card-footer">
      <div className="request-person"><Avatar name={request.isOwn ? 'You' : request.requester?.name || 'Neighbour'} size="sm" /><span>{request.isOwn ? 'Your request' : request.requester?.name || 'Neighbour'}</span></div>
      <span className="request-meta"><MapPin size={14} />{request.approximateDistance}</span>
      <span className="request-meta request-time"><Clock3 size={14} />{timeAgo(request.createdAt)}</span>
    </div>
    {request.duplicateFlag && <div className="inline-note"><UsersRound size={14} />Similar to another active request — review before travelling.</div>}
  </Link>;
}
