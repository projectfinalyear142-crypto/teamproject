import { useEffect } from 'react';
import { X, Inbox, LoaderCircle } from 'lucide-react';

export function Button({ children, variant = 'primary', size = 'md', className = '', loading = false, disabled, type = 'button', ...props }) {
  return <button type={type} className={`button button-${variant} button-${size} ${className}`} disabled={disabled || loading} {...props}>
    {loading && <LoaderCircle size={16} className="spin" aria-hidden="true" />}{children}
  </button>;
}

export function Badge({ children, tone = 'neutral', dot = false }) {
  return <span className={`badge badge-${tone}`}>{dot && <span className="badge-dot" aria-hidden="true" />}{children}</span>;
}

export function Avatar({ name = 'Neighbour', size = 'md', color }) {
  const initials = name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  return <span className={`avatar avatar-${size}`} style={color ? { background: color } : undefined} aria-hidden="true">{initials}</span>;
}

export function Modal({ title, eyebrow, children, onClose, wide = false }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="modal-header">
        <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2 id="modal-title">{title}</h2></div>
        <button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={20} /></button>
      </div>
      {children}
    </section>
  </div>;
}

export function EmptyState({ icon: Icon = Inbox, title, description, action }) {
  return <div className="empty-state"><span className="empty-icon"><Icon size={24} /></span><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function LoadingState({ label = 'Loading your neighbourhood…' }) {
  return <div className="loading-state"><LoaderCircle size={24} className="spin" /><p>{label}</p></div>;
}

export function ErrorState({ message, onRetry }) {
  return <div className="empty-state error-state"><span className="empty-icon"><Inbox size={24} /></span><h3>We couldn’t load this</h3><p>{message}</p>{onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}</div>;
}

export function formatDate(value, withTime = false) {
  if (!value) return 'Just now';
  const date = new Date(value);
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) }).format(date);
}

export function timeAgo(value) {
  if (!value) return 'Just now';
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
