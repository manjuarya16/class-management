import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuBriefcase,
  LuCalendarClock,
  LuCreditCard,
  LuExternalLink,
  LuFileText,
  LuGauge,
  LuGraduationCap,
  LuHistory,
  LuIdCard,
  LuPencil,
  LuTrash2,
  LuUpload,
  LuUserRound,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showError, showSuccess } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { getSystemSettings, type InstituteSystemSettingsPayload } from '@/services/systemSettingsService';
import { deleteStaffDocument, getStaffAssignments, getStaffById, uploadStaffDocument } from '@/store/staffStore';
import type { StaffAssignmentRecord, StaffProfileItem } from '@/interfaces/staffInterface';
import StaffIdCardModal from './components/StaffIdCardModal';

type TabKey = 'overview' | 'qualifications' | 'allocations' | 'salary_docs' | 'history';

const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const formatDate = (val?: string | null) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
};

const formatMoney = (n?: number | null) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n || 0));

const StaffDetailsPage = () => {
  const { staffId } = useParams<{ staffId: string }>();
  const { can } = usePermissions();
  const canEdit = can('administration.staff', 'can_edit');

  const [staff, setStaff] = useState<StaffProfileItem | null>(null);
  const [assignmentRecords, setAssignmentRecords] = useState<StaffAssignmentRecord[]>([]);
  const [systemPayload, setSystemPayload] = useState<InstituteSystemSettingsPayload | null>(null);
  const [showIdCard, setShowIdCard] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [docType, setDocType] = useState('other');
  const [docTitle, setDocTitle] = useState('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!staffId) return;
    setIsLoading(true);
    try {
      const [data, assignRes, sysRes] = await Promise.all([
        getStaffById(staffId),
        getStaffAssignments({ staff_id: staffId }).catch(() => []),
        getSystemSettings().catch(() => null),
      ]);
      setStaff(data);
      setAssignmentRecords(assignRes);
      if (sysRes) {
        setSystemPayload(sysRes);
        const configured = (sysRes.document_requirements || []).filter(d => d.applies_to === 'staff');
        if (configured.length > 0) {
          setDocType(configured[0].name);
        }
      }
    } catch (err) {
      showError('Load Failed', err instanceof Error ? err.message : 'Unable to load staff profile');
    } finally {
      setIsLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleUploadDoc = async (file: File | undefined) => {
    if (!file || !staff) return;
    setIsUploadingDoc(true);
    try {
      await uploadStaffDocument(staff.id, file, docType, docTitle.trim() || file.name);
      setDocTitle('');
      showSuccess('Uploaded', `${file.name} attached successfully.`);
      await loadProfile();
    } catch (err: any) {
      showError('Upload Failed', err?.response?.data?.message || err?.message || 'Unable to upload document');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!staff) return;
    try {
      await deleteStaffDocument(staff.id, docId);
      showSuccess('Deleted', 'Document removed.');
      await loadProfile();
    } catch (err) {
      showError('Delete Failed', err instanceof Error ? err.message : 'Unable to remove document');
    }
  };

  if (isLoading) {
    return <div className="card p-6 text-sm text-default-500">Loading staff profile...</div>;
  }

  if (!staff) {
    return (
      <div className="card p-6 space-y-3">
        <p className="text-sm text-rose-600">Staff profile not found.</p>
        <Link to="/administration/staff" className="btn border border-default-200 bg-white">
          <LuArrowLeft className="me-1.5 size-4" /> Back to Staff Directory
        </Link>
      </div>
    );
  }

  const photoSrc = getFullPhotoUrl(staff.photo_url);
  const wl = staff.workload;

  return (
    <>
      <PageMeta title={`${staff.full_name} (${staff.employee_id}) | Staff Profile`} />
      <main className="space-y-5">
        {/* Top Profile Card */}
        <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            {photoSrc ? (
              <img src={photoSrc} alt={staff.full_name} className="size-16 rounded-full object-cover border border-default-200" />
            ) : (
              <div className="flex size-16 items-center justify-center rounded-full bg-blue-100 text-lg font-bold text-blue-700">
                {staff.full_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-default-900">{staff.full_name}</h1>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                  {staff.employee_id}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-emerald-700">
                  {staff.employment_status.replace('_', ' ')}
                </span>
              </div>
              <p className="mt-1 text-sm text-default-600">
                {staff.designation || 'Staff Member'} {staff.department ? `• ${staff.department}` : ''} •{' '}
                {staff.staff_type === 'teaching' ? 'Teaching Faculty' : 'Non-Teaching Staff'}
              </p>
              <p className="text-xs text-default-500">
                {staff.email || 'No email'} {staff.phone ? `• ${staff.phone}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/administration/staff" className="btn border border-default-200 bg-white text-default-700">
              <LuArrowLeft className="me-1.5 size-4" /> Directory
            </Link>
            <button
              type="button"
              onClick={() => setShowIdCard(true)}
              className="btn border border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100"
            >
              <LuIdCard className="me-1.5 size-4" /> Generate ID Card
            </button>
            {canEdit && staff.user_id && (
              <Link
                to={`/administration/users/edit/${staff.user_id}?redirect=${encodeURIComponent(`/administration/staff/${staff.id}`)}`}
                className="btn bg-primary text-white hover:bg-primary/90"
              >
                <LuPencil className="me-1.5 size-4" /> Edit Profile
              </Link>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-default-200">
          <nav className="flex flex-wrap gap-5">
            {[
              { id: 'overview', label: 'Personal & Employment', icon: LuUserRound },
              { id: 'qualifications', label: 'Qualifications & Experience', icon: LuGraduationCap },
              { id: 'allocations', label: 'Allocations & Workload', icon: LuGauge },
              { id: 'salary_docs', label: 'Salary & Documents', icon: LuCreditCard },
              { id: 'history', label: 'History & Records', icon: LuHistory },
            ].map(tab => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as TabKey)}
                  className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-semibold transition ${
                    active ? 'border-primary text-primary' : 'border-transparent text-default-500 hover:text-default-800'
                  }`}
                >
                  <Icon className="size-4" /> {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab 1: Overview */}
        {activeTab === 'overview' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900 flex items-center gap-2">
                <LuUserRound className="size-4 text-primary" /> Personal & Contact Information
              </h2>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div><dt className="text-default-400">Gender</dt><dd className="font-medium text-default-800">{staff.gender || '—'}</dd></div>
                <div><dt className="text-default-400">Date of Birth</dt><dd className="font-medium text-default-800">{formatDate(staff.date_of_birth)}</dd></div>
                <div><dt className="text-default-400">Blood Group</dt><dd className="font-medium text-default-800">{staff.blood_group || '—'}</dd></div>
                <div><dt className="text-default-400">Alternate Phone</dt><dd className="font-medium text-default-800">{staff.alternate_phone || '—'}</dd></div>
                <div><dt className="text-default-400">Emergency Contact</dt><dd className="font-medium text-default-800">{staff.emergency_contact_name || '—'}</dd></div>
                <div><dt className="text-default-400">Emergency Phone</dt><dd className="font-medium text-default-800">{staff.emergency_contact_phone || '—'}</dd></div>
                <div className="col-span-2"><dt className="text-default-400">Current Address</dt><dd className="font-medium text-default-800">{staff.current_address || '—'}</dd></div>
                <div className="col-span-2"><dt className="text-default-400">Permanent Address</dt><dd className="font-medium text-default-800">{staff.permanent_address || '—'}</dd></div>
              </dl>
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900 flex items-center gap-2">
                <LuBriefcase className="size-4 text-primary" /> Employment & Portal Access
              </h2>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div><dt className="text-default-400">Employment Type</dt><dd className="font-medium text-default-800 capitalize">{staff.employment_type.replace('_', ' ')}</dd></div>
                <div><dt className="text-default-400">System Role</dt><dd className="font-medium text-default-800">{staff.user_role_name || 'No Login Role'}</dd></div>
                <div><dt className="text-default-400">Joining Date</dt><dd className="font-medium text-default-800">{formatDate(staff.joining_date)}</dd></div>
                <div><dt className="text-default-400">Leaving Date</dt><dd className="font-medium text-default-800">{formatDate(staff.leaving_date)}</dd></div>
                <div><dt className="text-default-400">Total Experience</dt><dd className="font-medium text-default-800">{staff.total_experience_years} years</dd></div>
                <div><dt className="text-default-400">Branches</dt><dd className="font-medium text-default-800">{staff.assigned_branches?.length ? staff.assigned_branches.map(b => b.name).join(', ') : 'All Branches'}</dd></div>
                <div className="col-span-2"><dt className="text-default-400">Notes</dt><dd className="font-medium text-default-800">{staff.notes || '—'}</dd></div>
              </dl>
            </section>
          </div>
        )}

        {/* Tab 2: Qualifications & Experience */}
        {activeTab === 'qualifications' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900">Educational Qualifications</h2>
              {staff.qualifications?.length ? (
                <div className="space-y-2.5">
                  {staff.qualifications.map((q, idx) => (
                    <div key={idx} className="rounded-lg border border-default-200 bg-default-50/50 p-3 text-xs">
                      <div className="font-bold text-default-900">{q.degree} {q.specialization ? `• ${q.specialization}` : ''}</div>
                      <div className="text-default-600">{q.institution || '—'}</div>
                      <div className="text-default-500 mt-0.5">{q.passing_year || ''} {q.grade ? `• ${q.grade}` : ''}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-default-500">No educational qualifications recorded.</p>
              )}
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-bold text-default-900">Professional Experience ({staff.total_experience_years} yrs)</h2>
              {staff.experiences?.length ? (
                <div className="space-y-2.5">
                  {staff.experiences.map((ex, idx) => (
                    <div key={idx} className="rounded-lg border border-default-200 bg-default-50/50 p-3 text-xs">
                      <div className="font-bold text-default-900">{ex.organization}</div>
                      <div className="text-default-700">{ex.role_title || 'Faculty / Staff'} • {ex.years || 0} yrs</div>
                      {ex.remarks && <div className="text-default-500 mt-0.5">{ex.remarks}</div>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-default-500">No prior experience rows recorded.</p>
              )}
            </section>
          </div>
        )}

        {/* Tab 3: Allocations & Workload */}
        {activeTab === 'allocations' && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Weekly Teaching Load</p>
                <p className="mt-1 text-lg font-bold text-default-900">{wl?.weekly_hours ?? 0} / {wl?.max_weekly_hours ?? staff.max_weekly_hours} hrs</p>
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Utilization</p>
                <p className="mt-1 text-lg font-bold text-blue-700">{wl?.utilization_pct ?? 0}%</p>
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Assigned Courses</p>
                <p className="mt-1 text-lg font-bold text-default-900">{staff.assigned_courses?.length || 0}</p>
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <p className="text-xs text-default-500">Assigned Batches</p>
                <p className="mt-1 text-lg font-bold text-default-900">{staff.assigned_batches?.length || 0}</p>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-3">
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                <h3 className="text-xs font-bold uppercase text-default-600 flex items-center gap-1.5">
                  <LuBookOpen className="size-3.5 text-primary" /> Courses
                </h3>
                {staff.assigned_courses?.length ? staff.assigned_courses.map(c => (
                  <div key={c.id} className="rounded border border-default-150 px-3 py-2 text-xs font-medium">{c.name}</div>
                )) : <p className="text-xs text-default-400">No courses allocated.</p>}
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                <h3 className="text-xs font-bold uppercase text-default-600">Subjects</h3>
                {staff.assigned_subjects?.length ? staff.assigned_subjects.map(s => (
                  <div key={s.id} className="rounded border border-default-150 px-3 py-2 text-xs font-medium">{s.name} ({s.code})</div>
                )) : <p className="text-xs text-default-400">No subjects allocated.</p>}
              </div>
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm space-y-2">
                <h3 className="text-xs font-bold uppercase text-default-600">Batches</h3>
                {staff.assigned_batches?.length ? staff.assigned_batches.map(b => (
                  <div key={b.id} className="rounded border border-default-150 px-3 py-2 text-xs">
                    <div className="font-semibold text-default-900">{b.name}</div>
                    <div className="text-default-500">{b.course_name || 'Course'}</div>
                  </div>
                )) : <p className="text-xs text-default-400">No batches assigned.</p>}
              </div>
            </div>

            <section className="rounded-xl border border-default-200 bg-white overflow-hidden shadow-sm">
              <div className="border-b border-default-200 bg-default-50 px-4 py-3 flex items-center gap-2">
                <LuCalendarClock className="size-4 text-primary" />
                <h3 className="text-sm font-bold text-default-900">Timetable Slots</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                    <tr>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5">Timing</th>
                      <th className="px-4 py-2.5">Batch / Course</th>
                      <th className="px-4 py-2.5">Subject</th>
                      <th className="px-4 py-2.5">Room / Type</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-default-100 text-sm text-default-800">
                    {staff.timetable_slots?.length ? staff.timetable_slots.map(sl => (
                      <tr key={sl.id}>
                        <td className="px-4 py-2.5 font-semibold">
                          {sl.class_date
                            ? new Date(`${sl.class_date.slice(0, 10)}T00:00:00`).toLocaleDateString()
                            : `Weekly · ${DAYS[sl.day_of_week] || `Day ${sl.day_of_week}`}`}
                        </td>
                        <td className="px-4 py-2.5 text-default-800">{sl.start_time} – {sl.end_time}</td>
                        <td className="px-4 py-2.5">{sl.batch_name} ({sl.course_name})</td>
                        <td className="px-4 py-2.5">{sl.subject_name || '—'}</td>
                        <td className="px-4 py-2.5 capitalize">{sl.slot_type} {sl.room_no ? `• ${sl.room_no}` : ''}</td>
                      </tr>
                    )) : (
                      <tr><td colSpan={5} className="px-4 py-8 text-center text-default-400">No timetable slots scheduled yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* Tab 4: Salary & Documents */}
        {activeTab === 'salary_docs' && (
          <div className="grid gap-5 md:grid-cols-2">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-semibold text-default-900">Salary & Banking Details</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><span className="text-default-400 block">Pay Basis</span><span className="font-semibold">{staff.salary_type === 'contract' ? 'Fixed Contract' : staff.salary_type === 'per_lecture' ? 'Per Lecture' : staff.salary_type === 'per_day' ? 'Per Day' : staff.salary_type === 'hourly' ? 'Per Hour' : 'Monthly Salary'}</span></div>
                <div><span className="text-default-400 block">Net Pay</span><span className="font-semibold text-emerald-700 text-sm">{staff.salary_type === 'monthly' || staff.salary_type === 'contract' ? formatMoney(staff.net_salary) : 'Calculated from approved attendance'}</span></div>
                <div><span className="text-default-400 block">{staff.salary_type === 'monthly' ? 'Monthly Salary' : staff.salary_type === 'contract' ? 'Monthly Contract Amount' : 'Rate'}</span><span className="font-medium">{formatMoney(staff.basic_salary)}</span></div>
                <div><span className="text-default-400 block">Allowances</span><span className="font-medium">{formatMoney(staff.allowances)}</span></div>
                <div><span className="text-default-400 block">Deductions</span><span className="font-medium">{formatMoney(staff.deductions)}</span></div>
                <div><span className="text-default-400 block">PAN</span><span className="font-medium">{staff.pan_number || '—'}</span></div>
                <div><span className="text-default-400 block">Bank Name</span><span className="font-medium">{staff.bank_name || '—'}</span></div>
                <div><span className="text-default-400 block">Account / IFSC</span><span className="font-medium">{staff.account_number || '—'} {staff.ifsc_code ? `(${staff.ifsc_code})` : ''}</span></div>
                <div className="col-span-2"><span className="text-default-400 block">UPI ID</span><span className="font-medium">{staff.upi_id || '—'}</span></div>
              </div>
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-semibold text-default-900 flex items-center gap-2">
                <LuFileText className="size-4 text-primary" /> Staff Documents
              </h2>
              {canEdit && (
                <div className="grid gap-2 sm:grid-cols-3 items-center">
                  <SearchableSelect value={docType} onChange={e => setDocType(e.target.value)} className="form-input text-xs">
                    {(systemPayload?.document_requirements || []).filter(d => d.applies_to === 'staff').length > 0 ? (
                      <>
                        {(systemPayload?.document_requirements || [])
                          .filter(d => d.applies_to === 'staff')
                          .map(dt => (
                            <option key={dt.id} value={dt.name}>
                              {dt.name}{dt.is_mandatory ? ' *' : ''}
                            </option>
                          ))}
                        <option value="other">Other Document</option>
                      </>
                    ) : (
                      <>
                        <option value="resume">Resume</option>
                        <option value="identity_proof">ID Proof</option>
                        <option value="qualification">Qualification</option>
                        <option value="experience_letter">Experience Letter</option>
                        <option value="joining_letter">Joining Letter</option>
                        <option value="other">Other</option>
                      </>
                    )}
                  </SearchableSelect>
                  <input
                    placeholder="Title"
                    value={docTitle}
                    onChange={e => setDocTitle(e.target.value)}
                    className="form-input text-xs"
                  />
                  <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-default-800">
                    <LuUpload className="size-3.5" />
                    <span>{isUploadingDoc ? 'Uploading...' : 'Upload'}</span>
                    <input
                      type="file"
                      disabled={isUploadingDoc}
                      onChange={e => {
                        void handleUploadDoc(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <div className="divide-y divide-default-150 rounded-lg border border-default-200">
                {staff.documents?.length ? staff.documents.map(doc => (
                  <div key={doc.id} className="flex items-center justify-between px-3 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-default-800">{doc.title}</p>
                      <p className="text-[11px] text-default-500 uppercase">{doc.document_type.replace('_', ' ')} • {formatDate(doc.created_at)}</p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <a
                        href={getFullPhotoUrl(doc.file_url) || undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary font-semibold hover:underline"
                      >
                        <LuExternalLink className="size-3.5" /> View
                      </a>
                      {canEdit && (
                        <button type="button" onClick={() => void handleDeleteDoc(doc.id)} className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">
                                  <LuTrash2 className="size-4" />
                                </button>
                      )}
                    </div>
                  </div>
                )) : <p className="p-4 text-center text-xs text-default-400">No documents uploaded.</p>}
              </div>
            </section>
          </div>
        )}

        {/* Tab 5: History */}
        {activeTab === 'history' && (
          <div className="space-y-5">
            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-default-900">Academic Year-Wise Assignment Records</h2>
                <Link to="/administration/staff/assignments" className="text-xs font-semibold text-primary hover:underline">
                  Manage Assignments &amp; Transfers →
                </Link>
              </div>
              {assignmentRecords.length ? (
                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2">Academic Year</th>
                        <th className="px-3 py-2">Branch / Section / Batch</th>
                        <th className="px-3 py-2">Subject</th>
                        <th className="px-3 py-2">Role &amp; Periods</th>
                        <th className="px-3 py-2">Tenure</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {assignmentRecords.map(rec => (
                        <tr key={rec.id}>
                          <td className="px-3 py-2 font-semibold text-default-800">AY {rec.academic_year}</td>
                          <td className="px-3 py-2">
                            {rec.branch_name || 'All Branches'} {rec.section_label ? `• ${rec.section_label}` : ''} {rec.batch_name ? `(${rec.batch_name})` : ''}
                          </td>
                          <td className="px-3 py-2">{rec.subject_name || '—'}</td>
                          <td className="px-3 py-2 capitalize">{rec.role_type.replace('_', ' ')} • {rec.periods_per_week}/wk</td>
                          <td className="px-3 py-2 text-default-500">
                            {formatDate(rec.start_date)}{rec.end_date ? ` – ${formatDate(rec.end_date)}` : ''}
                          </td>
                          <td className="px-3 py-2 capitalize font-semibold">{rec.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-[13px] text-default-500">No academic year assignment records recorded yet.</p>
              )}
            </section>

            <section className="rounded-xl border border-default-200 bg-white p-5 shadow-sm space-y-3">
              <h2 className="text-sm font-semibold text-default-900">Employment &amp; Audit History</h2>
              {staff.history?.length ? (
                <div className="space-y-3">
                  {staff.history.map(item => (
                    <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-default-150 bg-default-50/50 px-4 py-3 text-xs">
                      <div>
                        <span className="inline-block rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-default-800">
                          {item.event_type.replace('_', ' ')}
                        </span>
                        <p className="mt-1 font-semibold text-default-900">{item.title}</p>
                        {item.performed_by_name && (
                          <p className="text-[11px] text-default-500">By {item.performed_by_name}</p>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] text-default-400">{formatDate(item.created_at)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-default-500">No history entries yet.</p>
              )}
            </section>
          </div>
        )}
      </main>

      {showIdCard && (
        <StaffIdCardModal
          staff={staff}
          instituteName={systemPayload?.institute_profile?.name}
          instituteAddress={(systemPayload?.institute_profile?.settings?.address as string | undefined) ?? null}
          institutePhone={systemPayload?.institute_profile?.phone}
          systemSettings={systemPayload?.settings}
          onClose={() => setShowIdCard(false)}
        />
      )}
    </>
  );
};

export default StaffDetailsPage;
