import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Building2,
  CreditCard,
  Globe2,
  LayoutGrid,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Settings2,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { SuperAdminUser } from '@/interfaces/superAdminUser';
import superAdminApi from '@/services/superAdminApi';
import { hasSuperAdminPermission } from '@/utils/superAdminPermissions';

interface SuperAdminLayoutProps {
  activeSection: string;
  children: ReactNode;
}

interface PlatformNotification {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}

interface NotificationFeedResponse {
  success: boolean;
  message?: string;
  data?: {
    items: PlatformNotification[];
    unread_count: number;
  };
}

const menuGroups = [
  {
    title: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', path: '/super-admin', icon: LayoutDashboard, permission: 'platform.dashboard.view' },
      { key: 'institutions', label: 'Institutions', path: '/super-admin/institutions', icon: Building2, permission: 'platform.organizations.view' },
      { key: 'domains', label: 'Domains & Subdomains', path: '/super-admin/domains', icon: Globe2, permission: 'platform.domains.view' },
    ],
  },
  {
    title: 'Billing',
    items: [
      { key: 'subscriptions', label: 'Subscriptions', path: '/super-admin/subscriptions', icon: CreditCard, permission: 'platform.subscriptions.view' },
      { key: 'payments', label: 'Payments', path: '/super-admin/payments', icon: CreditCard, permission: 'platform.payments.view' },
      { key: 'payment-gateway', label: 'Payment Gateway', path: '/super-admin/payment-gateway', icon: Settings2, permission: 'platform.payments.view' },
      { key: 'pricing', label: 'Pricing Tiers', path: '/super-admin/pricing', icon: LayoutGrid, permission: 'platform.pricing.view' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { key: 'users', label: 'Users', path: '/super-admin/users', icon: Users, permission: 'platform.users.view' },
      { key: 'roles', label: 'Roles', path: '/super-admin/roles', icon: ShieldCheck, permission: 'platform.roles.view' },
      { key: 'access-management', label: 'Access Management', path: '/super-admin/access-management', icon: Settings2, permission: 'platform.access_management.view' },
    ],
  },
  {
    title: 'Engagement',
    items: [
      { key: 'demos', label: 'Demo Requests', path: '/super-admin/demos', icon: UserRound, permission: 'platform.demos.view' },
      { key: 'email-templates', label: 'Email Templates', path: '/super-admin/email-templates', icon: Mail, permission: 'platform.email_templates.view' },
      { key: 'notifications', label: 'Notifications', path: '/super-admin/notifications', icon: Bell, permission: 'platform.notifications.view' },
    ],
  },
  {
    title: 'Settings',
    items: [
      { key: 'smtp', label: 'SMTP Configuration', path: '/super-admin/smtp', icon: Mail, permission: 'platform.smtp.view' },
      { key: 'profile', label: 'Profile', path: '/super-admin/profile', icon: UserRound, permission: 'platform.profile.view' },
    ],
  },
];

const getAdminUser = (): SuperAdminUser | null => {
  try {
    const user = sessionStorage.getItem('super_admin_user');
    return user ? (JSON.parse(user) as SuperAdminUser) : null;
  } catch {
    return null;
  }
};

const sectionLabels: Record<string, string> = {
  institutions: 'Institution',
  domains: 'Domain',
  subscriptions: 'Subscription',
  payments: 'Payment',
  'payment-gateway': 'Payment Gateway',
  pricing: 'Pricing Tier',
  users: 'User',
  roles: 'Role',
  'access-management': 'Access Management',
  demos: 'Demo Request',
  'email-templates': 'Email Template',
  smtp: 'SMTP Configuration',
  notifications: 'Notification',
  profile: 'Profile',
};

