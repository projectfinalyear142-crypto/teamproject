import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft, CheckCircle2, Clock3, HandHeart, Home, LockKeyhole, MapPin, Pencil, ShieldCheck, Trash2, UserRound, XCircle,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import CreateResourceModal from '../components/CreateResourceModal';
import ResourceShareLocationModal from '../components/ResourceShareLocationModal';
import { resourceStatusLabel, resourceStatusTone } from '../components/ResourceCard';
import { Avatar, Badge, Button, ErrorState, LoadingState, Modal, formatDate, timeAgo } from '../components/UI';

function ExpressInterestModal({ resource, onClose, onSubmit, loading }) {
  const [message, setMessage] = useState('');
  return (
    <Modal title="Express interest" eyebrow="RESOURCE OFFER" onClose={onClose}>
      <form className="request-form" onSubmit={(event) => { event.preventDefault(); onSubmit(message); }}>
        <p className="review-intro">
          Confirming registers your interest in <strong>{resource.title}</strong> and makes it reserved for you.
        </p>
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

function WithdrawConfirmModal({ resource, onClose, onConfirm, loading }) {
  return (
    <Modal title="No longer interested?" eyebrow="CONFIRM WITHDRAWAL" onClose={onClose}>
      <div className="request-form">
        <div className="privacy-note">
          <XCircle size={17} />
          <p>
            Are you sure you want to withdraw your interest in <strong>{resource.title}</strong>? The resource will become Available again for other community members, and any shared residential pickup location will be revoked immediately.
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

function ConfirmReceivedModal({ resource, onClose, onConfirm, loading }) {
  return (
    <Modal title="Confirm resource received?" eyebrow="COMPLETE HANDOVER" onClose={onClose}>
      <div className="request-form">
        <div className="privacy-note">
          <ShieldCheck size={17} />
          <p>
            Confirming marks <strong>{resource.title}</strong> as received and closes this offer. Any residential pickup location shared by the owner will be removed from your view immediately.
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

export default function ResourceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const [modal, setModal] = useState(null);
  const [shareTarget, setShareTarget] = useState(null);
  const [exactLocation, setExactLocation] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.get(`/resources/${id}`);
      setData(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const shareIntId = searchParams.get('shareInterest');
    if (!shareIntId || !data?.isOwner || !data?.activeInterest) return;
    if (data.activeInterest.id === shareIntId && data.activeInterest.status === 'interested') {
      setShareTarget({
        resourceId: data.resource.id,
        interestId: data.activeInterest.id,
        userName: data.activeInterest.interestedUser?.name || 'this neighbour',
        resourceTitle: data.resource.title,
      });
      const next = new URLSearchParams(searchParams);
      next.delete('shareInterest');
      setSearchParams(next, { replace: true });
    }
  }, [data, searchParams, setSearchParams]);

  if (loading) return <LoadingState label="Opening resource details…" />;
  if (error || !data) return <ErrorState message={error || 'Resource unavailable.'} onRetry={load} />;

  const { resource, isOwner, isCurrentInterestedUser, canExpressInterest, canWithdraw, canEditOrRemove, activeInterest, myInterest, interests } = data;
  const photos = resource.images?.length ? resource.images : (resource.imageUrl ? [resource.imageUrl] : []);
  const isResidential = (resource.handoverPreference || 'community_landmark') === 'residential_pickup';

  const expressInterest = async (message) => {
    setAction('interest');
    try {
      await api.post(`/resources/${id}/interest`, { message });
      toast('Interest registered! This resource is now reserved for you.');
      setModal(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  const withdrawInterest = async () => {
    setAction('withdraw');
    try {
      await api.post(`/resources/${id}/withdraw`);
      toast('Interest withdrawn. The resource is Available to the community again.');
      setExactLocation(null);
      setModal(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  const confirmReceived = async () => {
    setAction('complete');
    try {
      await api.post(`/resources/${id}/confirm-received`);
      toast('Resource marked as received! Any shared residential location access has been removed.');
      setExactLocation(null);
      setModal(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  const confirmShareLocation = async () => {
    if (!shareTarget) return;
    setAction('share');
    try {
      await api.post(`/resources/${id}/interests/${shareTarget.interestId}/location-consent`, { confirm: true });
      toast(`Pickup location shared with ${shareTarget.userName}.`);
      setShareTarget(null);
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  const revokeLocation = async (interestId) => {
    setAction('revoke');
    try {
      await api.post(`/resources/${id}/interests/${interestId}/location-consent/revoke`);
      toast('Location access revoked.');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  const viewPickupLocation = async () => {
    setAction('view_location');
    try {
      const result = await api.get(`/resources/${id}/private-location`);
      setExactLocation(result);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  const removeResource = async () => {
    setAction('remove');
    try {
      await api.delete(`/resources/${id}`);
      toast('Resource offer removed.');
      navigate('/app/resources?tab=offered', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setAction('');
    }
  };

  return (
    <div className="request-detail-page">
      <div className="detail-back">
        <button type="button" className="back-button" onClick={() => navigate('/app/resources')}>
          <ArrowLeft size={16} /> Back to resources
        </button>
        {isOwner && <Badge tone="blue">Your offer</Badge>}
        {isCurrentInterestedUser && <Badge tone="green">You expressed interest</Badge>}
        {myInterest?.status === 'completed' && !isCurrentInterestedUser && <Badge tone="green">Received</Badge>}
        {myInterest?.status === 'withdrawn' && !isCurrentInterestedUser && <Badge tone="red">Withdrawn</Badge>}
      </div>

      <div className="detail-layout">
        <div className="detail-main">
          <section className="detail-hero-card">
            <div className="detail-hero-top">
              <Badge tone={resourceStatusTone[resource.status] || 'neutral'} dot>
                {resourceStatusLabel[resource.status] || resource.status}
              </Badge>
              <Badge tone={isResidential ? 'purple' : 'blue'}>
                {isResidential ? 'Residential Pickup' : 'Community Landmark'}
              </Badge>
            </div>
            <h2>{resource.title}</h2>
            <p className="detail-description">{resource.description}</p>

            {photos.length > 0 && (
              <div className={photos.length > 1 ? 'resource-gallery' : ''}>
                {photos.map((src, index) => (
                  <img
                    key={`${src}-${index}`}
                    className={photos.length > 1 ? 'resource-gallery-img' : 'detail-image'}
                    src={src}
                    alt={`${resource.title} photo ${index + 1}`}
                    loading="lazy"
                  />
                ))}
              </div>
            )}

            <div className="detail-meta-row">
              <span><MapPin size={15} />{resource.approximateArea} · {resource.approximateDistance}</span>
              <span><Clock3 size={15} />Posted {formatDate(resource.createdAt, true)} ({timeAgo(resource.createdAt)})</span>
            </div>

            {resource.status === 'completed' ? (
              <div className="privacy-note">
                <CheckCircle2 size={17} />
                <p>This resource handover is completed. Any shared residential pickup location access has been removed.</p>
              </div>
            ) : !isResidential ? (
              (isOwner || isCurrentInterestedUser || ['available', 'open'].includes(resource.status)) && (
                <div className="landmark-detail-banner">
                  <MapPin size={17} />
                  <div>
                    <strong>Community Landmark: {resource.landmarkName || 'Public meeting point'}</strong>
                    {resource.landmarkTiming && <p>Preferred timing: {resource.landmarkTiming}</p>}
                    {resource.landmarkInstructions && <p>{resource.landmarkInstructions}</p>}
                  </div>
                </div>
              )
            ) : (
              <div className="privacy-note">
                <Home size={17} />
                <p>Pickup location will be shared by the owner after you express interest.</p>
              </div>
            )}
          </section>

          {isOwner && interests.length > 0 && (
            <section className="detail-card">
              <div className="detail-card-heading">
                <div>
                  <p className="eyebrow">INTEREST ACTIVITY</p>
                  <h3>Interested neighbours ({interests.length})</h3>
                </div>
              </div>
              <div className="resource-interests-box">
                {interests.map((item) => {
                  const isCurrent = activeInterest?.id === item.id && item.status === 'interested';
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
                            <Button variant="quiet-danger" size="sm" loading={action === 'revoke'} onClick={() => revokeLocation(item.id)}>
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
            </section>
          )}
        </div>

        <aside className="detail-sidebar">
          <section className="detail-card action-card">
            <div className="detail-card-heading">
              <h3>Resource status</h3>
              <HandHeart size={17} />
            </div>

            {canExpressInterest && (
              <>
                <p>This offer is Available in your community. Express interest to reserve it and view pickup details.</p>
                <Button className="full-width" onClick={() => setModal('interest')}>
                  <HandHeart size={16} />I'm Interested
                </Button>
              </>
            )}

            {isCurrentInterestedUser && activeInterest && (
              <>
                <p>Your interest is registered. Once you receive the item, confirm below to complete the handover and remove access to any shared pickup location.</p>
                <Button className="full-width" onClick={() => setModal('confirm_received')}>
                  <CheckCircle2 size={16} />Confirm Received
                </Button>
                {canWithdraw && (
                  <Button variant="danger-outline" className="full-width" onClick={() => setModal('withdraw')}>
                    <XCircle size={16} />I'm No Longer Interested
                  </Button>
                )}
              </>
            )}

            {!isCurrentInterestedUser && myInterest?.status === 'completed' && (
              <p className="muted-small">
                You confirmed receiving this resource{myInterest.completedAt ? ` on ${formatDate(myInterest.completedAt, true)}` : ''}. Any shared residential pickup location is no longer accessible.
              </p>
            )}

            {!isCurrentInterestedUser && myInterest?.status === 'withdrawn' && (
              <p className="muted-small">
                You withdrew your interest on {formatDate(myInterest.withdrawnAt, true)}. Any shared residential pickup location has been revoked.
              </p>
            )}

            {isOwner && resource.status === 'completed' && (
              <p className="muted-small">
                Handover completed{resource.completedAt ? ` on ${formatDate(resource.completedAt, true)}` : ''}. Any shared residential pickup location access has been removed.
              </p>
            )}

            {isOwner && activeInterest && (
              <>
                <p>
                  <strong>{activeInterest.interestedUser?.name}</strong> is currently interested in this resource. Editing and removal are disabled unless they withdraw.
                </p>
              </>
            )}

            {isOwner && canEditOrRemove && (
              <>
                <p>This offer is currently Available. You can edit or remove it while nobody has expressed interest.</p>
                <Button variant="secondary" className="full-width" onClick={() => setModal('edit')}>
                  <Pencil size={15} />Edit offer
                </Button>
                <Button variant="quiet-danger" className="full-width" loading={action === 'remove'} onClick={removeResource}>
                  <Trash2 size={15} />Remove offer
                </Button>
              </>
            )}
          </section>

          {isResidential && (isCurrentInterestedUser || isOwner) && activeInterest && (
            <section className="detail-card location-card">
              <div className="detail-card-heading">
                <h3><LockKeyhole size={18} />Pickup location</h3>
                <ShieldCheck size={17} />
              </div>
              {isOwner ? (
                activeInterest.locationShared ? (
                  <>
                    <div className="consent-status consent-active">
                      <CheckCircle2Icon />
                      <span>Shared with {activeInterest.interestedUser?.name}</span>
                    </div>
                    <p className="muted-small">Expires {formatDate(activeInterest.locationExpiresAt, true)}.</p>
                    <Button variant="secondary" size="sm" className="full-width" loading={action === 'revoke'} onClick={() => revokeLocation(activeInterest.id)}>
                      Revoke location access
                    </Button>
                  </>
                ) : (
                  <>
                    <p>Your residential coordinates remain private unless you explicitly share them with {activeInterest.interestedUser?.name}.</p>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="full-width"
                      onClick={() => setShareTarget({
                        resourceId: resource.id,
                        interestId: activeInterest.id,
                        userName: activeInterest.interestedUser?.name || 'this neighbour',
                        resourceTitle: resource.title,
                      })}
                    >
                      <MapPin size={15} />Confirm and Share Location
                    </Button>
                  </>
                )
              ) : activeInterest.locationShared ? (
                exactLocation ? (
                  <div className="exact-location">
                    <span>Private pickup location</span>
                    {exactLocation.location.address && <strong>{exactLocation.location.address}</strong>}
                    {exactLocation.location.notes && <small>Instructions: {exactLocation.location.notes}</small>}
                    {Number.isFinite(exactLocation.location.latitude) && Number.isFinite(exactLocation.location.longitude) && (
                      <small>Coordinates: {exactLocation.location.latitude.toFixed(5)}, {exactLocation.location.longitude.toFixed(5)}</small>
                    )}
                    <small>Do not share this residential address elsewhere.</small>
                  </div>
                ) : (
                  <Button variant="secondary" size="sm" className="full-width" loading={action === 'view_location'} onClick={viewPickupLocation}>
                    <LockKeyhole size={15} />View Pickup Location
                  </Button>
                )
              ) : (
                <p className="muted-small">Pickup location will be shared by the owner after you express interest.</p>
              )}
            </section>
          )}

          <section className="detail-card requester-card">
            <p className="eyebrow">OFFERED BY</p>
            <div className="requester-profile">
              <Avatar name={resource.owner?.name || 'Neighbour'} size="lg" />
              <div>
                <strong>{isOwner ? 'You' : resource.owner?.name || 'Neighbour'}</strong>
                <span>{resource.approximateArea}</span>
              </div>
            </div>
            {!isOwner && resource.owner?.id && (
              <Link to={`/app/members/${resource.owner.id}`} className="button button-secondary button-sm full-width">
                <UserRound size={15} />View member profile
              </Link>
            )}
            <div className="requester-rule"><ShieldCheck size={15} />Approximate area only</div>
          </section>
        </aside>
      </div>

      {modal === 'interest' && (
        <ExpressInterestModal resource={resource} onClose={() => setModal(null)} onSubmit={expressInterest} loading={action === 'interest'} />
      )}
      {modal === 'withdraw' && (
        <WithdrawConfirmModal resource={resource} onClose={() => setModal(null)} onConfirm={withdrawInterest} loading={action === 'withdraw'} />
      )}
      {modal === 'confirm_received' && (
        <ConfirmReceivedModal resource={resource} onClose={() => setModal(null)} onConfirm={confirmReceived} loading={action === 'complete'} />
      )}
      {modal === 'edit' && (
        <CreateResourceModal resource={resource} onClose={() => setModal(null)} onSaved={load} />
      )}
      {shareTarget && (
        <ResourceShareLocationModal
          target={shareTarget}
          returnPath={`/app/resources/${resource.id}?shareInterest=${shareTarget.interestId}`}
          onClose={() => setShareTarget(null)}
          onShared={load}
        />
      )}
    </div>
  );
}

function CheckCircle2Icon() {
  return <ShieldCheck size={17} />;
}
