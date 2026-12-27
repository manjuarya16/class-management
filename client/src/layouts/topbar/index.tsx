import avatar1 from '@/assets/images/user/avatar-1.png';
import avatar3 from '@/assets/images/user/avatar-3.png';
import avatar5 from '@/assets/images/user/avatar-5.png';
import avatar7 from '@/assets/images/user/avatar-7.png';
import { Link, useLocation } from 'react-router-dom';
import SimpleBar from 'simplebar-react';
import SidenavToggle from './SidenavToggle';
import { useAuthStore } from '@/store';
import { API, API_BASE_URL } from '@/config/axios.config';
import { menuItemsData, type MenuItemType } from '@/layouts/SideNav/menu';
import {
  LuBellRing,
  LuChevronRight,
  LuClock,
  LuHeart,
  LuLayoutDashboard,
  LuLogOut,
  LuMoveRight,
  LuShoppingBag,
  LuUser,
} from 'react-icons/lu';
import type { IconType } from 'react-icons/lib';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';

type Tab = {
  id: string;
  title: string;
  active?: boolean;
};

type Notification = {
  type: 'follow' | 'comment' | 'purchase' | 'like';
  avatar?: string;
  icon?: ReactNode;
  text: ReactNode;
  time: string;
  ago: string;
  comment?: string;
};

type ProfileMenuItem = {
  icon?: ReactNode;
  label?: string;
  to?: string;
  badge?: string;
  divider?: boolean;
  onClick?: () => void;
};

type BreadcrumbItem = {
  label: string;
  href?: string;
};

type TopbarMenuMatch = {
  title: string;
  breadcrumbs: BreadcrumbItem[];
  icon?: IconType;
};

const getMenuItemHref = (item: MenuItemType): string | undefined => {
  if (item.href && item.href !== '#') return item.href;
  if (item.children) {
    for (const child of item.children) {
      const childHref = getMenuItemHref(child);
      if (childHref) return childHref;
    }
  }
  return undefined;
};