const getPageTitle = (pathname: string): string => {
  if (pathname === '/super-admin') return 'Executive Dashboard';

  const segments = pathname.split('/').filter(Boolean);
  const section = segments[1];
  const sectionLabel = menuGroups
    .flatMap((group) => group.items)
    .find((item) => item.key === section)?.label;
  const singularLabel = (section && sectionLabels[section]) || sectionLabel || 'Page';
  const action = segments[segments.length - 1];

  if (action === 'new') return `Create ${singularLabel}`;
  if (action === 'edit') return `Edit ${singularLabel}`;
  if (/^\/super-admin\/institutions\/[^/]+$/.test(pathname)) return 'Institution Overview';
  return sectionLabel ?? 'Super Admin';
};

const getBreadcrumbItems = (pathname: string) => {
  const items: { label: string; path?: string }[] = [
    { label: 'Super Admin', path: '/super-admin' },
  ];

  if (pathname === '/super-admin') {
    items.push({ label: getPageTitle(pathname) });
    return items;
  }

  const segments = pathname.split('/').filter(Boolean);
  const section = segments[1];
  const sectionLabel = menuGroups
    .flatMap((group) => group.items)
    .find((item) => item.key === section)?.label;

  if (!section || !sectionLabel) {
    items.push({ label: getPageTitle(pathname) });
    return items;
  }

  const sectionPath = `/super-admin/${section}`;
  const isSectionPage = pathname === sectionPath;
  items.push({
    label: sectionLabel,
    path: isSectionPage ? undefined : sectionPath,
  });

  if (!isSectionPage) {
    items.push({ label: getPageTitle(pathname) });
  }

  return items;
};

const formatNotificationTime = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

