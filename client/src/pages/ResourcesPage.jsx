import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, CheckCircle2, HandHeart, Home, Info, LockKeyhole, MapPin, Pencil, Plus, Search, ShieldCheck, Trash2, XCircle,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import ResourceCard, { resourceStatusLabel, resourceStatusTone } from '../components/ResourceCard';
import CreateResourceModal from '../components/CreateResourceModal';
import ResourceShareLocationModal from '../components/ResourceShareLocationModal';
import { Avatar, Badge, Button, EmptyState, ErrorState, LoadingState, Modal, formatDate, timeAgo } from '../components/UI';

function InterestModal({ resource, onClose, onSubmit, loading }) {
  const [message, setMessage] = useState('');
  const isLandmark = (resource.handoverPreference || 'community_landmark') === 'community_landmark';
  return (
    <Modal title="Express interest" eyebrow="RESOURCE OFFER" onClose={onClose}>
      <form className="request-form" onSubmit={(event) => { event.preventDefault(); onSubmit(message); }}>
        <p className="review-intro">
          Let <strong>{resource.owner?.name}</strong> know you’re interested in <strong>{resource.title}</strong>. Expressing interest reserves this resource for you right away.
        </p>
        <div className="privacy-note">
          {isLandmark ? <MapPin size={17} /> : <Home size={17} />}
          <p>
            {isLandmark
              ? <><strong>Community Landmark:</strong> {resource.landmarkName}{resource.landmarkTiming ? ` · ${resource.landmarkTiming}` : ''}</>
              : 'Pickup location will be shared by the owner after you express interest.'}
          </p>
        </div>
        <label className="field">
          <span>Message <small>Optional</small></span>
          <textarea
            rows={3}
            maxLength={500}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Optional note for the owner"
          />
        </label>
        <div className="modal-actions">
          <Button type="button" variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={loading}><HandHeart size={16} />Confirm I'm Interested</Button>
        </div>
      </form>
    </Modal>
  );
}

function WithdrawModal({ target, onClose, onConfirm, loading }) {
  return (
    <Modal title="No longer interested?" eyebrow="CONFIRM WITHDRAWAL" onClose={onClose}>
      <div className="request-form">
        <div className="privacy-note">
          <XCircle size={17} />
          <p>
            Are you sure you want to withdraw your interest in <strong>{target.resource.title}</strong>? The resource will become Available again for other community members, and any shared residential pickup location will be revoked immediately.
          </p>
        </div>
        <div className="modal-actions">
          <Button type="button" variant="quiet" onClick={onClose}>Keep reservation</Button>
          <Button type="button" variant="danger" loading={loading} onClick={onConfirm}><XCircle size={15} />Yes, withdraw interest</Button>
        </div>
      </div>
    </Modal>
  );
}

function ConfirmReceivedModal({ target, onClose, onConfirm, loading }) {
  return (
    <Modal title="Confirm resource received?" eyebrow="COMPLETE HANDOVER" onClose={onClose}>
      <div className="request-form">
        <div className="privacy-note">
          <ShieldCheck size={17} />
          <p>
            Confirming marks <strong>{target.resource.title}</strong> as received and closes this offer. Any residential pickup location shared by the owner will be removed from your view immediately.
          </p>
        </div>
        <div className="modal-actions">
          <Button type="button" variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="button" loading={loading} onClick={onConfirm}><CheckCircle2 size={15} />Yes, Confirm Received</Button>
        </div>
      </div>
    </Modal>
  );
}

