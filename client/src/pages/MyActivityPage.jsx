import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, ClipboardList, Clock3, HandHeart, Plus, Star, UserRound, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import CategoryIcon from '../components/CategoryIcon';
import CreateRequestModal from '../components/CreateRequestModal';
import { Avatar, Badge, Button, EmptyState, ErrorState, LoadingState, formatDate, timeAgo } from '../components/UI';

const statusTone = { open: 'green', accepted: 'blue', in_progress: 'purple', completed: 'neutral', cancelled: 'red', expired: 'neutral' };
const statusLabel = { open: 'Open', accepted: 'Accepted', in_progress: 'In Progress', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired' };

function ReviewListCard({ title, emptyText, reviews, mode }) {
  return (
    <section className="profile-card activity-reviews-section">
      <div className="profile-card-heading">
        <div>
          <p className="eyebrow">{mode === 'received' ? 'REVIEWS RECEIVED' : 'REVIEWS SUBMITTED'}</p>
          <h3>{title}</h3>
        </div>
        <Star size={18} />
      </div>
      {reviews.length === 0 ? (
        <p className="muted-small">{emptyText}</p>
      ) : (
        <div className="review-list">
          {reviews.map((review) => {
            const person = mode === 'received' ? review.reviewer : review.reviewee;
            return (
              <article className="review-card" key={review.id}>
                <div className="review-card-top">
                  <div className="stars-row" aria-label={`${review.rating} out of 5 stars`}>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <Star key={value} size={15} className={value <= review.rating ? 'star-filled' : 'star-empty'} fill="currentColor" />
                    ))}
                  </div>
                  <small className="muted-small">{formatDate(review.createdAt, true)}</small>
                </div>
                {review.comment ? <p className="review-comment">{review.comment}</p> : <p className="muted-small">No written comment added.</p>}
                <div className="review-card-footer">
                  <span>
                    {mode === 'received' ? 'From' : 'For'}{' '}
                    {person?.id ? <Link to={`/app/members/${person.id}`} className="text-button">{person.name}</Link> : (person?.name || 'Neighbour')}
                  </span>
                  {review.request?.id && (
                    <Link to={`/app/requests/${review.request.id}`} className="text-button">
                      {review.request.title} <ArrowUpRight size={13} />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default function MyActivityPage() {
  const [data, setData] = useState({ requests: [], reviewsReceived: [], reviewsSubmitted: [], ratingSummary: { averageRating: 0, totalReviews: 0 } });
  const [tab, setTab] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.get('/users/me/activity');
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const requests = data.requests || [];
    return {
      all: requests.length,
      posted: requests.filter((r) => r.userRole === 'requester').length,
      accepted: requests.filter((r) => r.userRole === 'helper').length,
      in_progress: requests.filter((r) => r.status === 'in_progress').length,
      completed: requests.filter((r) => r.status === 'completed').length,
      cancelled: requests.filter((r) => r.status === 'cancelled').length,
      reviews: (data.reviewsReceived?.length || 0) + (data.reviewsSubmitted?.length || 0),
    };
  }, [data]);

  const filteredRequests = useMemo(() => {
    const requests = data.requests || [];
    if (tab === 'posted') return requests.filter((r) => r.userRole === 'requester');
    if (tab === 'accepted') return requests.filter((r) => r.userRole === 'helper');
    if (tab === 'in_progress') return requests.filter((r) => r.status === 'in_progress');
    if (tab === 'completed') return requests.filter((r) => r.status === 'completed');
    if (tab === 'cancelled') return requests.filter((r) => r.status === 'cancelled');
    return requests;
  }, [data.requests, tab]);

  const tabs = [
    ['all', 'All requests', counts.all],
    ['posted', 'Posted by me', counts.posted],
    ['accepted', 'Accepted by me', counts.accepted],
    ['in_progress', 'In Progress', counts.in_progress],
    ['completed', 'Completed', counts.completed],
    ['cancelled', 'Cancelled', counts.cancelled],
    ['reviews', 'Reviews', counts.reviews],
  ];

  if (loading) return <LoadingState label="Loading your activity history…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="requests-page my-activity-page">
      <div className="page-intro-row">
        <div>
          <p className="eyebrow">PERSONAL HISTORY</p>
          <h2>My Activity</h2>
          <p>Track requests you posted or accepted, active work in progress, completed and cancelled history, and reviews.</p>
        </div>
        <Button onClick={() => setShowCreate(true)}><Plus size={17} />Ask for help</Button>
      </div>

      <div className="request-summary-strip">
        <div><strong>{counts.posted}</strong><span>posted by you</span></div>
        <div><strong>{counts.accepted}</strong><span>accepted by you</span></div>
        <div><strong>{counts.completed}</strong><span>completed</span></div>
        <div>
          <strong>{data.ratingSummary?.totalReviews ? `${data.ratingSummary.averageRating} ★` : '—'}</strong>
          <span>{data.ratingSummary?.totalReviews || 0} helper review{data.ratingSummary?.totalReviews === 1 ? '' : 's'}</span>
        </div>
      </div>

      <div className="activity-tabs" role="tablist" aria-label="Activity filter">
        {tabs.map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`activity-tab ${tab === key ? 'activity-tab-active' : ''}`}
            onClick={() => setTab(key)}
          >
            <span>{label}</span>
            <b>{count}</b>
          </button>
        ))}
      </div>

      {tab === 'reviews' ? (
        <div className="activity-reviews-grid">
          <ReviewListCard
            title={`Reviews you received (${data.reviewsReceived.length})`}
            emptyText="When requesters review your help after completion, their ratings and written feedback will appear here."
            reviews={data.reviewsReceived}
            mode="received"
          />
          <ReviewListCard
            title={`Reviews you submitted (${data.reviewsSubmitted.length})`}
            emptyText="Reviews you leave for helpers after completed requests will appear here."
            reviews={data.reviewsSubmitted}
            mode="submitted"
          />
        </div>
      ) : filteredRequests.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No matching activity yet"
          description="Requests you post or accept, along with their status history, will appear here."
          action={tab === 'all' && <Button onClick={() => setShowCreate(true)}><Plus size={16} />Ask for help</Button>}
        />
      ) : (
        <div className="activity-list">
          {filteredRequests.map((request) => {
            const partner = request.userRole === 'requester' ? request.acceptedHelper : request.requester;
            return (
              <article className="activity-card" key={request.id}>
                <div className="activity-card-top">
                  <span className={`category-icon category-${request.category.toLowerCase().replaceAll(' ', '-')}`}>
                    <CategoryIcon category={request.category} size={20} />
                  </span>
                  <div className="activity-card-heading">
                    <div className="activity-badges">
                      <Badge tone={request.userRole === 'requester' ? 'blue' : 'green'}>
                        {request.userRole === 'requester' ? 'Posted by you' : 'Accepted by you'}
                      </Badge>
                      <Badge tone={statusTone[request.status] || 'neutral'} dot>
                        {statusLabel[request.status] || request.status}
                      </Badge>
                      {request.urgency !== 'Normal' && (
                        <Badge tone={request.urgency === 'Urgent' ? 'red' : 'orange'}>{request.urgency}</Badge>
                      )}
                    </div>
                    <Link to={`/app/requests/${request.id}`} className="activity-title-link">
                      <h3>{request.title}</h3>
                    </Link>
                    <p className="muted-small">{request.category} · {request.approximateArea} · Posted {timeAgo(request.createdAt)}</p>
                  </div>
                  <Link to={`/app/requests/${request.id}`} className="button button-secondary button-sm">
                    Open <ArrowUpRight size={14} />
                  </Link>
                </div>

                <div className="activity-card-details">
                  {request.userRole === 'requester' ? (
                    request.acceptedHelper ? (
                      <div className="activity-partner">
                        <Avatar name={request.acceptedHelper.name} size="sm" />
                        <span>
                          Helper:{' '}
                          <Link to={`/app/members/${request.acceptedHelper.id}`} className="text-button">
                            {request.acceptedHelper.name}
                          </Link>
                          {request.acceptedHelperRating?.totalReviews > 0 && ` · ★ ${request.acceptedHelperRating.averageRating} (${request.acceptedHelperRating.totalReviews})`}
                        </span>
                      </div>
                    ) : (
                      <span className="muted-small">
                        {request.status === 'open' ? 'Pending acceptance — you can delete this request from its detail page if needed.' : 'No helper was assigned.'}
                      </span>
                    )
                  ) : (
                    partner && (
                      <div className="activity-partner">
                        <Avatar name={partner.name} size="sm" />
                        <span>
                          Requester:{' '}
                          <Link to={`/app/members/${partner.id}`} className="text-button">{partner.name}</Link>
                        </span>
                      </div>
                    )
                  )}

                  <div className="activity-timestamps">
                    {request.acceptedAt && <span><HandHeart size={13} />Accepted {formatDate(request.acceptedAt, true)}</span>}
                    {request.status === 'in_progress' && <span><Clock3 size={13} />Assistance currently in progress</span>}
                    {request.completedAt && <span><CheckCircle2 size={13} />Completed {formatDate(request.completedAt, true)}</span>}
                    {request.cancelledAt && <span><XCircle size={13} />Cancelled {formatDate(request.cancelledAt, true)}</span>}
                  </div>
                </div>

                {request.status === 'cancelled' && request.cancellationReason && (
                  <p className="activity-cancel-reason">Cancellation reason: {request.cancellationReason}</p>
                )}

                {request.status === 'completed' && (
                  <div className="activity-review-bar">
                    {request.userRole === 'requester' ? (
                      request.reviewSubmitted ? (
                        <span className="activity-review-note">
                          <Star size={14} className="star-filled" fill="currentColor" />
                          You rated {request.reviewSubmitted.rating}/5
                          {request.reviewSubmitted.comment ? ` — “${request.reviewSubmitted.comment}”` : ''}
                        </span>
                      ) : request.acceptedHelperId ? (
                        <Link to={`/app/requests/${request.id}`} className="text-button">
                          <Star size={14} /> Leave a review for your helper
                        </Link>
                      ) : null
                    ) : request.reviewReceived ? (
                      <span className="activity-review-note">
                        <Star size={14} className="star-filled" fill="currentColor" />
                        Requester rated {request.reviewReceived.rating}/5
                        {request.reviewReceived.comment ? ` — “${request.reviewReceived.comment}”` : ''}
                      </span>
                    ) : (
                      <span className="muted-small">Completed · No review submitted yet</span>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {showCreate && <CreateRequestModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); load(); }} />}
    </div>
  );
}
