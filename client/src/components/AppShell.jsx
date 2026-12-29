import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, Boxes, ChevronDown, ClipboardList, Compass, LayoutDashboard, LogOut, MapPin, Menu, MessageCircle, Settings2, ShieldCheck, UserRound, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../api/client';
import Logo from './Logo';
import ResourceShareLocationModal from './ResourceShareLocationModal';
import { Avatar, formatDate } from './UI';

const navItems = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/requests', label: 'Discover help', icon: Compass },
  { to: '/app/activity', label: 'My Activity', icon: ClipboardList },
  { to: '/app/resources', label: 'Resources', icon: Boxes },
  { to: '/app/messages', label: 'Messages', icon: MessageCircle },
];
const titles = { '/app': 'Overview', '/app/requests': 'Discover help', '/app/activity': 'My Activity', '/app/my-requests': 'My Activity', '/app/resources': 'Resource sharing', '/app/messages': 'Messages', '/app/profile': 'Your profile', '/app/admin': 'Moderation workspace' };

function Notifications({ onClose, onUnreadChange, onRequestShareLocation, onNavigate }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState('');
  const { toast } = useToast();
  const load = async () => {
    try {
      const result = await api.get('/notifications');
      setItems(result.notifications);
      onUnreadChange?.(result.unread ?? result.notifications.filter((item) => !item.readAt).length);
    } catch (error) { toast(error.message, 'error'); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const readAll = async () => {
    try {
      await api.post('/notifications/read-all');
      setItems((old) => old.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      onUnreadChange?.(0);
    } catch (error) { toast(error.message, 'error'); }
  };
  const removeNotification = async (notification) => {
    setDeletingId(notification.id);
    try {
      await api.delete(`/notifications/${notification.id}`);
      setItems((old) => {
        const next = old.filter((item) => item.id !== notification.id);
        onUnreadChange?.(next.filter((item) => !item.readAt).length);
        return next;
      });
    } catch (error) { toast(error.message, 'error'); } finally { setDeletingId(''); }
  };
  return <div className="notifications-panel">
    <div className="popover-header"><div><p className="eyebrow">YOUR ACTIVITY</p><h3>Notifications</h3></div><button type="button" className="icon-button" onClick={onClose} aria-label="Close notifications"><X size={17} /></button></div>
    {items.length > 0 && <button type="button" className="text-button notifications-read" onClick={readAll}>Mark all as read</button>}
    <div className="notification-list">{loading ? <p className="muted-small panel-message">Loading…</p> : items.length === 0 ? <p className="muted-small panel-message">You’re all caught up.</p> : items.slice(0, 8).map((item) => <div className={`notification-item ${!item.readAt ? 'notification-unread' : ''}`} key={item.id}><span className="notification-dot" /><div><strong>{item.title}</strong><p>{item.body}</p><small>{formatDate(item.createdAt, true)}</small>{(item.actionType === 'share_location' || item.resourceId || item.requestId) && <div className="notification-actions-row">{item.actionType === 'share_location' && item.resourceId && item.interestId && <button type="button" className="button button-secondary button-sm" onClick={() => onRequestShareLocation?.(item)}><MapPin size={13} />Share My Location</button>}{item.resourceId && <button type="button" className="text-button" onClick={() => { onClose(); onNavigate?.(`/app/resources/${item.resourceId}`); }}>Open resource</button>}{!item.resourceId && item.requestId && <button type="button" className="text-button" onClick={() => { onClose(); onNavigate?.(`/app/requests/${item.requestId}`); }}>Open request</button>}</div>}</div><button type="button" className="icon-button notification-delete" onClick={() => removeNotification(item)} disabled={deletingId === item.id} aria-label={`Delete notification: ${item.title}`} title="Delete notification"><X size={15} /></button></div>)}</div>
  </div>;
}

export default function AppShell() {
  const { user, community, preview, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [shareNote, setShareNote] = useState(null);
  const isAdmin = user?.role === 'admin';
  const title = location.pathname.startsWith('/app/requests/') ? 'Request details' : location.pathname.startsWith('/app/resources/') ? 'Resource details' : location.pathname.startsWith('/app/members/') ? 'Community member' : titles[location.pathname] || 'HelpGrid';

  useEffect(() => {
    api.get('/notifications').then((result) => setUnread(result.unread)).catch(() => {});
  }, [location.pathname]);
  useEffect(() => { setMobileOpen(false); setNotificationsOpen(false); setProfileOpen(false); }, [location.pathname]);

  const signOut = async () => { await logout(); navigate('/'); toast('You have been signed out.', 'info'); };
  return <div className="app-shell">
    {preview && <div className="preview-banner"><span className="preview-pulse" />Preview mode: MongoDB is unavailable, so this workspace uses temporary demo data. Changes reset when the server restarts.</div>}
    <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
      <div className="sidebar-top"><Logo to="/app" /><button className="icon-button mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={20} /></button></div>
      <div className="workspace-switch"><span className="workspace-avatar"><Compass size={17} /></span><div><strong>My neighbourhood</strong><span>{community?.communityType === 'locality' ? 'Shared locality' : 'Individual circle · 2 km'}</span></div><ChevronDown size={15} /></div>
      <p className="nav-label">WORKSPACE</p>
      <nav className="main-nav" aria-label="Main navigation">
        {navItems.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}><Icon size={19} strokeWidth={1.8} /><span>{label}</span>{label === 'Messages' && unread > 0 && <span className="nav-count">{unread > 9 ? '9+' : unread}</span>}</NavLink>)}
      </nav>
      {isAdmin && <><p className="nav-label nav-label-spaced">MANAGE</p><nav className="main-nav"><NavLink to="/app/admin" className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}><ShieldCheck size={19} /><span>Moderation</span></NavLink></nav></>}
      <div className="sidebar-bottom">
        <div className="privacy-card"><span className="privacy-icon"><ShieldCheck size={17} /></span><strong>Private by design</strong><p>Your exact location is never public.</p><NavLink to="/app/profile">Review privacy <span>↗</span></NavLink></div>
        <NavLink to="/app/profile" className="sidebar-profile"><Avatar name={user?.name} size="sm" /><span><strong>{user?.name}</strong><small>{user?.email}</small></span><Settings2 size={16} /></NavLink>
      </div>
    </aside>
    {mobileOpen && <button className="sidebar-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation overlay" />}
    <main className="main-area">
      <header className="topbar"><div className="topbar-left"><button className="icon-button menu-trigger" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={21} /></button><div><p className="topbar-kicker">MY WORKSPACE</p><h1>{title}</h1></div></div><div className="topbar-actions"><div className="circle-status"><span className="status-dot" />{community?.communityType === 'locality' ? 'Locality community' : community?.radiusMeters ? `${community.radiusMeters / 1000} km circle` : 'Location ready'}</div><div className="popover-wrap"><button className="icon-button notification-trigger" onClick={() => setNotificationsOpen((open) => !open)} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}><Bell size={20} />{unread > 0 && <span className="notification-badge">{unread > 9 ? '9+' : unread}</span>}</button>{notificationsOpen && <Notifications onClose={() => setNotificationsOpen(false)} onUnreadChange={setUnread} onRequestShareLocation={(item) => { setShareNote(item); setNotificationsOpen(false); }} onNavigate={navigate} />}</div><div className="popover-wrap"><button className="profile-trigger" onClick={() => setProfileOpen((open) => !open)} aria-label="Open account menu"><Avatar name={user?.name} size="sm" /><ChevronDown size={14} /></button>{profileOpen && <div className="profile-menu"><div className="profile-menu-heading"><strong>{user?.name}</strong><span>{user?.email}</span></div><NavLink to="/app/profile"><UserRound size={16} />Your profile</NavLink><button onClick={signOut}><LogOut size={16} />Sign out</button></div>}</div></div></header>
      <div className="page-content"><Outlet /></div>
    </main>
    <nav className="mobile-nav" aria-label="Mobile navigation">{navItems.slice(0, 4).map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => isActive ? 'mobile-nav-active' : ''}><Icon size={20} /><span>{label === 'Discover help' ? 'Discover' : label === 'My Activity' ? 'Activity' : label}</span></NavLink>)}<NavLink to="/app/profile" className={({ isActive }) => isActive ? 'mobile-nav-active' : ''}><UserRound size={20} /><span>Profile</span></NavLink></nav>
    {shareNote && (
      <ResourceShareLocationModal
        target={{
          resourceId: shareNote.resourceId,
          interestId: shareNote.interestId,
          userName: 'this interested neighbour',
          resourceTitle: shareNote.title,
        }}
        returnPath={`/app/resources/${shareNote.resourceId}?shareInterest=${shareNote.interestId}`}
        onClose={() => setShareNote(null)}
        onShared={() => setNotificationsOpen(false)}
      />
    )}
  </div>;
}
