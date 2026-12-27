import type { MenuItemType } from '@/layouts/SideNav/menu';
import type { ModulePermissionEntry, TenantPermissionMatrix } from '@/utils/permissions';

export type PermissionTreeNode = {
  id: string;
  label: string;
  permKey?: string;
  backendModule?: string;
  children?: PermissionTreeNode[];
};

type MenuPermMapping = {
  permKey: string;
  backendModule?: string;
};

/**
 * Maps each visible left-sidebar leaf menu item (by its `key`) to a granular
 * permission key and, when applicable, the backend module key used by API routes.
 */
const MENU_PERMISSION_MAP: Record<string, MenuPermMapping> = {
  // Dashboards
  Ecommerce: { permKey: 'dashboard', backendModule: 'dashboard' },
  'Teacher Dashboard': { permKey: 'teacher_portal', backendModule: 'teacher_portal' },

  // Academics
  'Teacher Students': { permKey: 'students', backendModule: 'students' },
  'Teacher Exams': { permKey: 'examinations', backendModule: 'examinations' },
  'Study Materials': { permKey: 'teacher_portal', backendModule: 'teacher_portal' },
  'Teacher Performance': { permKey: 'examinations', backendModule: 'examinations' },
  'Course Management': { permKey: 'courses', backendModule: 'courses' },
  'Subject Management': { permKey: 'academics.subjects', backendModule: 'courses' },
  'Batch Management': { permKey: 'batches', backendModule: 'batches' },
  'Timetable Management': { permKey: 'timetable', backendModule: 'timetable' },
  'Classroom Management': { permKey: 'academics.classrooms', backendModule: 'batches' },
  'Assignment Management': { permKey: 'learning', backendModule: 'learning' },

  // Examination -> Configuration
  'Exam Categories': { permKey: 'examinations.exam_categories', backendModule: 'examinations' },
  'Exam Types': { permKey: 'examinations.exam_types', backendModule: 'examinations' },
  'Admit Card': { permKey: 'examinations.admit_card', backendModule: 'examinations' },
  'Result Report Templates': { permKey: 'examinations.result_templates', backendModule: 'examinations' },
  'Grade System': { permKey: 'examinations.grade_system', backendModule: 'examinations' },
  'Student Ranking': { permKey: 'examinations.student_ranking', backendModule: 'examinations' },
  // Examination -> Exam Management
  'Exam List': { permKey: 'examinations', backendModule: 'examinations' },
  'Publish Result / Non-Publish Result All': {
    permKey: 'examinations.result_processing',
    backendModule: 'examinations',
  },
  // Examination -> Results & Reports
  'Subject-wise Performance': {
    permKey: 'examinations.subject_performance',
    backendModule: 'examinations',
  },
  'Batch-wise Examination Reports': {
    permKey: 'examinations.batch_reports',
    backendModule: 'examinations',
  },

  // Student
  'All Students': { permKey: 'students', backendModule: 'students' },
  'Teacher Announcements': { permKey: 'communication', backendModule: 'communication' },
  Enquiry: { permKey: 'admissions', backendModule: 'admissions' },
  Admission: { permKey: 'students.admission', backendModule: 'admissions' },
  Announcements: { permKey: 'communication', backendModule: 'communication' },

  // Fees & Payments
  'Fee Collection & Ledger': { permKey: 'fees', backendModule: 'fees' },
  'Outstanding Dues': { permKey: 'fees.dues', backendModule: 'fees' },
  'Fee Reports': { permKey: 'reports', backendModule: 'reports' },

  // Administration
  'Branch Management': { permKey: 'branches', backendModule: 'branches' },
  'Branch Transfers': { permKey: 'administration.transfers', backendModule: 'branches' },
  'Branch Finance': { permKey: 'finance', backendModule: 'finance' },
  'User Management': { permKey: 'administration.users', backendModule: 'users_roles' },
  'Role Management': { permKey: 'administration.roles', backendModule: 'users_roles' },
  'Permissions Management': { permKey: 'administration.permissions', backendModule: 'users_roles' },
  'Teacher & Staff Management': { permKey: 'administration.staff', backendModule: 'users_roles' },
  'Student Reports': { permKey: 'reports.students', backendModule: 'reports' },
  'Admission Reports': { permKey: 'reports.admissions', backendModule: 'reports' },
  'Academic Reports': { permKey: 'reports.academics', backendModule: 'reports' },
  'Attendance Analytics Reports': { permKey: 'reports.attendance', backendModule: 'reports' },
  'Fee Analytics Reports': { permKey: 'reports.fees', backendModule: 'reports' },
  'Financial Reports': { permKey: 'reports.financial', backendModule: 'reports' },
  'Examination Reports': { permKey: 'reports.examinations', backendModule: 'reports' },
  History: { permKey: 'history', backendModule: 'history' },

  // Account Settings
  'Account Profile': { permKey: 'account.profile' },
  'Upgrade Package': { permKey: 'account.upgrade', backendModule: 'settings' },

  // Settings
  'System Settings': { permKey: 'settings', backendModule: 'settings' },
  'Payment Gateway': { permKey: 'settings.payment_gateway', backendModule: 'settings' },
  'SMTP Configuration': { permKey: 'settings.smtp', backendModule: 'settings' },
  'Email Templates': { permKey: 'settings.email_templates', backendModule: 'settings' },

  // HR Management
  Holidays: { permKey: 'hr.holidays', backendModule: 'attendance' },
  'Student Attendance': { permKey: 'hr.student_attendance', backendModule: 'attendance' },
  'Employee Attendance': { permKey: 'attendance', backendModule: 'attendance' },
  'My Attendance': { permKey: 'hr.my_attendance', backendModule: 'attendance' },
  'Leave Management': { permKey: 'hr.leave_management', backendModule: 'attendance' },
  'Attendance Reports': { permKey: 'hr.attendance_reports', backendModule: 'attendance' },
  Department: { permKey: 'hr.department', backendModule: 'users_roles' },
  Estimates: { permKey: 'hr.sales_estimates', backendModule: 'finance' },
  Payments: { permKey: 'hr.sales_payments', backendModule: 'finance' },
  Expenses: { permKey: 'hr.sales_expenses', backendModule: 'finance' },
  'Employee Salary': { permKey: 'hr.payroll_salary', backendModule: 'finance' },
  Payslip: { permKey: 'hr.payroll_payslip', backendModule: 'finance' },
  'Create Payslip': { permKey: 'hr.payroll_create_payslip', backendModule: 'finance' },
};

