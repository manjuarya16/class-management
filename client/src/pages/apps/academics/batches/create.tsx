import { useState, useEffect, useMemo, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuBookMarked,

  LuClock,
  LuFileText,
  LuLayers,
  LuSave,
  LuUsers,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { useBatchStore } from '@/store';
const getBatchById = (id: string) => useBatchStore.getState().fetchBatchById(id);
const createBatch = (data: Parameters<ReturnType<typeof useBatchStore.getState>['createBatch']>[0]) => useBatchStore.getState().createBatch(data);
const updateBatch = (id: string, data: Parameters<ReturnType<typeof useBatchStore.getState>['updateBatch']>[1]) => useBatchStore.getState().updateBatch(id, data);
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { getUsers } from '@/store/userRoleStore';
import type { UserItem } from '@/interfaces/userRoleInterface';
import { usePermissions } from '@/utils/permissions';

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'course-class-selection', title: '1. Branch & Course Selection', icon: LuBookOpen },
  { id: 'batch-identity', title: '2. Batch Identity & Code', icon: LuLayers },
  { id: 'capacity-allocation', title: '3. Capacity & Facilities', icon: LuUsers },
  { id: 'subject-assignment', title: '4. Subject Assignment', icon: LuBookMarked },
  { id: 'schedule-timings', title: '5. Schedule & Days of Operation', icon: LuClock },
  { id: 'batch-remarks', title: '6. Guidelines & Remarks', icon: LuFileText },
];

const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const buildDefaultBatchCode = (courseCode?: string): string => {
  const prefix = (courseCode || 'BAT').trim().toUpperCase() || 'BAT';
  const year = new Date().getFullYear();
  const rand = Math.floor(10 + Math.random() * 90);
  return `${prefix}-${year}-B${rand}`;
};

