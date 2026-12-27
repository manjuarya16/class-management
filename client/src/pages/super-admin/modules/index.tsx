import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import axios from 'axios';
import { ArrowLeft, CalendarDays, CircleAlert, CreditCard, History, LoaderCircle, Pencil, Plus, RefreshCw, Search, Trash2, UserPlus, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import SuperAdminLayout from '@/layouts/SuperAdminLayout';
import DomainsDirectory from './DomainsDirectory';
import EmailTemplatesDirectory from './EmailTemplatesDirectory';
import PaymentsLedger from './PaymentsLedger';
import PricingTiersCards from './PricingTiersCards';
import SuperAdminTablePagination from './SuperAdminTablePagination';
import type { SuperAdminUser } from '@/interfaces/superAdminUser';
import {
  activateDemoRequestSchema,
  getSuperAdminModuleSchema,
  type ActivateDemoRequest,
} from '@/schemas/superAdminSchemas';
import superAdminApi from '@/services/superAdminApi';
import { hasSuperAdminPermission } from '@/utils/superAdminPermissions';
import { showSuccess } from '@/utils/swal';

type ModuleKey =
  | 'domains'
  | 'subscriptions'
  | 'payments'
  | 'users'
  | 'roles'
  | 'access-management'
  | 'demos'
  | 'pricing'
  | 'email-templates'
  | 'smtp'
  | 'notifications';

type FieldType = 'text' | 'email' | 'password' | 'number' | 'date' | 'tel' | 'select' | 'textarea' | 'checkbox' | 'features' | 'permissions';

interface FieldDefinition {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  helper?: string;
  optionKey?: string;
  options?: { value: string; label: string }[];
}

interface ColumnDefinition {
  key: string;
  label: string;
}

interface ModuleConfig {
  title: string;
  description: string;
  fields: FieldDefinition[];
  columns: ColumnDefinition[];
  readOnly?: boolean;
  createDisabled?: boolean;
  deleteDisabled?: boolean;
}

interface ModuleRecord {
  id: string;
  data: Record<string, unknown>;
}

interface DemoFollowUpLog {
  id: string;
  note: string;
  created_by_name: string | null;
  created_by_email: string | null;
  created_at: string;
}

interface DemoScheduleLog {
  id: string;
  previous_scheduled_at: string | null;
  scheduled_at: string;
  changed_by_name: string | null;
  changed_by_email: string | null;
  created_at: string;
}

interface ModuleOption {
  id: string;
  label: string;
  institution_id?: string;
  amount?: string;
  currency?: string;
  name?: string;
  billing_interval?: string;
  trial_days?: number;
  is_active?: boolean;
}

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: Array<{ path: string; message: string }> | Record<string, string[]>;
}

const statuses = (values: string[]) => values.map((value) => ({ value, label: value.replaceAll('_', ' ') }));
const partialPersonNamePattern = /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]*)*$/u;
const partialRoleNamePattern = /^[\p{L}\p{M} ]*$/u;
const partialPhonePattern = /^\+?[0-9]{0,15}$/;

const isDemoFollowUpLog = (value: unknown): value is DemoFollowUpLog => {
  if (typeof value !== 'object' || value === null) return false;
  const log = value as Record<string, unknown>;
  return (
    typeof log.id === 'string' &&
    typeof log.note === 'string' &&
    typeof log.created_at === 'string' &&
    (log.created_by_name === null || typeof log.created_by_name === 'string') &&
    (log.created_by_email === null || typeof log.created_by_email === 'string')
  );
};

const isDemoScheduleLog = (value: unknown): value is DemoScheduleLog => {
  if (typeof value !== 'object' || value === null) return false;
  const log = value as Record<string, unknown>;
  return (
    typeof log.id === 'string' &&
    typeof log.scheduled_at === 'string' &&
    typeof log.created_at === 'string' &&
    (log.previous_scheduled_at === null || typeof log.previous_scheduled_at === 'string') &&
    (log.changed_by_name === null || typeof log.changed_by_name === 'string') &&
    (log.changed_by_email === null || typeof log.changed_by_email === 'string')
  );
};

const getDemoFollowUpLogs = (value: unknown): DemoFollowUpLog[] =>
  Array.isArray(value) ? value.filter(isDemoFollowUpLog) : [];

const getDemoScheduleLogs = (value: unknown): DemoScheduleLog[] =>
  Array.isArray(value) ? value.filter(isDemoScheduleLog) : [];

const formatFollowUpDate = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const formatDemoScheduleHistoryNote = (note: string): string | null => {
  const scheduled = /^Demo scheduled for (.+)\.$/.exec(note);
  if (scheduled) {
    const date = new Date(scheduled[1]!);
    return Number.isNaN(date.getTime())
      ? null
      : `Demo scheduled for ${formatFollowUpDate(scheduled[1]!)}.`;
  }

  const rescheduled = /^Demo rescheduled from (.+?) to (.+)\.$/.exec(note);
  if (!rescheduled) return null;

  const previousDate = new Date(rescheduled[1]!);
  const nextDate = new Date(rescheduled[2]!);
  if (Number.isNaN(previousDate.getTime()) || Number.isNaN(nextDate.getTime())) return null;
  return `Demo rescheduled from ${formatFollowUpDate(rescheduled[1]!)} to ${formatFollowUpDate(rescheduled[2]!)}.`;
};

const getDefaultDemoPlan = (plans: ModuleOption[]): ModuleOption | undefined =>
  plans.find((plan) => plan.is_active !== false && Number(plan.trial_days) > 0) ||
  plans.find((plan) => plan.is_active !== false) ||
  plans.find((plan) => Number(plan.trial_days) > 0) ||
  plans[0];

const addDaysToDate = (date: string, days: number): string => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

