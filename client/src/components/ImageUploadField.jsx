import { useEffect, useId, useRef, useState } from 'react';
import { ImagePlus, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { api } from '../api/client';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 5 * 1024 * 1024;

export default function ImageUploadField({
  value,
  onChange,
  values = [],
  onChangeList,
  multiple = false,
  maxPhotos = 5,
  folder = 'general',
  label = 'Photo',
  onUploadingChange,
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const clearPreview = () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
    }
  };

  const handleFiles = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = '';
    if (!selected.length) return;
    setError('');

    if (multiple) {
      const remaining = Math.max(0, maxPhotos - values.length);
      if (remaining === 0) {
        setError(`You can attach up to ${maxPhotos} photos.`);
        return;
      }
      const batch = selected.slice(0, remaining);
      for (const file of batch) {
        if (!ALLOWED_TYPES.has(file.type)) {
          setError('Please choose JPEG, PNG, WebP, or GIF images.');
          return;
        }
        if (file.size > MAX_BYTES) {
          setError('Each image must be 5 MB or smaller.');
          return;
        }
      }
      setUploading(true);
      onUploadingChange?.(true);
      try {
        const uploadedUrls = [];
        for (const file of batch) {
          const result = await api.uploadImage(file, folder);
          uploadedUrls.push(result.url);
        }
        onChangeList?.([...values, ...uploadedUrls]);
      } catch (err) {
        setError(err.message || 'Could not upload image. Please try again.');
      } finally {
        setUploading(false);
        onUploadingChange?.(false);
      }
      return;
    }

    const file = selected[0];
    if (!ALLOWED_TYPES.has(file.type)) {
      setError('Please choose a JPEG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Image must be 5 MB or smaller.');
      return;
    }

    clearPreview();
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setFileName(file.name);
    setUploading(true);
    onUploadingChange?.(true);

    try {
      const result = await api.uploadImage(file, folder);
      onChange?.(result.url);
      clearPreview();
    } catch (err) {
      clearPreview();
      setFileName('');
      onChange?.('');
      setError(err.message || 'Could not upload image. Please try again.');
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
    }
  };

  const removeSingle = () => {
    clearPreview();
    setFileName('');
    setError('');
    onChange?.('');
  };

  const removeAt = (index) => {
    setError('');
    onChangeList?.(values.filter((_, i) => i !== index));
  };

  if (multiple) {
    return (
      <div className="field field-full">
        <span>{label} <small>Optional · Up to {maxPhotos} photos (JPEG, PNG, WebP or GIF, max 5 MB each)</small></span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          onChange={handleFiles}
          className="sr-only-input"
        />
        {values.length > 0 && (
          <div className="multi-image-grid">
            {values.map((src, index) => (
              <div className="multi-image-item" key={`${src}-${index}`}>
                <img src={src} alt={`Uploaded resource ${index + 1}`} />
                <button
                  type="button"
                  className="multi-image-remove"
                  onClick={() => removeAt(index)}
                  aria-label={`Remove photo ${index + 1}`}
                  disabled={uploading}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        {values.length < maxPhotos && (
          <label
            htmlFor={inputId}
            className="image-upload-dropzone"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }}
          >
            <span className="image-upload-icon">
              {uploading ? <Loader2 size={20} className="spin" /> : <ImagePlus size={20} />}
            </span>
            <span className="image-upload-copy">
              <strong>{uploading ? 'Uploading photos…' : (values.length ? 'Add more photos' : 'Upload photos from your device')}</strong>
              <small>{values.length ? `${values.length} of ${maxPhotos} attached` : 'Help neighbours inspect the item clearly'}</small>
            </span>
            <span className="button button-secondary button-sm">{uploading ? 'Uploading…' : 'Choose photos'}</span>
          </label>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    );
  }

  const displaySrc = previewUrl || value;

  return (
    <div className="field field-full">
      <span>{label} <small>Optional · JPEG, PNG, WebP or GIF up to 5 MB</small></span>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={handleFiles}
        className="sr-only-input"
      />
      {displaySrc ? (
        <div className="image-upload-preview-card">
          <img className="image-upload-thumb" src={displaySrc} alt={fileName || 'Uploaded preview'} />
          <div className="image-upload-meta">
            <strong>{uploading ? 'Uploading photo…' : (fileName || 'Photo attached')}</strong>
            <small>{uploading ? 'Preparing your image for upload' : 'Stored securely for your community post'}</small>
            <div className="image-upload-actions">
              <button type="button" className="button button-secondary button-sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
                {uploading ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />}
                Replace
              </button>
              <button type="button" className="button button-quiet-danger button-sm" disabled={uploading} onClick={removeSingle}>
                <Trash2 size={14} />
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <label htmlFor={inputId} className="image-upload-dropzone" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click(); } }}>
          <span className="image-upload-icon"><ImagePlus size={20} /></span>
          <span className="image-upload-copy">
            <strong>Upload a photo from your device</strong>
            <small>Choose an image to help neighbours understand quickly</small>
          </span>
          <span className="button button-secondary button-sm">Choose photo</span>
        </label>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