const formatSubpageTitle = (pathname: string, fallbackTitle: string): string => {
  const segments = pathname.split('/').filter(Boolean);
  const lastSegment = segments[segments.length - 1] || '';
  if (!lastSegment) return fallbackTitle;
  if (/^[0-9a-f-]{8,}$/i.test(lastSegment) || /^\d+$/.test(lastSegment)) {
    return `${fallbackTitle} Details`;
  }
  return lastSegment
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const findMenuMatch = (
  items: MenuItemType[],
  pathname: string,
  search: string,
  parents: BreadcrumbItem[] = [],
  parentIcon?: IconType,
  exactOnly = false,
): TopbarMenuMatch | null => {
  for (const item of items) {
    if (item.isTitle) continue;
    const itemIcon = item.icon || parentIcon;
    if (item.href && item.href !== '#') {
      const [path, query] = item.href.split('?');
      const exactMatch = pathname === path && (query ? search === `?${query}` : !search);
      const prefixMatch = !exactOnly && path !== '/' && path !== '/index' && pathname.startsWith(`${path}/`);
      if (exactMatch) {
        return {
          title: item.label,
          breadcrumbs: parents,
          icon: itemIcon,
        };
      }
      if (prefixMatch) {
        return {
          title: formatSubpageTitle(pathname, item.label),
          breadcrumbs: [...parents, { label: item.label, href: item.href }],
          icon: itemIcon,
        };
      }
    }
    if (item.children) {
      const childMatch = findMenuMatch(
        item.children,
        pathname,
        search,
        [...parents, { label: item.label, href: getMenuItemHref(item) }],
        itemIcon,
        exactOnly,
      );
      if (childMatch) return childMatch;
    }
  }
  return null;
};

const formatFallbackPageTitle = (pathname: string): string => {
  if (pathname === '/' || pathname === '/index') return 'Dashboard';
  const lastSegment = pathname.split('/').filter(Boolean).pop() || 'Dashboard';
  return lastSegment
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const tabs: Tab[] = [
  { id: 'tabsViewall', title: 'View all', active: true },
  { id: 'tabsMentions', title: 'Mentions' },
  { id: 'tabsFollowers', title: 'Followers' },
  { id: 'tabsInvites', title: 'Invites' },
];

const notifications: Record<string, Notification[]> = {
  tabsViewall: [
    {
      type: 'follow',
      avatar: avatar3,
      text: (
        <>
          <b>@willie_passem</b> followed you
        </>
      ),
      time: 'Wednesday 03:42 PM',
      ago: '4 sec',
    },
    {
      type: 'comment',
      avatar: avatar5,
      text: (
        <>
          <b>@caroline_jessica</b> commented <br />
          on your post
        </>
      ),
      time: 'Wednesday 03:42 PM',
      ago: '15 min',
      comment: 'Amazing! Fast, to the point, professional and really amazing to work with them!!!',
    },
    {
      type: 'purchase',
      icon: <LuShoppingBag className="size-5 text-danger" />,
      text: (
        <>
          Successfully purchased a business plan for <span className="text-danger">$199.99</span>
        </>
      ),
      time: 'Monday 11:26 AM',
      ago: 'yesterday',
    },
    {
      type: 'like',
      avatar: avatar7,
      icon: <LuHeart className="size-3.5 fill-orange-500" />,
      text: (
        <>
          <b>@scott</b> liked your post
        </>
      ),
      time: 'Thursday 06:59 AM',
      ago: '1 Week',
    },
  ],
  tabsMentions: [
    {
      type: 'comment',
      avatar: avatar5,
      text: (
        <>
          <b>@caroline_jessica</b> commented <br />
          on your post
        </>
      ),
      time: 'Wednesday 03:42 PM',
      ago: '15 min',
      comment: 'Amazing! Fast, to the point, professional and really amazing to work with them!!!',
    },
    {
      type: 'like',
      avatar: avatar7,
      icon: <LuHeart className="size-3.5 fill-orange-500" />,
      text: (
        <>
          <b>@scott</b> liked your post
        </>
      ),
      time: 'Thursday 06:59 AM',
      ago: '1 Week',
    },
  ],
  tabsFollowers: [
    {
      type: 'follow',
      avatar: avatar3,
      text: (
        <>
          <b>@willie_passem</b> followed you
        </>
      ),
      time: 'Wednesday 03:42 PM',
      ago: '4 sec',
    },
  ],
  tabsInvites: [
    {
      type: 'purchase',
      icon: <LuShoppingBag className="size-5 text-danger" />,
      text: (
        <>
          Successfully purchased a business plan for <span className="text-danger">$199.99</span>
        </>
      ),
      time: 'Monday 11:26 AM',
      ago: 'yesterday',
    },
  ],
};

const profileMenu: ProfileMenuItem[] = [
  {
    icon: <LuUser className="size-4" />,
    label: 'Profile',
    to: '/settings/profile',
  },
  {
    icon: <LuLogOut className="size-4" />,
    label: 'Log Out',
    to: '/basic-logout',
  },
];

type TrialSubscription = {
  status: string;
  trial_ends_at: string;
};

type TrialSubscriptionResponse = {
  success: boolean;
  message?: string;
  data?: TrialSubscription | null;
};

type StudentAnnouncementNotification = {
  id: string;
  title: string;
  published_at: string;
};

type StudentAnnouncementNotificationsResponse = {
  success: boolean;
  message?: string;
  data?: StudentAnnouncementNotification[];
};

type StaffTimetableNotification = {
  id: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
};

type StaffTimetableNotificationsResponse = {
  success: boolean;
  message?: string;
  data?: StaffTimetableNotification[];
};

const formatTrialEndDate = (value: string): string => {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatNotificationDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const getStudentInitials = (name: string): string => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('') || 'S';
const resolveStudentPhotoUrl = (photoUrl: string): string => {
  if (!photoUrl) return '';
  if (/^https?:\/\//i.test(photoUrl)) return photoUrl;
  const serverOrigin = API_BASE_URL.replace(/\/api\/?$/, '');
  return `${serverOrigin}/${photoUrl.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')}`;
};

const Topbar = () => {
  const { pathname, search } = useLocation();
  const authUser = useAuthStore((state) => state.user);
  const switchRole = useAuthStore((state) => state.switchRole);
  const studentSession = Boolean(localStorage.getItem('studentToken'));
  const topbarHeader = useMemo<TopbarMenuMatch>(() => {
    const isDashboard = pathname === '/' || pathname === '/index';
    const matched =
      findMenuMatch(menuItemsData, pathname, search, [], undefined, true) ||
      findMenuMatch(menuItemsData, pathname, search, [], undefined, false);
    if (matched) {
      const hasDashboard = matched.breadcrumbs[0]?.label === 'Dashboard';
      const breadcrumbs =
        !isDashboard && !hasDashboard
          ? [{ label: 'Dashboard', href: '/index' }, ...matched.breadcrumbs]
          : matched.breadcrumbs;
      return { ...matched, breadcrumbs };
    }
    return {
      title: formatFallbackPageTitle(pathname),
      breadcrumbs: isDashboard ? [] : [{ label: 'Dashboard', href: '/index' }],
      icon: LuLayoutDashboard,
    };
  }, [authUser, pathname, search]);
  const HeaderIcon = topbarHeader.icon || LuLayoutDashboard;
  const [isSwitchingRole, setIsSwitchingRole] = useState(false);
  const [trialSubscription, setTrialSubscription] = useState<TrialSubscription | null>(null);
  const [trialStatusError, setTrialStatusError] = useState(false);
  const [trialRetry, setTrialRetry] = useState(0);
  const [studentPhotoUrl, setStudentPhotoUrl] = useState('');
  const [studentNotifications, setStudentNotifications] = useState<StudentAnnouncementNotification[]>([]);
  const [studentNotificationsLoading, setStudentNotificationsLoading] = useState(false);
  const [studentNotificationsError, setStudentNotificationsError] = useState('');
  const [studentNotificationRetry, setStudentNotificationRetry] = useState(0);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);
  const [staffNotifications, setStaffNotifications] = useState<StaffTimetableNotification[]>([]);
  const [staffNotificationsLoading, setStaffNotificationsLoading] = useState(false);
  const [staffNotificationsError, setStaffNotificationsError] = useState('');
  const [staffNotificationRetry, setStaffNotificationRetry] = useState(0);
  let studentNotificationStorageKey = 'student-announcement-reads:unknown';
  if (studentSession) {
    try {
      const savedStudent = JSON.parse(localStorage.getItem('studentUser') || '{}') as {
        application_id?: string;
        email?: string;
      };
      studentNotificationStorageKey = `student-announcement-reads:${savedStudent.application_id || savedStudent.email || 'account'}`;
    } catch {
      // The student page session guard will clear invalid session data.
    }
  }

  useEffect(() => {
    if (!studentSession) {
      setStudentPhotoUrl('');
      return;
    }
    let active = true;
    const saved = JSON.parse(localStorage.getItem('studentUser') || '{}') as { photo_url?: string };
    setStudentPhotoUrl(resolveStudentPhotoUrl(saved.photo_url || ''));
    const syncPhoto = (event?: Event) => {
      const detail = (event as CustomEvent<{ photo_url?: string }> | undefined)?.detail;
      const stored = JSON.parse(localStorage.getItem('studentUser') || '{}') as { photo_url?: string };
      setStudentPhotoUrl(resolveStudentPhotoUrl(detail?.photo_url || stored.photo_url || ''));
    };
    window.addEventListener('student-profile-updated', syncPhoto);
    void API.get<{ success: boolean; data?: { documents?: Array<{ storage_key: string }> } }>('/public/student/profile')
      .then(({ data }) => {
        if (!active || !data.success) return;
        const photo = data.data?.documents?.find(document => document.storage_key.split('/')[2] === 'student_photo');
        const photoUrl = photo ? photo.storage_key : '';
        setStudentPhotoUrl(resolveStudentPhotoUrl(photoUrl));
        const current = JSON.parse(localStorage.getItem('studentUser') || '{}') as Record<string, unknown>;
        localStorage.setItem('studentUser', JSON.stringify({ ...current, photo_url: photoUrl }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
      window.removeEventListener('student-profile-updated', syncPhoto);
    };
  }, [studentSession]);

  useEffect(() => {
    if (!studentSession) {
      setStudentNotifications([]);
      setStudentNotificationsError('');
      setReadAnnouncementIds([]);
      return;
    }

    let active = true;
    const savedReadIds = JSON.parse(localStorage.getItem(studentNotificationStorageKey) || '[]') as unknown;
    setReadAnnouncementIds(
      Array.isArray(savedReadIds) ? savedReadIds.filter((id): id is string => typeof id === 'string') : [],
    );

    const loadNotifications = () => {
      setStudentNotificationsLoading(true);
      void API.get<StudentAnnouncementNotificationsResponse>('/public/student/announcements')
        .then(({ data }) => {
          if (!data.success || !Array.isArray(data.data)) {
            throw new Error(data.message || 'Unable to load student notifications.');
          }
          if (active) {
            setStudentNotifications(data.data);
            setStudentNotificationsError('');
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setStudentNotificationsError(
              reason instanceof Error ? reason.message : 'Unable to load student notifications.',
            );
          }
        })
        .finally(() => {
          if (active) setStudentNotificationsLoading(false);
        });
    };

    loadNotifications();
    const intervalId = window.setInterval(loadNotifications, 60_000);
    window.addEventListener('focus', loadNotifications);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', loadNotifications);
    };
  }, [studentNotificationRetry, studentNotificationStorageKey, studentSession]);

  useEffect(() => {
    let active = true;
    if (studentSession || !localStorage.getItem('token')) {
      return () => {
        active = false;
      };
    }

    API.get<TrialSubscriptionResponse>('/organization/subscription')
      .then(({ data }) => {
        if (!data.success) throw new Error(data.message || 'Unable to load subscription status.');
        if (!active) return;
        setTrialSubscription(data.data?.status === 'trial' ? data.data : null);
        setTrialStatusError(false);
      })
      .catch(() => {
        if (active) setTrialStatusError(true);
      });

    return () => {
      active = false;
    };
  }, [studentSession, trialRetry]);

  const unreadStudentNotifications = studentNotifications.filter(
    notification => !readAnnouncementIds.includes(notification.id),
  );
  const markStudentNotificationRead = (notificationId: string) => {
    const updatedIds = readAnnouncementIds.includes(notificationId)
      ? readAnnouncementIds
      : [...readAnnouncementIds, notificationId];
    localStorage.setItem(studentNotificationStorageKey, JSON.stringify(updatedIds));
    setReadAnnouncementIds(updatedIds);
  };
  const markAllStudentNotificationsRead = () => {
    const updatedIds = Array.from(new Set([
      ...readAnnouncementIds,
      ...studentNotifications.map(notification => notification.id),
    ]));
    localStorage.setItem(studentNotificationStorageKey, JSON.stringify(updatedIds));
    setReadAnnouncementIds(updatedIds);
  };

  let studentName = 'Student';
  let studentEmail = 'Student Portal';
  if (studentSession) {
    try {
      const student = JSON.parse(localStorage.getItem('studentUser') || '{}') as { name?: string; email?: string };
      studentName = student.name || studentName;
      studentEmail = student.email || studentEmail;
    } catch {
      // The student page session guard will clear invalid session data.
    }
  }
  const studentInitials = getStudentInitials(studentName);

  const staffName = authUser?.name || 'Staff User';
  const assignedRoles = !studentSession && Array.isArray(authUser?.assigned_roles) ? authUser.assigned_roles : [];
  const cachedRoleName = authUser?.role_name || 'Staff';
  const activeRoleId =
    assignedRoles.find(role => role.id === authUser?.active_role_id)?.id ||
    assignedRoles.find(role => role.name.toLowerCase() === cachedRoleName.toLowerCase())?.id ||
    assignedRoles[0]?.id ||
    '';
  const staffRole = assignedRoles.find(role => role.id === activeRoleId)?.name || cachedRoleName;
  const handleRoleSwitch = async (nextRoleId: string) => {
    if (!nextRoleId || nextRoleId === activeRoleId || isSwitchingRole) return;
    setIsSwitchingRole(true);
    try {
      await switchRole({ role_id: nextRoleId });
      const targetRole = assignedRoles.find(r => r.id === nextRoleId);
      const roleLower = String(targetRole?.name || '').toLowerCase();
      const isTeacher =
        (roleLower.includes('teacher') || roleLower.includes('faculty') || roleLower.includes('lecturer')) &&
        !roleLower.includes('admin');
      if (isTeacher) {
        localStorage.setItem('teacherPortalMode', 'true');
      } else {
        localStorage.removeItem('teacherPortalMode');
      }
      window.location.reload();
    } catch {
      setIsSwitchingRole(false);
    }
  };
  const staffEmail = authUser?.email || '';
  const authRoleLower = String(staffRole || '').toLowerCase();
  const teacherPortalSession =
    !studentSession &&
    Boolean(authUser) &&
    (localStorage.getItem('teacherPortalMode') === 'true' ||
      ((authRoleLower.includes('teacher') ||
        authRoleLower.includes('faculty') ||
        authRoleLower.includes('lecturer')) &&
        !authRoleLower.includes('admin')));
  useEffect(() => {
    if (!teacherPortalSession || !localStorage.getItem('token')) {
      setStaffNotifications([]);
      setStaffNotificationsError('');
      return;
    }

    let active = true;
    const loadNotifications = () => {
      setStaffNotificationsLoading(true);
      void API.get<StaffTimetableNotificationsResponse>('/staff/notifications/timetable-substitutions')
        .then(({ data }) => {
          if (!data.success || !Array.isArray(data.data)) {
            throw new Error(data.message || 'Unable to load timetable notifications.');
          }
          if (active) {
            setStaffNotifications(data.data);
            setStaffNotificationsError('');
          }
        })
        .catch((reason: unknown) => {
          if (active) {
            setStaffNotificationsError(
              reason instanceof Error ? reason.message : 'Unable to load timetable notifications.',
            );
          }
        })
        .finally(() => {
          if (active) setStaffNotificationsLoading(false);
        });
    };

    loadNotifications();
    const intervalId = window.setInterval(loadNotifications, 60_000);
    window.addEventListener('focus', loadNotifications);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', loadNotifications);
    };
  }, [staffNotificationRetry, teacherPortalSession]);

  const unreadStaffNotifications = staffNotifications.filter(notification => !notification.read_at);
  const markStaffNotificationRead = (notificationId: string) => {
    const notification = staffNotifications.find(item => item.id === notificationId);
    if (!notification || notification.read_at) return;
    void API.patch<{ success: boolean; message?: string }>(
      `/staff/notifications/timetable-substitutions/${encodeURIComponent(notificationId)}/read`,
    )
      .then(({ data }) => {
        if (!data.success) throw new Error(data.message || 'Unable to update notification.');
        setStaffNotifications(current => current.map(item => (
          item.id === notificationId ? { ...item, read_at: new Date().toISOString() } : item
        )));
        window.dispatchEvent(new Event('staff-timetable-notifications-updated'));
      })
      .catch((reason: unknown) => {
        setStaffNotificationsError(
          reason instanceof Error ? reason.message : 'Unable to update notification.',
        );
      });
  };
  const displayedProfileMenu: ProfileMenuItem[] = studentSession
    ? [
      { icon: <LuUser className="size-4" />, label: 'Profile', to: '/student/profile' },
      {
        icon: <LuLogOut className="size-4" />,
        label: 'Log Out',
        to: '/student/login',
        onClick: () => {
          localStorage.removeItem('studentToken');
          localStorage.removeItem('studentUser');
        },
      },
    ]
    : teacherPortalSession
      ? [
        { icon: <LuUser className="size-4" />, label: 'Profile', to: '/settings/profile' },
        {
          icon: <LuLogOut className="size-4" />,
          label: 'Log Out',
          to: '/teacher/login',
          onClick: () => {
            useAuthStore.getState().logout();
          },
        },
      ]
      : profileMenu;

  return (
    <div className="app-header flex flex-col sticky top-0 z-30 bg-(--topbar-background) border-b border-default-200">
      {trialSubscription && (
        <div className="w-full border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p>
              Your institution is on a trial. Trial ends{' '}
              <strong>{formatTrialEndDate(trialSubscription.trial_ends_at)}</strong>.
            </p>
            <Link
              to="/pricing"
              className="inline-flex items-center gap-1 font-semibold text-amber-950 underline underline-offset-2 hover:text-amber-700"
            >
              Update plan <LuMoveRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        </div>
      )}
      {trialStatusError && (
        <div
          role="alert"
          className="w-full border-b border-red-200 bg-red-50 px-6 py-2 text-sm text-red-800"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Unable to load your trial status.</span>
            <button
              type="button"
              className="font-semibold underline underline-offset-2"
              onClick={() => setTrialRetry(retry => retry + 1)}
            >
              Retry
            </button>
          </div>
        </div>
      )}
      <div className="min-h-topbar-height w-full flex items-center justify-between gap-4 px-6">
        <div className="flex min-w-0 items-center gap-3.5">
          <SidenavToggle />

          <div className="flex min-w-0 items-center gap-3">
            <span className="hidden sm:inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <HeaderIcon className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base sm:text-lg font-semibold text-default-900 leading-tight">
                {topbarHeader.title}
              </h1>
              {topbarHeader.breadcrumbs.length > 0 && (
                <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1 text-xs text-default-500 mt-0.5">
                  {topbarHeader.breadcrumbs.map((crumb, idx) => (
                    <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1">
                      {crumb.href ? (
                        <Link to={crumb.href} className="hover:text-primary transition-colors">
                          {crumb.label}
                        </Link>
                      ) : (
                        <span>{crumb.label}</span>
                      )}
                      <LuChevronRight className="size-3 text-default-400" />
                    </span>
                  ))}
                  <span className="font-medium text-default-700" aria-current="page">
                    {topbarHeader.title}
                  </span>
                </nav>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">

          {studentSession ? (
            <div className="topbar-item hs-dropdown [--auto-close:inside] relative inline-flex">
              <button
                type="button"
                aria-label={`Notifications${unreadStudentNotifications.length ? `, ${unreadStudentNotifications.length} unread` : ''}`}
                className="hs-dropdown-toggle btn btn-icon size-8 hover:bg-default-150 rounded-full relative"
              >
                <LuBellRing className="size-4.5" />
                {unreadStudentNotifications.length > 0 && (
                  <span className="absolute -end-1 -top-1 min-w-4 rounded-full bg-orange-500 px-1 text-[10px] font-semibold leading-4 text-white">
                    {unreadStudentNotifications.length > 99 ? '99+' : unreadStudentNotifications.length}
                  </span>
                )}
              </button>
              <div className="hs-dropdown-menu max-w-100 p-0">
                <div className="flex items-center justify-between gap-3 border-b border-default-200 p-4">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base text-default-800">Notifications</h3>
                    {unreadStudentNotifications.length > 0 && (
                      <span className="flex size-5 items-center justify-center rounded bg-orange-500 text-xs font-semibold text-white">
                        {unreadStudentNotifications.length > 99 ? '99+' : unreadStudentNotifications.length}
                      </span>
                    )}
                  </div>
                  {unreadStudentNotifications.length > 0 && (
                    <button
                      type="button"
                      onClick={markAllStudentNotificationsRead}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <SimpleBar className="h-80">
                  {studentNotificationsLoading && studentNotifications.length === 0 ? (
                    <p className="p-4 text-sm text-default-500">Loading notifications...</p>
                  ) : studentNotificationsError ? (
                    <div className="p-4 text-sm text-red-600" role="alert">
                      <p>{studentNotificationsError}</p>
                      <button
                        type="button"
                        onClick={() => setStudentNotificationRetry(retry => retry + 1)}
                        className="mt-2 font-medium underline"
                      >
                        Retry
                      </button>
                    </div>
                  ) : studentNotifications.length === 0 ? (
                    <p className="p-4 text-sm text-default-500">You are all caught up. No announcements yet.</p>
                  ) : (
                    studentNotifications.slice(0, 10).map(notification => {
                      const isUnread = !readAnnouncementIds.includes(notification.id);
                      return (
                        <Link
                          key={notification.id}
                          to={`/student/announcements/${encodeURIComponent(notification.id)}`}
                          onClick={() => markStudentNotificationRead(notification.id)}
                          className="flex items-start gap-3 border-b border-default-100 p-4 hover:bg-default-150"
                        >
                          <span className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">
                            <LuBellRing className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-default-800">{notification.title}</span>
                            <span className="mt-1 flex items-center gap-1 text-xs text-default-500">
                              <LuClock className="size-3.5" />{formatNotificationDate(notification.published_at)}
                            </span>
                          </span>
                          {isUnread && <span aria-label="Unread" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />}
                        </Link>
                      );
                    })
                  )}
                </SimpleBar>
              </div>
            </div>
          ) : teacherPortalSession ? (
            <div className="topbar-item hs-dropdown [--auto-close:inside] relative inline-flex">
              <button
                type="button"
                aria-label={`Notifications${unreadStaffNotifications.length ? `, ${unreadStaffNotifications.length} unread` : ''}`}
                className="hs-dropdown-toggle btn btn-icon size-8 hover:bg-default-150 rounded-full relative"
              >
                <LuBellRing className="size-4.5" />
                {unreadStaffNotifications.length > 0 && (
                  <span className="absolute -end-1 -top-1 min-w-4 rounded-full bg-orange-500 px-1 text-[10px] font-semibold leading-4 text-white">
                    {unreadStaffNotifications.length > 99 ? '99+' : unreadStaffNotifications.length}
                  </span>
                )}
              </button>
              <div className="hs-dropdown-menu max-w-100 p-0">
                <div className="flex items-center justify-between gap-3 border-b border-default-200 p-4">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base text-default-800">Notifications</h3>
                    {unreadStaffNotifications.length > 0 && (
                      <span className="flex size-5 items-center justify-center rounded bg-orange-500 text-xs font-semibold text-white">
                        {unreadStaffNotifications.length > 99 ? '99+' : unreadStaffNotifications.length}
                      </span>
                    )}
                  </div>
                </div>
                <SimpleBar className="h-80">
                  {staffNotificationsLoading && staffNotifications.length === 0 ? (
                    <p className="p-4 text-sm text-default-500">Loading notifications...</p>
                  ) : staffNotificationsError ? (
                    <div className="p-4 text-sm text-red-600" role="alert">
                      <p>{staffNotificationsError}</p>
                      <button
                        type="button"
                        onClick={() => setStaffNotificationRetry(retry => retry + 1)}
                        className="mt-2 font-medium underline"
                      >
                        Retry
                      </button>
                    </div>
                  ) : staffNotifications.length === 0 ? (
                    <p className="p-4 text-sm text-default-500">No lecture assignments yet.</p>
                  ) : (
                    staffNotifications.map(notification => (
                      <Link
                        key={notification.id}
                        to="/teacher/timetable"
                        onClick={() => markStaffNotificationRead(notification.id)}
                        className="flex items-start gap-3 border-b border-default-100 p-4 hover:bg-default-150"
                      >
                        <span className="mt-0.5 rounded-lg bg-primary/10 p-2 text-primary">
                          <LuBellRing className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-default-800">{notification.title}</span>
                          <span className="mt-1 block text-xs text-default-600">{notification.message}</span>
                          <span className="mt-1 flex items-center gap-1 text-xs text-default-500">
                            <LuClock className="size-3.5" />{formatNotificationDate(notification.created_at)}
                          </span>
                        </span>
                        {!notification.read_at && (
                          <span aria-label="Unread" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                        )}
                      </Link>
                    ))
                  )}
                </SimpleBar>
                <div className="border-t border-default-200 p-3 text-right">
                  <Link to="/teacher/timetable" className="text-sm font-medium text-primary hover:underline">
                    View timetable
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <div className="topbar-item hs-dropdown [--auto-close:inside] relative inline-flex">
              <button
                type="button"
                className="hs-dropdown-toggle btn btn-icon size-8 hover:bg-default-150 rounded-full relative"
              >
                <LuBellRing className="size-4.5" />
                <span className="absolute end-0 top-0 size-1.5 rounded-full bg-primary/90"></span>
              </button>
              <div className="hs-dropdown-menu max-w-100 p-0">
                <div className="flex items-center gap-2 border-b border-default-200 p-4">
                  <h3 className="text-base text-default-800">Notifications</h3>
                  <span className="flex size-5 items-center justify-center rounded bg-orange-500 text-xs font-semibold text-white">
                    15
                  </span>
                </div>

                <nav className="flex gap-x-1 border-b border-default-200 bg-default-150 p-2" role="tablist">
                  {tabs.map((tab, i) => (
                    <button
                      key={i}
                      data-hs-tab={`#${tab.id}`}
                      type="button"
                      className={`hs-tab-active:bg-card hs-tab-active:text-primary inline-flex items-center gap-x-2 whitespace-nowrap rounded border-b-2 border-transparent px-4 py-0.5 text-xs font-semibold text-default-500 hover:text-blue-600 ${tab.active ? 'active' : ''
                        }`}
                    >
                      {tab.title}
                    </button>
                  ))}
                </nav>

                <SimpleBar className="h-80">
                  {tabs.map((tab, i) => (
                    <div key={i} id={tab.id} className={tab.active ? '' : 'hidden'}>
                      {notifications[tab.id]?.map((n, j) => (
                        <Link key={j} to="#" className="flex items-start gap-3 p-4 hover:bg-default-150">
                          {n.avatar ? (
                            <div className="relative">
                              <div className="flex size-10 items-center justify-center rounded-md bg-default-100">
                                <img src={n.avatar} alt="avatar" className="rounded-md" />
                              </div>
                              {n.icon && <div className="absolute bottom-0 -end-0.5 text-orange-500">{n.icon}</div>}
                            </div>
                          ) : (
                            <div className="flex size-10 items-center justify-center rounded-md bg-red-100">
                              {n.icon}
                            </div>
                          )}
                          <div className="flex w-full justify-between text-sm">
                            <div>
                              <h6 className="mb-2 font-medium text-default-800">{n.text}</h6>
                              <p className="flex items-center gap-1 text-xs text-default-500">
                                <LuClock className="size-3.5" /> <span>{n.time}</span>
                              </p>
                              {n.comment && <p className="mt-2 rounded bg-default-50 p-2 text-default-500">{n.comment}</p>}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-default-500">
                              <div className="size-1.5 rounded-full bg-primary"></div>
                              {n.ago}
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ))}
                </SimpleBar>

                <div className="flex items-center justify-between border-t border-default-200 p-4">
                  <Link to="#!" className="text-sm font-medium text-default-900">Manage Notification</Link>
                  <button type="button" className="btn btn-sm bg-primary text-white">
                    View All <LuMoveRight className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {!studentSession && assignedRoles.length > 0 && (
            <div className="topbar-item hidden sm:flex items-center">
              <select
                aria-label="Switch active role"
                value={activeRoleId}
                disabled={isSwitchingRole || assignedRoles.length <= 1}
                onChange={(e) => void handleRoleSwitch(e.target.value)}
                className="h-9 rounded-lg border border-default-200 bg-default-50 ps-3 pe-8 text-xs font-medium text-default-700 focus:border-primary focus:outline-none disabled:cursor-default disabled:opacity-75"
                title={assignedRoles.length > 1 ? 'Switch active role' : 'Assigned role'}
              >
                {assignedRoles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="topbar-item hs-dropdown relative inline-flex items-center gap-2">
            <button className="cursor-pointer bg-pink-100 rounded-full flex items-center gap-2">
              {studentSession && studentPhotoUrl ? (
                <img src={studentPhotoUrl} alt={`${studentName} profile`} className="hs-dropdown-toggle size-9.5 rounded-full object-cover" />
              ) : studentSession ? (
                <span aria-label={`${studentName} initials`} className="hs-dropdown-toggle flex size-9.5 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{studentInitials}</span>
              ) : (
                <img src={avatar1} alt="user" className="hs-dropdown-toggle rounded-full size-9.5" />
              )}
            </button>
            <div className="hidden lg:flex flex-col text-start me-1">
              <span className="text-xs font-semibold text-default-800 leading-tight">
                {studentSession ? studentName : staffName}
              </span>
              <span className="text-[10px] font-medium text-primary">
                {studentSession ? 'Student' : staffRole}
              </span>
            </div>
            <div className="hs-dropdown-menu min-w-56">
              <div className="p-2">
                <Link to={studentSession ? '/student/profile' : '/settings/profile'} className="flex gap-3 items-center">
                  <div className="relative inline-block shrink-0">
                    {studentSession && studentPhotoUrl ? (
                      <img src={studentPhotoUrl} alt={`${studentName} profile`} className="size-11 rounded-full border border-default-200 object-cover" />
                    ) : studentSession ? (
                      <span aria-label={`${studentName} initials`} className="flex size-11 items-center justify-center rounded-full border border-default-200 bg-primary/10 text-sm font-semibold text-primary">{studentInitials}</span>
                    ) : (
                      <img src={avatar1} alt="user" className="size-11 rounded-full object-cover border border-default-200" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h6 className="mb-1 text-sm font-semibold text-default-800 truncate">{studentSession ? studentName : staffName}</h6>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      <span className="size-1.5 rounded-full bg-primary"></span>
                      {studentSession ? 'Student' : staffRole}
                    </span>
                  </div>
                </Link>
                {(studentSession ? studentEmail : staffEmail) && (
                  <p className="mt-2 text-default-500 text-xs truncate">
                    {studentSession ? studentEmail : staffEmail}
                  </p>
                )}
              </div>

              <div className="border-t border-default-200 -mx-2 my-2"></div>

              <div className="flex flex-col gap-y-1">
                {displayedProfileMenu.map((item, i) =>
                  item.divider ? (
                    <div key={i} className="border-t border-default-200 -mx-2 my-1"></div>
                  ) : (
                    <Link
                      key={i}
                      to={item.to || '#!'}
                      onClick={item.onClick}
                      className="flex items-center gap-x-3.5 py-1.5 px-3 text-default-600 hover:bg-default-150 rounded font-medium"
                    >
                      {item.icon}
                      {item.label}
                      {item.badge && (
                        <span className="size-4.5 font-semibold bg-danger rounded text-white flex items-center justify-center text-xs">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Topbar;
