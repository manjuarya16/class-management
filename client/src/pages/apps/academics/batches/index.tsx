import { useEffect, useState, useMemo, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link } from 'react-router-dom';
import {
  LuLayers,

  LuPlus,
  LuSearch,
  LuClock,
  LuUsers,
  LuUserCheck,
  LuArrowRightLeft,
  LuArrowLeft,
  LuPencil,
  LuTrash2,
  LuChartBar,
  LuEye,
  LuX,
  LuRefreshCw,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { showSuccess, showError } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { type Batch, type BatchStudent, type BatchUtilizationReport } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
const deleteBatch = (id: string) => useBatchStore.getState().deleteBatch(id);
const getBatchStudents = (batchId: string) => useBatchStore.getState().fetchBatchStudents(batchId);
const enrollStudentInBatch = (batchId: string, data: Parameters<ReturnType<typeof useBatchStore.getState>['enrollStudentInBatch']>[1]) => useBatchStore.getState().enrollStudentInBatch(batchId, data);
const transferStudentBetweenBatches = (sourceBatchId: string, data: Parameters<ReturnType<typeof useBatchStore.getState>['transferStudentBetweenBatches']>[1]) => useBatchStore.getState().transferStudentBetweenBatches(sourceBatchId, data);
const getBatchUtilizationReport = () => useBatchStore.getState().fetchBatchUtilizationReport();
const getEligibleStudentsForEnrollment = (courseId?: string, batchId?: string) => useBatchStore.getState().fetchEligibleStudentsForEnrollment(courseId, batchId);
import { type Course } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);

const statusBadgeStyles: Record<string, string> = {
  upcoming: 'bg-sky-100 text-sky-800 border-sky-200',
  ongoing: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  completed: 'bg-purple-100 text-purple-800 border-purple-200',
  cancelled: 'bg-rose-100 text-rose-800 border-rose-200',
  suspended: 'bg-amber-100 text-amber-800 border-amber-200',
};