const moduleConfigs: Record<ModuleKey, ModuleConfig> = {
  domains: {
    title: 'Domains & Subdomains',
    description: 'Review tenant slugs and the subdomains generated from them. Custom-domain routing is not configured in this application.',
    readOnly: true,
    fields: [],
    columns: [
      { key: 'institution_name', label: 'Institution' },
      { key: 'slug', label: 'Tenant slug' },
      { key: 'institution_type', label: 'Type' },
      { key: 'status', label: 'Status' },
      { key: 'created_at', label: 'Created' },
    ],
  },
  subscriptions: {
    title: 'Subscriptions',
    description: 'Assign an institution to a plan and track its subscription and trial dates.',
    fields: [
      { key: 'institution_id', label: 'Institution', type: 'select', required: true, optionKey: 'institutions' },
      { key: 'pricing_tier_id', label: 'Plan', type: 'select', required: true, optionKey: 'pricing', helper: 'Plans show their currency, price, and billing frequency.' },
      { key: 'status', label: 'Subscription status', type: 'select', required: true, options: [
        { value: 'trial', label: 'Trial' },
        { value: 'active', label: 'Active' },
        { value: 'past_due', label: 'Past due' },
        { value: 'cancelled', label: 'Cancelled' },
        { value: 'expired', label: 'Expired' },
      ] },
      { key: 'starts_at', label: 'Starts on', type: 'date', required: true },
      { key: 'ends_at', label: 'Ends on', type: 'date', helper: 'Leave blank if the subscription has no fixed end date.' },
      { key: 'trial_ends_at', label: 'Trial ends on', type: 'date', helper: 'Set this date for trial subscriptions.' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
    columns: [
      { key: 'institution_name', label: 'Institution' },
      { key: 'plan_name', label: 'Plan' },
      { key: 'status', label: 'Status' },
      { key: 'starts_at', label: 'Starts' },
      { key: 'ends_at', label: 'Ends' },
    ],
  },
  payments: {
    title: 'Payments & Invoices',
    description: 'Manage platform invoices, collect Razorpay payments, and review offline package payment proofs.',
    fields: [
      { key: 'institution_id', label: 'Institution', type: 'select', required: true, optionKey: 'institutions' },
      { key: 'subscription_id', label: 'Subscription', type: 'select', optionKey: 'subscriptions', helper: 'Optional; leave unselected if this invoice is not linked to a subscription.' },
      { key: 'invoice_number', label: 'Invoice number', type: 'text', required: true },
      { key: 'amount', label: 'Amount', type: 'number', required: true, helper: 'Enter the full amount, not cents.' },
      { key: 'currency', label: 'Currency', type: 'select', required: true, options: ['INR', 'USD', 'EUR', 'GBP'].map((value) => ({ value, label: value })) },
      { key: 'status', label: 'Payment status', type: 'select', required: true, options: statuses(['pending', 'paid', 'failed', 'refunded', 'void']) },
      { key: 'payment_method', label: 'Payment method', type: 'select', options: [
        { value: 'Cash', label: 'Cash' },
        { value: 'Online / Razorpay', label: 'Online / Razorpay' },
        { value: 'Bank Transfer', label: 'Bank transfer (NEFT/RTGS)' },
        { value: 'UPI', label: 'UPI' },
        { value: 'Cheque', label: 'Cheque' },
      ], helper: 'Manual payment records are for bookkeeping. Use Pay online on a pending invoice to collect through the platform Razorpay account.' },
      { key: 'reference_number', label: 'Reference number', type: 'text' },
      { key: 'due_date', label: 'Due date', type: 'date' },
      { key: 'paid_at', label: 'Paid date', type: 'date' },
      { key: 'notes', label: 'Notes', type: 'textarea' },
    ],
    columns: [
      { key: 'invoice_number', label: 'Invoice' },
      { key: 'institution_name', label: 'Institution' },
      { key: 'amount', label: 'Amount' },
      { key: 'status', label: 'Status' },
      { key: 'due_date', label: 'Due date' },
      { key: 'paid_at', label: 'Paid date' },
    ],
  },
  users: {
    title: 'Platform Users',
    description: 'Create platform administrators and assign them a role with the appropriate access.',
    fields: [
      { key: 'name', label: 'Full name', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'phone', label: 'Phone', type: 'tel', helper: 'Use 7 to 15 digits, optionally starting with +.' },
      { key: 'role_id', label: 'Role', type: 'select', required: true, optionKey: 'roles' },
      { key: 'password', label: 'Password', type: 'password', helper: 'On edit, enter a new password only if you want to reset it.' },
      { key: 'is_active', label: 'Account active', type: 'checkbox' },
    ],
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'email', label: 'Email' },
      { key: 'role_name', label: 'Role' },
      { key: 'is_active', label: 'Active' },
      { key: 'last_login_at', label: 'Last login' },
    ],
  },
  roles: {
    title: 'Roles',
    description: 'Build a role hierarchy. Users can manage accounts assigned to roles below their own role.',
    fields: [
      { key: 'parent_role_id', label: 'Parent role', type: 'select', optionKey: 'parents', helper: 'Super Admin is omitted. Hierarchy and cycle rules are checked when you save.' },
      { key: 'name', label: 'Role name', type: 'text', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
    columns: [
      { key: 'name', label: 'Role' },
      { key: 'parent_role_name', label: 'Parent role' },
      { key: 'description', label: 'Description' },
      { key: 'created_at', label: 'Created' },
    ],
  },
  'access-management': {
    title: 'Access Management',
    description: 'Adjust permissions assigned to each platform role. User access updates immediately after their next sign-in.',
    fields: [{ key: 'permissions', label: 'Role permissions', type: 'permissions' }],
    columns: [
      { key: 'role_name', label: 'Role' },
      { key: 'permissions', label: 'Assigned permissions' },
    ],
    createDisabled: true,
    deleteDisabled: true,
  },
  demos: {
    title: 'Demo Requests',
    description: 'Track prospective institutions requesting a product demonstration and their follow-up status.',
    fields: [
      { key: 'contact_name', label: 'Contact name', type: 'text', required: true },
      { key: 'organization_name', label: 'Organization', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'message', label: 'Message', type: 'textarea' },
      { key: 'status', label: 'Status', type: 'select', required: true, options: statuses(['new', 'contacted', 'scheduled', 'converted', 'closed']) },
      { key: 'follow_up_at', label: 'Follow-up date', type: 'date' },
    ],
    columns: [
      { key: 'contact_name', label: 'Contact' },
      { key: 'organization_name', label: 'Organization' },
      { key: 'email', label: 'Email' },
      { key: 'status', label: 'Status' },
      { key: 'demo_scheduled_at', label: 'Demo scheduled' },
      { key: 'follow_up_at', label: 'Follow-up' },
      { key: 'follow_up_logs', label: 'Follow-up details' },
    ],
  },
  pricing: {
    title: 'Pricing Tiers',
    description: 'Set plan prices, billing frequency, and included features for manual platform billing.',
    fields: [
      { key: 'name', label: 'Plan name', type: 'text', required: true },
      { key: 'description', label: 'Plan description', type: 'textarea', helper: 'Describe who this plan is for.' },
      { key: 'amount', label: 'Price', type: 'number', required: true, helper: 'Enter the full price, not cents. Up to two decimal places.' },
      { key: 'currency', label: 'Currency', type: 'select', required: true, options: ['INR', 'USD', 'EUR', 'GBP'].map((value) => ({ value, label: value })) },
      { key: 'billing_interval', label: 'Billing frequency', type: 'select', required: true, options: [
        { value: 'monthly', label: 'Monthly' },
        { value: 'quarterly', label: 'Quarterly' },
        { value: 'yearly', label: 'Yearly' },
        { value: 'one_time', label: 'One-time payment' },
      ] },
      { key: 'trial_days', label: 'Free trial (days)', type: 'number', required: true, helper: 'Enter 0 for no free trial.' },
      { key: 'features', label: 'Included features', type: 'features', helper: 'Enter one feature per line.' },
      { key: 'code', label: 'Plan code', type: 'text', helper: 'Optional. Leave blank to generate a unique code from the plan name.' },
      { key: 'sort_order', label: 'Display order', type: 'number' },
      { key: 'is_active', label: 'Available for assignment', type: 'checkbox' },
    ],
    columns: [
      { key: 'name', label: 'Plan' },
      { key: 'code', label: 'Code' },
      { key: 'amount', label: 'Amount' },
      { key: 'billing_interval', label: 'Interval' },
      { key: 'is_active', label: 'Active' },
    ],
  },
  'email-templates': {
    title: 'Email Templates',
    description: 'Manage reusable platform email and SMS message templates.',
    fields: [
      { key: 'code', label: 'Template code', type: 'text', required: true },
      { key: 'name', label: 'Template name', type: 'text', required: true },
      { key: 'channel', label: 'Channel', type: 'select', options: statuses(['email', 'sms']) },
      { key: 'language', label: 'Language', type: 'text', required: true },
      { key: 'subject', label: 'Subject', type: 'text' },
      { key: 'body', label: 'Message body', type: 'textarea', required: true },
      { key: 'is_active', label: 'Template active', type: 'checkbox' },
    ],
    columns: [
      { key: 'name', label: 'Template' },
      { key: 'code', label: 'Code' },
      { key: 'channel', label: 'Channel' },
      { key: 'language', label: 'Language' },
      { key: 'is_active', label: 'Active' },
    ],
  },
  smtp: {
    title: 'SMTP Configuration',
    description: 'Configure the platform mail server. SMTP passwords are encrypted at rest and are never shown after saving.',
    fields: [
      { key: 'host', label: 'SMTP host', type: 'text', required: true },
      { key: 'port', label: 'Port', type: 'number', required: true },
      { key: 'username', label: 'Username', type: 'text' },
      { key: 'password', label: 'SMTP password', type: 'password', helper: 'Leave blank to keep the saved password.' },
      { key: 'from_name', label: 'Sender name', type: 'text' },
      { key: 'from_email', label: 'Sender email', type: 'email', required: true },
      { key: 'secure', label: 'Use secure TLS', type: 'checkbox' },
    ],
    columns: [
      { key: 'host', label: 'SMTP host' },
      { key: 'port', label: 'Port' },
      { key: 'from_email', label: 'Sender email' },
      { key: 'password_configured', label: 'Password configured' },
    ],
    createDisabled: true,
    deleteDisabled: true,
  },
  notifications: {
    title: 'Notifications',
    description: 'Review activity notifications for institution, payment, user, and demo actions, and manage platform announcements.',
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'message', label: 'Message', type: 'textarea', required: true },
      { key: 'type', label: 'Type', type: 'select', options: statuses(['info', 'success', 'warning', 'critical']) },
      { key: 'is_read', label: 'Mark as read', type: 'checkbox' },
    ],
    columns: [
      { key: 'title', label: 'Title' },
      { key: 'message', label: 'Message' },
      { key: 'type', label: 'Type' },
      { key: 'is_read', label: 'Read' },
      { key: 'created_at', label: 'Created' },
    ],
  },
};

const permissionGroups = [
  { title: 'Dashboard', codes: ['platform.dashboard.view'] },
  { title: 'Institutions', codes: ['platform.organizations.view', 'platform.organizations.create', 'platform.organizations.edit', 'platform.organizations.delete'] },
  { title: 'Domains', codes: ['platform.domains.view'] },
  { title: 'Subscriptions', codes: ['platform.subscriptions.view', 'platform.subscriptions.create', 'platform.subscriptions.edit', 'platform.subscriptions.delete'] },
  { title: 'Payments', codes: ['platform.payments.view', 'platform.payments.create', 'platform.payments.edit', 'platform.payments.delete'] },
  { title: 'Users', codes: ['platform.users.view', 'platform.users.create', 'platform.users.edit', 'platform.users.delete'] },
  { title: 'Roles', codes: ['platform.roles.view', 'platform.roles.create', 'platform.roles.edit', 'platform.roles.delete'] },
  { title: 'Access Management', codes: ['platform.access_management.view', 'platform.access_management.edit'] },
  { title: 'Demo Requests', codes: ['platform.demos.view', 'platform.demos.create', 'platform.demos.edit', 'platform.demos.delete'] },
  { title: 'Pricing Tiers', codes: ['platform.pricing.view', 'platform.pricing.create', 'platform.pricing.edit', 'platform.pricing.delete'] },
  { title: 'Email Templates', codes: ['platform.email_templates.view', 'platform.email_templates.create', 'platform.email_templates.edit', 'platform.email_templates.delete'] },
  { title: 'SMTP', codes: ['platform.smtp.view', 'platform.smtp.edit'] },
  { title: 'Notifications', codes: ['platform.notifications.view', 'platform.notifications.create', 'platform.notifications.edit', 'platform.notifications.delete'] },
  { title: 'Profile', codes: ['platform.profile.view', 'platform.profile.edit'] },
];

const adminFromStorage = (): SuperAdminUser | null => {
  try {
    const user = sessionStorage.getItem('super_admin_user');
    return user ? (JSON.parse(user) as SuperAdminUser) : null;
  } catch {
    return null;
  }
};

const getErrorMessage = (error: unknown): string =>
  axios.isAxiosError<ApiResponse<unknown>>(error)
    ? error.response?.data?.message || 'The request could not be completed.'
    : error instanceof Error
      ? error.message
      : 'The request could not be completed.';

const getFollowUpActor = (log: { created_by_name: string | null; created_by_email: string | null }): string =>
  log.created_by_name || log.created_by_email || 'Super Admin';

const DemoFollowUpHistoryCell = ({
  record,
  onOpen,
}: {
  record: ModuleRecord;
  onOpen: () => void;
}) => {
  const organizationName = String(record.data.organization_name || 'organization');

  return (
    <button
      aria-label={`View demo activity history for ${organizationName}`}
      className="inline-flex shrink-0 rounded-lg border border-slate-200 p-2 text-primary hover:bg-primary/10"
      onClick={onOpen}
      title="View demo history"
      type="button"
    >
      <History aria-hidden="true" className="size-4" />
    </button>
  );
};

