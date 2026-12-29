import { useState } from 'react';
import { ArrowRight, Home, Info, MapPin } from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import ImageUploadField from './ImageUploadField';
import { Button, Modal } from './UI';

export default function CreateResourceModal({ resource = null, onClose, onSaved, onCreated }) {
  const isEditing = Boolean(resource?.id);
  const { toast } = useToast();
  const [form, setForm] = useState({
    title: resource?.title || '',
    description: resource?.description || '',
    images: resource?.images?.length ? resource.images : (resource?.imageUrl ? [resource.imageUrl] : []),
    handoverPreference: resource?.handoverPreference || 'community_landmark',
    landmarkName: resource?.landmarkName || '',
    landmarkTiming: resource?.landmarkTiming || '',
    landmarkInstructions: resource?.landmarkInstructions || '',
  });
  const [uploadingImage, setUploadingImage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const update = (key, value) => {
    setForm((old) => ({ ...old, [key]: value }));
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (form.handoverPreference === 'community_landmark' && !form.landmarkName.trim()) {
      setError('Enter a public community landmark or meeting point.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = { ...form, imageUrl: form.images[0] || '' };
      const result = isEditing
        ? await api.patch(`/resources/${resource.id}`, payload)
        : await api.post('/resources', payload);
      toast(isEditing ? 'Resource offer updated.' : 'Your resource offer is now visible to neighbours in your circle.');
      onSaved?.(result.resource);
      onCreated?.(result.resource);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={isEditing ? 'Edit resource offer' : 'Offer a resource'} eyebrow="RESOURCE SHARING" onClose={onClose} wide>
      <form onSubmit={submit} className="request-form">
        <label className="field">
          <span>Item Name <em>Required</em></span>
          <input
            required
            minLength={3}
            maxLength={120}
            value={form.title}
            onChange={(event) => update('title', event.target.value)}
            placeholder="e.g. Cordless drill"
          />
        </label>

        <label className="field">
          <span>Description <em>Required</em></span>
          <textarea
            required
            minLength={10}
            maxLength={1500}
            rows={4}
            value={form.description}
            onChange={(event) => update('description', event.target.value)}
            placeholder="Include everything neighbours should know: borrow-only or free to keep, availability, borrowing duration, conditions, restrictions, return expectations, and preferred timing"
          />
        </label>

        <ImageUploadField
          multiple
          values={form.images}
          onChangeList={(images) => update('images', images)}
          folder="resources"
          label="Photos"
          onUploadingChange={setUploadingImage}
        />

        <div className="field">
          <span>Handover Location Preference</span>
          <div className="resource-type-picker" role="group" aria-label="Handover location preference">
            <button
              type="button"
              className={form.handoverPreference === 'community_landmark' ? 'resource-type-active' : ''}
              onClick={() => update('handoverPreference', 'community_landmark')}
            >
              <MapPin size={20} />
              <strong>Community Landmark</strong>
              <span>Meet at a public landmark or meeting point</span>
            </button>
            <button
              type="button"
              className={form.handoverPreference === 'residential_pickup' ? 'resource-type-active' : ''}
              onClick={() => update('handoverPreference', 'residential_pickup')}
            >
              <Home size={20} />
              <strong>Residential Pickup</strong>
              <span>Share your exact location privately after someone expresses interest</span>
            </button>
          </div>
        </div>

        {form.handoverPreference === 'community_landmark' ? (
          <div className="landmark-fields-box">
            <label className="field">
              <span>Public Landmark or Meeting Point <em>Required</em></span>
              <input
                required
                maxLength={160}
                value={form.landmarkName}
                onChange={(event) => update('landmarkName', event.target.value)}
                placeholder="e.g. Main gate park bench or community library entrance"
              />
            </label>
            <div className="form-grid">
              <label className="field">
                <span>Preferred Days & Timing <small>Optional</small></span>
                <input
                  maxLength={160}
                  value={form.landmarkTiming}
                  onChange={(event) => update('landmarkTiming', event.target.value)}
                  placeholder="e.g. Weekdays 6–8 PM, Sat mornings"
                />
              </label>
              <label className="field">
                <span>Additional Instructions <small>Optional</small></span>
                <input
                  maxLength={500}
                  value={form.landmarkInstructions}
                  onChange={(event) => update('landmarkInstructions', event.target.value)}
                  placeholder="e.g. Meet near the security desk"
                />
              </label>
            </div>
          </div>
        ) : (
          <div className="privacy-note">
            <Info size={17} />
            <p>
              <strong>Pickup location will be shared by the owner after you express interest.</strong>{' '}
              Your exact residential address is never displayed publicly.
            </p>
          </div>
        )}

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <Button type="button" variant="quiet" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={loading} disabled={uploadingImage}>
            {isEditing ? 'Save changes' : 'Publish offer'}
            <ArrowRight size={16} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}