const SuperAdminLayout = ({ activeSection, children }: SuperAdminLayoutProps) => {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();
  const admin = useMemo(getAdminUser, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const pageTitle = getPageTitle(pathname);
  const adminName = admin?.name || admin?.email || 'Super Admin';
  const initials = adminName.charAt(0).toUpperCase();
  const selectedSection = activeSection;
  const hasPermission = (permission: string) => hasSuperAdminPermission(admin, permission);
  const canViewNotifications = hasSuperAdminPermission(admin, 'platform.notifications.view');
  const breadcrumbItems = getBreadcrumbItems(pathname);

  useEffect(() => {
    if (!canViewNotifications) return;
    let active = true;
    const loadNotifications = async () => {
      try {
        const response = await superAdminApi.get<NotificationFeedResponse>('/admin/notifications/feed');
        const feed = response.data.data;
        if (!response.data.success || !feed || !Array.isArray(feed.items)) {
          throw new Error(response.data.message || 'The notification feed is unavailable.');
        }
        if (active) {
          setNotifications(feed.items);
          setUnreadNotificationCount(feed.unread_count);
          setNotificationError('');
        }
      } catch (error: unknown) {
        if (active) {
          setNotificationError(
            error instanceof Error ? error.message : 'Unable to load platform notifications.'
          );
        }
      }
    };

    void loadNotifications();
    const intervalId = window.setInterval(() => void loadNotifications(), 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [canViewNotifications]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname, hash]);

  useEffect(() => {
    if (!hash) return;

    const targetId = decodeURIComponent(hash.slice(1));
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [hash, pathname]);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem('super_admin_session');
    sessionStorage.removeItem('super_admin_user');
    navigate('/super-admin-login', { replace: true });
  };

  const handleMenuNavigation = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    setMobileMenuOpen(false);
    navigate(path);
  };

  const linkClassName = (section: string) =>
    `flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition ${
      sidebarCollapsed ? 'xl:justify-center xl:px-2' : ''
    } ${
      selectedSection === section
        ? 'bg-primary/10 font-semibold text-primary'
        : 'text-default-600 hover:bg-primary/10 hover:text-primary'
    }`;

  return (
    <div className="min-h-screen bg-body-bg text-body-color xl:flex">
      {mobileMenuOpen && (
        <button
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-sm xl:hidden"
          onClick={() => setMobileMenuOpen(false)}
          type="button"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-default-200 bg-white shadow-xl transition-all duration-300 xl:shadow-sm ${
          sidebarCollapsed ? 'xl:w-20' : 'xl:w-64'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full xl:translate-x-0'}`}
      >
        <div className="relative flex h-[76px] shrink-0 items-center gap-3 border-b border-default-200 bg-white px-5 text-default-900">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck aria-hidden="true" className="size-5" />
          </span>
          <div className={`min-w-0 ${sidebarCollapsed ? 'xl:hidden' : ''}`}>
            <p className="truncate text-sm font-semibold">Class Management</p>
            <p className="text-xs text-default-500">Super Admin Console</p>
          </div>
          <button
            aria-label="Close navigation menu"
            className="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-default-500 hover:bg-default-100 xl:hidden"
            onClick={() => setMobileMenuOpen(false)}
            type="button"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        <nav aria-label="Super admin menu" className="flex-1 space-y-4 overflow-y-auto p-3">
          {menuGroups.map((group) => {
            const visibleItems = group.items.filter((item) => hasPermission(item.permission));
            if (visibleItems.length === 0) return null;
            return (
              <section key={group.title}>
                <p
                  className={`px-3 pb-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-default-400 ${
                    sidebarCollapsed ? 'xl:hidden' : ''
                  }`}
                >
                  {group.title}
                </p>
                <div className="space-y-1">
                  {visibleItems.map(({ key, label, path, icon: Icon }) => (
                    <Link
                      aria-current={selectedSection === key ? 'page' : undefined}
                      className={linkClassName(key)}
                      key={key}
                      onClick={(event) => handleMenuNavigation(event, path)}
                      title={label}
                      to={path}
                    >
                      <Icon aria-hidden="true" className="size-[18px] shrink-0" />
                      <span className={sidebarCollapsed ? 'xl:hidden' : ''}>{label}</span>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-default-200 bg-default-50/70 p-4">
          <div
            className={`mb-3 flex items-center gap-2.5 rounded-xl p-2 ${
              sidebarCollapsed ? 'xl:justify-center' : ''
            }`}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-xs font-bold text-white">
              {initials}
            </span>
            <div className={`min-w-0 ${sidebarCollapsed ? 'xl:hidden' : ''}`}>
              <p className="truncate text-xs font-bold text-default-800">{adminName}</p>
              <p className="truncate text-[11px] text-default-500">
                {admin?.email || 'Platform administrator'}
              </p>
            </div>
          </div>
          <button
            className={`flex w-full items-center justify-center gap-2 rounded-lg border border-default-200 bg-white px-3 py-2 text-xs font-medium text-default-700 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 ${
              sidebarCollapsed ? 'xl:px-2' : ''
            }`}
            onClick={handleLogout}
            title="Sign out"
            type="button"
          >
            <LogOut aria-hidden="true" className="size-4 shrink-0" />
            <span className={sidebarCollapsed ? 'xl:hidden' : ''}>Sign out</span>
          </button>
        </div>
      </aside>

      <main
        className={`min-w-0 flex-1 transition-all duration-300 ${
          sidebarCollapsed ? 'xl:ml-20' : 'xl:ml-64'
        }`}
      >
        <header className="sticky top-0 z-30 flex h-[70px] items-center justify-between border-b border-default-200 bg-white/95 px-3 shadow-sm backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              aria-label="Open navigation menu"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-default-200 text-default-600 hover:bg-default-100 xl:hidden"
              onClick={() => setMobileMenuOpen(true)}
              type="button"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
            <button
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden size-9 shrink-0 items-center justify-center rounded-lg border border-default-200 text-default-600 hover:bg-default-100 xl:flex"
              onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              type="button"
            >
              <Menu aria-hidden="true" className="size-5" />
            </button>
            <h1 className="truncate text-sm font-bold text-default-800 sm:text-base">{pageTitle}</h1>
            <span className="hidden shrink-0 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary md:inline-flex">
              Platform Console
            </span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {canViewNotifications && (
              <div className="relative">
                <button
                  aria-expanded={notificationsOpen}
                  aria-label={`Notifications${unreadNotificationCount ? `, ${unreadNotificationCount} unread` : ''}`}
                  className="relative flex size-9 items-center justify-center rounded-lg border border-default-200 text-default-600 transition hover:bg-default-100 hover:text-primary"
                  onClick={() => setNotificationsOpen((open) => !open)}
                  type="button"
                >
                  <Bell aria-hidden="true" className="size-4" />
                  {unreadNotificationCount > 0 && (
                    <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-rose-600 px-1 text-center text-[9px] font-bold leading-4 text-white">
                      {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
                    </span>
                  )}
                </button>
                {notificationsOpen && (
                  <section
                    aria-label="Recent notifications"
                    className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-default-200 bg-white shadow-xl"
                  >
                    <div className="flex items-center justify-between border-b border-default-100 px-4 py-3">
                      <div>
                        <p className="text-sm font-semibold text-default-800">Notifications</p>
                        <p className="text-[11px] text-default-500">
                          {unreadNotificationCount} unread
                        </p>
                      </div>
                      <button
                        aria-label="Close notifications"
                        className="flex size-7 items-center justify-center rounded-md text-default-500 hover:bg-default-100"
                        onClick={() => setNotificationsOpen(false)}
                        type="button"
                      >
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </div>
                    {notificationError ? (
                      <p className="px-4 py-5 text-sm text-rose-600">{notificationError}</p>
                    ) : notifications.length === 0 ? (
                      <p className="px-4 py-5 text-sm text-default-500">No notifications yet.</p>
                    ) : (
                      <div className="max-h-80 overflow-y-auto">
                        {notifications.map((notification) => (
                          <article
                            className={`border-b border-default-100 px-4 py-3 last:border-0 ${
                              notification.is_read ? '' : 'bg-primary/[0.04]'
                            }`}
                            key={notification.id}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-xs font-semibold text-default-800">
                                {notification.title}
                              </p>
                              {!notification.is_read && (
                                <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />
                              )}
                            </div>
                            <p className="mt-1 text-xs leading-5 text-default-600">
                              {notification.message}
                            </p>
                            <time
                              className="mt-1 block text-[10px] text-default-400"
                              dateTime={notification.created_at}
                            >
                              {formatNotificationTime(notification.created_at)}
                            </time>
                          </article>
                        ))}
                      </div>
                    )}
                    <Link
                      className="block border-t border-default-100 px-4 py-3 text-center text-xs font-semibold text-primary hover:bg-default-50"
                      onClick={() => setNotificationsOpen(false)}
                      to="/super-admin/notifications"
                    >
                      View all notifications
                    </Link>
                  </section>
                )}
              </div>
            )}
            <div className="hidden min-w-0 items-center gap-2 border-l border-default-200 pl-3 sm:flex">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-white">
                {initials}
              </span>
              <span className="max-w-40 truncate text-xs font-semibold text-default-800">
                {adminName}
              </span>
              <span className="rounded border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                Admin
              </span>
            </div>
          </div>
        </header>

        <div className="border-b border-default-200 bg-white/70 px-4 py-2.5 backdrop-blur-sm sm:px-6">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm">
            {breadcrumbItems.map((item, index) => (
              <span className="inline-flex items-center gap-2" key={`${item.label}-${index}`}>
                {index > 0 && (
                  <span aria-hidden="true" className="text-default-400">
                    /
                  </span>
                )}
                {item.path ? (
                  <Link
                    className="font-medium text-default-500 transition hover:text-primary"
                    to={item.path}
                  >
                    {item.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="font-semibold text-default-800">
                    {item.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        </div>

        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
      </main>
    </div>
  );
};

export default SuperAdminLayout;
