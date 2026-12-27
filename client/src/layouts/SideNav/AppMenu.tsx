import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LuAward, LuBookOpen, LuCalendarCheck, LuCalendarClock, LuChevronRight, LuClipboardCheck, LuClipboardList, LuCreditCard, LuDownload, LuFileText, LuFolderKanban, LuLayoutPanelLeft, LuMegaphone, LuSquareUserRound, LuTrendingUp, LuUsers } from 'react-icons/lu';
import { API } from '@/config/axios.config';
import { useAuthStore } from '@/store/authStore';
import { hasPermission, isFullAdminUser, isTeacherPortalUser } from '@/utils/permissions';
import { getMenuPermissionMapping } from '@/utils/menuPermissions';
import { menuItemsData, type MenuItemType } from './menu';

type TimetableSubstitutionNotificationsResponse = {
  success: boolean;
  message?: string;
  data?: Array<{ read_at: string | null }>;
};

const isItemActive = (item: MenuItemType, pathname: string, search: string): boolean => {
  if (item.href) {
    const [path, query] = item.href.split('?');
    if (pathname === path) {
      return query ? search === `?${query}` : !search;
    }
    if (item.href === '/student/announcements' && pathname.startsWith('/student/announcements/')) {
      return true;
    }
  }
  if (item.children) {
    return item.children.some(child => isItemActive(child, pathname, search));
  }
  return false;
};

const getFirstChildHref = (item: MenuItemType): string | undefined => {
  if (item.href && item.href !== '#') return item.href;
  if (item.children) {
    for (const child of item.children) {
      const found = getFirstChildHref(child);
      if (found) return found;
    }
  }
  return undefined;
};

const MenuItemWithChildren = ({
  item,
  isOpen,
  onToggle,
  showTimetableAssignmentBadge = false,
}: {
  item: MenuItemType;
  isOpen: boolean;
  onToggle: (key: string | null) => void;
  showTimetableAssignmentBadge?: boolean;
}) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const Icon = item.icon;

  const isActive = isItemActive(item, pathname, search);
  const [openChildKey, setOpenChildKey] = useState<string | null>(() => {
    const activeChild = item.children?.find(c => c.children && isItemActive(c, pathname, search));
    return activeChild ? activeChild.key : null;
  });

  useEffect(() => {
    const activeChild = item.children?.find(c => c.children && isItemActive(c, pathname, search));
    setOpenChildKey(activeChild ? activeChild.key : null);
  }, [item.children, pathname, search]);

  const handleToggle = () => {
    if (isOpen) {
      onToggle(null);
      return;
    }
    onToggle(item.key);
    const firstHref = getFirstChildHref(item);
    if (firstHref) {
      navigate(firstHref);
    }
  };

  return (
    <li className={`menu-item ${isOpen || isActive ? 'active' : ''}`}>
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        className={`menu-link ${isOpen || isActive ? 'active' : ''}`}
      >
        {Icon && (
          <span className="menu-icon">
            <Icon />
          </span>
        )}
        <span className="menu-text">{item.label}</span>
        <span className={`menu-arrow transition-transform ${isOpen ? 'rotate-90' : ''}`}>
          <LuChevronRight />
        </span>
      </button>

      <ul className={`sub-menu ${isOpen ? 'block' : 'hidden'}`}>
        {item.children?.map((child: MenuItemType) =>
          child.children ? (
            <MenuItemWithChildren
              key={child.key}
              item={child}
              isOpen={openChildKey === child.key}
              onToggle={setOpenChildKey}
              showTimetableAssignmentBadge={showTimetableAssignmentBadge}
            />
          ) : (
            <MenuItem
              key={child.key}
              item={child}
              onSelect={() => setOpenChildKey(null)}
              badgeText={showTimetableAssignmentBadge && child.key === 'Timetable Management' ? 'New' : undefined}
            />
          )
        )}
      </ul>
    </li>
  );
};