const toSlugKey = (key: string) =>
  `menu.${key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')}`;

export const getMenuPermissionMapping = (itemKey: string): MenuPermMapping =>
  MENU_PERMISSION_MAP[itemKey] || { permKey: toSlugKey(itemKey) };

export const buildMenuPermissionTree = (items: MenuItemType[]): PermissionTreeNode[] => {
  const nodes: PermissionTreeNode[] = [];
  for (const item of items) {
    if (item.hidden || item.isTitle) continue;
    if (item.children && item.children.length > 0) {
      const children = buildMenuPermissionTree(item.children);
      if (children.length > 0) {
        nodes.push({
          id: item.key,
          label: item.label,
          children,
        });
      }
      continue;
    }

    const mapping = getMenuPermissionMapping(item.key);
    nodes.push({
      id: item.key,
      label: item.label,
      permKey: mapping.permKey,
      backendModule: mapping.backendModule,
    });
  }
  return nodes;
};

export const collectLeafNodes = (nodes: PermissionTreeNode[]): PermissionTreeNode[] => {
  const leaves: PermissionTreeNode[] = [];
  for (const node of nodes) {
    if (node.children && node.children.length > 0) {
      leaves.push(...collectLeafNodes(node.children));
    } else if (node.permKey) {
      leaves.push(node);
    }
  }
  return leaves;
};

