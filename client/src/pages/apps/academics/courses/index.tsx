import { useEffect, useState, useMemo } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  LuBookOpen,

  LuPlus,
  LuSearch,
  LuPencil,
  LuTrash2,
  LuClock,
  LuLayers,
  LuGraduationCap,
  LuUsers,
  LuTags,
  LuArrowLeft,
  LuCircleCheck,
  LuEye,
  LuBookMarked,
  LuArrowUpDown,
  LuRefreshCw,
} from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import DeleteConfirmModal from '@/components/DeleteConfirmModal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { MultiSelectAutocomplete, type MultiSelectOption } from '@/components/MultiSelectAutocomplete';
import { type Course, type Subject, type CourseCategory, type AcademicLevel, type FeeType, type CourseStudentReport, type CourseEnrolledStudent } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const updateCourse = (id: string, data: Parameters<ReturnType<typeof useCourseStore.getState>['updateCourse']>[1]) => useCourseStore.getState().updateCourse(id, data);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
const getCourseCategories = () => useCourseStore.getState().fetchCourseCategories();
const deleteCourseCategory = (id: string) => useCourseStore.getState().deleteCourseCategory(id);
const getAcademicLevels = () => useCourseStore.getState().fetchAcademicLevels();
const createAcademicLevel = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createAcademicLevel']>[0]) => useCourseStore.getState().createAcademicLevel(data);
const updateAcademicLevel = (id: string, data: Parameters<ReturnType<typeof useCourseStore.getState>['updateAcademicLevel']>[1]) => useCourseStore.getState().updateAcademicLevel(id, data);
const deleteAcademicLevel = (id: string) => useCourseStore.getState().deleteAcademicLevel(id);
const getFeeTypes = () => useCourseStore.getState().fetchFeeTypes();
const createFeeType = (data: Parameters<ReturnType<typeof useCourseStore.getState>['createFeeType']>[0]) => useCourseStore.getState().createFeeType(data);
const updateFeeType = (id: string, data: Parameters<ReturnType<typeof useCourseStore.getState>['updateFeeType']>[1]) => useCourseStore.getState().updateFeeType(id, data);
const deleteFeeType = (id: string) => useCourseStore.getState().deleteFeeType(id);
const deleteCourse = (id: string) => useCourseStore.getState().deleteCourse(id);
const getCourseStudentReport = () => useCourseStore.getState().fetchCourseStudentReport();
const getCourseStudents = (courseId: string) => useCourseStore.getState().fetchCourseStudents(courseId);

const statusBadges: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  inactive: 'bg-amber-100 text-amber-800 border-amber-200',
  discontinued: 'bg-rose-100 text-rose-800 border-rose-200',
};

type ActiveCoursesTab = 'courses' | 'categories' | 'levels' | 'fee_types' | 'reports';

const COURSES_TAB_PATHS: Record<ActiveCoursesTab, string> = {
  courses: '/academics/courses',
  categories: '/academics/courses/categories',
  levels: '/academics/courses/levels',
  fee_types: '/academics/courses/fee-types',
  reports: '/academics/courses/reports',
};

const parseCoursesTabFromPath = (pathname: string, queryTab: string | null): ActiveCoursesTab => {
  if (pathname.endsWith('/categories')) return 'categories';
  if (pathname.endsWith('/levels')) return 'levels';
  if (pathname.endsWith('/fee-types') || pathname.endsWith('/fee_types')) return 'fee_types';
  if (pathname.endsWith('/reports')) return 'reports';
  if (queryTab === 'categories' || queryTab === 'levels' || queryTab === 'fee_types' || queryTab === 'reports') {
    return queryTab;
  }
  return 'courses';
};