const MenuItem = ({
  item,
  badgeText,
  onSelect,
}: {
  item: MenuItemType;
  badgeText?: string;
  onSelect?: () => void;
}) => {
  const { pathname, search } = useLocation();
  const Icon = item.icon;
  const isActive = isItemActive(item, pathname, search);
  const itemPath = item.href?.split('?')[0];
  const isViewingTimetable = item.key === 'Timetable Management'
    && itemPath !== undefined
    && (pathname === itemPath || pathname.startsWith(`${itemPath}/`));

  return (
    <li className={`menu-item ${isActive ? 'active' : ''}`}>
      <Link to={item.href ?? '#'} onClick={onSelect} className={`menu-link ${isActive ? 'active' : ''}`}>
        {Icon && (
          <span className="menu-icon">
            <Icon />
          </span>
        )}
        <div className="menu-text">{item.label}</div>
        {badgeText && !isViewingTimetable && (
          <span className="ms-auto rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold leading-4 text-orange-700">
            {badgeText}
          </span>
        )}
      </Link>
    </li>
  );
};

const isUpperManagementLeaveApprover = (user: any) => {
  const roleText = [user?.role_name, user?.designation]
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase()
    .replace(/[_-]+/g, ' ');
  return /\b(principal|headmaster|headmistress|head teacher|hr|human resources|manager)\b/.test(roleText);
};