const EMPTY_PERM: ModulePermissionEntry = {
  can_view: false,
  can_add: false,
  can_edit: false,
  can_delete: false,
};

/**
 * Ensures any legacy role that only has base backend module keys (e.g. `courses`,
 * `examinations`, `settings`) populates its submenu keys when editing, while
 * preserving explicit submenu keys if already saved.
 */
export const hydrateMenuPermissions = (
  savedMatrix: TenantPermissionMatrix,
  tree: PermissionTreeNode[],
): TenantPermissionMatrix => {
  const next: TenantPermissionMatrix = { ...savedMatrix };
  for (const leaf of collectLeafNodes(tree)) {
    if (!leaf.permKey) continue;
    if (next[leaf.permKey]) continue;
    if (leaf.permKey === 'timetable' && savedMatrix['menu.timetable_management']) {
      next[leaf.permKey] = {
        ...EMPTY_PERM,
        can_view: Boolean(savedMatrix['menu.timetable_management'].can_view),
      };
      continue;
    }
    if (leaf.backendModule && savedMatrix[leaf.backendModule]) {
      next[leaf.permKey] = { ...savedMatrix[leaf.backendModule] };
    } else {
      next[leaf.permKey] = { ...EMPTY_PERM };
    }
  }
  return next;
};

/**
 * Aggregates granular submenu permissions into their underlying backend module
 * keys so server-side `requirePermission(module, action)` checks stay in sync.
 */
export const TEACHER_PORTAL_DUPLICATE_KEYS = new Set<string>([
  'Ecommerce', // Dashboard (/index)
  'All Students', // Students (/students/all)
  'Student Attendance', // Attendance (/hr/attendance/student)
  'Exam List', // Exams (/students/exams)
  'Assignment Management', // Assignments (/academics/assignments)
  'Announcements', // Announcements (/students/announcements)
  'Account Profile', // My Profile (/settings/profile)
]);

export const stripTeacherPortalDuplicates = (items: MenuItemType[]): MenuItemType[] => {
  const result: MenuItemType[] = [];
  for (const item of items) {
    if (TEACHER_PORTAL_DUPLICATE_KEYS.has(item.key)) {
      continue;
    }
    if (item.children && item.children.length > 0) {
      const nextChildren = stripTeacherPortalDuplicates(item.children);
      if (nextChildren.length > 0) {
        result.push({ ...item, children: nextChildren });
      }
      continue;
    }
    result.push(item);
  }
  return result;
};

export const aggregatePermissionsForSave = (
  matrix: TenantPermissionMatrix,
  tree: PermissionTreeNode[],
): TenantPermissionMatrix => {
  const result: TenantPermissionMatrix = {};
  const backendAggregates: Record<string, ModulePermissionEntry> = {};

  for (const leaf of collectLeafNodes(tree)) {
    if (!leaf.permKey) continue;
    const entry = matrix[leaf.permKey] || EMPTY_PERM;
    result[leaf.permKey] = { ...entry };

    if (leaf.backendModule) {
      const prev = backendAggregates[leaf.backendModule] || { ...EMPTY_PERM };
      backendAggregates[leaf.backendModule] = {
        can_view: prev.can_view || entry.can_view,
        can_add: prev.can_add || entry.can_add,
        can_edit: prev.can_edit || entry.can_edit,
        can_delete: prev.can_delete || entry.can_delete,
      };
    }
  }

  for (const [modKey, agg] of Object.entries(backendAggregates)) {
    // Only overwrite if not already a standalone leaf key, or OR with standalone
    const existing = result[modKey];
    result[modKey] = existing
      ? {
          can_view: existing.can_view || agg.can_view,
          can_add: existing.can_add || agg.can_add,
          can_edit: existing.can_edit || agg.can_edit,
          can_delete: existing.can_delete || agg.can_delete,
        }
      : agg;
  }

  return result;
};