const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const BatchManagement = () => {
  const { can } = usePermissions();
  const canAddBatch = can('batches', 'can_add');
  const canEditBatch = can('batches', 'can_edit');
  const canDeleteBatch = can('batches', 'can_delete');
  // Tabs: 'batches' | 'reports'
  const [activeTab, setActiveTab] = useState<'batches' | 'reports'>('batches');

  const [batches, setBatches] = useState<Batch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [reportData, setReportData] = useState<BatchUtilizationReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedCourseFilter, setSelectedCourseFilter] = useState('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState('All');

  // Enrolled Students View (Inline dedicated section, no popup modal)
  const [activeBatchForStudents, setActiveBatchForStudents] = useState<Batch | null>(null);
  const [enrolledStudents, setEnrolledStudents] = useState<BatchStudent[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  // Inline Enroll Student Panel (No modal)
  const [showEnrollPanel, setShowEnrollPanel] = useState(false);
  const [enrollStudentName, setEnrollStudentName] = useState('');
  const [enrollRollNo, setEnrollRollNo] = useState('');
  const [enrollEmail, setEnrollEmail] = useState('');
  const [enrollPhone, setEnrollPhone] = useState('');
  const [eligibleStudents, setEligibleStudents] = useState<any[]>([]);
  const [selectedApplicationId, setSelectedApplicationId] = useState('');

  // Inline Transfer Student Panel (No modal)
  const [transferStudentObj, setTransferStudentObj] = useState<BatchStudent | null>(null);
  const [targetBatchId, setTargetBatchId] = useState('');
  const [transferReason, setTransferReason] = useState('Schedule convenience requested by student');

  // Delete Confirmation Modal States
  const [deleteTargetBatch, setDeleteTargetBatch] = useState<Batch | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [subjectsBatch, setSubjectsBatch] = useState<Batch | null>(null);

  const loadAll = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [bList, crsList, rep] = await Promise.all([
        getBatches(),
        getCourses(),
        getBatchUtilizationReport(),
      ]);
      setBatches(bList);
      setCourses(crsList);
      setReportData(rep);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to retrieve batches');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleDeleteBatch = (b: Batch) => {
    setDeleteTargetBatch(b);
  };

  const confirmDeleteBatch = async () => {
    if (!deleteTargetBatch) return;
    setIsDeleting(true);
    try {
      const res = await deleteBatch(deleteTargetBatch.id);
      showSuccess('Batch Deleted', res.message || 'Batch removed successfully.');
      setDeleteTargetBatch(null);
      await loadAll();
    } catch (err: unknown) {
      const msg = (err as any)?.response?.data?.message || (err instanceof Error ? err.message : 'Error deleting batch');
      setDeleteTargetBatch(null);
      showError('Cannot Delete Batch', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  // View Enrolled Students
  const handleOpenStudents = async (b: Batch) => {
    setActiveBatchForStudents(b);
    setIsLoadingStudents(true);
    setSelectedApplicationId('');
    try {
      const [students, eligibleRes] = await Promise.all([
        getBatchStudents(b.id),
        getEligibleStudentsForEnrollment(b.course_id, b.id).catch(() => ({ applications: [], enquiries: [] })),
      ]);
      setEnrolledStudents(students);
      setEligibleStudents(eligibleRes.applications || []);
    } catch (err: unknown) {
      showError('Failed to load students', err instanceof Error ? err.message : 'Failed to load students');
    } finally {
      setIsLoadingStudents(false);
    }
  };

  const handleSelectCandidate = (appId: string) => {
    setSelectedApplicationId(appId);
    if (!appId) {
      setEnrollStudentName('');
      setEnrollRollNo('');
      setEnrollEmail('');
      setEnrollPhone('');
      return;
    }
    const found = eligibleStudents.find((s: any) => s.id === appId || s.application_id === appId);
    if (found) {
      setEnrollStudentName(found.student_name || '');
      setEnrollRollNo(found.roll_number || found.application_no || '');
      setEnrollEmail(found.student_email || '');
      setEnrollPhone(found.student_phone || '');
    }
  };

  // Direct Enroll Student (Inline, no modal)
  const handleEnrollSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBatchForStudents || !enrollStudentName.trim()) return;

    try {
      await enrollStudentInBatch(activeBatchForStudents.id, {
        student_name: enrollStudentName.trim(),
        roll_number: enrollRollNo.trim(),
        student_email: enrollEmail.trim() || undefined,
        student_phone: enrollPhone.trim() || undefined,
        application_id: selectedApplicationId || undefined,
      });
      setShowEnrollPanel(false);
      setEnrollStudentName('');
      setEnrollRollNo('');
      setEnrollEmail('');
      setEnrollPhone('');
      setSelectedApplicationId('');
      showSuccess('Student Enrolled', 'Student enrolled into batch successfully!');
      // Reload students and batches
      const students = await getBatchStudents(activeBatchForStudents.id);
      setEnrolledStudents(students);
      await loadAll();
    } catch (err: unknown) {
      showError('Enrollment Failed', err instanceof Error ? err.message : 'Failed to enroll student');
    }
  };

  // Student Transfer (Inline, no modal)
  const openTransferModal = (student: BatchStudent) => {
    setTransferStudentObj(student);
    const eligibleBatches = batches.filter(
      b => b.id !== activeBatchForStudents?.id && b.available_seats > 0
    );
    if (eligibleBatches.length > 0) {
      setTargetBatchId(eligibleBatches[0].id);
    } else {
      setTargetBatchId('');
    }
  };

  const handleTransferSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBatchForStudents || !transferStudentObj || !targetBatchId) return;

    try {
      await transferStudentBetweenBatches(activeBatchForStudents.id, {
        student_id: transferStudentObj.id,
        target_batch_id: targetBatchId,
        transfer_reason: transferReason.trim(),
      });
      showSuccess('Transfer Complete', 'Student successfully transferred to new batch!');
      setTransferStudentObj(null);
      const students = await getBatchStudents(activeBatchForStudents.id);
      setEnrolledStudents(students);
      await loadAll();
    } catch (err: unknown) {
      showError('Transfer Failed', err instanceof Error ? err.message : 'Transfer failed');
    }
  };

  // Filtered Batches
  const filteredBatches = useMemo(() => {
    return batches.filter(b => {
      const matchSearch =
        !search.trim() ||
        b.name.toLowerCase().includes(search.toLowerCase()) ||
        b.code.toLowerCase().includes(search.toLowerCase()) ||
        (b.course_name && b.course_name.toLowerCase().includes(search.toLowerCase()));
      const matchCourse = selectedCourseFilter === 'All' || b.course_id === selectedCourseFilter;
      const matchStatus = selectedStatusFilter === 'All' || b.status.toLowerCase() === selectedStatusFilter.toLowerCase();
      return matchSearch && matchCourse && matchStatus;
    });
  }, [batches, search, selectedCourseFilter, selectedStatusFilter]);
  const batchesPagination = usePagination(filteredBatches);

  // Summary Metrics
  const summary = useMemo(() => {
    const totalCapacity = batches.reduce((acc, b) => acc + Number(b.capacity || 0), 0);
    const totalFilled = batches.reduce((acc, b) => acc + Number(b.filled_seats || 0), 0);
    const totalAvailable = Math.max(totalCapacity - totalFilled, 0);
    const occupancyRate = totalCapacity > 0 ? Math.round((totalFilled / totalCapacity) * 100) : 0;
    return { totalCapacity, totalFilled, totalAvailable, occupancyRate };
  }, [batches]);

  return (
    <>
      <PageMeta title="Batch Management | Admin Portal" />
      <main className="space-y-6">

        {/* Capacity & Occupancy Overview Cards */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-primary">
                <LuLayers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Active Batches</p>
                <h3 className="text-2xl font-bold text-default-900">{batches.length}</h3>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                <LuUsers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Total Seat Capacity</p>
                <h3 className="text-2xl font-bold text-purple-700">{summary.totalCapacity}</h3>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <LuUserCheck className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Enrolled Students</p>
                <h3 className="text-2xl font-bold text-emerald-700">{summary.totalFilled}</h3>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <LuChartBar className="size-6" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-default-500">Occupancy Rate</p>
                  <span className="text-xs font-bold text-amber-700">{summary.occupancyRate}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-default-100">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-500"
                    style={{ width: `${Math.min(summary.occupancyRate, 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>




        {/* Unified Toolbar: Search, Filters & Actions */}
        <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative w-full sm:w-80 shrink-0">
                  <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={e => {
                      setSearch(e.target.value);
                      batchesPagination.setPage(1);
                    }}
                    placeholder="Search batches by name, code or course..."
                    className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary focus:ring-0"
                  />
                </div>
              <SearchableSelect
                    value={selectedCourseFilter}
                    onChange={e => {
                      setSelectedCourseFilter(e.target.value);
                      batchesPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 outline-none"
                  >
                    <option value="All">All Courses</option>
                    {courses.map(crs => (
                      <option key={crs.id} value={crs.id}>{crs.name}</option>
                    ))}
                  </SearchableSelect>

                  <SearchableSelect
                    value={selectedStatusFilter}
                    onChange={e => {
                      setSelectedStatusFilter(e.target.value);
                      batchesPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm font-medium text-default-700 outline-none"
                  >
                    <option value="All">All Statuses</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="suspended">Suspended</option>
                  </SearchableSelect>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            {canAddBatch && (
                <Link
                  to="/academics/batches/create"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
                >
                  <LuPlus className="size-4" />
                  Create Batch
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-default-200">
          <button
            type="button"
            onClick={() => setActiveTab('batches')}
            className={`border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'batches'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            All Batches ({batches.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reports')}
            className={`border-b-2 px-5 py-3 text-sm font-semibold transition ${
              activeTab === 'reports'
                ? 'border-primary text-primary'
                : 'border-transparent text-default-500 hover:text-default-700'
            }`}
          >
            Capacity & Utilization Reports
          </button>
        </div>

        {/* TAB 1: BATCHES LIST OR INLINE ENROLLED ROSTER */}
        {activeTab === 'batches' && (
          activeBatchForStudents ? (
            <div className="space-y-6">
              {/* Header with Back Button */}
              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveBatchForStudents(null);
                        setShowEnrollPanel(false);
                        setTransferStudentObj(null);
                      }}
                      className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-blue-700 hover:underline"
                    >
                      <LuArrowLeft className="size-3.5" /> Back to All Batches
                    </button>
                    <h2 className="text-xl font-bold text-default-900">
                      Batch Enrolled Students: {activeBatchForStudents.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-default-500">
                      <span className="font-mono font-semibold text-primary">{activeBatchForStudents.code}</span>
                      <span>•</span>
                      <span>Course: {activeBatchForStudents.course_name || 'Standard Course'}</span>
                      <span>•</span>
                      <span className="font-semibold text-default-700">
                        {enrolledStudents.length} / {activeBatchForStudents.capacity} Seats Filled
                      </span>
                      <span className="text-emerald-600 font-medium">
                        ({Math.max(activeBatchForStudents.capacity - enrolledStudents.length, 0)} available)
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEnrollPanel(!showEnrollPanel)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90"
                    >
                      <LuPlus className="size-3.5" /> {showEnrollPanel ? 'Hide Form' : 'Enroll New Student'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline Enroll Student Form Panel (No Modal) */}
              {showEnrollPanel && (
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-default-900 mb-1">Direct Student Enrollment</h3>
                  <p className="text-xs text-default-500 mb-4">
                    Enroll a student directly into <span className="font-semibold">{activeBatchForStudents.name}</span>.
                  </p>
                  <form onSubmit={handleEnrollSubmit} className="space-y-4">
                    {eligibleStudents.length > 0 ? (
                      <div className="rounded-lg border border-blue-200 bg-white p-3">
                        <label className="block text-xs font-semibold text-blue-800 mb-1">
                          Select Admitted / Fee-Paid Candidates for {activeBatchForStudents.course_name || 'this Course'}
                        </label>
                        <SearchableSelect
                          value={selectedApplicationId}
                          onChange={e => handleSelectCandidate(e.target.value)}
                          className="w-full rounded-md border border-default-200 bg-white px-3 py-1.5 text-xs text-default-800 outline-none focus:border-primary"
                        >
                          <option value="">-- Manual Entry or Select Existing Candidate --</option>
                          {eligibleStudents.map((cand: any) => {
                            const isPaid =
                              (cand.payment_status && cand.payment_status.toLowerCase().includes('paid')) ||
                              Number(cand.paid_amount || 0) > 0;
                            return (
                              <option key={cand.id || cand.application_id} value={cand.id || cand.application_id}>
                                {cand.student_name} ({cand.application_no || 'No App No'}) • {cand.course_name || 'Course'}{' '}
                                {isPaid ? `• Paid ₹${Number(cand.paid_amount || 0).toLocaleString('en-IN')}` : `• ${cand.status}`}
                              </option>
                            );
                          })}
                        </SearchableSelect>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        No unallocated admitted/fee-paid candidates found for{' '}
                        <strong>{activeBatchForStudents.course_name || 'this course'}</strong>. To enroll an existing student into another course, use{' '}
                        <Link to="/students/all" className="font-semibold underline">Student Profile → Enroll in New Course</Link>.
                      </div>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label className="block text-xs font-semibold text-default-700 mb-1">Student Full Name *</label>
                        <input
                          type="text"
                          required
                          value={enrollStudentName}
                          onChange={e => setEnrollStudentName(e.target.value)}
                          placeholder="e.g. Rahul Sharma"
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-default-700 mb-1">Roll / Admission Number</label>
                        <input
                          type="text"
                          value={enrollRollNo}
                          onChange={e => setEnrollRollNo(e.target.value)}
                          placeholder="e.g. 2026-B1-01"
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-default-700 mb-1">Phone Number</label>
                        <input
                          type="tel"
                          value={enrollPhone}
                          onChange={e => setEnrollPhone(e.target.value)}
                          placeholder="+91..."
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-default-700 mb-1">Email Address</label>
                        <input
                          type="email"
                          value={enrollEmail}
                          onChange={e => setEnrollEmail(e.target.value)}
                          placeholder="student@example.com"
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowEnrollPanel(false)}
                        className="rounded-lg border border-default-200 bg-white px-3 py-1.5 text-xs font-medium text-default-600 hover:bg-default-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-primary/90"
                      >
                        Complete Enrollment
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Inline Transfer Student Panel (No Modal) */}
              {transferStudentObj && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-default-900 mb-1">Transfer Student Between Batches</h3>
                  <p className="text-xs text-default-600 mb-4">
                    Reassigning <span className="font-bold text-default-900">{transferStudentObj.student_name}</span> ({transferStudentObj.roll_number || 'No Roll'}) from {activeBatchForStudents.name} to another active batch.
                  </p>
                  <form onSubmit={handleTransferSubmit} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold text-default-700 mb-1">Destination Batch *</label>
                        <SearchableSelect
                          required
                          value={targetBatchId}
                          onChange={e => setTargetBatchId(e.target.value)}
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                        >
                          <option value="">Select Target Batch</option>
                          {batches
                            .filter(b => b.id !== activeBatchForStudents.id)
                            .map(b => (
                              <option key={b.id} value={b.id} disabled={b.available_seats <= 0}>
                                {b.name} ({b.code}) — {b.available_seats > 0 ? `${b.available_seats} seats free` : 'Batch Full'}
                              </option>
                            ))}
                        </SearchableSelect>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-default-700 mb-1">Reason for Transfer</label>
                        <input
                          type="text"
                          value={transferReason}
                          onChange={e => setTransferReason(e.target.value)}
                          placeholder="e.g. Student timetable conflict / parent request"
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-2 text-xs text-default-800 outline-none focus:border-primary"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setTransferStudentObj(null)}
                        className="rounded-lg border border-default-200 bg-white px-3 py-1.5 text-xs font-medium text-default-600 hover:bg-default-50"
                      >
                        Cancel Transfer
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-amber-700"
                      >
                        Execute Batch Transfer
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Enrolled Students Table */}
              <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-default-200 bg-default-50 px-5 py-3">
                  <div className="relative w-full sm:w-80 shrink-0">
                    <LuSearch className="absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-default-400" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={e => setStudentSearch(e.target.value)}
                      placeholder="Search students in batch..."
                      className="w-full rounded-lg border border-default-200 bg-white py-1.5 pe-3 ps-8 text-xs text-default-800 placeholder-default-400 outline-none focus:border-primary"
                    />
                  </div>
                  <span className="text-xs font-bold text-default-600">
                    Total Enrolled: {enrolledStudents.length}
                  </span>
                </div>

                {isLoadingStudents ? (
                  <div className="py-16 text-center text-sm text-default-500">Loading enrolled roster...</div>
                ) : enrolledStudents.length === 0 ? (
                  <div className="py-16 text-center">
                    <LuUsers className="mx-auto size-12 text-default-300" />
                    <h4 className="mt-3 text-base font-semibold text-default-700">No active students in this batch yet</h4>
                    <p className="text-xs text-default-500 mt-1 max-w-sm mx-auto">
                      Use the "Enroll New Student" button above to add students to this batch.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-5 py-3.5 text-start">Student Name</th>
                          <th className="px-4 py-3.5 text-start">Roll / Adm No</th>
                          <th className="px-4 py-3.5 text-start">Contact</th>
                          <th className="px-4 py-3.5 text-start">Fee Payment</th>
                          <th className="px-4 py-3.5 text-center">Enrolled Date</th>
                          <th className="px-4 py-3.5 text-center">Status</th>
                          <th className="px-4 py-3.5 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {enrolledStudents
                          .filter(st => {
                            const q = studentSearch.toLowerCase();
                            return (
                              !q ||
                              (st.student_name && st.student_name.toLowerCase().includes(q)) ||
                              (st.roll_number && st.roll_number.toLowerCase().includes(q)) ||
                              (st.admission_no && st.admission_no.toLowerCase().includes(q)) ||
                              (st.student_email && st.student_email.toLowerCase().includes(q)) ||
                              (st.student_phone && st.student_phone.toLowerCase().includes(q))
                            );
                          })
                          .map(st => {
                            const photo = getFullPhotoUrl(st.photo_url);
                            const paid = Number(st.paid_amount || 0);
                            const isInstallment = st.fee_plan === 'installment';

                            return (
                              <tr key={st.id} className="hover:bg-default-50/60 transition">
                                <td className="px-5 py-3.5 font-semibold text-default-900">
                                  <div className="flex items-center gap-3">
                                    {photo ? (
                                      <img
                                        src={photo}
                                        alt={st.student_name}
                                        className="size-8 rounded-full object-cover border border-default-200 shadow-2xs"
                                      />
                                    ) : (
                                      <span className="flex size-8 items-center justify-center rounded-full bg-blue-100 text-default-800 font-semibold text-xs">
                                        {st.student_name ? st.student_name.charAt(0).toUpperCase() : 'S'}
                                      </span>
                                    )}
                                    <div>
                                      <span>{st.student_name}</span>
                                      {st.admission_no && (
                                        <span className="block text-xs text-default-400">
                                          Admission: {st.admission_no}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-sm font-semibold text-default-700">
                                  <span className="">{st.roll_number || '—'}</span>
                                </td>
                                <td className="px-4 py-3.5 text-sm">
                                  <p className="text-default-800">{st.student_email || '—'}</p>
                                  <p className="text-default-500 ">{st.student_phone || ''}</p>
                                </td>
                                <td className="px-4 py-3.5 text-sm">
                                  {paid > 0 ? (
                                    <div>
                                      <span className="font-semibold text-emerald-600">
                                        ₹{paid.toLocaleString('en-IN')} Paid
                                      </span>
                                      <div>
                                        <span
                                          className={`inline-block mt-0.5 rounded px-1.5 py-0.2 text-xs font-semibold ${
                                            isInstallment ? 'bg-purple-100 text-default-700' : 'bg-primary/10 text-primary'
                                          }`}
                                        >
                                          {isInstallment
                                            ? `Installment (${st.installment_count || 1} Part)`
                                            : 'Full Payment'}
                                        </span>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-xs text-default-400 font-medium">Fee Pending</span>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 text-center text-sm text-default-500">
                                  {st.enrollment_date ? new Date(st.enrollment_date).toLocaleDateString() : '—'}
                                </td>
                                <td className="px-4 py-3.5 text-center">
                                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 capitalize border border-emerald-200">
                                    {paid > 0 ? 'Enrolled / Fee Paid' : st.status || 'Active'}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-end">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {st.application_id && (
                                      <Link
                                        to={`/students/admission/${encodeURIComponent(st.application_id)}`}
                                        className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-primary shadow-2xs hover:bg-blue-50 transition"
                                        title="View Admission Application"
                                      >
                                        <LuEye className="size-3.5" /> View
                                      </Link>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openTransferModal(st)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-amber-600 shadow-2xs hover:bg-amber-50 transition"
                                      title="Transfer to Another Batch"
                                    >
                                      <LuArrowRightLeft className="size-3.5 text-amber-600" /> Transfer
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
          <div className="space-y-4">
            {/* Batches Table */}
            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading batches...</div>
              ) : errorMsg ? (
                <div className="py-12 text-center text-sm text-rose-600">{errorMsg}</div>
              ) : filteredBatches.length === 0 ? (
                <div className="py-16 text-center">
                  <LuLayers className="mx-auto size-10 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No batches found</h3>
                  <p className="mt-1 text-sm text-default-500">Create batches under courses with seat capacities and schedules.</p>
                  <Link
                    to="/academics/batches/create"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
                  >
                    <LuPlus className="size-4" /> Create Batch
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Batch Details</th>
                        <th className="px-4 py-3.5 text-start">Branch</th>
                        <th className="px-4 py-3.5 text-start">Course & Class</th>
                        <th className="px-4 py-3.5 text-start">Subjects</th>
                        <th className="px-4 py-3.5 text-start">Schedule & Timing</th>
                        <th className="px-4 py-3.5 text-center">Capacity & Seats</th>
                        <th className="px-4 py-3.5 text-start">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {batchesPagination.pageItems.map(b => {
                        const statusClass = statusBadgeStyles[b.status.toLowerCase()] || 'bg-default-100 text-default-700';
                        const daysString = Array.isArray(b.days_of_week) && b.days_of_week.length > 0
                          ? b.days_of_week.map(d => dayNames[d - 1] || d).join(', ')
                          : 'Mon-Fri';
                        const pct = b.capacity > 0 ? Math.round((b.filled_seats / b.capacity) * 100) : 0;
                        const subjectCount = b.subjects?.length || 0;
                        return (
                          <tr key={b.id} className="transition hover:bg-default-50/60">
                            <td className="px-4 py-3.5">
                              <p className="font-semibold text-default-900">{b.name}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-medium text-default-800">{b.branch_name || 'Main / Unassigned'}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              <p className="font-medium text-default-800">{b.course_name || 'N/A'}</p>
                            </td>
                            <td className="px-4 py-3.5">
                              {subjectCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => setSubjectsBatch(b)}
                                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-default-800 hover:bg-blue-100"
                                  aria-label={`View ${subjectCount} subjects for ${b.name}`}
                                >
                                  <LuEye className="size-3.5" />
                                  {subjectCount}
                                </button>
                              ) : (
                                <span className="text-xs text-default-400">0</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-sm">
                              <div className="flex items-center gap-1 font-medium text-default-800">
                                <LuClock className="size-3 text-default-400" />
                                {b.start_time ? String(b.start_time).slice(0, 5) : '09:00'} - {b.end_time ? String(b.end_time).slice(0, 5) : '11:00'}
                              </div>
                              <p className="mt-0.5 text-[13px] text-default-500">{daysString}</p>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <div className="flex flex-col items-center">
                                <span className="font-semibold text-default-900">
                                  {b.filled_seats} / {b.capacity}
                                </span>
                                <span className="text-xs text-emerald-600 font-medium">
                                  ({b.available_seats} seats left)
                                </span>
                                <div className="mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-default-100">
                                  <div
                                    className={`h-full rounded-full ${pct >= 90 ? 'bg-rose-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                    style={{ width: `${Math.min(pct, 100)}%` }}
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass}`}>
                                {b.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                <Link
                                  to={`/academics/batches/view/${b.id}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                                  title="View Batch"
                                >
                                  <LuEye className="size-4" />
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleOpenStudents(b)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-default-200 bg-default-50 text-default-700 transition hover:bg-default-700 hover:text-white"
                                  title="View Students & Transfers"
                                >
                                  <LuUsers className="size-4" />
                                </button>
                                {canEditBatch && (
                                  <>
                                    <Link
                                      to={`/academics/batches/edit/${b.id}`}
                                      className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                      title="Edit Batch"
                                    >
                                  <LuPencil className="size-4" />
                                </Link>
                                  </>
                                )}
                                {canDeleteBatch && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBatch(b)}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Delete Batch"
                                  >
                                  <LuTrash2 className="size-4" />
                                </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                currentPage={batchesPagination.currentPage}
                pageSize={batchesPagination.pageSize}
                totalItems={batchesPagination.totalItems}
                onPageChange={batchesPagination.setPage}
              />
            </div>
          </div>
          )
        )}

        {/* TAB 3: CAPACITY & UTILISATION REPORTS */}
        {activeTab === 'reports' && reportData && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] font-medium uppercase text-default-500">Overall Seat Utilization</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-default-900">
                    {reportData.summary.overall_utilization}%
                  </span>
                  <span className="text-[13px] font-medium text-default-500">occupancy</span>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-default-100">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.min(Number(reportData.summary.overall_utilization), 100)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] font-medium uppercase text-default-500">Seat Distribution</p>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="text-default-600">Total Enrolled:</span>
                  <span className="font-semibold text-emerald-700">{reportData.summary.total_enrolled}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-sm">
                  <span className="text-default-600">Available Seats:</span>
                  <span className="font-semibold text-default-800">{reportData.summary.total_available}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-sm">
                  <span className="text-default-600">Total Capacity:</span>
                  <span className="font-semibold text-default-900">{reportData.summary.total_capacity}</span>
                </div>
              </div>

              <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                <p className="text-[13px] font-medium uppercase text-default-500">Batch Health</p>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="text-default-600">Ongoing Batches:</span>
                  <span className="font-semibold text-emerald-700">{reportData.summary.ongoing_batches}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-sm">
                  <span className="text-default-600">Upcoming Batches:</span>
                  <span className="font-semibold text-sky-700">{reportData.summary.upcoming_batches}</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-sm">
                  <span className="text-default-600">Completed Batches:</span>
                  <span className="font-semibold text-default-700">{reportData.summary.completed_batches}</span>
                </div>
              </div>
            </div>

            {/* Course-wise Breakdown Table */}
            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              <div className="border-b border-default-200 bg-default-50 px-4 py-3 font-semibold text-default-800">
                Course-wise Batch Utilization Breakdown
              </div>
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3 text-start">Course Name</th>
                    <th className="px-4 py-3 text-center">Batches</th>
                    <th className="px-4 py-3 text-center">Capacity</th>
                    <th className="px-4 py-3 text-center">Enrolled</th>
                    <th className="px-4 py-3 text-center">Available</th>
                    <th className="px-4 py-3 text-center">Utilization</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {reportData.course_breakdown.map(item => (
                    <tr key={item.course_id} className="hover:bg-default-50/60">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-default-900">{item.course_name}</span>
                        <span className="ms-2 text-xs text-default-600">({item.course_code})</span>
                      </td>
                      <td className="px-4 py-3 text-center font-medium">{item.batch_count}</td>
                      <td className="px-4 py-3 text-center font-medium">{item.total_capacity}</td>
                      <td className="px-4 py-3 text-center font-semibold text-emerald-700">{item.total_enrolled}</td>
                      <td className="px-4 py-3 text-center font-medium text-default-800">{item.total_available}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-default-800">
                          {item.utilization_rate}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subjectsBatch && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            role="presentation"
            onMouseDown={event => {
              if (event.target === event.currentTarget) setSubjectsBatch(null);
            }}
          >
            <div
              className="w-full max-w-md overflow-hidden rounded-xl border border-default-200 bg-white shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="batch-subjects-title"
            >
              <div className="flex items-start justify-between border-b border-default-200 px-5 py-4">
                <div>
                  <h2 id="batch-subjects-title" className="text-base font-semibold text-default-900">
                    Subjects for {subjectsBatch.name}
                  </h2>
                  <p className="mt-0.5 text-[13px] text-default-500">{subjectsBatch.code}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubjectsBatch(null)}
                  className="rounded-md p-1 text-default-500 hover:bg-default-100 hover:text-default-800"
                  aria-label="Close subjects list"
                >
                  <LuX className="size-4" />
                </button>
              </div>
              <div className="max-h-[60vh] overflow-y-auto p-4">
                <ul className="space-y-2">
                  {subjectsBatch.subjects?.map(subject => (
                    <li
                      key={subject.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-default-200 px-3 py-2"
                    >
                      <span className="text-sm font-medium text-default-800">{subject.name}</span>
                      {subject.code && (
                        <span className="shrink-0 rounded bg-default-100 px-2 py-0.5 text-xs text-default-600">
                          {subject.code}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex justify-end border-t border-default-200 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setSubjectsBatch(null)}
                  className="rounded-lg border border-default-200 px-3 py-1.5 text-sm font-medium text-default-700 hover:bg-default-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DELETE CONFIRMATION MODALS (THEME-ALIGNED) */}
        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetBatch)}
          onClose={() => setDeleteTargetBatch(null)}
          onConfirm={confirmDeleteBatch}
          title="Are you sure?"
          description={
            deleteTargetBatch
              ? `Are you certain you want to delete batch "${deleteTargetBatch.name}" (${deleteTargetBatch.code})?`
              : 'Are you certain you want to delete this record?'
          }
          isLoading={isDeleting}
        />
      </main>
    </>
  );
};

export default BatchManagement;