const BatchCreate = () => {
  const navigate = useNavigate();
  const { batchId } = useParams<{ batchId?: string }>();
  const isEditing = Boolean(batchId);
  const { isBranchRestricted, branchIds } = usePermissions();

  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [showAllSubjects, setShowAllSubjects] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Form Fields
  const [name, setName] = useState('');
  const [code, setCode] = useState(() => (batchId ? '' : buildDefaultBatchCode()));
  const [branchId, setBranchId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [capacity, setCapacity] = useState(30);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [classroom, setClassroom] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [availableTeachers, setAvailableTeachers] = useState<UserItem[]>([]);
  const [admissionOpen, setAdmissionOpen] = useState(true);
  const [status, setStatus] = useState<string>('Upcoming');
  const [remarks, setRemarks] = useState('');

const courseMatchesBranch = (course: Course, selectedBranchId: string): boolean => {
  if (!selectedBranchId) return true;
  const courseBranchIds = new Set<string>();
  if (course.branch_id) courseBranchIds.add(course.branch_id);
  if (Array.isArray(course.branch_ids)) {
    course.branch_ids.forEach(bid => {
      if (bid) courseBranchIds.add(bid);
    });
  }
  if (Array.isArray(course.branches)) {
    course.branches.forEach(br => {
      if (br?.id) courseBranchIds.add(br.id);
    });
  }
  return courseBranchIds.has(selectedBranchId);
};

  useEffect(() => {
    setIsLoading(true);
    Promise.all([
      getBranches({ for_dropdown: true }).catch(() => []),
      getCourses({ for_admission: true }).then((list) =>
        list.filter((c) => String(c.status || 'active').trim().toLowerCase() === 'active'),
      ),
      getSubjects({ active_only: true }).then((list) =>
        list.filter((s) => String(s.status || 'active').trim().toLowerCase() === 'active'),
      ),
    ])
      .then(([bList, cList, sList]) => {
        setBranches(bList);
        const mainBranch = bList.find(b => b.is_main) || bList[0];
        const preferredBranchId =
          !batchId && bList.length > 0 && !branchId
            ? (isBranchRestricted && branchIds[0]) ? branchIds[0] : mainBranch.id
            : branchId;
        if (!batchId && bList.length > 0 && !branchId) {
          setBranchId(preferredBranchId);
        }
        setCourses(cList);
        setAllSubjects(sList);
        const initialMatchingCourses = cList.filter(c => courseMatchesBranch(c, preferredBranchId));
        if (!batchId && initialMatchingCourses.length > 0 && !courseId) {
          setCourseId(initialMatchingCourses[0].id);
          setCode(buildDefaultBatchCode(initialMatchingCourses[0].code));
          const defaultSubjects = Array.isArray(initialMatchingCourses[0].subjects)
            ? initialMatchingCourses[0].subjects.map(s => s.id)
            : [];
          setSelectedSubjects(defaultSubjects);
        }

        if (batchId) {
          return getBatchById(batchId).then(batch => {
            if (batch) {
              setName(batch.name);
              setCode(batch.code);
              setBranchId(batch.branch_id || '');
              setCourseId(batch.course_id);
              setCapacity(batch.capacity);
              setStartDate(batch.start_date ? String(batch.start_date).slice(0, 10) : '');
              setEndDate(batch.end_date ? String(batch.end_date).slice(0, 10) : '');
              setStartTime(batch.start_time ? String(batch.start_time).slice(0, 5) : '09:00');
              setEndTime(batch.end_time ? String(batch.end_time).slice(0, 5) : '11:00');
              setDaysOfWeek(Array.isArray(batch.days_of_week) && batch.days_of_week.length > 0 ? batch.days_of_week : [1, 2, 3, 4, 5]);
              setClassroom(batch.classroom || '');
              setTeacherName(batch.teacher_name || '');
              setTeacherId(batch.teacher_id || null);
              if (Array.isArray(batch.subject_ids)) {
                setSelectedSubjects(batch.subject_ids);
              }
              setAdmissionOpen(batch.admission_open);
              setStatus(batch.status);
              setRemarks(batch.remarks || '');
            }
          });
        }
      })
      .catch(console.error)
      .finally(() => setIsLoading(false));
  }, [batchId]);

  // Load teachers scoped by selected branch
  useEffect(() => {
    getUsers({ for_dropdown: true, branch_id: branchId || undefined })
      .then((uList) => setAvailableTeachers(uList || []))
      .catch(() => setAvailableTeachers([]));
  }, [branchId]);

  const filteredCourses = useMemo(() => {
    const matched = courses.filter(c => courseMatchesBranch(c, branchId));
    if (isEditing && courseId && !matched.some(c => c.id === courseId)) {
      const current = courses.find(c => c.id === courseId);
      if (current) return [current, ...matched];
    }
    return matched;
  }, [courses, branchId, isEditing, courseId]);

  const selectedCourse = useMemo(
    () => courses.find(c => c.id === courseId) || null,
    [courses, courseId],
  );

  const courseSubjects = useMemo(
    () => (Array.isArray(selectedCourse?.subjects) ? selectedCourse.subjects : []),
    [selectedCourse],
  );

  const displayedSubjects = useMemo(() => {
    if (showAllSubjects) return allSubjects;
    const courseSubMap = new Map(courseSubjects.map(s => [s.id, s]));
    const savedExtra = allSubjects.filter(
      s => selectedSubjects.includes(s.id) && !courseSubMap.has(s.id),
    );
    return [
      ...courseSubjects.map(cs => {
        const master = allSubjects.find(s => s.id === cs.id);
        return {
          id: cs.id,
          code: cs.code,
          name: cs.name,
          type: (cs.type as Subject['type']) || master?.type || 'Core',
          credits: cs.credits ?? master?.credits ?? 0,
          status: master?.status || 'active',
          is_course_subject: true,
        };
      }),
      ...savedExtra.map(s => ({ ...s, is_course_subject: false })),
    ];
  }, [showAllSubjects, allSubjects, courseSubjects, selectedSubjects]);

  const handleCourseChange = (nextCourseId: string) => {
    setCourseId(nextCourseId);
    const nextCourse = courses.find(c => c.id === nextCourseId);
    if (!isEditing) {
      setCode(buildDefaultBatchCode(nextCourse?.code));
    }
    const nextIds = Array.isArray(nextCourse?.subjects)
      ? nextCourse.subjects.map(s => s.id)
      : [];
    setSelectedSubjects(nextIds);
  };

  const handleBranchChange = (nextBranchId: string) => {
    setBranchId(nextBranchId);
    const nextMatching = courses.filter(c => courseMatchesBranch(c, nextBranchId));
    if (!nextMatching.some(c => c.id === courseId)) {
      handleCourseChange(nextMatching[0]?.id || '');
    }
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!name.trim() || !courseId) {
      showWarning('Required Fields', 'Batch name and target course are required');
      return;
    }
    if (name.trim().length < 2 || name.trim().length > 200) {
      showWarning('Invalid Batch Name', 'Batch name must be between 2 and 200 characters.');
      return;
    }
    if (Number(capacity) < 1 || Number(capacity) > 100000 || !Number.isInteger(Number(capacity))) {
      showWarning('Invalid Capacity', 'Enter a whole-number capacity between 1 and 100,000.');
      return;
    }
    if (startDate && endDate && startDate > endDate) {
      showWarning('Invalid Batch Dates', 'Expected end date must be on or after the start date.');
      return;
    }
    if (startTime && endTime && endTime <= startTime) {
      showWarning('Invalid Batch Times', 'End time must be after start time.');
      return;
    }

    setIsSubmitting(true);
    try {
      const matchedTeacher = availableTeachers.find(
        (u) => u.name.trim().toLowerCase() === teacherName.trim().toLowerCase(),
      );
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        branch_id: branchId || null,
        course_id: courseId,
        capacity: Number(capacity),
        start_date: startDate || null,
        end_date: endDate || null,
        start_time: startTime || null,
        end_time: endTime || null,
        days_of_week: daysOfWeek,
        classroom: classroom.trim(),
        teacher_name: teacherName.trim(),
        teacher_id: matchedTeacher?.id || teacherId || null,
        subject_ids: selectedSubjects,
        admission_open: admissionOpen,
        status,
        remarks: remarks.trim(),
      };

      if (isEditing && batchId) {
        await updateBatch(batchId, payload);
        void showSuccess('Batch Updated', 'Batch updated successfully!');
      } else {
        await createBatch(payload);
        void showSuccess('Batch Created', 'Batch created successfully!');
      }
      navigate('/academics/batches');
    } catch (err: unknown) {
      showError('Error saving batch', err instanceof Error ? err.message : 'Error saving batch');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit Batch' : 'Create Batch'} | Academics`} />
      <main className="space-y-6">
        {/* Top Header & Breadcrumb */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/academics/batches"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              Back to Batches
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSubmit()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSave className="size-4" />
              {isSubmitting ? 'Saving...' : isEditing ? 'Update Batch' : 'Create Batch'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="card p-12 text-center text-sm text-default-500">Loading batch details...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={formSections}
              activeSection={activeSection}
              onSelect={goToSection}
            />

            {/* Right Main Form */}
            <form onSubmit={handleSubmit} className="min-w-0">
              {/* SECTION 1: COURSE & CLASS COHORT */}
              {activeSection === formSections[0].id && (
              <FormSection {...formSections[0]}>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Branch / Campus <span className="text-rose-500">*</span>
                    </label>
                    <SearchableSelect
                      value={branchId}
                      onChange={e => handleBranchChange(e.target.value)}
                      disabled={isBranchRestricted && branchIds.length <= 1}
                      className={inputClass}
                    >
                      {!isBranchRestricted && <option value="">Select Branch / All Campuses</option>}
                      {branches.map(br => (
                        <option key={br.id} value={br.id}>
                          {br.name} ({br.code})
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Target Course <span className="text-rose-500">*</span>
                    </label>
                    <SearchableSelect
                      required
                      value={courseId}
                      onChange={e => handleCourseChange(e.target.value)}
                      className={inputClass}
                    >
                      {filteredCourses.length === 0 ? (
                        <option value="">No courses assigned to this branch</option>
                      ) : (
                        filteredCourses.map(crs => (
                          <option key={crs.id} value={crs.id}>
                            {crs.name} ({crs.code}) — {crs.level}
                          </option>
                        ))
                      )}
                    </SearchableSelect>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 2: BATCH IDENTITY & CODE */}
              {activeSection === formSections[1].id && (
              <FormSection {...formSections[1]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Batch Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Morning Batch 2026 - A"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Batch Code <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={code}
                      readOnly
                      disabled
                      placeholder="Auto-generated (e.g. BSC-2026-B12)"
                      className={`${inputClass} font-mono bg-default-100 text-default-600 cursor-not-allowed`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Batch Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={e => setStatus(e.target.value)}
                      className={inputClass}
                    >
                      <option value="Upcoming">Upcoming</option>
                      <option value="Ongoing">Ongoing</option>
                      <option value="Completed">Completed</option>
                      <option value="Suspended">Suspended</option>
                      <option value="Cancelled">Cancelled</option>
                    </SearchableSelect>
                  </div>

                  <div className="flex items-center pt-6">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-default-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={admissionOpen}
                        onChange={e => setAdmissionOpen(e.target.checked)}
                        className="rounded border-default-300 text-primary focus:ring-primary"
                      />
                      Admission Open for this Batch
                    </label>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={1} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 3: CAPACITY & FACILITIES */}
              {activeSection === formSections[2].id && (
              <FormSection {...formSections[2]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Total Seat Capacity <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={100000}
                      value={capacity}
                      onChange={e => setCapacity(parseInt(e.target.value, 10) || 1)}
                      className={inputClass}
                    />
                    <p className="mt-1 text-[11px] text-default-500">Maximum students accepted into this batch.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Assigned Teacher / Instructor {branchId ? '(Branch Scoped)' : ''}
                    </label>
                    <input
                      type="text"
                      maxLength={150}
                      list="teacher-suggestions"
                      value={teacherName}
                      onChange={e => {
                        const val = e.target.value;
                        setTeacherName(val);
                        const match = availableTeachers.find((u) => u.name.toLowerCase() === val.trim().toLowerCase());
                        setTeacherId(match?.id || null);
                      }}
                      placeholder="Select or type branch teacher name"
                      className={inputClass}
                    />
                    <datalist id="teacher-suggestions">
                      {availableTeachers.map(u => (
                        <option key={u.id} value={u.name}>
                          {u.role_name ? `${u.name} (${u.role_name})` : u.name}
                        </option>
                      ))}
                    </datalist>
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={2} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 4: SUBJECT ASSIGNMENT */}
              {activeSection === formSections[3].id && (
              <FormSection {...formSections[3]}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-default-600">
                      Showing subjects assigned to{' '}
                      <strong className="text-default-900">
                        {selectedCourse ? `${selectedCourse.name} (${selectedCourse.code})` : 'selected course'}
                      </strong>
                      {courseSubjects.length > 0 && ` (${courseSubjects.length} mapped)`}.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {displayedSubjects.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setSelectedSubjects(displayedSubjects.map(s => s.id))}
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedSubjects([])}
                          className="text-xs font-medium text-default-500 hover:underline"
                        >
                          Clear
                        </button>
                      </>
                    )}
                    <label className="inline-flex items-center gap-1.5 text-xs text-default-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showAllSubjects}
                        onChange={e => setShowAllSubjects(e.target.checked)}
                        className="rounded border-default-300 text-primary focus:ring-primary"
                      />
                      Show all institute subjects
                    </label>
                    <Link
                      to={courseId ? `/academics/courses/edit/${courseId}` : '/academics/subjects'}
                      target="_blank"
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      + Manage Course Subjects
                    </Link>
                  </div>
                </div>

                {displayedSubjects.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-default-300 bg-default-50 p-5 text-center space-y-2">
                    <p className="text-xs text-default-600">
                      No subjects are currently assigned to{' '}
                      <strong>{selectedCourse?.name || 'this course'}</strong>.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2">
                      {courseId && (
                        <Link
                          to={`/academics/courses/edit/${courseId}`}
                          target="_blank"
                          className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white hover:bg-primary/90"
                        >
                          Assign Subjects to Course
                        </Link>
                      )}
                      {allSubjects.length > 0 && !showAllSubjects && (
                        <button
                          type="button"
                          onClick={() => setShowAllSubjects(true)}
                          className="inline-flex items-center rounded-md border border-default-300 bg-white px-3 py-1.5 text-xs font-medium text-default-700 hover:bg-default-100"
                        >
                          Browse All Master Subjects ({allSubjects.length})
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {displayedSubjects.map(sub => {
                      const isChecked = selectedSubjects.includes(sub.id);
                      return (
                        <label
                          key={sub.id}
                          className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition ${
                            isChecked
                              ? 'border-primary bg-blue-50/50 ring-1 ring-blue-600/20'
                              : 'border-default-200 bg-white hover:bg-default-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedSubjects(prev =>
                                prev.includes(sub.id) ? prev.filter(id => id !== sub.id) : [...prev, sub.id]
                              );
                            }}
                            className="mt-0.5 rounded border-default-300 text-primary focus:ring-primary"
                          />
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-sm text-default-900">{sub.name}</span>
                              <span className="font-mono text-xs font-bold text-primary">{sub.code}</span>
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-xs text-default-500">
                              <span className="rounded bg-default-100 px-1.5 py-0.5 text-[10px] font-semibold text-default-700">
                                {sub.type}
                              </span>
                              <span>{sub.credits} Credits</span>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
                <FormStepFooter sections={formSections} stepIndex={3} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 5: SCHEDULE & TIMINGS */}
              {activeSection === formSections[4].id && (
              <FormSection {...formSections[4]}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Start Date</label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Expected End Date</label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Daily Start Time</label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={e => setStartTime(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Daily End Time</label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={e => setEndTime(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-default-700 mb-2">
                    Days of Operation (Monday - Sunday)
                  </label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
                    {dayNames.map((day, idx) => {
                      const dayNum = idx + 1;
                      const isSelected = daysOfWeek.includes(dayNum);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setDaysOfWeek(prev => prev.filter(d => d !== dayNum));
                            } else {
                              setDaysOfWeek(prev => [...prev, dayNum]);
                            }
                          }}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition text-center ${
                            isSelected
                              ? 'border-primary bg-primary text-white shadow-sm'
                              : 'border-default-200 bg-white text-default-700 hover:bg-default-50'
                          }`}
                        >
                          {day.slice(0, 3)}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <FormStepFooter sections={formSections} stepIndex={4} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 6: GUIDELINES & REMARKS */}
              {activeSection === formSections[5].id && (
              <FormSection {...formSections[5]}>
                <div>
                  <label className="block text-xs font-semibold text-default-700">Batch Remarks & Guidelines</label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={remarks}
                    onChange={e => setRemarks(e.target.value)}
                    placeholder="Notes regarding class timings, lab sessions, prerequisites, or special instructions..."
                    className={inputClass}
                  />
                </div>
                <FormStepFooter
                  sections={formSections}
                  stepIndex={5}
                  onSelect={goToSection}
                  finalActions={
                    <>
                      <Link
                        to="/academics/batches"
                        className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-xs hover:bg-default-50"
                      >
                        Cancel
                      </Link>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90 disabled:opacity-50"
                      >
                        {isSubmitting ? 'Saving Batch...' : isEditing ? 'Update Batch' : 'Create Batch'}
                      </button>
                    </>
                  }
                />
              </FormSection>
              )}
            </form>
          </div>
        )}
      </main>
    </>
  );
};

export default BatchCreate;