export default function ResourcesPage() {
  const { toast } = useToast();
  const { community } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = ['circle', 'offered', 'requests'].includes(searchParams.get('tab')) ? searchParams.get('tab') : 'circle';
  const [tab, setTab] = useState(initialTab);
  const [sections, setSections] = useState({ circle: [], offered: [], myRequests: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editingResource, setEditingResource] = useState(null);
  const [interestTarget, setInterestTarget] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);
  const [withdrawTarget, setWithdrawTarget] = useState(null);
  const [receivedTarget, setReceivedTarget] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [revealedLocations, setRevealedLocations] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.get('/resources');
      setSections({
        circle: result.circle || result.resources || [],
        offered: result.offered || [],
        myRequests: result.myRequests || [],
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const shareResId = searchParams.get('shareResource');
    const shareIntId = searchParams.get('shareInterest');
    if (!shareResId || !shareIntId || !sections.offered.length) return;
    const matchRes = sections.offered.find((r) => r.id === shareResId);
    const matchInt = matchRes?.interests?.find((i) => i.id === shareIntId && i.status === 'interested');
    if (matchRes && matchInt) {
      setTab('offered');
      setShareTarget({
        resourceId: matchRes.id,
        interestId: matchInt.id,
        userName: matchInt.interestedUser?.name || 'this neighbour',
        resourceTitle: matchRes.title,
      });
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('shareResource');
      nextParams.delete('shareInterest');
      setSearchParams(nextParams, { replace: true });
    }
  }, [sections.offered, searchParams, setSearchParams]);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    setSearchParams(nextTab === 'circle' ? {} : { tab: nextTab }, { replace: true });
  };

  const matchesSearch = useCallback((resource) => {
    if (!search) return true;
    return `${resource.title} ${resource.description} ${resource.landmarkName || ''}`.toLowerCase().includes(search.toLowerCase());
  }, [search]);

  const filteredCircle = useMemo(() => sections.circle.filter(matchesSearch), [sections.circle, matchesSearch]);
  const filteredOffered = useMemo(() => sections.offered.filter(matchesSearch), [sections.offered, matchesSearch]);
  const filteredMyRequests = useMemo(() => sections.myRequests.filter((item) => matchesSearch(item.resource)), [sections.myRequests, matchesSearch]);

  const submitInterest = async (message) => {
    if (!interestTarget) return;
    setActionLoading(true);
    try {
      await api.post(`/resources/${interestTarget.id}/interest`, { message });
      toast('Interest registered! Check My Resource Requests for details.');
      setInterestTarget(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setActionLoading(true);
    try {
      await api.post(`/resources/${withdrawTarget.resource.id}/withdraw`);
      toast('Interest withdrawn. The resource is Available to your community again.');
      setRevealedLocations((old) => {
        const next = { ...old };
        delete next[withdrawTarget.resource.id];
        return next;
      });
      setWithdrawTarget(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const confirmReceived = async () => {
    if (!receivedTarget) return;
    setActionLoading(true);
    try {
      await api.post(`/resources/${receivedTarget.resource.id}/confirm-received`);
      toast('Resource marked as received! Any shared residential location access has been removed.');
      setRevealedLocations((old) => {
        const next = { ...old };
        delete next[receivedTarget.resource.id];
        return next;
      });
      setReceivedTarget(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const revokeLocation = async (resourceId, interestId) => {
    try {
      await api.post(`/resources/${resourceId}/interests/${interestId}/location-consent/revoke`);
      toast('Residential pickup location access revoked.');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const viewPickupLocation = async (resourceId) => {
    try {
      const result = await api.get(`/resources/${resourceId}/private-location`);
      setRevealedLocations((old) => ({ ...old, [resourceId]: result }));
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const removeResource = async (resource) => {
    try {
      await api.delete(`/resources/${resource.id}`);
      toast('Resource offer removed.');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="resources-page">
      <div className="page-intro-row">
        <div>
          <p className="eyebrow">SHARE WHAT YOU HAVE</p>
          <h2>Useful things, closer to home.</h2>
          <p>Offer items to neighbours with a public landmark or private residential pickup.</p>
        </div>
        <Button onClick={() => setShowCreate(true)}><Plus size={17} />Offer a resource</Button>
      </div>

      <div className="resource-safety-banner">
        <span><ShieldCheck size={20} /></span>
        <div>
          <strong>Private by default, simple handover.</strong>
          <p>Community landmarks are shown in the offer; residential pickup coordinates stay hidden unless you explicitly share them with the interested neighbour.</p>
        </div>
        <Info size={17} />
      </div>

      <div className="activity-tabs" role="tablist" aria-label="Resource sections">
        <button type="button" role="tab" aria-selected={tab === 'offered'} className={`activity-tab ${tab === 'offered' ? 'activity-tab-active' : ''}`} onClick={() => switchTab('offered')}>
          <span>Resources You Offered</span>
          <b>{sections.offered.length}</b>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'requests'} className={`activity-tab ${tab === 'requests' ? 'activity-tab-active' : ''}`} onClick={() => switchTab('requests')}>
          <span>Resources You Are Interested In</span>
          <b>{sections.myRequests.length}</b>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'circle'} className={`activity-tab ${tab === 'circle' ? 'activity-tab-active' : ''}`} onClick={() => switchTab('circle')}>
          <span>Resources in Your Circle</span>
          <b>{sections.circle.length}</b>
        </button>
      </div>

      <div className="filter-toolbar">
        <label className="search-field">
          <Search size={18} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search resources…" aria-label="Search resources" />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search">×</button>}
        </label>
      </div>

      {loading ? (
        <LoadingState label="Loading community resources…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : tab === 'circle' ? (
        filteredCircle.length ? (
          <div className="resource-grid">
            {filteredCircle.map((resource) => (
              <ResourceCard key={resource.id} resource={resource} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={HandHeart}
            title={search ? 'No available resources match your search' : 'No available offers in your circle right now'}
            description={search ? 'Try clearing your search.' : 'Available offers from neighbours appear here. Your own offers are under Resources You Offered.'}
            action={<Button onClick={() => setShowCreate(true)}><Plus size={16} />Offer a resource</Button>}
          />
        )
      ) : tab === 'offered' ? (
        filteredOffered.length ? (
          <div className="activity-list">
            {filteredOffered.map((resource) => {
              const isResidential = (resource.handoverPreference || 'community_landmark') === 'residential_pickup';
              const active = resource.activeInterest;
              const isAvailable = ['available', 'open'].includes(resource.status) && !active;
              return (
                <article className="activity-card resource-manage-card" key={resource.id}>
                  <div className="activity-card-top">
                    {resource.images?.length > 0 && (
                      <img src={resource.images[0]} alt={resource.title} className="resource-manage-thumb" />
                    )}
                    <div className="activity-card-heading">
                      <div className="activity-badges">
                        <Badge tone={resourceStatusTone[resource.status] || 'neutral'} dot>
                          {resourceStatusLabel[resource.status] || resource.status}
                        </Badge>
                        <Badge tone={isResidential ? 'purple' : 'blue'}>
                          {isResidential ? 'Residential Pickup' : 'Community Landmark'}
                        </Badge>
                      </div>
                      <Link to={`/app/resources/${resource.id}`} className="activity-title-link">
                        <h3>{resource.title}</h3>
                      </Link>
                      <p className="muted-small">{resource.description}</p>
                    </div>
                    <div className="resource-manage-actions">
                      <Link to={`/app/resources/${resource.id}`} className="button button-secondary button-sm">
                        View offer <ArrowUpRight size={14} />
                      </Link>
                      {isAvailable && (
                        <>
                          <Button variant="quiet" size="sm" onClick={() => setEditingResource(resource)}>
                            <Pencil size={14} />Edit
                          </Button>
                          <Button variant="quiet-danger" size="sm" onClick={() => removeResource(resource)}>
                            <Trash2 size={14} />Remove
                          </Button>
                        </>
                      )}
                    </div>
                  </div>

                  {!isResidential ? (
                    <p className="muted-small">
                      <MapPin size={13} /> <strong>Landmark:</strong> {resource.landmarkName}
                      {resource.landmarkTiming ? ` · ${resource.landmarkTiming}` : ''}
                      {resource.landmarkInstructions ? ` · ${resource.landmarkInstructions}` : ''}
                    </p>
                  ) : (
                    <p className="muted-small">
                      <Home size={13} /> Residential pickup — exact coordinates remain private unless you click Share My Location for an interested user.
                    </p>
                  )}

                  {resource.status === 'completed' ? (
                    <p className="muted-small">
                      Exchange completed — any shared residential pickup location access has been removed.
                    </p>
                  ) : !isAvailable && (
                    <p className="muted-small">
                      Editing and removal are disabled while someone is currently interested.
                    </p>
                  )}

                  {resource.interests?.length > 0 ? (
                    <div className="resource-interests-box">
                      <p className="eyebrow">INTEREST ACTIVITY ({resource.interests.length})</p>
                      {resource.interests.map((item) => {
                        const isCurrent = active?.id === item.id && item.status === 'interested';
                        return (
                          <div className="resource-interest-row" key={item.id}>
                            <div className="resource-interest-user">
                              <Avatar name={item.interestedUser?.name || 'Neighbour'} size="sm" />
                              <div>
                                <div className="activity-badges">
                                  {item.interestedUser?.id ? (
                                    <Link to={`/app/members/${item.interestedUser.id}`} className="text-button">
                                      <strong>{item.interestedUser.name}</strong>
                                    </Link>
                                  ) : (
                                    <strong>{item.interestedUser?.name || 'Neighbour'}</strong>
                                  )}
                                  <Badge tone={resourceStatusTone[item.status] || 'neutral'}>
                                    {resourceStatusLabel[item.status] || item.status}
                                  </Badge>
                                  {isResidential && item.status === 'interested' && (
                                    <Badge tone={item.locationShared ? 'green' : 'neutral'}>
                                      {item.locationShared ? 'Location Shared' : 'Location Not Shared'}
                                    </Badge>
                                  )}
                                </div>
                                {item.message && <p className="muted-small">“{item.message}”</p>}
                                <small className="muted-small">
                                  Expressed {formatDate(item.createdAt, true)}
                                  {item.withdrawnAt ? ` · Withdrawn ${formatDate(item.withdrawnAt, true)}` : ''}
                                  {item.completedAt ? ` · Completed ${formatDate(item.completedAt, true)}` : ''}
                                </small>
                              </div>
                            </div>

                            {isResidential && isCurrent && (
                              <div className="resource-interest-controls">
                                {item.locationShared ? (
                                  <Button variant="quiet-danger" size="sm" onClick={() => revokeLocation(resource.id, item.id)}>
                                    Revoke location
                                  </Button>
                                ) : (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => setShareTarget({
                                      resourceId: resource.id,
                                      interestId: item.id,
                                      userName: item.interestedUser?.name || 'this neighbour',
                                      resourceTitle: resource.title,
                                    })}
                                  >
                                    <MapPin size={14} />Confirm and Share Location
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="muted-small">No neighbours have expressed interest yet.</p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={HandHeart}
            title="You haven’t offered any resources yet"
            description="Offer an item with a public landmark or private residential pickup."
            action={<Button onClick={() => setShowCreate(true)}><Plus size={16} />Offer a resource</Button>}
          />
        )
      ) : filteredMyRequests.length ? (
        <div className="activity-list">
          {filteredMyRequests.map(({ resource, interest }) => {
            const isResidential = (resource.handoverPreference || 'community_landmark') === 'residential_pickup';
            const isWithdrawn = interest.status === 'withdrawn';
            const isCompleted = interest.status === 'completed' || resource.status === 'completed';
            const canWithdraw = !isWithdrawn && !isCompleted && resource.isCurrentInterestedUser && interest.status === 'interested';
            const revealed = revealedLocations[resource.id];

            return (
              <article className="activity-card" key={interest.id}>
                <div className="activity-card-top">
                  {resource.images?.length > 0 && (
                    <img src={resource.images[0]} alt={resource.title} className="resource-manage-thumb" />
                  )}
                  <div className="activity-card-heading">
                    <div className="activity-badges">
                      <Badge tone={resourceStatusTone[interest.status] || 'neutral'} dot>
                        {resourceStatusLabel[interest.status] || interest.status}
                      </Badge>
                      {isResidential && !isWithdrawn && !isCompleted && (
                        <Badge tone={interest.locationShared ? 'green' : 'neutral'}>
                          {interest.locationShared ? 'Pickup Location Shared' : 'Pickup Location Pending'}
                        </Badge>
                      )}
                    </div>
                    <Link to={`/app/resources/${resource.id}`} className="activity-title-link">
                      <h3>{resource.title}</h3>
                    </Link>
                    <p className="muted-small">
                      Offered by{' '}
                      {resource.owner?.id ? (
                        <Link to={`/app/members/${resource.owner.id}`} className="text-button">{resource.owner.name}</Link>
                      ) : (
                        resource.owner?.name || 'Neighbour'
                      )}
                      {' · '}
                      {resource.approximateDistance}
                      {' · '}
                      Expressed {timeAgo(interest.createdAt)}
                    </p>
                  </div>

                  <div className="resource-manage-actions">
                    <Link to={`/app/resources/${resource.id}`} className="button button-secondary button-sm">
                      View offer <ArrowUpRight size={14} />
                    </Link>
                    {canWithdraw && (
                      <>
                        <Button size="sm" onClick={() => setReceivedTarget({ resource, interest })}>
                          <CheckCircle2 size={14} />Confirm Received
                        </Button>
                        <Button variant="danger-outline" size="sm" onClick={() => setWithdrawTarget({ resource, interest })}>
                          <XCircle size={14} />I'm No Longer Interested
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {!isWithdrawn && !isCompleted ? (
                  <div className="activity-card-details">
                    {!isResidential ? (
                      <span className="muted-small">
                        <MapPin size={13} /> <strong>Landmark:</strong> {resource.landmarkName}
                        {resource.landmarkTiming ? ` · ${resource.landmarkTiming}` : ''}
                        {resource.landmarkInstructions ? ` · ${resource.landmarkInstructions}` : ''}
                      </span>
                    ) : interest.locationShared ? (
                      revealed ? (
                        <div className="exact-location">
                          <span>Pickup location (shared privately)</span>
                          {revealed.location.address && <strong>{revealed.location.address}</strong>}
                          {revealed.location.notes && <small>Instructions: {revealed.location.notes}</small>}
                          {Number.isFinite(revealed.location.latitude) && Number.isFinite(revealed.location.longitude) && (
                            <small>Coordinates: {revealed.location.latitude.toFixed(5)}, {revealed.location.longitude.toFixed(5)}</small>
                          )}
                        </div>
                      ) : (
                        <Button variant="secondary" size="sm" onClick={() => viewPickupLocation(resource.id)}>
                          <LockKeyhole size={14} />View shared pickup location
                        </Button>
                      )
                    ) : (
                      <span className="muted-small">
                        <Home size={13} /> Pickup location will be shared by the owner after you express interest.
                      </span>
                    )}
                  </div>
                ) : isCompleted ? (
                  <p className="muted-small">
                    Completed {interest.completedAt ? formatDate(interest.completedAt, true) : ''} · Residential pickup details are no longer accessible.
                  </p>
                ) : (
                  <p className="activity-cancel-reason">
                    Withdrawn {interest.withdrawnAt ? formatDate(interest.withdrawnAt, true) : ''} · Residential pickup details are no longer accessible.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={HandHeart}
          title="No interested resources yet"
          description="Resources you express interest in will appear here."
          action={<Button variant="secondary" onClick={() => switchTab('circle')}>Browse Resources in Your Circle</Button>}
        />
      )}

      <div className="resource-bottom-note">
        <Info size={16} />
        <span>
          {community?.communityType === 'locality'
            ? 'Resources stay within your shared locality, and anyone can participate.'
            : 'Resources follow the same individual 2 km visibility rule as help requests, and anyone can participate.'}
        </span>
        <ArrowRight size={15} />
      </div>

      {showCreate && (
        <CreateResourceModal
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            switchTab('offered');
            load();
          }}
        />
      )}
      {editingResource && (
        <CreateResourceModal
          resource={editingResource}
          onClose={() => setEditingResource(null)}
          onSaved={load}
        />
      )}
      {interestTarget && (
        <InterestModal
          resource={interestTarget}
          onClose={() => setInterestTarget(null)}
          onSubmit={submitInterest}
          loading={actionLoading}
        />
      )}
      {shareTarget && (
        <ResourceShareLocationModal
          target={shareTarget}
          returnPath={`/app/resources?tab=offered&shareResource=${shareTarget.resourceId}&shareInterest=${shareTarget.interestId}`}
          onClose={() => setShareTarget(null)}
          onShared={load}
        />
      )}
      {withdrawTarget && (
        <WithdrawModal
          target={withdrawTarget}
          onClose={() => setWithdrawTarget(null)}
          onConfirm={confirmWithdraw}
          loading={actionLoading}
        />
      )}
      {receivedTarget && (
        <ConfirmReceivedModal
          target={receivedTarget}
          onClose={() => setReceivedTarget(null)}
          onConfirm={confirmReceived}
          loading={actionLoading}
        />
      )}
    </div>
  );
}