const DemoFollowUpModal = ({
  record,
  canAdd,
  onAdd,
  onClose,
}: {
  record: ModuleRecord;
  canAdd: boolean;
  onAdd: (note: string) => Promise<DemoFollowUpLog>;
  onClose: () => void;
}) => {
  const logs = getDemoFollowUpLogs(record.data.follow_up_logs);
  const scheduleLogs = getDemoScheduleLogs(record.data.demo_schedule_history);
  const activities = [
    ...logs.map((log) => {
      const scheduleNote = formatDemoScheduleHistoryNote(log.note);
      return {
        ...log,
        note: scheduleNote || log.note,
        activity_type: scheduleNote ? 'schedule' as const : 'follow-up' as const,
      };
    }),
    ...scheduleLogs.map((log) => ({
      id: `schedule-${log.id}`,
      note: log.previous_scheduled_at
        ? `Demo rescheduled from ${formatFollowUpDate(log.previous_scheduled_at)} to ${formatFollowUpDate(log.scheduled_at)}.`
        : `Demo scheduled for ${formatFollowUpDate(log.scheduled_at)}.`,
      created_by_name: log.changed_by_name,
      created_by_email: log.changed_by_email,
      created_at: log.created_at,
      activity_type: 'schedule' as const,
    })),
  ].sort((first, second) => new Date(second.created_at).getTime() - new Date(first.created_at).getTime());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedNote = note.trim();
    if (!trimmedNote) {
      setError('Enter follow-up details.');
      return;
    }

    setError('');
    setSaving(true);
    let saved = false;
    try {
      await onAdd(trimmedNote);
      saved = true;
    } catch (saveError: unknown) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
    if (saved) onClose();
  };

  const organizationName = String(record.data.organization_name || 'organization');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" role="presentation">
      <section
        aria-labelledby="demo-activity-history-title"
        aria-modal="true"
        className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl"
        role="dialog"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-950" id="demo-activity-history-title">
              Demo activity history
            </h2>
            <p className="mt-1 text-sm text-slate-500">{organizationName}</p>
          </div>
          <button
            aria-label="Close demo activity history"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        <div className="max-h-80 space-y-3 overflow-y-auto p-5">
          {activities.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">
              No demo activity recorded yet.
            </p>
          ) : activities.map((log) => (
            <article className="rounded-xl border border-slate-200 p-4" key={log.id}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <time dateTime={log.created_at}>{formatFollowUpDate(log.created_at)}</time>
                <span className="font-semibold">
                  {log.activity_type === 'schedule' ? 'Schedule change' : 'Follow-up'} by {getFollowUpActor(log)}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-800">{log.note}</p>
            </article>
          ))}
        </div>

        {canAdd && (
          <form className="space-y-3 border-t border-slate-100 p-5" noValidate onSubmit={(event) => void submit(event)}>
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <label className="block text-sm font-medium text-slate-700" htmlFor="demo-follow-up-note">
              Add follow-up details
              <textarea
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
                id="demo-follow-up-note"
                maxLength={2000}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                value={note}
              />
            </label>
            <div className="flex justify-end">
              <button
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={saving || !note.trim()}
                type="submit"
              >
                {saving && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
                {saving ? 'Saving…' : 'Add to history'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
};

const toDateTimeLocalInput = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const DemoRescheduleModal = ({
  record,
  onReschedule,
  onClose,
}: {
  record: ModuleRecord;
  onReschedule: (scheduledAt: string) => Promise<void>;
  onClose: () => void;
}) => {
  const [scheduledAt, setScheduledAt] = useState(() => toDateTimeLocalInput(record.data.demo_scheduled_at));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const organizationName = String(record.data.organization_name || 'organization');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const scheduledDate = new Date(scheduledAt);
    if (!scheduledAt || Number.isNaN(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now()) {
      setError('Choose a future date and time for the demo.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onReschedule(scheduledDate.toISOString());
      onClose();
    } catch (saveError: unknown) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" role="presentation">
      <section
        aria-labelledby="demo-reschedule-title"
        aria-modal="true"
        className="my-auto w-full max-w-lg rounded-2xl bg-white shadow-2xl"
        role="dialog"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-950" id="demo-reschedule-title">
              {record.data.demo_scheduled_at ? 'Reschedule demo' : 'Schedule demo'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{organizationName}</p>
          </div>
          <button
            aria-label="Close demo scheduling"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <form className="space-y-4 p-5" noValidate onSubmit={(event) => void submit(event)}>
          <label className="block text-sm font-medium text-slate-700" htmlFor="demo-scheduled-at">
            Demo date and time
            <input
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10"
              id="demo-scheduled-at"
              min={toDateTimeLocalInput(new Date(Date.now() + 60_000).toISOString())}
              onChange={(event) => setScheduledAt(event.target.value)}
              required
              type="datetime-local"
              value={scheduledAt}
            />
          </label>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <p className="text-xs text-slate-500">The demo will be marked Scheduled, and this change will appear in follow-up history.</p>
          <div className="flex justify-end gap-2">
            <button
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={saving || !scheduledAt}
              type="submit"
            >
              {saving && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              {saving ? 'Saving…' : 'Save schedule'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
};

const DemoActivationModal = ({
  record,
  pricingOptions,
  pricingOptionsLoaded,
  onClose,
  onActivate,
}: {
  record: ModuleRecord;
  pricingOptions: ModuleOption[];
  pricingOptionsLoaded: boolean;
  onClose: () => void;
  onActivate: (payload: ActivateDemoRequest) => Promise<{
    admin_email: string;
    temporary_password: string;
  }>;
}) => {
  const availablePlans = useMemo(
    () => pricingOptions.filter((option) => option.is_active !== false),
    [pricingOptions]
  );
  const defaultPlan = getDefaultDemoPlan(availablePlans);
  const [form, setForm] = useState({
    activation_type: defaultPlan ? 'trial' : 'active',
    pricing_tier_id: defaultPlan?.id || '',
    trial_days: defaultPlan && Number(defaultPlan.trial_days) > 0
      ? String(defaultPlan.trial_days)
      : '',
  });
  const [activationResult, setActivationResult] = useState<{
    admin_email: string;
    temporary_password: string;
  } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const selectedPlan = availablePlans.find((option) => option.id === form.pricing_tier_id);

  useEffect(() => {
    if (!pricingOptionsLoaded || availablePlans.length === 0 || form.pricing_tier_id) return;
    const defaultTrialPlan = getDefaultDemoPlan(availablePlans);
    if (!defaultTrialPlan) return;
    setForm((current) => current.pricing_tier_id
      ? current
      : {
          ...current,
          activation_type: 'trial',
          pricing_tier_id: defaultTrialPlan.id,
          trial_days: Number(defaultTrialPlan.trial_days) > 0
            ? String(defaultTrialPlan.trial_days)
            : '',
        });
  }, [availablePlans, form.pricing_tier_id, pricingOptionsLoaded]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    const validation = activateDemoRequestSchema.safeParse(form);
    if (!validation.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !nextErrors[field]) nextErrors[field] = issue.message;
      }
      setFieldErrors(nextErrors);
      setError('Please correct the highlighted fields.');
      return;
    }
    if (!selectedPlan) {
      setFieldErrors({ pricing_tier_id: 'Choose a pricing plan.' });
      setError('Choose a pricing plan to continue.');
      return;
    }

    setSaving(true);
    try {
      setActivationResult(await onActivate(validation.data));
    } catch (activationError: unknown) {
      setError(getErrorMessage(activationError));
    } finally {
      setSaving(false);
    }
  };

  const updateField = (field: 'pricing_tier_id' | 'trial_days', value: string) => {
    const plan = field === 'pricing_tier_id'
      ? availablePlans.find((option) => option.id === value)
      : undefined;
    setForm((current) => ({
      ...current,
      [field]: value,
      ...(field === 'pricing_tier_id' && current.activation_type === 'trial' && plan
        ? {
            trial_days: Number(plan.trial_days) > 0
              ? String(plan.trial_days)
              : '',
          }
        : {}),
    }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const textInputClass = (field: string) =>
    `mt-1 w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:ring-4 ${
      fieldErrors[field]
        ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10'
        : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/10'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/50 p-4" role="presentation">
      <section
        aria-labelledby="demo-activation-title"
        aria-modal="true"
        className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl"
        role="dialog"
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-950" id="demo-activation-title">
              Activate {String(record.data.organization_name || 'organization')}
            </h2>
            <p className="mt-1 text-sm text-slate-500">Create its admin account using the demo contact and assign a plan.</p>
          </div>
          <button
            aria-label="Close"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>

        {activationResult ? (
          <div className="space-y-4 p-5">
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
              Activation completed. Save this temporary password now; it will not be shown again.
            </p>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-medium text-slate-700">Administrator email</p>
              <p className="mt-1 break-all text-sm text-slate-900">{activationResult.admin_email}</p>
              <p className="mt-4 text-sm font-medium text-slate-700">Temporary password</p>
              <code className="mt-1 block select-all break-all rounded-lg bg-slate-50 p-3 font-mono text-sm text-slate-900">
                {activationResult.temporary_password}
              </code>
            </div>
            <p className="text-xs text-slate-500">Share these credentials securely with the administrator.</p>
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600"
                onClick={onClose}
                type="button"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
        <form className="space-y-4 p-5" noValidate onSubmit={(event) => void submit(event)}>
          {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700" htmlFor="demo-activation-type">
              Activation
              <select
                className={textInputClass('activation_type')}
                disabled={!pricingOptionsLoaded || availablePlans.length === 0}
                id="demo-activation-type"
                onChange={(event) => {
                  const activationType = event.target.value;
                  const plan = availablePlans.find((option) => option.id === form.pricing_tier_id)
                    || getDefaultDemoPlan(availablePlans);
                  setForm((current) => ({
                    ...current,
                    activation_type: activationType,
                    pricing_tier_id: plan?.id || '',
                    trial_days:
                      activationType !== 'trial'
                        ? current.trial_days
                        : plan && Number(plan.trial_days) > 0
                          ? String(plan.trial_days)
                          : '',
                  }));
                }}
                value={form.activation_type}
              >
                <option value="trial">Activate trial</option>
                <option value="active">Activate subscription</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700" htmlFor="demo-activation-plan">
              Plan
              <SearchableSelect
                className={textInputClass('pricing_tier_id')}
                id="demo-activation-plan"
                onChange={(event) => updateField('pricing_tier_id', event.target.value)}
                value={form.pricing_tier_id}
              >
                <option value="">Select a plan</option>
                {availablePlans.map((plan) => (
                  <option key={plan.id} value={plan.id}>
                    {plan.label}
                  </option>
                ))}
              </SearchableSelect>
              {!pricingOptionsLoaded && (
                <span className="mt-1 block text-xs text-slate-500">Loading pricing tiers…</span>
              )}
              {pricingOptionsLoaded && availablePlans.length === 0 && (
                <span className="mt-1 block text-xs text-amber-700">
                  No active pricing plans are available. Activate one in <Link className="font-semibold underline" to="/super-admin/pricing">Pricing Tiers</Link>.
                </span>
              )}
              {fieldErrors.pricing_tier_id && <span className="mt-1 block text-xs text-red-600">{fieldErrors.pricing_tier_id}</span>}
              {form.activation_type === 'trial' && selectedPlan && Number(selectedPlan.trial_days) > 0 && (
                <span className="mt-1 block text-xs text-slate-500">Plan default: {selectedPlan.trial_days} days.</span>
              )}
            </label>
          </div>

          {selectedPlan && (
            <section aria-label="Selected plan details" className="rounded-xl border border-primary/20 bg-primary/10 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">Selected plan</p>
              <p className="mt-1 font-semibold text-slate-900">{selectedPlan.name || selectedPlan.label}</p>
              {selectedPlan.amount && selectedPlan.currency && selectedPlan.billing_interval && (
                <p className="mt-1 text-sm text-slate-700">
                  {selectedPlan.currency} {Number(selectedPlan.amount).toLocaleString()} / {selectedPlan.billing_interval.replaceAll('_', ' ')}
                </p>
              )}
              {Number(selectedPlan.trial_days) > 0 && (
                <p className="mt-1 text-xs text-slate-600">
                  Plan trial allowance: {selectedPlan.trial_days} days{form.activation_type === 'trial' ? ' (editable above)' : ''}.
                </p>
              )}
            </section>
          )}

          {form.activation_type === 'trial' && (
            <label className="block text-sm font-medium text-slate-700" htmlFor="demo-trial-duration">
              Trial duration (days)
              <input
                className={textInputClass('trial_days')}
                id="demo-trial-duration"
                max={365}
                min={1}
                onChange={(event) => updateField('trial_days', event.target.value)}
                required
                type="number"
                value={form.trial_days}
              />
              {fieldErrors.trial_days
                ? <span className="mt-1 block text-xs text-red-600">{fieldErrors.trial_days}</span>
                : <span className="mt-1 block text-xs text-slate-500">
                    {selectedPlan && Number(selectedPlan.trial_days) > 0
                      ? 'Pre-filled from the selected plan; adjust it from 1 to 365 days.'
                      : 'Enter a custom duration from 1 to 365 days.'}
                  </span>}
            </label>
          )}

          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Activation does not collect payment or send an invitation. A temporary password will be shown once after activation.
          </p>
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              Cancel
            </button>
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={saving || !pricingOptionsLoaded || pricingOptions.length === 0}
              type="submit"
            >
              {saving && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
              {saving ? 'Activating…' : form.activation_type === 'trial' ? 'Activate trial' : 'Activate subscription'}
            </button>
          </div>
        </form>
        )}
      </section>
    </div>
  );
};

const displayValue = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ') || '—';
  if (typeof value === 'object') return JSON.stringify(value);
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? text : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
  }
  return text;
};

const getModuleRecordDate = (record: ModuleRecord): string => {
  const date = [
    record.data.updated_at,
    record.data.created_at,
    record.data.last_login_at,
    record.data.starts_at,
    record.data.due_date,
    record.data.paid_at,
    record.data.ends_at,
    record.data.trial_ends_at,
  ].find((value): value is string => typeof value === 'string' && value.length >= 10);
  return date?.slice(0, 10) || '';
};

const getModuleRecordSearchText = (record: ModuleRecord): string =>
  Object.values(record.data)
    .map((value) => {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
      return Array.isArray(value) ? value.join(' ') : '';
    })
    .join(' ')
    .toLowerCase();

const getTableBadgeClass = (value: string): string => {
  const status = value.trim().toLowerCase().replaceAll('_', ' ');
  if (['active', 'converted', 'paid', 'success', 'enabled', 'read', 'published'].includes(status)) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  if (['trial', 'pending', 'new', 'scheduled', 'contacted', 'warning'].includes(status)) {
    return 'border-amber-200 bg-amber-50 text-amber-700';
  }
  if (['expired', 'inactive', 'failed', 'cancelled', 'closed', 'critical', 'past due'].includes(status)) {
    return 'border-rose-200 bg-rose-50 text-rose-700';
  }
  return 'border-default-200 bg-default-50 text-default-600';
};

const getTableCellBadge = (
  key: string,
  value: unknown
): { label: string; className: string } | null => {
  if (key === 'is_active') {
    const label = value ? 'Active' : 'Inactive';
    return { label, className: getTableBadgeClass(label) };
  }
  if (key === 'is_read') {
    const label = value ? 'Read' : 'Unread';
    return { label, className: getTableBadgeClass(label) };
  }
  if (['status', 'channel', 'type'].includes(key) && value !== null && value !== undefined) {
    const label = String(value).replaceAll('_', ' ');
    return { label, className: getTableBadgeClass(label) };
  }
  return null;
};

const getPermissionLabel = (permission: string): string => {
  const parts = permission.split('.');
  const resource = parts[1] || '';
  const resourceLabels: Record<string, string> = {
    access_management: 'Access Management',
    dashboard: 'Dashboard',
    domains: 'Domains',
    email_templates: 'Email Templates',
    organizations: 'Institutions',
    payments: 'Payments',
    pricing: 'Pricing Tiers',
    profile: 'Profile',
    roles: 'Roles',
    smtp: 'SMTP',
    subscriptions: 'Subscriptions',
    users: 'Users',
    demos: 'Demo Requests',
    notifications: 'Notifications',
  };
  const action = parts[2] || '';
  return `${resourceLabels[resource] || resource} — ${action.charAt(0).toUpperCase()}${action.slice(1)}`;
};

const accessActions = [
  { key: 'view', label: 'View', color: 'text-sky-700' },
  { key: 'create', label: 'Add', color: 'text-emerald-700' },
  { key: 'edit', label: 'Update', color: 'text-amber-700' },
  { key: 'delete', label: 'Delete', color: 'text-rose-700' },
] as const;

const AccessManagementEditor = ({
  records,
  loading,
  errorMessage,
  canEdit,
  onRefresh,
}: {
  records: ModuleRecord[];
  loading: boolean;
  errorMessage: string;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
}) => {
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [permissions, setPermissions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRole = records.find((record) => record.id === selectedRoleId);

  useEffect(() => {
    if (records.length === 0) {
      setSelectedRoleId('');
      return;
    }
    if (!records.some((record) => record.id === selectedRoleId)) {
      setSelectedRoleId(records[0].id);
    }
  }, [records, selectedRoleId]);

  useEffect(() => {
    const assigned = selectedRole?.data.permissions;
    setPermissions(
      Array.isArray(assigned)
        ? assigned.filter((permission): permission is string => typeof permission === 'string')
        : []
    );
  }, [selectedRole]);

  const togglePermission = (permission: string) => {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission]
    );
  };

  const toggleGroup = (group: (typeof permissionGroups)[number], checked: boolean) => {
    setPermissions((current) => {
      const remaining = current.filter((permission) => !group.codes.includes(permission));
      return checked ? [...remaining, ...group.codes] : remaining;
    });
  };

  const groupsWithAccess = permissionGroups.filter((group) =>
    group.codes.some((permission) => permissions.includes(permission))
  ).length;
  const groupsWithFullAccess = permissionGroups.filter((group) =>
    group.codes.every((permission) => permissions.includes(permission))
  ).length;

  const saveAccess = async () => {
    if (!selectedRole || !canEdit) return;
    setSaving(true);
    setSaveError('');
    setNotice('');
    try {
      const response = await superAdminApi.put<ApiResponse<{ id: string }>>(
        `/admin/modules/access-management/${selectedRole.id}`,
        { permissions }
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'Access settings could not be saved.');
      }
      const successMessage = response.data.message || 'Access settings saved.';
      setNotice(successMessage);
      showSuccess(successMessage);
      await onRefresh();
    } catch (saveError: unknown) {
      setSaveError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title="Access Management | Super Admin" />
      <SuperAdminLayout activeSection="access-management">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Platform administration</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Access Management</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-500">Configure module-level permissions for each platform role.</p>
          </div>
          <button
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            disabled={loading}
            onClick={() => void onRefresh()}
            type="button"
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <section className="mb-5 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Total modules', value: permissionGroups.length },
            { label: 'With access', value: groupsWithAccess },
            { label: 'Full access', value: groupsWithFullAccess },
          ].map((stat) => (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={stat.label}>
              <p className="text-2xl font-bold text-slate-900">{stat.value}</p>
              <p className="mt-1 text-xs text-slate-500">{stat.label}</p>
            </div>
          ))}
        </section>

        {(errorMessage || saveError) && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {saveError || errorMessage}
          </div>
        )}
        {notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
            <label className="flex items-center gap-3 text-sm font-medium text-slate-700" htmlFor="access-role">
              Role
              <SearchableSelect
                className="min-w-52 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                disabled={records.length === 0 || loading}
                id="access-role"
                onChange={(event) => {
                  setSelectedRoleId(event.target.value);
                  setNotice('');
                  setSaveError('');
                }}
                value={selectedRoleId}
              >
                {records.length === 0 && <option value="">No roles available</option>}
                {records.map((record) => (
                  <option key={record.id} value={record.id}>{String(record.data.role_name || 'Role')}</option>
                ))}
              </SearchableSelect>
            </label>
            <button
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!selectedRole || !canEdit || saving}
              onClick={() => void saveAccess()}
              type="button"
            >
              {saving ? 'Saving…' : 'Save Access'}
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead className="border-b border-default-200 bg-default-100">
                <tr>
                  <th className="min-w-64 px-5 py-3.5 text-sm font-semibold text-default-700">Module</th>
                  {accessActions.map((action) => (
                    <th className={`px-4 py-3.5 text-center text-sm font-semibold ${action.color}`} key={action.key}>
                      {action.label}
                    </th>
                  ))}
                  <th className="px-5 py-3.5 text-center text-sm font-semibold text-primary">All</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-default-200">
                {loading ? (
                  <tr><td className="px-5 py-12 text-center text-sm text-slate-500" colSpan={6}>Loading access settings…</td></tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td className="px-5 py-12 text-center" colSpan={6}>
                      <p className="text-sm text-slate-600">Create a platform role before configuring its access.</p>
                      <Link className="mt-3 inline-block text-sm font-semibold text-primary hover:text-blue-600" to="/super-admin/roles">Go to Roles</Link>
                    </td>
                  </tr>
                ) : permissionGroups.map((group) => {
                  const supportedPermissions = group.codes;
                  const allEnabled = supportedPermissions.every((permission) => permissions.includes(permission));
                  return (
                    <tr className="transition hover:bg-default-50" key={group.title}>
                      <td className="px-5 py-3.5 text-sm font-medium text-slate-800">{group.title}</td>
                      {accessActions.map((action) => {
                        const permission = group.codes.find((code) => code.split('.')[2] === action.key);
                        return (
                          <td className="px-4 py-3.5 text-center" key={action.key}>
                            <input
                              aria-label={`${String(selectedRole?.data.role_name || 'Role')} ${group.title} ${action.label}`}
                              checked={permission ? permissions.includes(permission) : false}
                              className="size-4 rounded border-slate-300 text-primary focus:ring-primary disabled:cursor-not-allowed disabled:opacity-30"
                              disabled={!canEdit || !permission}
                              onChange={() => permission && togglePermission(permission)}
                              type="checkbox"
                            />
                          </td>
                        );
                      })}
                      <td className="px-5 py-3.5 text-center">
                        <input
                          aria-label={`${String(selectedRole?.data.role_name || 'Role')} ${group.title} all access`}
                          checked={allEnabled}
                          className="size-4 rounded border-slate-300 text-primary focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                          disabled={!canEdit}
                          onChange={(event) => toggleGroup(group, event.target.checked)}
                          type="checkbox"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            Add, Update, and Delete are disabled for modules that do not support those permissions.
          </p>
        </section>
      </SuperAdminLayout>
    </>
  );
};

const SuperAdminModule = ({ moduleKey }: { moduleKey: ModuleKey }) => {
  const config = moduleConfigs[moduleKey];
  const admin = useMemo(adminFromStorage, []);
  const location = useLocation();
  const navigate = useNavigate();
  const { id: recordId } = useParams<{ id: string }>();
  const pathname = location.pathname.replace(/\/+$/, '');
  const isModuleFormEnabled = moduleKey !== 'domains' && moduleKey !== 'access-management';
  const isPaymentEditPage = moduleKey === 'payments' && pathname.endsWith('/edit');
  const isModuleCreatePage = isModuleFormEnabled && pathname === `/super-admin/${moduleKey}/new`;
  const isModuleEditPage = isModuleFormEnabled && !isPaymentEditPage && pathname.endsWith('/edit');
  const isModuleFormPage = isModuleCreatePage || isModuleEditPage;
  const isPricingCreatePage = moduleKey === 'pricing' && isModuleCreatePage;
  const isPricingEditPage = moduleKey === 'pricing' && isModuleEditPage;
  const isPricingFormPage = isPricingCreatePage || isPricingEditPage;
  const isStandardListPage =
    moduleKey !== 'domains' &&
    moduleKey !== 'access-management' &&
    moduleKey !== 'payments' &&
    moduleKey !== 'pricing' &&
    moduleKey !== 'email-templates' &&
    !isModuleFormPage;
  const tablePageSize = 7;
  const [records, setRecords] = useState<ModuleRecord[]>([]);
  const [options, setOptions] = useState<Record<string, ModuleOption[]>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<ModuleRecord | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [activatingDemo, setActivatingDemo] = useState<ModuleRecord | null>(null);
  const [followingDemo, setFollowingDemo] = useState<ModuleRecord | null>(null);
  const [reschedulingDemo, setReschedulingDemo] = useState<ModuleRecord | null>(null);
  const [togglingPricingId, setTogglingPricingId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [tableDate, setTableDate] = useState('');
  const [tablePage, setTablePage] = useState(1);

  useEffect(() => {
    if (isPaymentEditPage) navigate(`/super-admin/${moduleKey}`, { replace: true });
  }, [isPaymentEditPage, moduleKey, navigate]);

  const hasPermission = (permission: string) => hasSuperAdminPermission(admin, permission);
  const resourceCode = moduleKey.replaceAll('-', '_');
  const canCreate = hasPermission(`platform.${resourceCode}.create`) && !config.createDisabled && !config.readOnly;
  const canEdit = hasPermission(
    moduleKey === 'access-management' ? 'platform.access_management.edit' : `platform.${resourceCode}.edit`
  ) && !config.readOnly;
  const canDelete = hasPermission(`platform.${resourceCode}.delete`) && !config.deleteDisabled && !config.readOnly;
  const canActivateDemo =
    moduleKey === 'demos' &&
    canEdit &&
    hasPermission('platform.organizations.create') &&
    hasPermission('platform.subscriptions.create');
  const hasTableActions = !config.readOnly && (canEdit || canDelete || canActivateDemo);
  const canSaveModuleForm = isModuleEditPage
    ? canEdit
    : moduleKey === 'smtp'
      ? hasPermission('platform.smtp.edit')
      : canCreate;
  const filteredTableRecords = useMemo(() => {
    if (!isStandardListPage) return records;
    const searchTerm = tableSearch.trim().toLowerCase();
    return records.filter((record) => {
      if (searchTerm && !getModuleRecordSearchText(record).includes(searchTerm)) return false;
      if (tableDate && getModuleRecordDate(record) !== tableDate) return false;
      return true;
    });
  }, [isStandardListPage, records, tableDate, tableSearch]);
  const tableTotalPages = Math.max(1, Math.ceil(filteredTableRecords.length / tablePageSize));
  const visibleTableRecords = filteredTableRecords.slice(
    (tablePage - 1) * tablePageSize,
    tablePage * tablePageSize
  );
  const firstTableItem = filteredTableRecords.length === 0 ? 0 : (tablePage - 1) * tablePageSize + 1;
  const lastTableItem = Math.min(tablePage * tablePageSize, filteredTableRecords.length);
  const isDuplicateUserEmail = (value: unknown) =>
    typeof value === 'string' &&
    records.some(
      (record) =>
        record.id !== editing?.id &&
        typeof record.data.email === 'string' &&
        record.data.email.trim().toLowerCase() === value.trim().toLowerCase()
    );

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await superAdminApi.get<ApiResponse<ModuleRecord[]>>(`/admin/modules/${moduleKey}`);
      if (!response.data.success || !Array.isArray(response.data.data)) {
        throw new Error(response.data.message || 'The server returned an invalid list.');
      }
      setRecords(response.data.data);
    } catch (loadError: unknown) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [moduleKey]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    setTableSearch('');
    setTableDate('');
    setTablePage(1);
  }, [moduleKey]);

  useEffect(() => {
    setTablePage((current) => Math.min(current, tableTotalPages));
  }, [tableTotalPages]);

  useEffect(() => {
    const optionKeys = [...new Set([
      ...config.fields.flatMap((field) => field.optionKey ? [field.optionKey] : []),
      ...(moduleKey === 'demos' ? ['pricing'] : []),
    ])];
    if (optionKeys.length === 0) {
      setOptions({});
      return;
    }
    let active = true;
    void Promise.all(
      optionKeys.map(async (key) => {
        const response = await superAdminApi.get<ApiResponse<ModuleOption[]>>(
          `/admin/modules/${moduleKey}/options/${key}`
        );
        if (!response.data.success || !Array.isArray(response.data.data)) {
          throw new Error(response.data.message || `Unable to load ${key} options.`);
        }
        return [key, response.data.data] as const;
      })
    )
      .then((entries) => {
        if (active) setOptions(Object.fromEntries(entries));
      })
      .catch((optionError: unknown) => {
        if (active) setError(getErrorMessage(optionError));
      });
    return () => {
      active = false;
    };
  }, [config.fields, moduleKey]);

  const initialForm = useCallback((record?: ModuleRecord): Record<string, unknown> => {
    const values: Record<string, unknown> = {};
    for (const field of config.fields) {
      const value = record?.data[field.key];
      if (field.type === 'checkbox') values[field.key] = Boolean(value);
      else if (field.type === 'features') values[field.key] = Array.isArray(value) ? value.join('\n') : '';
      else if (field.type === 'permissions') values[field.key] = Array.isArray(value) ? value : [];
      else if (field.type === 'password') values[field.key] = '';
      else if (field.type === 'date') values[field.key] = typeof value === 'string' ? value.slice(0, 10) : '';
      else values[field.key] = value === null || value === undefined ? '' : value;
    }
    if (!record) {
      if ('is_active' in values) values.is_active = true;
      if ('is_read' in values) values.is_read = false;
      if ('secure' in values) values.secure = false;
      if ('currency' in values && !values.currency) values.currency = 'INR';
      if ('payment_method' in values && !values.payment_method) values.payment_method = 'Cash';
      if ('trial_days' in values && (values.trial_days === '' || values.trial_days === undefined)) values.trial_days = 14;
      if ('status' in values && !values.status) {
        const statusField = config.fields.find((field) => field.key === 'status');
        values.status = statusField?.options?.[0]?.value || 'new';
      }
      if ('channel' in values && !values.channel) values.channel = 'email';
      if ('language' in values && !values.language) values.language = 'en';
      if ('billing_interval' in values && !values.billing_interval) values.billing_interval = 'yearly';
      if ('type' in values && !values.type) values.type = 'info';
      if ('starts_at' in values && !values.starts_at) values.starts_at = new Date().toISOString().slice(0, 10);
      if ('sort_order' in values && !values.sort_order) values.sort_order = 0;
      if ('paid_at' in values && !values.paid_at && values.status === 'paid') values.paid_at = new Date().toISOString().slice(0, 10);
    }
    return values;
  }, [config]);

  const beginCreate = useCallback(() => {
    setEditing(null);
    setForm(initialForm());
    setError('');
    setFieldErrors({});
    setNotice('');
  }, [initialForm]);

  const beginEdit = useCallback((record: ModuleRecord) => {
    setEditing(record);
    setForm(initialForm(record));
    setError('');
    setFieldErrors({});
    setNotice('');
  }, [initialForm]);

  useEffect(() => {
    if (isModuleCreatePage) beginCreate();
  }, [beginCreate, isModuleCreatePage]);

  useEffect(() => {
    if (!isModuleEditPage || loading) return;
    const record = records.find((item) => item.id === recordId);
    if (record) {
      beginEdit(record);
    } else if (!error) {
      setError(`The ${config.title.toLowerCase()} record was not found.`);
    }
  }, [beginEdit, config.title, error, isModuleEditPage, loading, recordId, records]);

  const closeForm = () => {
    setEditing(null);
    setForm({});
    setFieldErrors({});
    if (isModuleFormPage) navigate(`/super-admin/${moduleKey}`);
  };

  const preparePayload = (values: Record<string, unknown>): Record<string, unknown> => {
    const payload: Record<string, unknown> = { ...values };
    if ('features' in payload) {
      payload.features = String(payload.features || '').split('\n').map((feature) => feature.trim()).filter(Boolean);
    }
    if ('amount' in payload && payload.amount !== '') payload.amount = Number(payload.amount);
    if ('trial_days' in payload && payload.trial_days !== '') payload.trial_days = Number(payload.trial_days);
    if ('port' in payload && payload.port !== '') payload.port = Number(payload.port);
    if ('sort_order' in payload) payload.sort_order = Number(payload.sort_order || 0);
    if (moduleKey === 'roles') {
      payload.permissions =
        editing && Array.isArray(editing.data.permissions) ? editing.data.permissions : [];
    }
    if (moduleKey === 'demos' && typeof payload.follow_up_at === 'string' && payload.follow_up_at) {
      payload.follow_up_at = new Date(`${payload.follow_up_at}T00:00:00`).toISOString();
    }
    if (moduleKey === 'payments' && payload.status === 'paid' && !payload.paid_at) {
      payload.paid_at = new Date().toISOString().slice(0, 10);
    }
    return payload;
  };

  const validateField = (fieldKey: string, values: Record<string, unknown>) => {
    if (moduleKey === 'domains') return;
    const result = getSuperAdminModuleSchema(moduleKey).safeParse(preparePayload(values));
    const issue = result.success
      ? undefined
      : result.error.issues.find((item) => item.path[0] === fieldKey);
    let message = issue?.message;
    if (moduleKey === 'users' && fieldKey === 'email' && isDuplicateUserEmail(values.email)) {
      message = 'A platform user with this email already exists.';
    }

    setFieldErrors((current) => {
      if (current[fieldKey] === message) return current;
      const next = { ...current };
      if (message) next[fieldKey] = message;
      else delete next[fieldKey];
      return next;
    });
    if (!message) setError('');
  };

  const updateFormField = (fieldKey: string, value: unknown) => {
    const next = { ...form, [fieldKey]: value };
    if (moduleKey === 'payments' && fieldKey === 'institution_id') {
      next.subscription_id = '';
      next.amount = '';
      next.currency = 'INR';
    }
    if (moduleKey === 'payments' && fieldKey === 'subscription_id') {
      const subscription = options.subscriptions?.find((option) => option.id === value);
      if (subscription) {
        next.institution_id = subscription.institution_id || next.institution_id;
        next.amount = Number(subscription.amount || 0);
        next.currency = subscription.currency || next.currency || 'INR';
      }
    }
    if (moduleKey === 'subscriptions' && fieldKey === 'pricing_tier_id') {
      const plan = options.pricing?.find((option) => option.id === value);
      const trialDays = Number(plan?.trial_days || 0);
      if (next.status === 'trial' && trialDays > 0) {
        const startsAt = String(next.starts_at || new Date().toISOString().slice(0, 10));
        next.trial_ends_at = addDaysToDate(startsAt, trialDays);
      } else {
        next.trial_ends_at = '';
      }
    }
    if (moduleKey === 'subscriptions' && fieldKey === 'status') {
      if (value !== 'trial') {
        next.trial_ends_at = '';
      } else {
        const plan = options.pricing?.find((option) => option.id === next.pricing_tier_id);
        const trialDays = Number(plan?.trial_days || 0);
        if (trialDays > 0) {
          const startsAt = String(next.starts_at || new Date().toISOString().slice(0, 10));
          next.trial_ends_at = addDaysToDate(startsAt, trialDays);
        }
      }
    }
    if (moduleKey === 'payments' && fieldKey === 'status') {
      if (value === 'paid' && !next.paid_at) {
        next.paid_at = new Date().toISOString().slice(0, 10);
      } else if (value !== 'paid') {
        next.paid_at = '';
      }
    }
    if (moduleKey === 'subscriptions' && fieldKey === 'starts_at' && next.status === 'trial') {
      const plan = options.pricing?.find((option) => option.id === next.pricing_tier_id);
      const trialDays = Number(plan?.trial_days || 0);
      if (trialDays > 0 && typeof next.starts_at === 'string') {
        next.trial_ends_at = addDaysToDate(next.starts_at, trialDays);
      }
    }
    setForm(next);
    validateField(fieldKey, next);
  };

  useEffect(() => {
    if (moduleKey === 'pricing' && !isPricingFormPage) {
      setEditing(null);
      setForm({});
    }
  }, [isPricingFormPage, moduleKey]);

  const submitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldErrors({});
    setNotice('');
    const payload = preparePayload(form);

    if (moduleKey === 'domains') return;
    if (moduleKey === 'users' && isDuplicateUserEmail(payload.email)) {
      const message = 'A platform user with this email already exists.';
      setFieldErrors({ email: message });
      setError('Please correct the highlighted fields.');
      return;
    }
    const validation = getSuperAdminModuleSchema(moduleKey).safeParse(payload);
    if (!validation.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of validation.error.issues) {
        const field = issue.path[0];
        if (typeof field === 'string' && !nextErrors[field]) nextErrors[field] = issue.message;
      }
      setFieldErrors(nextErrors);
      setError('Please correct the highlighted fields.');
      return;
    }

    setSaving(true);
    try {
      const response = editing
        ? await superAdminApi.put<ApiResponse<{ id: string }>>(
            `/admin/modules/${moduleKey}/${editing.id}`,
            validation.data
          )
        : await superAdminApi.post<ApiResponse<{ id: string }>>(
            `/admin/modules/${moduleKey}`,
            validation.data
          );
      if (!response.data.success) throw new Error(response.data.message || 'The record could not be saved.');
          const successMessage = response.data.message || 'Saved successfully.';
          showSuccess(successMessage);
      closeForm();
          setNotice(successMessage);
      await loadRecords();
    } catch (saveError: unknown) {
      setError(getErrorMessage(saveError));
      if (axios.isAxiosError<ApiResponse<unknown>>(saveError)) {
        const serverErrors = saveError.response?.data.errors;
        const nextErrors: Record<string, string> = {};
        if (Array.isArray(serverErrors)) {
          for (const issue of serverErrors) {
            const field = issue.path.split('.')[0];
            if (field && !nextErrors[field]) nextErrors[field] = issue.message;
          }
        } else if (serverErrors) {
          for (const [field, messages] of Object.entries(serverErrors)) {
            if (messages[0]) nextErrors[field.split('.')[0]] = messages[0];
          }
        }
        setFieldErrors(nextErrors);
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async (record: ModuleRecord) => {
    const name = displayValue(record.data.name || record.data.title || record.data.invoice_number || record.data.role_name);
    if (!window.confirm(`Delete "${name}"? This action cannot be undone.`)) return;
    setError('');
    setNotice('');
    try {
      const response = await superAdminApi.delete<ApiResponse<unknown>>(
        `/admin/modules/${moduleKey}/${record.id}`
      );
      if (!response.data.success) throw new Error(response.data.message || 'The record could not be deleted.');
      setNotice(response.data.message || 'Deleted successfully.');
      await loadRecords();
    } catch (deleteError: unknown) {
      setError(getErrorMessage(deleteError));
    }
  };

  const togglePricingTier = async (record: ModuleRecord) => {
    const isActive = record.data.is_active === true;
    const payload = {
      code: String(record.data.code || ''),
      name: String(record.data.name || ''),
      description: typeof record.data.description === 'string' ? record.data.description : '',
      amount: Number(record.data.amount),
      currency: String(record.data.currency || ''),
      billing_interval: String(record.data.billing_interval || ''),
      trial_days: Number(record.data.trial_days ?? 14),
      features: Array.isArray(record.data.features)
        ? record.data.features.filter((feature): feature is string => typeof feature === 'string')
        : [],
      is_active: !isActive,
      sort_order: Number(record.data.sort_order ?? 0),
    };

    setError('');
    setNotice('');
    setTogglingPricingId(record.id);
    try {
      const response = await superAdminApi.put<ApiResponse<{ id: string }>>(
        `/admin/modules/pricing/${record.id}`,
        payload
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'The pricing tier status could not be updated.');
      }
      setNotice(`Pricing tier ${payload.is_active ? 'activated' : 'deactivated'} successfully.`);
      await loadRecords();
    } catch (toggleError: unknown) {
      setError(getErrorMessage(toggleError));
    } finally {
      setTogglingPricingId(null);
    }
  };

  const activateDemoRequest = async (record: ModuleRecord, payload: ActivateDemoRequest) => {
    const response = await superAdminApi.post<ApiResponse<{
      institution_id: string;
      institution_slug: string;
      subscription_status: string;
      admin_email: string;
      temporary_password: string;
    }>>(`/admin/modules/demos/${record.id}/activate`, payload);
    if (!response.data.success) {
      throw new Error(response.data.message || 'The demo request could not be activated.');
    }
    const result = response.data.data;
    if (!result?.admin_email || !result.temporary_password) {
      throw new Error('Activation succeeded, but temporary credentials were not returned. Contact support before retrying.');
    }
    setNotice(response.data.message || 'Demo request activated successfully.');
    await loadRecords();
    return {
      admin_email: result.admin_email,
      temporary_password: result.temporary_password,
    };
  };

  const addDemoFollowUp = async (record: ModuleRecord, note: string): Promise<DemoFollowUpLog> => {
    const response = await superAdminApi.post<ApiResponse<DemoFollowUpLog>>(
      `/admin/modules/demos/${record.id}/follow-ups`,
      { note }
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'The follow-up could not be saved.');
    }
    if (!response.data.data) {
      throw new Error('The follow-up was saved, but its history entry was not returned.');
    }

    setNotice('Follow-up added to history.');
    await loadRecords();
    return response.data.data;
  };

  const saveDemoSchedule = async (record: ModuleRecord, scheduledAt: string): Promise<void> => {
    const response = await superAdminApi.put<ApiResponse<unknown>>(
      `/admin/modules/demos/${record.id}/reschedule`,
      { demo_scheduled_at: scheduledAt }
    );
    if (!response.data.success) {
      throw new Error(response.data.message || 'The demo schedule could not be saved.');
    }

    setNotice(response.data.message || 'Demo schedule saved successfully.');
    await loadRecords();
  };

  const renderField = (field: FieldDefinition, fieldId: string) => {
    const hasError = Boolean(fieldErrors[field.key]);
    const commonClass = `w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:ring-4 ${
      hasError
        ? 'border-red-300 focus:border-red-500 focus:ring-red-500/10'
        : 'border-slate-200 focus:border-blue-500 focus:ring-blue-500/10'
    }`;
    const value = form[field.key];
    if (field.type === 'permissions') {
      const selected = Array.isArray(value) ? value.map(String) : [];
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          {permissionGroups.map((group) => (
            <fieldset className="rounded-xl border border-slate-200 p-3" key={group.title}>
              <legend className="px-1 text-xs font-semibold text-slate-700">{group.title}</legend>
              <div className="mt-1 space-y-2">
                {group.codes.map((permission) => (
                  <label className="flex items-center gap-2 text-xs text-slate-600" key={permission}>
                    <input
                      checked={selected.includes(permission)}
                      className="rounded border-slate-300 text-primary focus:ring-primary"
                      onChange={(event) => {
                        const next = event.target.checked
                          ? [...selected, permission]
                          : selected.filter((item) => item !== permission);
                        updateFormField(field.key, next);
                      }}
                      type="checkbox"
                    />
                    {getPermissionLabel(permission)}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      );
    }

    if (field.type === 'checkbox') {
      return (
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700">
          <input
            checked={Boolean(value)}
            className="rounded border-slate-300 text-primary focus:ring-primary"
            onChange={(event) => updateFormField(field.key, event.target.checked)}
            type="checkbox"
          />
          {field.label}
        </label>
      );
    }

    if (field.type === 'textarea' || field.type === 'features') {
      return (
        <textarea
          className={`${commonClass} min-h-24 resize-y`}
          id={fieldId}
          aria-invalid={hasError}
          aria-describedby={hasError ? `${fieldId}-error` : undefined}
          onChange={(event) => updateFormField(field.key, event.target.value)}
          required={field.required}
          value={String(value ?? '')}
        />
      );
    }

    if (field.type === 'select') {
      const optionRecords = field.optionKey ? options[field.optionKey] || [] : [];
      const selectOptions = field.optionKey
        ? optionRecords
            .filter((option) =>
              !(moduleKey === 'payments' &&
                field.key === 'subscription_id' &&
                form.institution_id &&
                option.institution_id !== form.institution_id)
            )
            .map((option) => ({ value: option.id, label: option.label }))
        : field.options || [];
      const currentValue = String(value ?? '');
      const preserveUnlistedParent =
        moduleKey === 'roles' &&
        field.key === 'parent_role_id' &&
        editing !== null &&
        currentValue !== '' &&
        !selectOptions.some((option) => option.value === currentValue);
      return (
        <SearchableSelect
          className={commonClass}
          id={fieldId}
          aria-invalid={hasError}
          aria-describedby={hasError ? `${fieldId}-error` : undefined}
          onChange={(event) => updateFormField(field.key, event.target.value)}
          required={field.required}
          value={currentValue}
        >
          {!field.required && <option value="">— None —</option>}
          {field.required && <option value="">Select…</option>}
          {preserveUnlistedParent && (
            <option value={currentValue}>
              Current parent (unchanged)
            </option>
          )}
          {selectOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </SearchableSelect>
      );
    }

    return (
      <input
        className={commonClass}
        id={fieldId}
        maxLength={
          field.key === 'phone'
            ? 16
            : moduleKey === 'users' && field.key === 'password'
              ? 72
              : moduleKey === 'smtp' && field.key === 'password'
                ? 1000
                : undefined
        }
        autoComplete={field.type === 'password' ? 'new-password' : undefined}
        aria-invalid={hasError}
        aria-describedby={hasError ? `${fieldId}-error` : undefined}
        min={field.type === 'number' ? (field.key === 'sort_order' ? '-2147483648' : '0') : undefined}
        max={field.key === 'trial_days' ? 365 : undefined}
        onChange={(event) => {
          const inputValue = event.target.value;
          if (moduleKey === 'users' && field.key === 'name' && inputValue && !partialPersonNamePattern.test(inputValue)) {
            setFieldErrors((current) => ({
              ...current,
              name: 'Use letters only; spaces, apostrophes, and hyphens are allowed.',
            }));
            return;
          }
          if (moduleKey === 'roles' && field.key === 'name' && !partialRoleNamePattern.test(inputValue)) {
            setFieldErrors((current) => ({ ...current, name: 'Use letters and spaces only.' }));
            return;
          }
          if (moduleKey === 'users' && field.key === 'phone' && !partialPhonePattern.test(inputValue)) {
            setFieldErrors((current) => ({
              ...current,
              phone: 'Enter 7 to 15 digits, optionally starting with +.',
            }));
            return;
          }
          if (moduleKey === 'users' && field.key === 'password' && /\s/.test(inputValue)) {
            setFieldErrors((current) => ({
              ...current,
              [field.key]: 'Password cannot contain spaces.',
            }));
            return;
          }
          updateFormField(
            field.key,
            field.type === 'number' && inputValue !== '' ? Number(inputValue) : inputValue
          );
        }}
        step={field.key === 'amount' ? '0.01' : '1'}
        required={field.required && !(field.type === 'password' && editing)}
        type={field.type}
        value={String(value ?? '')}
      />
    );
  };

  const renderFormFields = (className = 'grid gap-4 p-5 sm:grid-cols-2') => (
    <div className={className}>
      {moduleKey === 'users' && !editing && (
        <p className="sm:col-span-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          A secure temporary password will be generated and emailed with the Super Admin sign-in link.
        </p>
      )}
      {config.fields.map((field) => {
        if (moduleKey === 'users' && field.key === 'password' && !editing) return null;
        const selectedPlan = options.pricing?.find((option) => option.id === form.pricing_tier_id);
        const trialDays = Number(selectedPlan?.trial_days || 0);
        return (
          <div className={field.type === 'permissions' || field.type === 'textarea' || field.type === 'features' ? 'sm:col-span-2' : ''} key={field.key}>
            {field.type !== 'checkbox' && field.type !== 'permissions' && (
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor={`${moduleKey}-${field.key}`}>
                {field.label}{field.required && field.type !== 'password' ? ' *' : ''}
              </label>
            )}
            {field.type === 'permissions' && <p className="mb-1.5 text-sm font-medium text-slate-700">{field.label}</p>}
            <div>{renderField(field, `${moduleKey}-${field.key}`)}</div>
            {field.helper && <p className="mt-1 text-xs text-slate-500">{field.helper}</p>}
            {moduleKey === 'users' && field.key === 'role_id' && options.roles?.length === 0 && (
              <p className="mt-1 text-xs text-amber-700">No roles below your hierarchy level are available to assign.</p>
            )}
            {fieldErrors[field.key] && (
              <p className="mt-1 text-xs text-red-600" id={`${moduleKey}-${field.key}-error`} role="alert">
                {fieldErrors[field.key]}
              </p>
            )}
            {moduleKey === 'subscriptions' && field.key === 'pricing_tier_id' && (
              <p className="mt-1 text-xs text-slate-500">
                {!selectedPlan
                  ? 'Selecting a plan sets the trial end date from its trial duration.'
                  : trialDays > 0
                    ? `This plan includes a ${trialDays}-day trial. The trial end date is filled in automatically.`
                    : 'This plan has no free trial.'}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );

  if (moduleKey === 'domains') {
    return (
      <DomainsDirectory
        canOpenTenant={hasPermission('platform.organizations.view')}
        canSendPaymentLink={hasPermission('platform.payments.edit')}
        canUpdateTrialDays={hasPermission('platform.subscriptions.edit')}
        errorMessage={error}
        loading={loading}
        onRefresh={loadRecords}
        records={records}
      />
    );
  }

  if (moduleKey === 'access-management') {
    return (
      <AccessManagementEditor
        canEdit={canEdit}
        errorMessage={error}
        loading={loading}
        onRefresh={loadRecords}
        records={records}
      />
    );
  }

  return (
    <>
      <PageMeta
        title={`${isModuleFormPage ? `${isModuleEditPage ? 'Edit' : 'Create'} ${config.title}` : config.title} | Super Admin`}
      />
      <SuperAdminLayout activeSection={moduleKey}>
        {moduleKey !== 'pricing' && !isModuleFormPage && (
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Platform administration</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">{config.title}</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-500">{config.description}</p>
          </div>
          <div className="flex gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              disabled={loading}
              onClick={() => void loadRecords()}
              type="button"
            >
              <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canCreate && !isStandardListPage && (
              <button
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600"
                onClick={() => navigate(`/super-admin/${moduleKey}/new`)}
                type="button"
              >
                <Plus className="size-4" />
                {moduleKey === 'payments'
                  ? 'Record payment'
                  : moduleKey === 'email-templates'
                    ? 'Add Template'
                    : 'Add new'}
              </button>
            )}
            {moduleKey === 'smtp' && records.length > 0 && canEdit && (
              <button
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600"
                onClick={() => navigate(`/super-admin/${moduleKey}/${records[0].id}/edit`)}
                type="button"
              >
                <Pencil className="size-4" />
                Edit configuration
              </button>
            )}
            {moduleKey === 'smtp' && records.length === 0 && hasPermission('platform.smtp.edit') && (
              <button
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-blue-600"
                onClick={() => navigate(`/super-admin/${moduleKey}/new`)}
                type="button"
              >
                <Plus className="size-4" />
                Configure SMTP
              </button>
            )}
          </div>
          </div>
        )}

        {moduleKey !== 'pricing' && !isModuleFormPage && error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            {error}
          </div>
        )}
        {moduleKey !== 'pricing' && !isModuleFormPage && notice && <p className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

        {moduleKey !== 'pricing' && isModuleFormPage ? (
          <section className="max-w-4xl">
            <Link
              className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-primary"
              onClick={closeForm}
              to={`/super-admin/${moduleKey}`}
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to {config.title}
            </Link>
            <div className="mb-5">
              <p className="text-sm font-medium text-primary">Platform administration</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
                {isModuleEditPage ? `Edit ${config.title.toLowerCase()}` : `Create ${config.title.toLowerCase()}`}
              </h1>
              <p className="mt-2 text-sm text-slate-500">{config.description}</p>
            </div>
            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            )}
            {isModuleEditPage && loading && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Loading record…
              </div>
            )}
            {isModuleEditPage && !loading && !editing && error && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                The record could not be loaded.
              </div>
            )}
            {!canSaveModuleForm && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
                You do not have permission to {isModuleEditPage ? 'edit' : 'create'} this record.
              </div>
            )}
            {canSaveModuleForm && (!isModuleEditPage || editing !== null) && (
              <form className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" noValidate onSubmit={(event) => void submitForm(event)}>
                {moduleKey === 'smtp' && records[0]?.data.password_configured === true && (
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                    A password is saved. Leave the password field empty to keep it.
                  </p>
                )}
                {moduleKey === 'subscriptions' && (
                  <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
                    This records the institution’s plan and trial dates. Record invoices and payment methods separately under Payments; no payment is processed here.
                  </p>
                )}
                {moduleKey === 'payments' && (
                  <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs text-blue-900">
                    This is a manual billing record. Selecting a subscription fills its institution, plan amount, and currency; you can adjust the amount before saving.
                  </p>
                )}
                {renderFormFields('grid gap-5 p-0 sm:grid-cols-2')}
                <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
                  <Link
                    className="inline-flex items-center rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    onClick={closeForm}
                    to={`/super-admin/${moduleKey}`}
                  >
                    Cancel
                  </Link>
                  <button className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-60" disabled={saving} type="submit">
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            )}
          </section>
        ) : moduleKey === 'email-templates' ? (
          <EmailTemplatesDirectory
            canDelete={canDelete}
            canEdit={canEdit}
            loading={loading}
            onDelete={deleteRecord}
            onEdit={(record) => navigate(`/super-admin/${moduleKey}/${record.id}/edit`)}
            records={records}
          />
        ) : moduleKey === 'payments' ? (
          <PaymentsLedger
            canCollect={canEdit}
            canDelete={canDelete}
            canEdit={canEdit}
            loading={loading}
            onDelete={deleteRecord}
            onPaymentComplete={loadRecords}
            records={records}
          />
        ) : moduleKey === 'pricing' && isPricingFormPage ? (
          <section className="max-w-4xl">
            <Link
              className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-primary"
              onClick={closeForm}
              to="/super-admin/pricing"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to Pricing Tiers
            </Link>
            <div className="mb-5">
              <p className="text-sm font-medium text-primary">Pricing tier management</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
                {isPricingEditPage ? 'Edit pricing tier' : 'Create pricing tier'}
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Set the plan name, price, billing schedule, included features, and trial period.
              </p>
            </div>

            {error && (
              <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
                <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {error}
              </div>
            )}
            {isPricingEditPage && loading && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Loading pricing tier…
              </div>
            )}
            {!isPricingEditPage && !canCreate && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
                You do not have permission to create pricing tiers.
              </div>
            )}
            {isPricingEditPage && !canEdit && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="alert">
                You do not have permission to edit pricing tiers.
              </div>
            )}
            {(isPricingCreatePage && canCreate || isPricingEditPage && canEdit && editing !== null) && (
              <form className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" noValidate onSubmit={(event) => void submitForm(event)}>
                <section aria-labelledby="pricing-details-heading">
                  <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <CreditCard aria-hidden="true" className="size-5" />
                    </span>
                    <div>
                      <h2 className="font-semibold text-slate-900" id="pricing-details-heading">
                        Plan details
                      </h2>
                      <p className="text-xs text-slate-500">
                        Define the plan price, billing schedule, included features, and availability.
                      </p>
                    </div>
                  </div>
                  {renderFormFields('grid gap-5 sm:grid-cols-2')}
                </section>
                <div className="flex justify-end gap-2 border-t border-slate-100 pt-5">
                  <Link
                    className="inline-flex items-center rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    onClick={closeForm}
                    to="/super-admin/pricing"
                  >
                    Cancel
                  </Link>
                  <button className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-60" disabled={saving} type="submit">
                    {saving ? 'Saving…' : 'Save pricing tier'}
                  </button>
                </div>
              </form>
            )}
            {isPricingEditPage && !loading && !editing && !error && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                Loading pricing tier…
              </div>
            )}
          </section>
        ) : moduleKey === 'pricing' ? (
          <PricingTiersCards
            canCreate={canCreate}
            canDelete={canDelete}
            canEdit={canEdit}
            error={error}
            loading={loading}
            notice={notice}
            onCreate={() => navigate('/super-admin/pricing/new')}
            onDelete={deleteRecord}
            onEdit={(record) => navigate(`/super-admin/pricing/${record.id}/edit`)}
            onRefresh={loadRecords}
            onToggleActive={togglePricingTier}
            records={records}
            togglingId={togglingPricingId}
          />
        ) : (
          <section className="overflow-hidden rounded-lg border border-default-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-default-200 p-4 sm:flex-row sm:items-center">
              <label className="relative block w-full sm:max-w-xs">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  aria-label={`Search ${config.title.toLowerCase()}`}
                  className="w-full rounded-md border border-default-200 py-2 pl-9 pr-3 text-sm text-default-800 outline-none transition placeholder:text-default-400 focus:border-primary focus:ring-2 focus:ring-primary/10"
                  onChange={(event) => {
                    setTableSearch(event.target.value);
                    setTablePage(1);
                  }}
                  placeholder="Search for..."
                  type="search"
                  value={tableSearch}
                />
              </label>
              <label className="relative block w-full sm:max-w-[220px]">
                <CalendarDays aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                <input
                  aria-label="Select Date"
                  className="w-full rounded-md border border-default-200 py-2 pl-9 pr-3 text-sm text-default-600 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/10"
                  onChange={(event) => {
                    setTableDate(event.target.value);
                    setTablePage(1);
                  }}
                  type="date"
                  value={tableDate}
                />
              </label>
              {canCreate && (
                <button
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-600 sm:ml-auto"
                  onClick={() => navigate(`/super-admin/${moduleKey}/new`)}
                  type="button"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  Add new
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-default-100 text-default-700">
                  <tr>
                    {config.columns.map((column) => <th className="px-5 py-3.5 font-semibold" key={column.key}>{column.label}</th>)}
                    {hasTableActions && <th className="px-5 py-3.5 text-right font-semibold">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-200">
                  {loading ? (
                    <tr><td className="px-5 py-12 text-center text-default-500" colSpan={config.columns.length + Number(hasTableActions)}>Loading…</td></tr>
                  ) : visibleTableRecords.length === 0 ? (
                    <tr>
                      <td className="px-5 py-12 text-center text-default-500" colSpan={config.columns.length + Number(hasTableActions)}>
                        {records.length === 0
                          ? 'No records found.'
                          : 'No records match your search or date filter.'}
                      </td>
                    </tr>
                  ) : visibleTableRecords.map((record) => (
                    <tr className="transition hover:bg-default-50" key={record.id}>
                      {config.columns.map((column) => {
                        const value = record.data[column.key];
                        const badge = getTableCellBadge(column.key, value);
                        return (
                          <td className="max-w-xs px-5 py-4 text-default-700" key={column.key}>
                            {moduleKey === 'demos' && column.key === 'follow_up_logs'
                              ? (
                                <DemoFollowUpHistoryCell
                                  onOpen={() => setFollowingDemo(record)}
                                  record={record}
                                />
                              )
                              : moduleKey === 'demos' && column.key === 'demo_scheduled_at'
                              ? typeof value === 'string' ? formatFollowUpDate(value) : displayValue(value)
                              : column.key === 'permissions' && Array.isArray(value)
                              ? `${value.length} permissions`
                              : badge
                                ? <span className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-medium capitalize ${badge.className}`}>{badge.label}</span>
                                : displayValue(value)}
                          </td>
                        );
                      })}
                      {hasTableActions && (
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {moduleKey === 'demos' && canEdit && !['converted', 'closed'].includes(String(record.data.status)) && (
                              <button
                                aria-label={`${record.data.demo_scheduled_at ? 'Reschedule' : 'Schedule'} demo for ${String(record.data.organization_name || record.data.contact_name || 'record')}`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-primary transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                onClick={() => setReschedulingDemo(record)}
                                title={record.data.demo_scheduled_at ? 'Reschedule demo' : 'Schedule demo'}
                                type="button"
                              >
                                <CalendarDays aria-hidden="true" className="size-4" />
                              </button>
                            )}
                            {canActivateDemo && record.data.status !== 'converted' && (
                              <button
                                aria-label={`Activate demo for ${String(record.data.organization_name || record.data.contact_name || 'record')}`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-emerald-700 transition hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                                onClick={() => {
                                  setActivatingDemo(record);
                                  setError('');
                                  setNotice('');
                                }}
                                title="Activate demo"
                                type="button"
                              >
                                <UserPlus aria-hidden="true" className="size-4" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                aria-label={`Edit ${config.title.toLowerCase()} record`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-default-600 transition hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                                onClick={() => navigate(`/super-admin/${moduleKey}/${record.id}/edit`)}
                                title="Edit"
                                type="button"
                              >
                                <Pencil aria-hidden="true" className="size-4" />
                              </button>
                            )}
                            {canDelete && !(moduleKey === 'roles' && String(record.data.name || '').toLowerCase() === 'super admin') && (
                              <button
                                aria-label={`Delete ${config.title.toLowerCase()} record`}
                                className="inline-flex size-9 items-center justify-center rounded-md text-rose-600 transition hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                                onClick={() => void deleteRecord(record)}
                                title="Delete"
                                type="button"
                              >
                                <Trash2 aria-hidden="true" className="size-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!loading && filteredTableRecords.length > 0 && (
              <SuperAdminTablePagination
                firstItem={firstTableItem}
                lastItem={lastTableItem}
                onPageChange={setTablePage}
                page={tablePage}
                totalItems={filteredTableRecords.length}
                totalPages={tableTotalPages}
              />
            )}
          </section>
        )}

        {activatingDemo && (
          <DemoActivationModal
            key={activatingDemo.id}
            onActivate={(payload) => activateDemoRequest(activatingDemo, payload)}
            onClose={() => setActivatingDemo(null)}
            pricingOptions={options.pricing || []}
            pricingOptionsLoaded={Array.isArray(options.pricing)}
            record={activatingDemo}
          />
        )}

        {followingDemo && (
          <DemoFollowUpModal
            canAdd={canEdit}
            key={followingDemo.id}
            onAdd={(note) => addDemoFollowUp(followingDemo, note)}
            onClose={() => setFollowingDemo(null)}
            record={followingDemo}
          />
        )}

        {reschedulingDemo && (
          <DemoRescheduleModal
            key={reschedulingDemo.id}
            onClose={() => setReschedulingDemo(null)}
            onReschedule={(scheduledAt) => saveDemoSchedule(reschedulingDemo, scheduledAt)}
            record={reschedulingDemo}
          />
        )}

      </SuperAdminLayout>
    </>
  );
};

export default SuperAdminModule;