const isInstituteAdmin = (user: any) => {
  const roleName = String(user?.role_name || user?.role || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ');
  return roleName === 'institution admin' || roleName === 'institute admin';
};

const getRoleMenuItem = (item: MenuItemType, user: any): MenuItemType => {
  if (!isTeacherPortalUser(user) || isInstituteAdmin(user)) {
    return item;
  }

  const teacherRoutes: Record<string, string> = {
    'Course Management': '/teacher/courses',
    'Batch Management': '/teacher/batches',
    'Assignment Management': '/teacher/assignments',
    'Timetable Management': '/teacher/timetable',
    'Student Attendance': '/teacher/attendance',
  };
  const managementModules: Record<string, string> = {
    'Course Management': 'courses',
    'Batch Management': 'batches',
    'Timetable Management': 'timetable',
  };
  const managementRoutes: Record<string, string> = {
    'Course Management': '/academics/courses',
    'Batch Management': '/academics/batches',
    'Timetable Management': '/academics/timetable',
  };
  const managementModule = managementModules[item.key];
  const managementActions = item.key === 'Timetable Management'
    ? ['can_add', 'can_edit'] as const
    : ['can_add', 'can_edit', 'can_delete'] as const;
  if (
    managementModule
    && (item.key !== 'Timetable Management' || hasPermission(user, 'timetable', 'can_view'))
    && managementActions.some(action =>
      hasPermission(user, managementModule, action),
    )
  ) {
    return { ...item, href: managementRoutes[item.key] };
  }

  const href = teacherRoutes[item.key];
  if (!href) {
    return item;
  }
  if (
    ['Timetable Management', 'Student Attendance'].includes(item.key)
    && !hasPermission(user, 'teacher_portal', 'can_view')
  ) {
    return item;
  }
  return { ...item, href };
};

const filterMenuByPermissions = (items: MenuItemType[], user: any): MenuItemType[] => {
  const filtered: MenuItemType[] = [];
  for (const item of items) {
    if (item.hidden) {
      continue;
    }
    if (item.teacherOnly && (isInstituteAdmin(user) || !isTeacherPortalUser(user))) {
      continue;
    }
    if (item.isTitle) {
      filtered.push(item);
      continue;
    }
    if (item.children && item.children.length > 0) {
      const visibleChildren = filterMenuByPermissions(item.children, user);
      if (visibleChildren.length > 0) {
        filtered.push({ ...item, children: visibleChildren });
      }
      continue;
    }
    if (
      user
      && (
        (item.key === 'Leave Management' && (
          isTeacherPortalUser(user)
          || isUpperManagementLeaveApprover(user)
          || hasPermission(user, 'hr.leave_management', 'can_view')
          || hasPermission(user, 'hr.leave_approval', 'can_view')
        ))
      )
    ) {
      filtered.push(getRoleMenuItem(item, user));
      continue;
    }
    if (item.key === 'Classroom Management') {
      if (!hasPermission(user, ['courses', 'batches', 'dashboard'], 'can_view')) {
        continue;
      }
      filtered.push(getRoleMenuItem(item, user));
      continue;
    }
    if (item.key === 'Timetable Management') {
      const legacyModules = item.moduleKey
        ? Array.isArray(item.moduleKey) ? item.moduleKey : [item.moduleKey]
        : [];
      if (
        !hasPermission(user, 'timetable', 'can_view')
        && !hasPermission(user, 'menu.timetable_management', 'can_view')
        && !legacyModules.some(moduleKey => hasPermission(user, moduleKey, 'can_view'))
      ) {
        continue;
      }
      filtered.push(getRoleMenuItem(item, user));
      continue;
    }
    if (item.key === 'Student Attendance' && isTeacherPortalUser(user)) {
      if (!hasPermission(user, 'attendance', 'can_view')) {
        continue;
      }
      filtered.push(getRoleMenuItem(item, user));
      continue;
    }
    const mapping = getMenuPermissionMapping(item.key);
    const userPerms = user?.permissions as Record<string, { can_view?: boolean }> | undefined;
    if (userPerms && Object.prototype.hasOwnProperty.call(userPerms, mapping.permKey)) {
      if (!hasPermission(user, mapping.permKey, 'can_view')) {
        continue;
      }
    } else if (item.moduleKey && !hasPermission(user, item.moduleKey, 'can_view')) {
      continue;
    } else if (mapping.backendModule && !hasPermission(user, mapping.backendModule, 'can_view')) {
      continue;
    }
    filtered.push(getRoleMenuItem(item, user));
  }
  // Strip orphan section titles with no following non-title items
  return filtered.filter((item, idx) => {
    if (!item.isTitle) return true;
    const next = filtered[idx + 1];
    return Boolean(next && !next.isTitle);
  });
};

const AppMenu = () => {
  const authUser = useAuthStore((s) => s.user);
  const { pathname, search } = useLocation();
  const isStudent =
    Boolean(localStorage.getItem('studentToken')) || pathname.startsWith('/exam-admit-card/');
  const isTeacherPortal =
    !isStudent &&
    Boolean(authUser) &&
    !isInstituteAdmin(authUser) &&
    hasPermission(authUser, 'teacher_portal', 'can_view') &&
    (!isFullAdminUser(authUser) || pathname.startsWith('/teacher/'));
  const [hasApprovedEnrollment, setHasApprovedEnrollment] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('studentUser') || '{}') as { application_status?: string };
      return ['approved', 'admitted'].includes(saved.application_status?.toLowerCase() || '');
    } catch {
      return false;
    }
  });
  const [hasUnreadSubstitution, setHasUnreadSubstitution] = useState(false);

  useEffect(() => {
    if (!isTeacherPortal) {
      setHasUnreadSubstitution(false);
      return;
    }

    let active = true;
    const loadSubstitutionNotifications = () => {
      void API.get<TimetableSubstitutionNotificationsResponse>('/staff/notifications/timetable-substitutions')
        .then(({ data }) => {
          if (!data.success || !Array.isArray(data.data)) {
            throw new Error(data.message || 'Unable to load timetable notifications.');
          }
          if (active) {
            setHasUnreadSubstitution(data.data.some(notification => !notification.read_at));
          }
        })
        .catch((error: unknown) => {
          if (active) console.error('Unable to refresh the teacher timetable notification badge.', error);
        });
    };

    loadSubstitutionNotifications();
    const intervalId = window.setInterval(loadSubstitutionNotifications, 60_000);
    window.addEventListener('focus', loadSubstitutionNotifications);
    window.addEventListener('staff-timetable-notifications-updated', loadSubstitutionNotifications);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', loadSubstitutionNotifications);
      window.removeEventListener('staff-timetable-notifications-updated', loadSubstitutionNotifications);
    };
  }, [isTeacherPortal]);

  useEffect(() => {
    if (!isStudent) return;
    let active = true;
    let statusChangedInSession = false;
    const updateStatusFromSavedStudent = () => {
      statusChangedInSession = true;
      try {
        const saved = JSON.parse(localStorage.getItem('studentUser') || '{}') as { application_status?: string };
        setHasApprovedEnrollment(['approved', 'admitted'].includes(saved.application_status?.toLowerCase() || ''));
      } catch {
        setHasApprovedEnrollment(false);
      }
    };

    window.addEventListener('student-status-updated', updateStatusFromSavedStudent);
    API.get<{ success: boolean; data?: { student?: { application_status?: string } } }>('/public/student/profile')
      .then(({ data }) => {
        const status = data.data?.student?.application_status?.toLowerCase();
        if (active && !statusChangedInSession) {
          setHasApprovedEnrollment(data.success && ['approved', 'admitted'].includes(status || ''));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
      window.removeEventListener('student-status-updated', updateStatusFromSavedStudent);
    };
  }, [isStudent]);

  const items: MenuItemType[] = isStudent
    ? [
        { key: 'Student Portal', label: 'Student Portal', isTitle: true },
        { key: 'Student Dashboard', label: 'Dashboard', href: '/student/dashboard', icon: LuLayoutPanelLeft },
        {
          key: 'Student Attendance Section',
          label: 'Attendance',
          icon: LuCalendarCheck,
          children: [
            { key: 'Student Attendance', label: 'Student Attendance', href: '/student/attendance' },
            { key: 'Student Leave & Holiday Calendar', label: 'Apply Leave', href: '/student/calendar' },
          ],
        },
        { key: 'Student Profile', label: 'Profile', href: '/student/profile', icon: LuSquareUserRound },
        { key: 'Student Fees & Payments', label: 'Fees & Payments', href: '/student/profile/fees', icon: LuCreditCard },
        { key: 'Student Payment History', label: 'Payment History & Receipts', href: '/student/profile/transactions', icon: LuFileText },
        ...(hasApprovedEnrollment
          ? [
              { key: 'Student Timetable', label: 'Lecture Schedule', href: '/student/timetable', icon: LuCalendarClock },
              {
                key: 'Student Examinations',
                label: 'Examinations',
                icon: LuCalendarClock,
                children: [
                  { key: 'Student Examination Schedule', label: 'Examination Schedule', href: '/student/examination-schedules', icon: LuCalendarClock },
                  { key: 'Student Admit Cards', label: 'Admit Cards', href: '/student/admit-cards', icon: LuFileText },
                  { key: 'Student Marks and Results', label: 'Marks & Results', href: '/student/marks-results', icon: LuAward },
                ],
              },
            ]
          : []),
        ...(hasApprovedEnrollment
          ? [
              { key: 'Student Announcements', label: 'Announcements', href: '/student/announcements', icon: LuMegaphone },
              { key: 'Student Enrolled Courses', label: 'Enrolled Courses & Batches', href: '/student/enrolled-courses', icon: LuBookOpen },
              { key: 'Student Study Materials', label: 'Study Material Downloads', href: '/student/study-materials', icon: LuDownload },
              { key: 'Student Assignments', label: 'Assignments & Submissions', href: '/student/assignments', icon: LuClipboardCheck },
            ]
          : []),
      ]
    : isTeacherPortal
        ? filterMenuByPermissions(
            [
              {
                key: 'Teacher Dashboard',
                label: 'Dashboard',
                href: '/teacher/dashboard',
                icon: LuLayoutPanelLeft,
                moduleKey: 'teacher_portal',
              },
              {
                key: 'Academics',
                label: 'Academics',
                icon: LuBookOpen,
                children: [
                  {
                    key: 'Course Management',
                    label: 'Courses',
                    href: '/teacher/courses',
                    icon: LuBookOpen,
                    moduleKey: 'courses',
                  },
                  {
                    key: 'Batch Management',
                    label: 'Batches',
                    href: '/teacher/batches',
                    icon: LuFolderKanban,
                    moduleKey: 'batches',
                  },
                  {
                    key: 'Timetable Management',
                    label: 'Timetable',
                    href: '/teacher/timetable',
                    icon: LuCalendarClock,
                    moduleKey: 'teacher_portal',
                  },
                  {
                    key: 'Teacher Students',
                    label: 'Students',
                    href: '/teacher/students',
                    icon: LuUsers,
                    moduleKey: 'students',
                  },
                  {
                    key: 'Teacher Exams',
                    label: 'Exams & Marks Entry',
                    href: '/teacher/exams',
                    icon: LuClipboardCheck,
                    moduleKey: 'examinations',
                  },
                  {
                    key: 'Assignment Management',
                    label: 'Assignments',
                    href: '/teacher/assignments',
                    icon: LuClipboardList,
                    moduleKey: 'learning',
                  },
                  {
                    key: 'Teacher Performance',
                    label: 'Student Performance',
                    href: '/teacher/performance',
                    icon: LuTrendingUp,
                    moduleKey: 'examinations',
                  },
                ],
              },
              {
                key: 'Attendance',
                label: 'Attendance',
                icon: LuCalendarCheck,
                children: [
                  {
                    key: 'Student Attendance',
                    label: 'Subject-wise Attendance',
                    href: '/teacher/attendance',
                    icon: LuUsers,
                    moduleKey: 'attendance',
                  },
                  {
                    key: 'Leave Management',
                    label: 'Leave Management',
                    href: '/attendance/leaves',
                    icon: LuClipboardList,
                    moduleKey: 'attendance',
                  },
                  {
                    key: 'My Attendance',
                    label: 'My Attendance',
                    href: '/attendance/me',
                    icon: LuCalendarCheck,
                    moduleKey: 'attendance',
                  },
                ],
              },
              {
                key: 'Teacher Communication',
                label: 'Communication',
                icon: LuMegaphone,
                children: [
                  {
                    key: 'Teacher Announcements',
                    label: 'Announcements',
                    href: '/teacher/announcements',
                    icon: LuMegaphone,
                    moduleKey: 'communication',
                  },
                ],
              },
              {
                key: 'Teacher Account',
                label: 'My Account',
                icon: LuSquareUserRound,
                children: [
                  {
                    key: 'Teacher Profile',
                    label: 'My Profile',
                    href: '/settings/profile',
                    icon: LuSquareUserRound,
                  },
                ],
              },
            ],
            authUser,
          )
      : filterMenuByPermissions(menuItemsData, authUser);

  const [openTopKey, setOpenTopKey] = useState<string | null>(() => {
    const activeTop = items.find(i => !i.isTitle && i.children && isItemActive(i, pathname, search));
    return activeTop ? activeTop.key : null;
  });

  useEffect(() => {
    const activeTop = items.find(i => !i.isTitle && i.children && isItemActive(i, pathname, search));
    setOpenTopKey(activeTop ? activeTop.key : null);
  }, [pathname, search]);

  return (
    <ul className="side-nav px-4 py-3">
      {items.map((item: MenuItemType) =>
        item.isTitle ? (
          <li className="menu-title" key={item.key}>
            <span>{item.label}</span>
          </li>
        ) : item.children ? (
          <MenuItemWithChildren
            key={item.key}
            item={item}
            isOpen={openTopKey === item.key}
            onToggle={setOpenTopKey}
            showTimetableAssignmentBadge={isTeacherPortal && hasUnreadSubstitution}
          />
        ) : (
          <MenuItem key={item.key} item={item} onSelect={() => setOpenTopKey(null)} />
        )
      )}
    </ul>
  );
};

export default AppMenu;