const CourseManagement = ({ initialTab }: { initialTab?: ActiveCoursesTab }) => {
  const { can } = usePermissions();
  const canAddCourse = can('courses', 'can_add');
  const canEditCourse = can('courses', 'can_edit');
  const canDeleteCourse = can('courses', 'can_delete');
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ActiveCoursesTab>(
    () => initialTab || parseCoursesTabFromPath(location.pathname, searchParams.get('tab')),
  );

  useEffect(() => {
    setActiveTab(initialTab || parseCoursesTabFromPath(location.pathname, searchParams.get('tab')));
  }, [initialTab, location.pathname, searchParams]);

  const [courses, setCourses] = useState<Course[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [allSubjects, setAllSubjects] = useState<Subject[]>([]);
  const [categories, setCategories] = useState<CourseCategory[]>([]);
  const [academicLevels, setAcademicLevels] = useState<AcademicLevel[]>([]);
  const [feeTypes, setFeeTypes] = useState<FeeType[]>([]);
  const [studentReport, setStudentReport] = useState<CourseStudentReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Student Roster View (Dedicated inline listing, no modal)
  const [selectedCourseForStudents, setSelectedCourseForStudents] = useState<Course | null>(null);
  const [courseStudents, setCourseStudents] = useState<CourseEnrolledStudent[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [reportSearch, setReportSearch] = useState('');

  // Filters for Courses
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedBranch, setSelectedBranch] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');

  // Filters & Form state for Categories / Levels / Fee Types
  const [categorySearch, setCategorySearch] = useState('');
  const [lookupSearch, setLookupSearch] = useState('');
  const [lookupStatusFilter, setLookupStatusFilter] = useState('All');
  const [lookupSortOrder, setLookupSortOrder] = useState<'name-asc' | 'name-desc'>('name-asc');
  const [lookupForm, setLookupForm] = useState<{
    kind: 'levels' | 'fee_types';
    id?: string;
    name: string;
    description: string;
    status: 'Active' | 'Inactive';
  } | null>(null);
  const [isSavingLookup, setIsSavingLookup] = useState(false);

  // Delete Confirmation Modal States
  const [deleteTargetCourse, setDeleteTargetCourse] = useState<Course | null>(null);
  const [deleteTargetCategory, setDeleteTargetCategory] = useState<CourseCategory | null>(null);
  const [deleteTargetLookup, setDeleteTargetLookup] = useState<{
    kind: 'levels' | 'fee_types';
    id: string;
    name: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editingBranchCourseId, setEditingBranchCourseId] = useState<string | null>(null);
  const [editingBranchIds, setEditingBranchIds] = useState<string[]>([]);
  const [isSavingBranches, setIsSavingBranches] = useState(false);

  // Course Subjects Inline View
  const [selectedCourseForSubjects, setSelectedCourseForSubjects] = useState<Course | null>(null);
  const [courseSubjectSearch, setCourseSubjectSearch] = useState('');
  const [selectedCourseSubjectIds, setSelectedCourseSubjectIds] = useState<string[]>([]);
  const [isSavingCourseSubjects, setIsSavingCourseSubjects] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [cList, bList, sList, catList, lvlList, ftList, rep] = await Promise.all([
        getCourses(),
        getBranches({ for_dropdown: true }).catch(() => []),
        getSubjects({ active_only: true }).catch(() => []),
        getCourseCategories(),
        getAcademicLevels().catch(() => []),
        getFeeTypes().catch(() => []),
        getCourseStudentReport().catch(() => null),
      ]);
      setCourses(cList);
      setBranches(bList);
      setAllSubjects(sList);
      setCategories(catList);
      setAcademicLevels(lvlList);
      setFeeTypes(ftList);
      if (rep) setStudentReport(rep);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load course management data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Sync tab from URL if changed externally
  useEffect(() => {
    const nextTab = initialTab || parseCoursesTabFromPath(location.pathname, searchParams.get('tab'));
    if (nextTab !== activeTab) {
      setActiveTab(nextTab);
    }
  }, [initialTab, location.pathname, searchParams]);

  const handleTabChange = (tab: ActiveCoursesTab) => {
    setActiveTab(tab);
    setLookupForm(null);
    setLookupSearch('');
    navigate(COURSES_TAB_PATHS[tab]);
  };

  const handleOpenCourseStudents = async (course: Course | { id: string; name: string; code?: string }) => {
    setActiveTab('reports');
    navigate(COURSES_TAB_PATHS.reports);
    setSelectedCourseForStudents(course as Course);
    setIsLoadingStudents(true);
    setStudentSearch('');
    try {
      const list = await getCourseStudents(course.id);
      setCourseStudents(list || []);
    } catch (err) {
      console.error('Failed to load students for course', err);
      setCourseStudents([]);
    } finally {
      setIsLoadingStudents(false);
    }
  };

  // Course Actions
  const handleDeleteCourse = (course: Course) => {
    setDeleteTargetCourse(course);
  };

  const confirmDeleteCourse = async () => {
    if (!deleteTargetCourse) return;
    setIsDeleting(true);
    try {
      await deleteCourse(deleteTargetCourse.id);
      showSuccess('Course Removed', `"${deleteTargetCourse.name}" has been removed/discontinued.`);
      setDeleteTargetCourse(null);
      await loadData();
    } catch (err: unknown) {
      const msg = (err as any)?.response?.data?.message || (err instanceof Error ? err.message : 'Failed to delete course');
      setDeleteTargetCourse(null);
      showError('Cannot Delete Course', msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteCategory = (cat: CourseCategory) => {
    const courseCount = Number(cat.course_count || 0);
    if (courseCount > 0) {
      showWarning(
        'Cannot Delete Category',
        `Category "${cat.name}" currently has ${courseCount} associated course(s). Please reassign the courses first.`
      );
      return;
    }
    setDeleteTargetCategory(cat);
  };

  const confirmDeleteCategory = async () => {
    if (!deleteTargetCategory) return;
    setIsDeleting(true);
    try {
      await deleteCourseCategory(deleteTargetCategory.id);
      setCategories(prev => prev.filter(c => c.id !== deleteTargetCategory.id));
      showSuccess('Category Deleted', `Category "${deleteTargetCategory.name}" deleted successfully.`);
      setDeleteTargetCategory(null);
    } catch (err: unknown) {
      showError('Error deleting category', err instanceof Error ? err.message : 'Failed to delete category');
    } finally {
      setIsDeleting(false);
    }
  };

  const getDirectCourseBranchIds = (course: Course): string[] => {
    if (Array.isArray(course.branch_ids) && course.branch_ids.length > 0) {
      return course.branch_ids;
    }
    return course.branch_id ? [course.branch_id] : [];
  };

  const handleStartEditBranches = (course: Course) => {
    setEditingBranchCourseId(course.id);
    setEditingBranchIds(getDirectCourseBranchIds(course));
  };

  const handleSaveBranches = async (course: Course) => {
    setIsSavingBranches(true);
    try {
      await updateCourse(course.id, {
        branch_ids: editingBranchIds,
        branch_id: editingBranchIds.length === 1 ? editingBranchIds[0] : null,
      });
      const updatedCourses = await getCourses();
      setCourses(updatedCourses);
      setEditingBranchCourseId(null);
      showSuccess(
        'Branches Updated',
        editingBranchIds.length === 0
          ? `"${course.name}" is now available across all branches.`
          : `Branch assignment updated for "${course.name}".`,
      );
    } catch (err: unknown) {
      showError('Error updating branches', err instanceof Error ? err.message : 'Failed to update branches');
    } finally {
      setIsSavingBranches(false);
    }
  };

  const handleOpenCourseSubjects = (course: Course) => {
    setSelectedCourseForSubjects(course);
    setSelectedCourseSubjectIds((course.subjects || []).map(s => s.id));
    setCourseSubjectSearch('');
  };

  const handleSaveCourseSubjects = async () => {
    if (!selectedCourseForSubjects) return;
    setIsSavingCourseSubjects(true);
    try {
      await updateCourse(selectedCourseForSubjects.id, {
        subject_ids: selectedCourseSubjectIds,
      });
      const updatedCourses = await getCourses();
      setCourses(updatedCourses);
      const refreshed = updatedCourses.find(c => c.id === selectedCourseForSubjects.id) || null;
      setSelectedCourseForSubjects(refreshed);
      if (refreshed) {
        setSelectedCourseSubjectIds((refreshed.subjects || []).map(s => s.id));
      }
      showSuccess('Subjects Updated', `Subject assignments updated for "${selectedCourseForSubjects.name}".`);
    } catch (err: unknown) {
      showError('Error updating subjects', err instanceof Error ? err.message : 'Failed to update course subjects');
    } finally {
      setIsSavingCourseSubjects(false);
    }
  };

  const handleUnassignSubjectFromCourse = async (subjectId: string, subjectName: string) => {
    if (!selectedCourseForSubjects) return;
    const nextIds = (selectedCourseForSubjects.subjects || [])
      .map(s => s.id)
      .filter(id => id !== subjectId);
    setIsSavingCourseSubjects(true);
    try {
      await updateCourse(selectedCourseForSubjects.id, {
        subject_ids: nextIds,
      });
      const updatedCourses = await getCourses();
      setCourses(updatedCourses);
      const refreshed = updatedCourses.find(c => c.id === selectedCourseForSubjects.id) || null;
      setSelectedCourseForSubjects(refreshed);
      setSelectedCourseSubjectIds(nextIds);
      showSuccess('Subject Unassigned', `Removed "${subjectName}" from "${selectedCourseForSubjects.name}".`);
    } catch (err: unknown) {
      showError('Error unassigning subject', err instanceof Error ? err.message : 'Failed to unassign subject');
    } finally {
      setIsSavingCourseSubjects(false);
    }
  };

  // Filtered courses
  const filteredCourses = useMemo(() => {
    return courses.filter(c => {
      const matchSearch =
        !search.trim() ||
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.code.toLowerCase().includes(search.toLowerCase());
      const matchCat = selectedCategory === 'All' || c.category === selectedCategory;
      const courseBranchIds = new Set<string>(getDirectCourseBranchIds(c));
      if (Array.isArray(c.branches)) {
        c.branches.forEach(b => {
          if (b?.id) courseBranchIds.add(b.id);
        });
      }
      const matchBranch = selectedBranch === 'All' || courseBranchIds.has(selectedBranch);
      const matchStatus = selectedStatus === 'All' || c.status.toLowerCase() === selectedStatus.toLowerCase();
      return matchSearch && matchCat && matchBranch && matchStatus;
    });
  }, [courses, search, selectedCategory, selectedBranch, selectedStatus]);

  // Filtered categories
  const filteredCategories = useMemo(() => {
    return categories.filter(c => {
      if (!categorySearch.trim()) return true;
      const q = categorySearch.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code && c.code.toLowerCase().includes(q)) ||
        (c.description && c.description.toLowerCase().includes(q))
      );
    });
  }, [categories, categorySearch]);
  const coursesPagination = usePagination(filteredCourses);
  const categoriesPagination = usePagination(filteredCategories);

  // Course Metrics
  const metrics = useMemo(() => {
    const total = courses.length;
    const active = courses.filter(c => c.status.toLowerCase() === 'active').length;
    const totalBatches = courses.reduce((acc, c) => acc + Number(c.batch_count || 0), 0);
    const totalStudents = courses.reduce((acc, c) => acc + Number(c.student_count || 0), 0);
    return { total, active, totalBatches, totalStudents };
  }, [courses]);

  const activeLevelCount = useMemo(
    () => academicLevels.filter((item) => item.status.toLowerCase() === 'active').length,
    [academicLevels],
  );

  const handleSaveLookup = async () => {
    if (!lookupForm || !lookupForm.name.trim()) {
      showWarning('Required Field', 'Name is required.');
      return;
    }
    if (lookupForm.name.trim().length < 2 || lookupForm.name.trim().length > 200
      || lookupForm.description.trim().length > 2000) {
      showWarning('Invalid Details', 'Names must be 2–200 characters and descriptions no more than 2,000 characters.');
      return;
    }
    setIsSavingLookup(true);
    try {
      const payload = {
        name: lookupForm.name.trim(),
        description: lookupForm.description.trim(),
        status: lookupForm.status,
      };
      if (lookupForm.kind === 'levels') {
        if (lookupForm.id) {
          await updateAcademicLevel(lookupForm.id, payload);
          showSuccess('Academic Level Updated', `"${payload.name}" updated successfully.`);
        } else {
          await createAcademicLevel(payload);
          showSuccess('Academic Level Created', `"${payload.name}" created successfully.`);
        }
      } else if (lookupForm.id) {
        await updateFeeType(lookupForm.id, payload);
        showSuccess('Fee Type Updated', `"${payload.name}" updated successfully.`);
      } else {
        await createFeeType(payload);
        showSuccess('Fee Type Created', `"${payload.name}" created successfully.`);
      }
      setLookupForm(null);
      await loadData();
    } catch (err: unknown) {
      showError('Save Failed', err instanceof Error ? err.message : 'Unable to save item');
    } finally {
      setIsSavingLookup(false);
    }
  };

  const confirmDeleteLookup = async () => {
    if (!deleteTargetLookup) return;
    setIsDeleting(true);
    try {
      if (deleteTargetLookup.kind === 'levels') {
        await deleteAcademicLevel(deleteTargetLookup.id);
        showSuccess('Academic Level Deleted', `"${deleteTargetLookup.name}" deleted.`);
      } else {
        await deleteFeeType(deleteTargetLookup.id);
        showSuccess('Fee Type Deleted', `"${deleteTargetLookup.name}" deleted.`);
      }
      setDeleteTargetLookup(null);
      await loadData();
    } catch (err: unknown) {
      showError('Delete Failed', err instanceof Error ? err.message : 'Unable to delete item');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <PageMeta title="Courses | Admin Portal" />
      <main className="space-y-6">

        {/* Metric Overview Cards (Shown First) */}
        {activeTab === 'levels' ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:max-w-2xl">
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-full bg-blue-50 text-primary">
                  <LuGraduationCap className="size-6" />
                </div>
                <div>
                  <p className="text-xs font-medium text-default-500">Total Levels</p>
                  <h3 className="text-2xl font-bold text-default-900">{academicLevels.length}</h3>
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <div className="flex size-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <LuCircleCheck className="size-6" />
                </div>
                <div>
                  <p className="text-xs font-medium text-default-500">Active Levels</p>
                  <h3 className="text-2xl font-bold text-default-900">{activeLevelCount}</h3>
                </div>
              </div>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-blue-50 text-primary">
                <LuBookOpen className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Total Courses</p>
                <h3 className="text-2xl font-bold text-default-900">{metrics.total}</h3>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <LuGraduationCap className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Active Courses</p>
                <h3 className="text-2xl font-bold text-emerald-700">{metrics.active}</h3>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
                <LuLayers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Running Batches</p>
                <h3 className="text-2xl font-bold text-purple-700">{metrics.totalBatches}</h3>
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <LuUsers className="size-6" />
              </div>
              <div>
                <p className="text-xs font-medium text-default-500">Enrolled Students</p>
                <h3 className="text-2xl font-bold text-amber-700">{metrics.totalStudents}</h3>
              </div>
            </div>
          </div>
        </div>
        )}




        {/* Unified Toolbar: Search, Filters & Actions (Courses view only) */}
        {activeTab === 'courses' && (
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
                      coursesPagination.setPage(1);
                    }}
                    placeholder="Search courses by name or code..."
                    className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary focus:ring-0"
                  />
                </div>
              <SearchableSelect
                    value={selectedCategory}
                    onChange={e => {
                      setSelectedCategory(e.target.value);
                      coursesPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Categories</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.name}>{cat.name}</option>
                    ))}
                  </SearchableSelect>

                  <SearchableSelect
                    value={selectedBranch}
                    onChange={e => {
                      setSelectedBranch(e.target.value);
                      coursesPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white px-3 py-2 text-sm font-medium text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Branches</option>
                    {branches.map(branch => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}{branch.is_main ? ' (HQ)' : ''}
                      </option>
                    ))}
                  </SearchableSelect>

                  <SearchableSelect
                    value={selectedStatus}
                    onChange={e => {
                      setSelectedStatus(e.target.value);
                      coursesPagination.setPage(1);
                    }}
                    className="rounded-lg border border-default-200 bg-white ps-3 pe-8 py-2 text-sm font-medium text-default-700 outline-none focus:border-primary"
                  >
                    <option value="All">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="discontinued">Discontinued</option>
                  </SearchableSelect>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
              >
                <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {canAddCourse && (
                <Link
                  to="/academics/courses/create"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
                >
                  <LuPlus className="size-4" />
                  Add Course
                </Link>
              )}
            </div>
          </div>
        </div>
        )}

        {/* Navigation Tabs (Shown After Stats — only Courses & Course-wise Student Reports) */}
        {(activeTab === 'courses' || activeTab === 'reports') && (
          <div className="flex border-b border-default-200">
            <button
              type="button"
              onClick={() => handleTabChange('courses')}
              className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
                activeTab === 'courses'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-default-500 hover:text-default-700'
              }`}
            >
              <LuBookOpen className="size-4" />
              Courses ({courses.length})
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('reports')}
              className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-semibold transition ${
                activeTab === 'reports'
                  ? 'border-primary text-primary'
                  : 'border-transparent text-default-500 hover:text-default-700'
              }`}
            >
              <LuUsers className="size-4" />
              Course-wise Student Reports
            </button>
          </div>
        )}

        {/* TAB 1: ALL COURSES */}
        {activeTab === 'courses' && (
          <div className="space-y-6">
            {selectedCourseForSubjects ? (
              <div className="space-y-5">
                <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedCourseForSubjects(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-xs font-semibold text-default-700 shadow-2xs hover:bg-default-50 transition"
                      >
                        <LuArrowLeft className="size-4 text-primary" /> Back to Courses
                      </button>
                      <div>
                        <h2 className="text-lg font-bold text-default-900 flex items-center gap-2">
                          <LuBookMarked className="size-5 text-primary" />
                          Subjects: {selectedCourseForSubjects.name}
                        </h2>
                        <p className="text-xs text-default-500 font-mono mt-0.5">
                          Course Code: {selectedCourseForSubjects.code || '—'} • Assigned Subjects:{' '}
                          {(selectedCourseForSubjects.subjects || []).length}
                        </p>
                      </div>
                    </div>

                    <div className="relative">
                      <LuSearch className="absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-default-400" />
                      <input
                        type="text"
                        value={courseSubjectSearch}
                        onChange={e => setCourseSubjectSearch(e.target.value)}
                        placeholder="Filter assigned subjects..."
                        className="rounded-lg border border-default-200 py-1.5 pe-3 ps-8 text-xs text-default-800 placeholder-default-400 outline-none focus:border-primary w-64"
                      />
                    </div>
                  </div>

                  {canEditCourse && (
                    <div className="mt-4 border-t border-default-100 pt-4">
                      <label className="block text-xs font-semibold text-default-700 mb-1.5">
                        Assign / Unassign Subjects
                      </label>
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start">
                        <div className="flex-1">
                          <MultiSelectAutocomplete
                            options={allSubjects.map(
                              (sub): MultiSelectOption => ({
                                value: sub.id,
                                label: sub.name,
                                badge: sub.code,
                                subtitle: `${sub.type} • ${sub.credits} credits`,
                              }),
                            )}
                            value={selectedCourseSubjectIds}
                            onChange={setSelectedCourseSubjectIds}
                            placeholder="Select subjects for this course..."
                            searchPlaceholder="Search subjects by name or code..."
                            emptyText="No active subjects found"
                            disabled={isSavingCourseSubjects}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleSaveCourseSubjects}
                          disabled={isSavingCourseSubjects}
                          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
                        >
                          {isSavingCourseSubjects ? 'Saving...' : 'Save Subjects'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
                  {(() => {
                    const q = courseSubjectSearch.trim().toLowerCase();
                    const assignedSubjects = (selectedCourseForSubjects.subjects || []).filter(
                      s =>
                        !q ||
                        s.name.toLowerCase().includes(q) ||
                        s.code.toLowerCase().includes(q) ||
                        s.type.toLowerCase().includes(q),
                    );
                    if (assignedSubjects.length === 0) {
                      return (
                        <div className="py-16 text-center">
                          <LuBookMarked className="mx-auto size-10 text-default-300" />
                          <h4 className="mt-3 text-base font-semibold text-default-800">
                            No subjects assigned
                          </h4>
                          <p className="mt-1 text-xs text-default-500">
                            {canEditCourse
                              ? 'Use the selector above to assign subjects to this course.'
                              : 'No subjects are currently assigned to this course.'}
                          </p>
                        </div>
                      );
                    }
                    return (
                      <div className="overflow-x-auto">
                        <table className="w-full text-start text-sm">
                          <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                            <tr>
                              <th className="px-4 py-3.5 text-start">Code</th>
                              <th className="px-4 py-3.5 text-start">Subject Name</th>
                              <th className="px-4 py-3.5 text-start">Type</th>
                              <th className="px-4 py-3.5 text-center">Credits</th>
                              {canEditCourse && <th className="px-4 py-3.5 text-end">Action</th>}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-default-100 text-sm text-default-800">
                            {assignedSubjects.map(sub => (
                              <tr key={sub.id} className="hover:bg-default-50/60">
                                <td className="px-4 py-3.5 text-sm font-semibold text-primary">
                                  {sub.code}
                                </td>
                                <td className="px-4 py-3.5 font-semibold text-default-900">
                                  {sub.name}
                                </td>
                                <td className="px-4 py-3.5">
                                  <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                                    {sub.type}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-center font-semibold text-default-800">
                                  {sub.credits}
                                </td>
                                {canEditCourse && (
                                  <td className="px-4 py-3.5 text-end">
                                    <button
                                      type="button"
                                      onClick={() => handleUnassignSubjectFromCourse(sub.id, sub.name)}
                                      disabled={isSavingCourseSubjects}
                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                      title="Unassign subject from course"
                                    >
                                      Unassign
                                    </button>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : (
              <>
            {/* Courses Table */}
            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading courses...</div>
              ) : errorMsg ? (
                <div className="py-12 text-center text-sm text-rose-600">{errorMsg}</div>
              ) : filteredCourses.length === 0 ? (
                <div className="py-16 text-center">
                  <LuBookOpen className="mx-auto size-10 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No courses found</h3>
                  <p className="mt-1 text-sm text-default-500">Try adjusting your filters or create a new course.</p>
                  <Link
                    to="/academics/courses/create"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
                  >
                    <LuPlus className="size-4" /> Create Course
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Course Details</th>
                        <th className="px-4 py-3.5 text-start">Branches</th>
                        <th className="px-4 py-3.5 text-start">Duration</th>
                        <th className="px-4 py-3.5 text-center">Subjects</th>
                        <th className="px-4 py-3.5 text-center">Batches</th>
                        <th className="px-4 py-3.5 text-center">Students</th>
                        <th className="px-4 py-3.5 text-end">Total Fees</th>
                        <th className="px-4 py-3.5 text-start">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {coursesPagination.pageItems.map(course => {
                        const statusClass = statusBadges[course.status.toLowerCase()] || 'bg-default-100 text-default-700';
                        return (
                          <tr key={course.id} className="transition hover:bg-default-50/60">
                            <td className="px-4 py-3.5">
                              <div className="flex flex-col">
                                <span className="font-semibold text-default-900">{course.name}</span>
                                <span className="mt-0.5 inline-block text-[13px] text-default-500">
                                  {course.code}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              {editingBranchCourseId === course.id ? (
                                <div className="min-w-[230px] max-w-[280px] space-y-2">
                                  <MultiSelectAutocomplete
                                    options={branches.map(
                                      (br): MultiSelectOption => ({
                                        value: br.id,
                                        label: br.name,
                                        badge: br.code,
                                      }),
                                    )}
                                    value={editingBranchIds}
                                    onChange={setEditingBranchIds}
                                    placeholder="Select branches..."
                                    searchPlaceholder="Search branches..."
                                    emptyText="No branches found"
                                    disabled={isSavingBranches}
                                  />
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveBranches(course)}
                                      disabled={isSavingBranches}
                                      className="rounded bg-primary px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                                    >
                                      {isSavingBranches ? 'Saving...' : 'Save'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingBranchCourseId(null)}
                                      disabled={isSavingBranches}
                                      className="rounded border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-default-600 hover:bg-default-50 disabled:opacity-50"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (() => {
                                const branchList =
                                  course.branches && course.branches.length > 0
                                    ? course.branches
                                    : course.branch_id && course.branch_name
                                      ? [{ id: course.branch_id, name: course.branch_name }]
                                      : [];
                                if (branchList.length === 0) {
                                  return (
                                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                                      <span className="text-sm font-medium text-default-500">Not Assigned</span>
                                      {canEditCourse && (
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditBranches(course)}
                                          className="rounded p-1 text-default-400 hover:bg-default-100 hover:text-primary"
                                          title="Assign branches"
                                        >
                                          <LuPencil className="size-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  );
                                }
                                return (
                                  <div
                                    className="flex items-center gap-1.5 whitespace-nowrap"
                                    title={branchList.map(b => b.name).join(', ')}
                                  >
                                    <span className="text-sm font-medium text-default-800">
                                      {branchList.length === 1
                                        ? branchList[0].name
                                        : `${branchList[0].name} +${branchList.length - 1}`}
                                    </span>
                                    {canEditCourse && (
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditBranches(course)}
                                        className="rounded p-1 text-default-400 hover:bg-default-100 hover:text-primary"
                                        title="Assign / Unassign branches"
                                      >
                                        <LuPencil className="size-3.5" />
                                      </button>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-default-800">
                                <LuClock className="size-3.5 text-default-400" />
                                {course.duration_value} {course.duration_unit}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleOpenCourseSubjects(course)}
                                className="inline-flex items-center justify-center rounded-md bg-default-100 px-2.5 py-1 text-sm font-medium text-default-800 hover:bg-default-200 transition"
                                title="Click to view and assign/unassign subjects"
                              >
                                {course.subject_count || 0}
                              </button>
                            </td>
                            <td className="px-4 py-3.5 text-center font-medium text-default-800">
                              {course.batch_count || 0}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleOpenCourseStudents(course)}
                                className="inline-flex items-center gap-1.5 rounded-md bg-default-100 px-2.5 py-1 text-sm font-medium text-default-800 hover:bg-default-200 transition"
                                title="Click to view enrolled student roster"
                              >
                                <LuUsers className="size-3.5 text-default-500" />
                                {course.student_count || 0}
                              </button>
                            </td>
                            <td className={`px-4 py-3.5 text-end font-semibold whitespace-nowrap ${Number(course.total_fees || 0) > 0 ? 'text-emerald-700' : 'text-default-500'}`}>
                              ₹{Number(course.total_fees || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${statusClass}`}>
                                {course.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              <div className="flex items-center justify-end gap-1.5">
                                <Link
                                  to={`/academics/courses/view/${course.id}`}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-primary transition hover:bg-primary hover:text-white"
                                  title="View Course"
                                >
                                  <LuEye className="size-4" />
                                </Link>
                                {canEditCourse && (
                                  <Link
                                    to={`/academics/courses/edit/${course.id}`}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Edit Course"
                                  >
                                  <LuPencil className="size-4" />
                                </Link>
                                )}
                                {canDeleteCourse && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCourse(course)}
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title="Delete Course"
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
                currentPage={coursesPagination.currentPage}
                pageSize={coursesPagination.pageSize}
                totalItems={coursesPagination.totalItems}
                onPageChange={coursesPagination.setPage}
              />
            </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: COURSE CATEGORIES */}
        {activeTab === 'categories' && (
          <div className="space-y-6">
            {/* Filter & Action Bar */}
            <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative w-full sm:w-80 shrink-0">
                  <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                  <input
                    type="text"
                    value={categorySearch}
                    onChange={e => {
                      setCategorySearch(e.target.value);
                      categoriesPagination.setPage(1);
                    }}
                    placeholder="Search categories by name, code or description..."
                    className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary focus:ring-0"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void loadData()}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                  <Link
                    to="/academics/courses/categories/create"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
                  >
                    <LuPlus className="size-4" />
                    Add Category
                  </Link>
                </div>
              </div>
            </div>

            {/* Categories Table */}
            <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              {isLoading ? (
                <div className="py-16 text-center text-sm text-default-500">Loading categories...</div>
              ) : filteredCategories.length === 0 ? (
                <div className="py-16 text-center">
                  <LuTags className="mx-auto size-10 text-default-300" />
                  <h3 className="mt-3 text-base font-semibold text-default-800">No course categories found</h3>
                  <p className="mt-1 text-sm text-default-500">Create categories to classify and group courses effectively.</p>
                  <Link
                    to="/academics/courses/categories/create"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
                  >
                    <LuPlus className="size-4" /> Add Category
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">Category Name & Code</th>
                        <th className="px-4 py-3.5 text-start">Description</th>
                        <th className="px-4 py-3.5 text-center">Assigned Courses</th>
                        <th className="px-4 py-3.5 text-start">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {categoriesPagination.pageItems.map(cat => (
                        <tr key={cat.id} className="transition hover:bg-default-50/60">
                          <td className="px-4 py-3.5">
                            <div className="flex flex-col">
                              <span className="font-semibold text-default-900">{cat.name}</span>
                              {cat.code && (
                                <span className="mt-0.5 inline-block text-[13px] font-semibold text-default-500">
                                  {cat.code}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-sm text-default-600 max-w-xs">
                            {cat.description || <span className="italic text-default-400">No description provided</span>}
                          </td>
                          <td className="px-4 py-3.5 text-center font-medium">
                            <span className="inline-flex items-center justify-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-default-800">
                              {cat.course_count || 0} Courses
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                                cat.status.toLowerCase() === 'active'
                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {cat.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              <Link
                                to={`/academics/courses/categories/edit/${cat.id}`}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Edit Category"
                              >
                                  <LuPencil className="size-4" />
                                </Link>
                              <button
                                type="button"
                                onClick={() => handleDeleteCategory(cat)}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                title="Delete Category"
                              >
                                  <LuTrash2 className="size-4" />
                                </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <Pagination
                currentPage={categoriesPagination.currentPage}
                pageSize={categoriesPagination.pageSize}
                totalItems={categoriesPagination.totalItems}
                onPageChange={categoriesPagination.setPage}
              />
            </div>
          </div>
        )}

        {/* TAB 2B & 2C: ACADEMIC LEVELS & FEE TYPES */}
        {(activeTab === 'levels' || activeTab === 'fee_types') && (() => {
          const isLevels = activeTab === 'levels';
          const items = (isLevels ? academicLevels : feeTypes)
            .filter(item => {
              const matchesSearch = !lookupSearch.trim() || [
                item.name,
                item.code,
                item.description || '',
              ].some((value) => value.toLowerCase().includes(lookupSearch.trim().toLowerCase()));
              const matchesStatus = lookupStatusFilter === 'All' ||
                item.status.toLowerCase() === lookupStatusFilter.toLowerCase();
              return matchesSearch && matchesStatus;
            })
            .sort((a, b) => {
              const comparison = a.name.localeCompare(b.name);
              return lookupSortOrder === 'name-asc' ? comparison : -comparison;
            });
          const singularLabel = isLevels ? 'Academic Level' : 'Fee Type';

          return (
            <div className="space-y-5">
              <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative w-full sm:w-80 shrink-0">
                      <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                      <input
                        type="text"
                        value={lookupSearch}
                        onChange={e => setLookupSearch(e.target.value)}
                        placeholder={`Search ${singularLabel.toLowerCase()}s...`}
                        className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary focus:ring-0"
                      />
                    </div>
                    <SearchableSelect
                      value={lookupStatusFilter}
                      onChange={(event) => setLookupStatusFilter(event.target.value)}
                      className="min-w-28 rounded-lg border border-default-200 bg-white px-3 py-2 text-sm text-default-700 outline-none focus:border-primary"
                    >
                      <option value="All">All Status</option>
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </SearchableSelect>
                    <label className="relative">
                      <LuArrowUpDown className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-500" />
                      <SearchableSelect
                        value={lookupSortOrder}
                        onChange={(event) => setLookupSortOrder(event.target.value as 'name-asc' | 'name-desc')}
                        className="min-w-36 rounded-lg border border-default-200 bg-white py-2 pe-3 ps-9 text-sm text-default-700 outline-none focus:border-primary"
                        aria-label={`Sort ${singularLabel.toLowerCase()}s`}
                      >
                        <option value="name-asc">Sort by: Name</option>
                        <option value="name-desc">Sort by: Name (Z-A)</option>
                      </SearchableSelect>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void loadData()}
                      disabled={isLoading}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50 disabled:opacity-50 whitespace-nowrap"
                    >
                      <LuRefreshCw className={`size-4 ${isLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    {canAddCourse && (
                      <button
                        type="button"
                        onClick={() => setLookupForm({ kind: isLevels ? 'levels' : 'fee_types', name: '', description: '', status: 'Active' })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90 disabled:opacity-50 whitespace-nowrap"
                      >
                        <LuPlus className="size-4" />
                        {isLevels ? 'Add Level' : 'Add Fee Type'}
                      </button>
                    )}
                  </div>
                </div>

                {lookupForm && lookupForm.kind === activeTab && (
                  <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-3 text-sm">
                    <p className="font-semibold text-default-900">
                      {lookupForm.id ? `Edit ${singularLabel}` : `New ${singularLabel}`}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-default-700 mb-1">Name *</label>
                        <input
                          type="text"
                          maxLength={200}
                          value={lookupForm.name}
                          onChange={e => setLookupForm(prev => (
                            prev
                              ? {
                                  ...prev,
                                  name: e.target.value,
                                }
                              : prev
                          ))}
                          placeholder={isLevels ? 'e.g. Executive MBA / 10th Standard' : 'e.g. Sports Fee / Caution Deposit'}
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-default-700 mb-1">Description</label>
                        <input
                          type="text"
                          maxLength={2000}
                          value={lookupForm.description}
                          onChange={e => setLookupForm(prev => (prev ? { ...prev, description: e.target.value } : prev))}
                          placeholder="Optional short description"
                          className="w-full rounded-lg border border-default-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-primary"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-default-700 mb-1">Status</label>
                        <SearchableSelect
                          value={lookupForm.status}
                          onChange={e =>
                            setLookupForm(prev =>
                              prev ? { ...prev, status: e.target.value as 'Active' | 'Inactive' } : prev,
                            )
                          }
                          className="w-full rounded-lg border border-default-200 bg-white ps-3 pe-8 py-1.5 text-sm outline-none focus:border-primary"
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                        </SearchableSelect>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setLookupForm(null)}
                        className="rounded-lg border border-default-200 bg-white px-3 py-1.5 text-xs font-medium text-default-600 hover:bg-default-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSavingLookup}
                        onClick={() => void handleSaveLookup()}
                        className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                      >
                        {isSavingLookup ? 'Saving...' : `Save ${singularLabel}`}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-4 py-3.5 text-start">{isLevels ? 'Level Name' : 'Fee Type'}</th>
                        <th className="px-4 py-3.5 text-start">{isLevels ? 'Level Code' : 'Code'}</th>
                        {isLevels && <th className="px-4 py-3.5 text-center">Courses</th>}
                        <th className="px-4 py-3.5 text-start">Description</th>
                        <th className="px-4 py-3.5 text-start">Status</th>
                        <th className="px-4 py-3.5 text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {items.length === 0 ? (
                        <tr>
                          <td colSpan={isLevels ? 6 : 5} className="px-4 py-12 text-center text-sm text-default-500">
                            No {singularLabel.toLowerCase()}s found.
                          </td>
                        </tr>
                      ) : (
                        items.map(item => {
                          const lvl = item as AcademicLevel;
                          return (
                            <tr key={item.id} className="transition hover:bg-default-50/60">
                              <td className="px-4 py-3.5">
                                <span className="font-semibold text-default-900">{item.name}</span>
                              </td>
                              <td className="px-4 py-3.5 text-sm font-medium text-default-700">{item.code || '—'}</td>
                              {isLevels && (
                                <td className="px-4 py-3.5 text-center font-medium text-default-800">
                                  {Number(lvl.course_count || 0)}
                                </td>
                              )}
                              <td className="px-4 py-3.5 text-sm text-default-600 max-w-xs">
                                {item.description || <span className="italic text-default-400">No description</span>}
                              </td>
                              <td className="px-4 py-3.5">
                                <span
                                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${
                                    item.status.toLowerCase() === 'active'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}
                                >
                                  <span className={`me-1.5 size-1.5 rounded-full ${item.status.toLowerCase() === 'active' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                                  {item.status}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-end">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLookupForm({
                                        kind: activeTab,
                                        id: item.id,
                                        name: item.name,
                                        description: item.description || '',
                                        status: item.status.toLowerCase() === 'inactive' ? 'Inactive' : 'Active',
                                      })
                                    }
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-600 transition hover:bg-amber-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title={`Edit ${singularLabel}`}
                                  >
                                  <LuPencil className="size-4" />
                                </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeleteTargetLookup({ kind: activeTab, id: item.id, name: item.name })
                                    }
                                    className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                    title={`Delete ${singularLabel}`}
                                  >
                                  <LuTrash2 className="size-4" />
                                </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-default-200 px-4 py-3 text-xs text-default-500">
                  Showing {items.length > 0 ? 1 : 0} to {items.length} of {items.length} entries
                </div>
              </div>
            </div>
          );
        })()}

        {/* TAB 3: COURSE-WISE STUDENT REPORTS */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            {selectedCourseForStudents ? (
              /* DEDICATED INLINE STUDENT ROSTER VIEW (NO POPUP MODAL) */
              <div className="space-y-5">
                {/* Header Card with Back Button */}
                <div className="rounded-xl border border-default-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedCourseForStudents(null)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3 py-2 text-xs font-semibold text-default-700 shadow-2xs hover:bg-default-50 transition"
                      >
                        <LuArrowLeft className="size-4 text-primary" /> Back to Breakdown
                      </button>
                      <div>
                        <h2 className="text-lg font-semibold text-default-900 flex items-center gap-2">
                          <LuUsers className="size-5 text-amber-600" />
                          Enrolled Students: {selectedCourseForStudents.name}
                        </h2>
                        <p className="text-[13px] text-default-500 mt-0.5">
                          Course Code: {selectedCourseForStudents.code || '—'} • Total Enrolled: {courseStudents.length} Students
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <LuSearch className="absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-default-400" />
                        <input
                          type="text"
                          value={studentSearch}
                          onChange={e => setStudentSearch(e.target.value)}
                          placeholder="Search enrolled students..."
                          className="rounded-lg border border-default-200 py-1.5 pe-3 ps-8 text-xs text-default-800 placeholder-default-400 outline-none focus:border-primary w-64"
                        />
                      </div>
                      <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
                        {courseStudents.length} Enrolled
                      </span>
                    </div>
                  </div>
                </div>

                {/* Enrolled Students Table */}
                <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
                  <div className="flex items-center justify-between border-b border-default-200 bg-default-50 px-5 py-3">
                    <span className="font-semibold text-default-800 text-xs uppercase tracking-wider">
                      Student Enrolled Roster ({courseStudents.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenCourseStudents(selectedCourseForStudents)}
                      className="text-xs text-primary hover:underline font-medium"
                    >
                      Refresh Roster
                    </button>
                  </div>

                  {isLoadingStudents ? (
                    <div className="py-20 text-center text-sm text-default-500">Loading enrolled students roster...</div>
                  ) : courseStudents.length === 0 ? (
                    <div className="py-20 text-center">
                      <LuUsers className="mx-auto size-12 text-default-300" />
                      <h4 className="mt-3 text-base font-semibold text-default-700">No students enrolled yet</h4>
                      <p className="text-[13px] text-default-500 mt-1 max-w-sm mx-auto">
                        Students will appear here as they are enrolled into batches under this course.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedCourseForStudents(null)}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-default-50"
                      >
                        <LuArrowLeft className="size-3.5" /> Return to Course Breakdown
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-start text-sm">
                        <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                          <tr>
                            <th className="px-5 py-3.5 text-start">Student Name</th>
                            <th className="px-4 py-3.5 text-start">Roll / Adm No</th>
                            <th className="px-4 py-3.5 text-start">Batch</th>
                            <th className="px-4 py-3.5 text-start">Contact</th>
                            <th className="px-4 py-3.5 text-start">Fee Payment</th>
                            <th className="px-4 py-3.5 text-center">Enrolled On</th>
                            <th className="px-4 py-3.5 text-center">Status</th>
                            <th className="px-4 py-3.5 text-end">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-default-100 text-sm text-default-800">
                          {courseStudents
                            .filter(st => {
                              const q = studentSearch.toLowerCase();
                              return (
                                !q ||
                                (st.student_name && st.student_name.toLowerCase().includes(q)) ||
                                (st.roll_number && st.roll_number.toLowerCase().includes(q)) ||
                                (st.admission_no && st.admission_no.toLowerCase().includes(q)) ||
                                (st.batch_name && st.batch_name.toLowerCase().includes(q)) ||
                                (st.batch_code && st.batch_code.toLowerCase().includes(q)) ||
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
                                            {st.admission_no}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3.5 text-sm font-semibold text-default-700">
                                    <span className="">{st.roll_number || '—'}</span>
                                  </td>
                                  <td className="px-4 py-3.5 text-sm">
                                    {st.batch_name === 'Unassigned Batch' ? (
                                      <span className="inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 border border-amber-200">
                                        Pending Batch Allocation
                                      </span>
                                    ) : (
                                      <>
                                        <span className="font-medium text-default-800">{st.batch_name}</span>
                                        {st.batch_code && st.batch_code !== '—' && (
                                          <span className="block text-xs text-primary">{st.batch_code}</span>
                                        )}
                                      </>
                                    )}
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
                                              isInstallment ? 'bg-purple-100 text-purple-700' : 'bg-primary/10 text-primary'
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
                                    {st.enrolled_at ? new Date(st.enrolled_at).toLocaleDateString() : '—'}
                                  </td>
                                  <td className="px-4 py-3.5 text-center">
                                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 capitalize border border-emerald-200">
                                      {paid > 0 ? 'Enrolled / Fee Paid' : st.status || 'Active'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3.5 text-end">
                                    {st.application_id ? (
                                      <Link
                                        to={`/students/admission/${encodeURIComponent(st.application_id)}`}
                                        className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-primary shadow-2xs hover:bg-blue-50 transition"
                                        title="View Admission Application"
                                      >
                                        <LuEye className="size-3.5" /> View
                                      </Link>
                                    ) : (
                                      <span className="text-default-400 text-xs">—</span>
                                    )}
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
              /* Normal Course Breakdown Table */
              <>
                {/* Filter bar for Reports */}
                <div className="rounded-xl border border-default-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative w-full sm:w-80 shrink-0">
                      <LuSearch className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                      <input
                        type="text"
                        value={reportSearch}
                        onChange={e => setReportSearch(e.target.value)}
                        placeholder="Search report by course name or code..."
                        className="w-full rounded-lg border border-default-200 py-2 pe-3 ps-9 text-sm text-default-800 placeholder-default-400 outline-none focus:border-primary"
                      />
                    </div>
                    <div className="text-[13px] text-default-500">
                      Course-wise enrollment breakdowns, seat utilization, and student rosters
                    </div>
                  </div>
                </div>

                {/* Course-wise Student Report Table */}
                <div className="overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
                  <div className="border-b border-default-200 bg-default-50 px-4 py-3 font-semibold text-default-800 flex items-center justify-between">
                    <span>Course-wise Student Enrollment Breakdown</span>
                    <span className="text-[13px] font-normal text-default-500">Click &ldquo;View Students&rdquo; to see full enrolled roster</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm">
                      <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                        <tr>
                          <th className="px-4 py-3 text-start">Course Details</th>
                          <th className="px-4 py-3 text-start">Category & Level</th>
                          <th className="px-4 py-3 text-center">Batches</th>
                          <th className="px-4 py-3 text-center">Seat Capacity</th>
                          <th className="px-4 py-3 text-center">Enrolled Students</th>
                          <th className="px-4 py-3 text-center">Available Seats</th>
                          <th className="px-4 py-3 text-center">Occupancy %</th>
                          <th className="px-4 py-3 text-end">Roster</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-default-100 text-sm text-default-800">
                        {(studentReport?.courses || courses)
                          .filter(c => {
                            const q = reportSearch.toLowerCase();
                            const name = ('course_name' in c ? c.course_name : c.name) || '';
                            const code = ('course_code' in c ? c.course_code : c.code) || '';
                            return !q || name.toLowerCase().includes(q) || code.toLowerCase().includes(q);
                          })
                          .map((item: any) => {
                            const courseId = item.course_id || item.id;
                            const courseName = item.course_name || item.name;
                            const courseCode = item.course_code || item.code;
                            const enrolledCount = Number(item.enrolled_students ?? item.student_count ?? 0);
                            const capacity = Number(item.total_capacity ?? 0);
                            const batches = Number(item.batch_count ?? 0);
                            const available = Number(item.available_seats ?? (capacity > enrolledCount ? capacity - enrolledCount : 0));
                            const occRate = item.occupancy_rate ?? (capacity > 0 ? Math.round((enrolledCount / capacity) * 100) : 0);

                            return (
                              <tr key={courseId} className="hover:bg-default-50/60 transition">
                                <td className="px-4 py-3.5">
                                  <span className="font-semibold text-default-900 block">{courseName}</span>
                                  <span className="text-xs text-primary">{courseCode}</span>
                                </td>
                                <td className="px-4 py-3.5 text-sm">
                                  <p className="font-medium text-default-800">{item.category || 'General'}</p>
                                  <p className="text-default-500">{item.level || 'Undergraduate'}</p>
                                </td>
                                <td className="px-4 py-3.5 text-center font-medium">
                                  <span className="inline-flex items-center justify-center rounded-full bg-purple-50 px-2.5 py-0.5 text-xs text-purple-700 font-semibold">
                                    {batches}
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-center font-medium text-default-800">
                                  {capacity > 0 ? capacity : '—'}
                                </td>
                                <td className="px-4 py-3.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenCourseStudents({ id: courseId, name: courseName, code: courseCode } as any)}
                                    className="inline-flex items-center justify-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                                  >
                                    {enrolledCount}
                                  </button>
                                </td>
                                <td className="px-4 py-3.5 text-center font-medium text-default-800">
                                  {capacity > 0 ? available : '—'}
                                </td>
                                <td className="px-4 py-3.5 text-center">
                                  <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-default-800">
                                    {occRate}%
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 text-end">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenCourseStudents({ id: courseId, name: courseName, code: courseCode } as any)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-default-200 bg-white px-2.5 py-1 text-xs font-medium text-primary shadow-sm hover:bg-blue-50 transition"
                                  >
                                    <LuUsers className="size-3.5" /> View Students
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* DELETE CONFIRMATION MODALS (THEME-ALIGNED) */}
        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetCourse)}
          onClose={() => setDeleteTargetCourse(null)}
          onConfirm={confirmDeleteCourse}
          title="Are you sure?"
          description={
            deleteTargetCourse
              ? `Are you certain you want to remove or discontinue "${deleteTargetCourse.name}"?`
              : 'Are you certain you want to delete this record?'
          }
          isLoading={isDeleting}
        />

        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetCategory)}
          onClose={() => setDeleteTargetCategory(null)}
          onConfirm={confirmDeleteCategory}
          title="Are you sure?"
          description={
            deleteTargetCategory
              ? `Are you certain you want to delete category "${deleteTargetCategory.name}"?`
              : 'Are you certain you want to delete this record?'
          }
          isLoading={isDeleting}
        />

        <DeleteConfirmModal
          isOpen={Boolean(deleteTargetLookup)}
          onClose={() => setDeleteTargetLookup(null)}
          onConfirm={confirmDeleteLookup}
          title="Are you sure?"
          description={
            deleteTargetLookup
              ? `Are you certain you want to delete "${deleteTargetLookup.name}"?`
              : 'Are you certain you want to delete this record?'
          }
          isLoading={isDeleting}
        />
      </main>
    </>
  );
};

export default CourseManagement;
