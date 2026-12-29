import { useEffect, useState } from 'react';
import { LockKeyhole, MapPin } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Button, Modal } from './UI';

export default function ResourceShareLocationModal({
  target,
  returnPath,
  onClose,
  onShared,
}) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [checking, setChecking] = useState(true);
  const [residential, setResidential] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [missingError, setMissingError] = useState('');

  useEffect(() => {
    let active = true;
    setChecking(true);
    setMissingError('');
    api.get('/users/me/residential-location')
      .then((res) => {
        if (!active) return;
        const loc = res.residentialLocation;
        const valid = Boolean(loc && (loc.address || (Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude))));
        setResidential(valid ? loc : null);
      })
      .catch(() => {
        if (active) setResidential(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => { active = false; };
  }, [target.resourceId, target.interestId]);

  const confirmShare = async () => {
    setSubmitting(true);
    setMissingError('');
    try {
      await api.post(`/resources/${target.resourceId}/interests/${target.interestId}/location-consent`, { confirm: true });
      toast(`Residential pickup location shared with ${target.userName}.`);
      onShared?.();
      onClose();
    } catch (err) {
      if (err.details?.code === 'RESIDENTIAL_LOCATION_MISSING' || err.status === 409) {
        setResidential(null);
        setMissingError(err.message);
      } else {
        toast(err.message, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const goToAddResidential = () => {
    const safeReturn = returnPath && returnPath.startsWith('/app/resources') ? returnPath : `/app/resources/${target.resourceId}`;
    onClose();
    navigate(`/app/profile?returnTo=${encodeURIComponent(safeReturn)}#private-residential-location`);
  };

  return (
    <Modal
      title={residential ? 'Confirm pickup location sharing' : 'Residential location required'}
      eyebrow="PRIVATE RESIDENTIAL PICKUP"
      onClose={onClose}
    >
      {checking ? (
        <p className="muted-small">Checking your private residential location…</p>
      ) : residential ? (
        <div className="request-form">
          <div className="privacy-note">
            <LockKeyhole size={17} />
            <p>
              Your exact residential pickup location will be shared <strong>only with {target.userName}</strong> for <strong>{target.resourceTitle}</strong>. No other interested or community users will see it, and you can revoke access anytime.
            </p>
          </div>
          <div className="exact-location">
            <span>Your saved private residential location</span>
            {residential.address && <strong>{residential.address}</strong>}
            {residential.notes && <small>Instructions: {residential.notes}</small>}
            {Number.isFinite(residential.latitude) && Number.isFinite(residential.longitude) && (
              <small>Coordinates: {residential.latitude.toFixed(5)}, {residential.longitude.toFixed(5)}</small>
            )}
          </div>
          <div className="modal-actions">
            <Button type="button" variant="quiet" onClick={onClose}>Cancel</Button>
            <Button type="button" loading={submitting} onClick={confirmShare}>
              <MapPin size={15} />Confirm and Share Location
            </Button>
          </div>
        </div>
      ) : (
        <div className="request-form">
          <div className="privacy-note">
            <MapPin size={17} />
            <p>
              {missingError || 'Your exact residential pickup location has not been added yet. Please add your private residential location in your profile before sharing it with the interested user. Your community location will remain unchanged.'}
            </p>
          </div>
          <div className="modal-actions">
            <Button type="button" variant="quiet" onClick={onClose}>Not now</Button>
            <Button type="button" onClick={goToAddResidential}>
              <MapPin size={15} />Add Residential Location
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
