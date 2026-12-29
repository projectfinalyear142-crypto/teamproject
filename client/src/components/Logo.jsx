import { Link } from 'react-router-dom';

export default function Logo({ light = false, to = '/' }) {
  return <Link to={to} className={`brand ${light ? 'brand-light' : ''}`} aria-label="HelpGrid home">
    <svg className="brand-mark" width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="13" height="13" rx="4" fill="currentColor" />
      <rect x="19" y="2" width="13" height="13" rx="4" fill="currentColor" opacity=".48" />
      <rect x="2" y="19" width="13" height="13" rx="4" fill="currentColor" opacity=".48" />
      <path d="M19 19h13v13H19z" fill="currentColor" opacity=".78" />
      <circle cx="25.5" cy="25.5" r="3" fill="white" />
    </svg>
    <span>helpgrid<span className="brand-dot">.</span></span>
  </Link>;
}
