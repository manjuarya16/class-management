import { useState, useEffect, useMemo, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import MultiSelectAutocomplete, { type MultiSelectOption } from '@/components/MultiSelectAutocomplete';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuBriefcase,
  LuFileText,
  LuGraduationCap,
  LuPlus,
  LuSave,
  LuShieldCheck,
  LuTrash2,
  LuUpload,
  LuUserRound,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { usePermissions } from '@/utils/permissions';
import { getUsers, createUser, updateUser, getRoles, buildRoleHierarchy } from '@/store/userRoleStore';
import type { UserItem, HierarchicalRoleItem, UserAccessConflicts, UpdateUserPayload } from '@/interfaces/userRoleInterface';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { getSystemSettings, type DocumentRequirementRecord } from '@/services/systemSettingsService';
import { deleteStaffDocument, getNextEmployeeId, getStaffByUserId, getStaffDepartments, uploadStaffDocument, uploadStaffPhotoFile, upsertStaffByUserId } from '@/store/staffStore';
import type { StaffDepartmentItem, StaffDocumentItem, StaffExperienceRow, StaffProfileItem, StaffQualificationRow } from '@/interfaces/staffInterface';

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

type StaffTabKey =
  | 'identity'
  | 'employment'
  | 'qualifications'
  | 'allocations'
  | 'salary'
  | 'documents';

const isTeacherRoleName = (roleName: string) =>
  /teacher|faculty|lecturer|instructor|professor|tutor/i.test(roleName || '');

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const UserCreatePage = () => {
  const navigate = useNavigate();
  const { userId } = useParams<{ userId?: string }>();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(userId);
  const { user: authUser, isFullAdmin } = usePermissions();
  const isEditingSelf = Boolean(isEditing && userId && authUser?.id && userId === authUser.id);
  const isEditorCourseRestricted =
    !isFullAdmin && authUser?.course_access_scope === 'assigned_courses';
  const editorAllowedCourseIds = useMemo(
    () => (Array.isArray(authUser?.course_ids) ? (authUser.course_ids as string[]) : []),
    [authUser?.course_ids],
  );
  const returnTo = searchParams.get('redirect') || '/administration/users';
  const backLabel = returnTo.includes('/administration/staff') ? 'Back to Teachers & Staff' : 'Back to List';

  const [activeSection, setActiveSection] = useState('user-profile');
  const [activeStaffTab, setActiveStaffTab] = useState<StaffTabKey>('allocations');
  const [roles, setRoles] = useState<HierarchicalRoleItem[]>([]);
  const [allUsers, setAllUsers] = useState<UserItem[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdUserId, setCreatedUserId] = useState<string | null>(null);

  // Core User Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleId, setRoleId] = useState('');
  const [roleName, setRoleName] = useState('');
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [reportingToUserId, setReportingToUserId] = useState('');
  const [branchScope, setBranchScope] = useState<'all' | 'assigned_branches'>('all');
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [courseAccessScope, setCourseAccessScope] = useState<'all' | 'assigned_courses' | ''>('');
  const [password, setPassword] = useState('Password@123');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  // Integrated Staff / Teacher HR & Academic Profile Fields
  const [enableStaffProfile, setEnableStaffProfile] = useState(true);
  const [staffProfileId, setStaffProfileId] = useState<string | null>(null);
  const [staffType, setStaffType] = useState<'teaching' | 'non_teaching'>('teaching');
  const [employeeId, setEmployeeId] = useState('');
  const [employeeIdEdited, setEmployeeIdEdited] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [alternatePhone, setAlternatePhone] = useState('');
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');

  const [department, setDepartment] = useState('');
  const [departments, setDepartments] = useState<StaffDepartmentItem[]>([]);
  const [employmentType, setEmploymentType] = useState<StaffProfileItem['employment_type']>('full_time');
  const [employmentStatus, setEmploymentStatus] = useState<StaffProfileItem['employment_status']>('active');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [leavingDate, setLeavingDate] = useState('');
  const [notes, setNotes] = useState('');

  const [totalExperienceYears, setTotalExperienceYears] = useState('0');
  const [qualifications, setQualifications] = useState<StaffQualificationRow[]>([
    { degree: '', specialization: '', institution: '', passing_year: '', grade: '' },
  ]);
  const [experiences, setExperiences] = useState<StaffExperienceRow[]>([
    { organization: '', role_title: '', from_date: '', to_date: '', years: 0, remarks: '' },
  ]);

  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [selectedStaffBatchIds, setSelectedStaffBatchIds] = useState<string[]>([]);
  const [maxWeeklyHours, setMaxWeeklyHours] = useState('24');

  const [salaryType, setSalaryType] = useState<StaffProfileItem['salary_type']>('monthly');
  const [basicSalary, setBasicSalary] = useState('0');
  const [allowances, setAllowances] = useState('0');
  const [deductions, setDeductions] = useState('0');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [panNumber, setPanNumber] = useState('');

  const [existingDocs, setExistingDocs] = useState<StaffDocumentItem[]>([]);
  const [queuedDocs, setQueuedDocs] = useState<Array<{ file: File; documentType: string; title: string }>>([]);
  const [staffDocTypes, setStaffDocTypes] = useState<DocumentRequirementRecord[]>([]);
  const [docTypeInput, setDocTypeInput] = useState('resume');
  const [docTitleInput, setDocTitleInput] = useState('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  const isTeacherRole = useMemo(() => {
    if (selectedRoleIds.length > 0) {
      return selectedRoleIds.some(rid => {
        const matched = roles.find(r => r.id === rid);
        return matched ? isTeacherRoleName(matched.name) : false;
      });
    }
    return isTeacherRoleName(roleName);
  }, [selectedRoleIds, roles, roleName]);
  const showTeacherAllocations = isTeacherRole || staffType === 'teaching';

  const netSalary = useMemo(() => {
    const val = (Number(basicSalary) || 0) + (Number(allowances) || 0) - (Number(deductions) || 0);
    return Math.max(0, Math.round(val * 100) / 100);
  }, [basicSalary, allowances, deductions]);
  const payBasisAmountLabel = salaryType === 'monthly'
    ? 'Monthly Salary (INR)'
    : salaryType === 'contract'
      ? 'Monthly Contract Amount (INR)'
      : salaryType === 'hourly'
        ? 'Hourly Rate (INR)'
        : salaryType === 'per_day'
          ? 'Per-Day Rate (INR)'
          : 'Per-Lecture Rate (INR)';

  const formSections = useMemo<FormSectionDefinition[]>(() => {
    const base: FormSectionDefinition[] = [
      { id: 'user-profile', title: '1. User Profile & Security', icon: LuUserRound },
      { id: 'user-role', title: '2. Role Assignment & Authorization', icon: LuShieldCheck },
      {
        id: 'staff-profile-tabs',
        title: enableStaffProfile
          ? showTeacherAllocations
            ? '3. Data Access & Teacher Profile'
            : '3. Data Access & Staff Profile'
          : '3. Data Access',
        icon: LuBriefcase,
      },
    ];
    return base;
  }, [enableStaffProfile, showTeacherAllocations]);

  useEffect(() => {
    if (!enableStaffProfile && activeStaffTab !== 'allocations') {
      setActiveStaffTab('allocations');
    }
  }, [enableStaffProfile, activeStaffTab]);

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);
      try {
        const [roleList, branchList, courseList, subjectList, batchList, deptList, sysSettingsRes, userList] = await Promise.all([
          getRoles(),
          getBranches(),
          getCourses().catch(() => []),
          getSubjects().catch(() => []),
          getBatches(),
          getStaffDepartments({ active_only: true }).catch(() => []),
          getSystemSettings().catch(() => null),
          getUsers(),
        ]);
        // Filter out Super Admin and Student roles from staff user assignment
        const eligibleRoles = roleList.filter(r => {
          const code = (r.code || '').toLowerCase().trim();
          const rName = (r.name || '').toLowerCase().trim();
          const notSystemRestricted =
            !code.includes('super_admin') &&
            !rName.includes('super admin') &&
            code !== 'student' &&
            rName !== 'student' &&
            code !== 'parent' &&
            rName !== 'parent';
          if (!notSystemRestricted) return false;
          if (!isFullAdmin && r.can_manage === false && !isEditing) return false;
          return true;
        });
        const { flat: hierarchicalEligibleRoles } = buildRoleHierarchy(eligibleRoles);
        setRoles(hierarchicalEligibleRoles);
        setAllUsers(userList);
        setBranches(branchList);
        if (!isEditing && branchList.length > 0) {
          const defaultMainBranch = branchList.find(b => b.is_main) || branchList[0];
          if (defaultMainBranch) {
            setSelectedBranches(prev => (prev.length > 0 ? prev : [defaultMainBranch.id]));
          }
        }
        setCourses(courseList);
        setSubjects(subjectList);
        setBatches(batchList);
        setDepartments(deptList);
        const configuredStaffDocs = (sysSettingsRes?.document_requirements || []).filter(
          d => d.applies_to === 'staff',
        );
        setStaffDocTypes(configuredStaffDocs);
        if (configuredStaffDocs.length > 0) {
          setDocTypeInput(configuredStaffDocs[0].name);
        }

        let initialRoleName = roleName;
        if (hierarchicalEligibleRoles.length > 0 && !roleName && !isEditing) {
          const firstAssignable =
            hierarchicalEligibleRoles.find(r => isFullAdmin || r.can_manage !== false) ||
            hierarchicalEligibleRoles[0];
          if (firstAssignable) {
            initialRoleName = firstAssignable.name;
            setRoleId(firstAssignable.id);
            setRoleName(firstAssignable.name);
            setSelectedRoleIds([firstAssignable.id]);
            const isInitialTeacher = isTeacherRoleName(firstAssignable.name);
            const initialType = isInitialTeacher ? 'teaching' : 'non_teaching';
            setStaffType(initialType);
            if (isEditorCourseRestricted) setCourseAccessScope('assigned_courses');
            const nextId = await getNextEmployeeId(initialType).catch(() => '');
            if (nextId) setEmployeeId(nextId);
          }
        } else if (!isEditing && initialRoleName && !employeeId) {
          const isInitialTeacher = isTeacherRoleName(initialRoleName);
          const initialType = isInitialTeacher ? 'teaching' : 'non_teaching';
          setStaffType(initialType);
          if (isEditorCourseRestricted) setCourseAccessScope('assigned_courses');
          const nextId = await getNextEmployeeId(initialType).catch(() => '');
          if (nextId) setEmployeeId(nextId);
        }

        if (isEditing && userId) {
          const found = userList.find(u => u.id === userId);
          if (found) {
            setName(found.name);
            setEmail(found.email);
            setPhone(found.phone || '');
            const assignedRoleIds =
              Array.isArray(found.role_ids) && found.role_ids.length > 0
                ? found.role_ids
                : Array.isArray(found.assigned_roles) && found.assigned_roles.length > 0
                  ? found.assigned_roles.map(r => r.id)
                  : [];
            const matchingRoles = hierarchicalEligibleRoles.filter(
              role => role.name.toLowerCase() === String(found.role_name || '').toLowerCase(),
            );
            const explicitPrimaryRoleId =
              found.assigned_role_id ||
              found.assigned_roles?.find(role => role.is_primary)?.id ||
              found.role_id ||
              '';
            const primaryRole =
              (explicitPrimaryRoleId
                ? hierarchicalEligibleRoles.find(role => role.id === explicitPrimaryRoleId)
                : undefined) ||
              (matchingRoles.length === 1 ? matchingRoles[0] : undefined);
            const primaryRoleId = primaryRole?.id || assignedRoleIds[0] || '';
            const initialRoleIds = primaryRoleId
              ? [primaryRoleId, ...assignedRoleIds.filter(id => id !== primaryRoleId)]
              : assignedRoleIds;
            setRoleId(primaryRoleId);
            setRoleName(primaryRole?.name || found.role_name);
            setSelectedRoleIds(initialRoleIds);
            setReportingToUserId(found.reporting_to_user_id || '');
            setBranchScope((found.branch_access_scope as any) || 'all');
            setSelectedBranches(Array.isArray(found.branch_ids) ? found.branch_ids : []);
            const savedCourseScope =
              found.course_access_scope === 'assigned_courses' ? 'assigned_courses' : 'all';
            setCourseAccessScope(savedCourseScope);
            setStatus(found.status === 'active' || found.is_active ? 'active' : 'inactive');

            const roleBasedType: 'teaching' | 'non_teaching' =
              initialRoleIds.some(roleId => {
                const assignedRole = hierarchicalEligibleRoles.find(role => role.id === roleId);
                return assignedRole ? isTeacherRoleName(assignedRole.name) : false;
              }) || isTeacherRoleName(primaryRole?.name || found.role_name)
              ? 'teaching'
              : 'non_teaching';
            const sp = await getStaffByUserId(userId).catch(() => null);
            if (sp) {
              setEnableStaffProfile(true);
              setStaffProfileId(sp.id);
              setStaffType(sp.staff_type || roleBasedType);
              setEmployeeId(sp.employee_id || '');
              setEmployeeIdEdited(Boolean(sp.employee_id));
              setPhotoUrl(sp.photo_url || '');
              setAlternatePhone(sp.alternate_phone || '');
              setGender(sp.gender || '');
              setDob(sp.date_of_birth ? String(sp.date_of_birth).slice(0, 10) : '');
              setBloodGroup(sp.blood_group || '');
              setCurrentAddress(sp.current_address || '');
              setPermanentAddress(sp.permanent_address || '');
              setDepartment(sp.department || '');
              setEmploymentType(sp.employment_type || 'full_time');
              setEmploymentStatus(sp.employment_status || 'active');
              setJoiningDate(sp.joining_date ? String(sp.joining_date).slice(0, 10) : '');
              setLeavingDate(sp.leaving_date ? String(sp.leaving_date).slice(0, 10) : '');
              setNotes(sp.notes || '');
              setTotalExperienceYears(String(sp.total_experience_years ?? 0));
              setQualifications(
                sp.qualifications?.length
                  ? sp.qualifications
                  : [{ degree: '', specialization: '', institution: '', passing_year: '', grade: '' }],
              );
              setExperiences(
                sp.experiences?.length
                  ? sp.experiences
                  : [{ organization: '', role_title: '', from_date: '', to_date: '', years: 0, remarks: '' }],
              );
              const initStaffBatches = sp.batch_ids?.length
                ? sp.batch_ids
                : Array.isArray(found.batch_ids)
                  ? found.batch_ids
                  : [];
              const inferredCourses =
                savedCourseScope === 'assigned_courses' && Array.isArray(found.course_ids) && found.course_ids.length > 0
                  ? found.course_ids
                  : sp.course_ids?.length
                    ? sp.course_ids
                    : Array.from(
                        new Set(
                          batchList
                            .filter(b => initStaffBatches.includes(b.id) && b.course_id)
                            .map(b => b.course_id),
                        ),
                      );
              setSelectedCourseIds(inferredCourses);
              setSelectedSubjectIds(sp.subject_ids || []);
              setSelectedStaffBatchIds(initStaffBatches);
              setMaxWeeklyHours(String(sp.max_weekly_hours ?? 24));
              setSalaryType(sp.salary_type || 'monthly');
              setBasicSalary(String(sp.basic_salary ?? 0));
              setAllowances(String(sp.allowances ?? 0));
              setDeductions(String(sp.deductions ?? 0));
              setBankName(sp.bank_name || '');
              setAccountNumber(sp.account_number || '');
              setIfscCode(sp.ifsc_code || '');
              setUpiId(sp.upi_id || '');
              setPanNumber(sp.pan_number || '');
              setExistingDocs(sp.documents || []);
            } else {
              const initBatches = Array.isArray(found.batch_ids) ? found.batch_ids : [];
              setStaffType(roleBasedType);
              setSelectedStaffBatchIds(initBatches);
              if (savedCourseScope === 'assigned_courses' && Array.isArray(found.course_ids) && found.course_ids.length > 0) {
                setSelectedCourseIds(found.course_ids);
              } else if (initBatches.length > 0) {
                setSelectedCourseIds(
                  Array.from(
                    new Set(
                      batchList
                        .filter(b => initBatches.includes(b.id) && b.course_id)
                        .map(b => b.course_id),
                    ),
                  ),
                );
              }
              const nextId = await getNextEmployeeId(roleBasedType).catch(() => '');
              if (nextId) setEmployeeId(nextId);
            }
          } else {
            showError('User Not Found', 'Could not locate user account.');
            navigate(returnTo);
          }
        }
      } catch (err: unknown) {
        showError('Load Error', err instanceof Error ? err.message : 'Error fetching user data');
      } finally {
        setIsLoading(false);
      }
    };
    init();
  }, [isEditing, userId, navigate]);

  const applyRoleSelection = async (roleIds: string[], preferredPrimaryRoleId?: string) => {
    const uniqueRoleIds = Array.from(new Set(roleIds.filter(id => roles.some(role => role.id === id))));
    const primaryRoleId = preferredPrimaryRoleId && uniqueRoleIds.includes(preferredPrimaryRoleId)
      ? preferredPrimaryRoleId
      : uniqueRoleIds[0] || '';
    const orderedRoleIds = primaryRoleId
      ? [primaryRoleId, ...uniqueRoleIds.filter(id => id !== primaryRoleId)]
      : uniqueRoleIds;
    setSelectedRoleIds(orderedRoleIds);
    setRoleId(primaryRoleId);

    const selectedRolesList = orderedRoleIds
      .map(id => roles.find(r => r.id === id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    const primaryRoleName = selectedRolesList[0]?.name || '';
    setRoleName(primaryRoleName);

    const hasTeacherRole = selectedRolesList.some(r => isTeacherRoleName(r.name));
    const nextType: 'teaching' | 'non_teaching' = hasTeacherRole ? 'teaching' : 'non_teaching';
    setStaffType(nextType);
    if (hasTeacherRole) {
      setEnableStaffProfile(true);
    }
    if (!isEditing) {
      if (isEditorCourseRestricted) setCourseAccessScope('assigned_courses');
      if (!employeeIdEdited) {
        const nextId = await getNextEmployeeId(nextType).catch(() => '');
        if (nextId) setEmployeeId(nextId);
      }
    }
  };

  const handleRoleToggle = async (roleId: string) => {
    if (isEditingSelf) return;
    const nextRoleIds = selectedRoleIds.includes(roleId)
      ? selectedRoleIds.filter(id => id !== roleId)
      : [...selectedRoleIds, roleId];
    const preferredPrimaryRoleId =
      selectedRoleIds.includes(roleId)
        ? selectedRoleIds[0] === roleId
          ? nextRoleIds[0]
          : selectedRoleIds[0]
        : selectedRoleIds[0] || roleId;
    await applyRoleSelection(nextRoleIds, preferredPrimaryRoleId);
  };

  const handlePrimaryRoleChange = (nextPrimaryRoleId: string) => {
    if (isEditingSelf) return;
    void applyRoleSelection(selectedRoleIds, nextPrimaryRoleId);
  };

  const accessCourseOptions = useMemo<MultiSelectOption[]>(
    () =>
      courses
        .filter(c => {
          if (isEditorCourseRestricted && !editorAllowedCourseIds.includes(c.id)) {
            return false;
          }
          if (branchScope === 'assigned_branches') {
            if (selectedBranches.length === 0) return false;
            const courseBranchIds = new Set<string>();
            if (c.branch_id) courseBranchIds.add(c.branch_id);
            if (Array.isArray(c.branch_ids)) {
              c.branch_ids.forEach(bid => {
                if (bid) courseBranchIds.add(bid);
              });
            }
            if (Array.isArray(c.branches)) {
              c.branches.forEach(br => {
                if (br?.id) courseBranchIds.add(br.id);
              });
            }
            return selectedBranches.some(bid => courseBranchIds.has(bid));
          }
          return true;
        })
        .map(c => {
          const branchLabel =
            Array.isArray(c.branches) && c.branches.length > 0
              ? c.branches.map(b => b.name).join(', ')
              : c.branch_name || undefined;
          return {
            value: c.id,
            label: c.name,
            subtitle: c.code ? `Code: ${c.code}` : undefined,
            badge: branchLabel,
          };
        }),
    [courses, isEditorCourseRestricted, editorAllowedCourseIds, branchScope, selectedBranches],
  );

  const assignableRoles = useMemo(() => {
    if (isFullAdmin || isEditingSelf) return roles;
    return roles.filter(r => r.can_manage && !r.is_own_role);
  }, [roles, isFullAdmin, isEditingSelf]);

  const dependentSubjectOptions = useMemo<MultiSelectOption[]>(() => {
    if (selectedCourseIds.length === 0 || selectedStaffBatchIds.length === 0) return [];
    const subjectLookup = new Map(subjects.map(s => [s.id, s]));
    const courseLabelLookup = new Map(
      courses.map(course => [course.id, course.code?.trim() || course.name]),
    );
    const merged = new Map<
      string,
      {
        id: string;
        name: string;
        code: string;
        type?: string;
        batchNames: Set<string>;
        courseLabels: Set<string>;
      }
    >();

    batches
      .filter(
        b =>
          selectedStaffBatchIds.includes(b.id) &&
          selectedCourseIds.includes(b.course_id) &&
          (branchScope !== 'assigned_branches' || !b.branch_id || selectedBranches.includes(b.branch_id)),
      )
      .forEach(batch => {
        (batch.subject_ids || []).forEach(sid => {
          const fullSub = subjectLookup.get(sid);
          if (!fullSub) return;
          const courseLabel = courseLabelLookup.get(batch.course_id);
          const existing = merged.get(sid);
          if (existing) {
            existing.batchNames.add(batch.name);
            if (courseLabel) existing.courseLabels.add(courseLabel);
          } else {
            merged.set(sid, {
              id: sid,
              name: fullSub.name,
              code: fullSub.code,
              type: fullSub.type,
              batchNames: new Set([batch.name]),
              courseLabels: new Set(courseLabel ? [courseLabel] : []),
            });
          }
        });
      });

    return Array.from(merged.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(item => ({
        value: item.id,
        label: item.code ? `${item.name} (${item.code})` : item.name,
        subtitle: [
          item.courseLabels.size > 0 ? Array.from(item.courseLabels).sort().join(', ') : undefined,
          item.batchNames.size > 0
            ? `Batch${item.batchNames.size > 1 ? 'es' : ''}: ${Array.from(item.batchNames).join(', ')}`
            : undefined,
        ]
          .filter(Boolean)
          .join(' • '),
        badge: item.type || undefined,
      }));
  }, [selectedCourseIds, selectedStaffBatchIds, subjects, courses, batches, branchScope, selectedBranches]);

  const dependentBatchOptions = useMemo<MultiSelectOption[]>(() => {
    if (selectedCourseIds.length === 0) return [];
    const courseNameLookup = new Map(courses.map(c => [c.id, c.name]));
    return batches
      .filter(b => {
        if (!selectedCourseIds.includes(b.course_id)) return false;
        if (branchScope === 'assigned_branches' && b.branch_id && !selectedBranches.includes(b.branch_id)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(b => {
        const cName = b.course_name || courseNameLookup.get(b.course_id) || 'Course';
        return {
          value: b.id,
          label: b.code ? `${b.name} (${b.code})` : b.name,
          subtitle: `${cName}${b.branch_name ? ` • ${b.branch_name}` : ''}`,
          badge: b.status || undefined,
        };
      });
  }, [selectedCourseIds, batches, courses, branchScope, selectedBranches]);

  const invalidBatchNames = useMemo(() => {
    if (courseAccessScope !== 'assigned_courses' && !showTeacherAllocations) return [];
    const validIds = new Set(dependentBatchOptions.map(o => o.value));
    const batchLookup = new Map(batches.map(b => [b.id, b.name]));
    return selectedStaffBatchIds
      .filter(id => !validIds.has(id))
      .map(id => batchLookup.get(id) || id);
  }, [selectedStaffBatchIds, dependentBatchOptions, batches, courseAccessScope, showTeacherAllocations]);

  const invalidSubjectNames = useMemo(() => {
    if (!showTeacherAllocations) return [];
    if (courseAccessScope === 'all' && selectedCourseIds.length === 0) return [];
    const validIds = new Set(dependentSubjectOptions.map(o => o.value));
    const subjectLookup = new Map(subjects.map(s => [s.id, s.name]));
    return selectedSubjectIds
      .filter(id => !validIds.has(id))
      .map(id => subjectLookup.get(id) || id);
  }, [selectedSubjectIds, dependentSubjectOptions, subjects, showTeacherAllocations, courseAccessScope, selectedCourseIds]);

  const [pendingConflicts, setPendingConflicts] = useState<UserAccessConflicts | null>(null);

  const handleCourseAllocationChange = (nextCourseIds: string[]) => {
    setSelectedCourseIds(nextCourseIds);
  };

  const handleBatchAllocationChange = (nextBatchIds: string[]) => {
    setSelectedStaffBatchIds(nextBatchIds);
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const res = await uploadStaffPhotoFile(file);
      setPhotoUrl(res.photo_url);
      showSuccess('Photo Uploaded', `${file.name} uploaded.`);
    } catch (err: any) {
      showError('Upload Failed', err?.response?.data?.message || err?.message || 'Unable to upload photo');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleDocumentPick = async (file: File | undefined) => {
    if (!file) return;
    const title = docTitleInput.trim() || file.name;
    if (isEditing && staffProfileId) {
      setIsUploadingDoc(true);
      try {
        const uploaded = await uploadStaffDocument(staffProfileId, file, docTypeInput, title);
        setExistingDocs(prev => [uploaded, ...prev]);
        setDocTitleInput('');
        showSuccess('Document Uploaded', `${title} attached to profile.`);
      } catch (err: any) {
        showError('Upload Failed', err?.response?.data?.message || err?.message || 'Unable to upload document');
      } finally {
        setIsUploadingDoc(false);
      }
    } else {
      setQueuedDocs(prev => [...prev, { file, documentType: docTypeInput, title }]);
      setDocTitleInput('');
    }
  };

  const handleDeleteExistingDoc = async (docId: string) => {
    if (!staffProfileId) return;
    try {
      await deleteStaffDocument(staffProfileId, docId);
      setExistingDocs(prev => prev.filter(d => d.id !== docId));
      showSuccess('Deleted', 'Document removed.');
    } catch (err) {
      showError('Failed', err instanceof Error ? err.message : 'Unable to delete document');
    }
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const performSave = async (confirmRemovals: boolean) => {
    setIsSubmitting(true);
    try {
      const matchedRole =
        (roleId ? roles.find(r => r.id === roleId) : undefined) ||
        (selectedRoleIds[0] ? roles.find(r => r.id === selectedRoleIds[0]) : undefined) ||
        roles.find(r => r.name === roleName);
      const effectiveBatchScope =
        courseAccessScope === 'assigned_courses' && selectedStaffBatchIds.length > 0
          ? 'assigned_batches'
          : 'all';
      const effectiveUserBatches =
        effectiveBatchScope === 'all' ? [] : selectedStaffBatchIds;

      const payload: UpdateUserPayload = {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        designation: null,
        role_id: matchedRole?.id || null,
        role_ids: selectedRoleIds,
        role_name: matchedRole?.name || roleName || 'Teacher',
        reporting_to_user_id: reportingToUserId || null,
        branch_access_scope: branchScope,
        branch_ids: branchScope === 'all' ? [] : selectedBranches,
        batch_access_scope: effectiveBatchScope,
        batch_ids: effectiveUserBatches,
        course_access_scope: courseAccessScope,
        course_ids: courseAccessScope === 'all' ? [] : selectedCourseIds,
        subject_ids: showTeacherAllocations ? selectedSubjectIds : undefined,
        max_weekly_hours: showTeacherAllocations ? Number(maxWeeklyHours) || 24 : undefined,
        sync_teacher_allocation: showTeacherAllocations,
        confirm_removals: confirmRemovals,
        status,
      };

      let savedUserId = userId || createdUserId || '';
      if ((isEditing && userId) || createdUserId) {
        const targetId = userId || createdUserId!;
        await updateUser(targetId, payload);
        savedUserId = targetId;
      } else {
        payload.password = password || 'Password@123';
        const createdUser = await createUser(payload);
        savedUserId = createdUser.id;
        setCreatedUserId(createdUser.id);
      }

      if (enableStaffProfile && savedUserId) {
        const cleanQuals = qualifications.filter(q => q.degree.trim().length > 0);
        const cleanExps = experiences.filter(ex => ex.organization.trim().length > 0);

        const savedStaff = await upsertStaffByUserId(savedUserId, {
          employee_id: employeeId.trim(),
          staff_type: staffType,
          full_name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          alternate_phone: alternatePhone.trim(),
          gender,
          date_of_birth: dob || null,
          blood_group: bloodGroup.trim(),
          photo_url: photoUrl || null,
          current_address: currentAddress.trim(),
          permanent_address: permanentAddress.trim(),
          emergency_contact_name: '',
          emergency_contact_phone: '',
          department: department.trim(),
          designation: '',
          employment_type: employmentType,
          employment_status: employmentStatus,
          joining_date: joiningDate || null,
          leaving_date: leavingDate || null,
          total_experience_years: Number(totalExperienceYears) || 0,
          qualifications: cleanQuals,
          experiences: cleanExps,
          course_ids: selectedCourseIds,
          subject_ids: showTeacherAllocations ? selectedSubjectIds : [],
          batch_ids: selectedStaffBatchIds,
          branch_ids: branchScope === 'all' ? [] : selectedBranches,
          max_weekly_hours: Number(maxWeeklyHours) || 24,
          salary_type: salaryType,
          basic_salary: Number(basicSalary) || 0,
          allowances: Number(allowances) || 0,
          deductions: Number(deductions) || 0,
          bank_name: bankName.trim(),
          account_number: accountNumber.trim(),
          ifsc_code: ifscCode.trim(),
          upi_id: upiId.trim(),
          pan_number: panNumber.trim(),
          notes: notes.trim(),
        });

        for (const q of queuedDocs) {
          await uploadStaffDocument(savedStaff.id, q.file, q.documentType, q.title).catch(() => undefined);
        }
      }

      setPendingConflicts(null);
      if (isEditing) {
        showSuccess('User & Staff Profile Updated', `Account for "${payload.name}" updated successfully.`);
      } else {
        showSuccess(
          'User Created',
          `User "${payload.name}" created${enableStaffProfile ? ' with complete Teacher/Staff profile' : ''} and login credentials sent to ${payload.email}.`,
        );
      }

      navigate(returnTo);
    } catch (err: any) {
      if (err?.response?.status === 409 && err?.response?.data?.requires_confirmation && err?.response?.data?.conflicts) {
        setPendingConflicts(err.response.data.conflicts as UserAccessConflicts);
        return;
      }
      const serverMsg = err?.response?.data?.message || err?.message || 'Error saving user account';
      showError('Submission Failed', serverMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      showWarning('Required Fields', 'User name and official email address are mandatory.');
      return;
    }
    if (name.trim().length > 150 || email.trim().length > 254 || phone.trim().length > 40) {
      showWarning('Input Too Long', 'Names are limited to 150 characters, email addresses to 254, and phone numbers to 40.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showWarning('Invalid Email', 'Enter a valid email address.');
      return;
    }
    if (phone.trim() && !/^[+()\d\s.-]+$/.test(phone.trim())) {
      showWarning('Invalid Phone Number', 'Use digits and standard phone punctuation such as +, spaces, parentheses, dots, or hyphens.');
      return;
    }
    if (!isEditing && (password.length < 6 || password.length > 72)) {
      showWarning('Invalid Password', 'Initial passwords must be between 6 and 72 characters.');
      return;
    }
    if (enableStaffProfile) {
      const staffTextLengths: Array<[string, number]> = [
        [employeeId, 50], [alternatePhone, 40], [gender, 20], [bloodGroup, 15],
        [currentAddress, 500], [permanentAddress, 500], [department, 100], [notes, 1500],
        [bankName, 120], [accountNumber, 60], [ifscCode, 30], [upiId, 100], [panNumber, 30],
      ];
      if (staffTextLengths.some(([value, limit]) => value.trim().length > limit)
        || qualifications.length > 50 || experiences.length > 50
        || qualifications.some(row => (row.degree || '').length > 150 || (row.specialization || '').length > 150
          || (row.institution || '').length > 200 || (row.passing_year || '').length > 10 || (row.grade || '').length > 50)
        || experiences.some(row => (row.organization || '').length > 200 || (row.role_title || '').length > 150
          || (row.from_date || '').length > 10 || (row.to_date || '').length > 10 || (row.remarks || '').length > 500)) {
        showWarning('Staff Details Too Long', 'One or more staff profile fields exceed the supported length.');
        return;
      }
      if ([phone, alternatePhone].some(value => value.trim() && !/^[+()\d\s.-]+$/.test(value.trim()))
        || (accountNumber.trim() && !/^[A-Za-z0-9 -]+$/.test(accountNumber.trim()))
        || [ifscCode, panNumber].some(value => value.trim() && !/^[A-Za-z0-9]+$/.test(value.trim()))
        || (upiId.trim() && !/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$/.test(upiId.trim()))) {
        showWarning('Invalid Staff Details', 'Check phone and bank details for a valid format.');
        return;
      }
      if (!Number.isFinite(Number(totalExperienceYears)) || Number(totalExperienceYears) < 0
        || Number(totalExperienceYears) > 80 || !Number.isInteger(Number(maxWeeklyHours))
        || Number(maxWeeklyHours) < 1 || Number(maxWeeklyHours) > 80
        || [basicSalary, allowances, deductions].some(value => !Number.isFinite(Number(value))
          || Number(value) < 0 || Number(value) > 1_000_000_000)) {
        showWarning('Invalid Staff Numbers', 'Check experience, weekly hours, and salary values against their allowed ranges.');
        return;
      }
    }

    if (selectedRoleIds.length === 0) {
      showWarning('Role Required', 'Please select at least one role for this user.');
      return;
    }

    if (branchScope === 'assigned_branches' && selectedBranches.length === 0) {
      showWarning('Branch Selection', 'Please select at least one branch for this restricted user.');
      return;
    }

    if (!courseAccessScope) {
      goToSection(formSections[2]);
      setActiveStaffTab('allocations');
      showWarning(
        'Course Access Scope Required',
        'Please select whether this user can access All Courses or Allocated Courses Only under Data Access.',
      );
      return;
    }

    if (courseAccessScope === 'assigned_courses' && selectedCourseIds.length === 0) {
      goToSection(formSections[2]);
      setActiveStaffTab('allocations');
      showWarning(
        'Course Selection Required',
        'Please select at least one course when Allocated Courses Only is chosen.',
      );
      return;
    }

    await performSave(false);
  };

  return (
    <>
      <PageMeta title={isEditing ? 'Edit User | Administration' : 'Add User | Administration'} />
      <main className="space-y-5">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={returnTo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              {backLabel}
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSave className="size-4" />
              {isSubmitting ? 'Saving...' : isEditing ? 'Update User Account' : 'Save & Create User'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading user profile...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={formSections}
              activeSection={activeSection}
              onSelect={goToSection}
            />

            {/* Form Body */}
            <form onSubmit={handleSubmit} className="min-w-0">
              {/* SECTION 1: PROFILE, CONTACT & SECURITY */}
              {activeSection === formSections[0].id && (
              <FormSection id="user-profile" title="1. User Profile & Security" icon={LuUserRound}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={150}
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="e.g. Dr. Arvind Joshi"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Email Address (Login Username) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={254}
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="a.joshi@classroom.edu"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Mobile / Phone Number</label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="+91 98203 34567"
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">Account Activation Status</label>
                    <SearchableSelect
                      value={status}
                      onChange={e => setStatus(e.target.value as any)}
                      className={inputClass}
                    >
                      <option value="active">Active (Can log in immediately)</option>
                      <option value="inactive">Inactive (Access suspended)</option>
                    </SearchableSelect>
                  </div>

                  {!isEditing && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-default-700">
                        Initial Password <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        maxLength={72}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className={inputClass}
                      />
                      <p className="text-[11px] text-default-500 mt-1">
                        User can change their password on first login or via the Reset Password facility.
                      </p>
                    </div>
                  )}
                </div>
                <FormStepFooter sections={formSections} stepIndex={0} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 2: ROLE ASSIGNMENT */}
              {activeSection === formSections[1].id && (
              <FormSection id="user-role" title="2. Role Assignment & Authorization" icon={LuShieldCheck}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-default-700">
                        System Roles <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[11px] font-medium text-default-500">
                        {selectedRoleIds.length} selected
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 max-h-48 overflow-y-auto rounded-lg border border-default-200 bg-white divide-y divide-default-100 ${
                        isEditingSelf ? 'opacity-60 pointer-events-none' : ''
                      }`}
                    >
                      {assignableRoles.length === 0 ? (
                        <p className="px-3 py-2.5 text-xs text-default-400">No assignable roles available.</p>
                      ) : (
                        assignableRoles.map(r => {
                          const isChecked = selectedRoleIds.includes(r.id);
                          const isPrimary = selectedRoleIds[0] === r.id;
                          return (
                            <label
                              key={r.id}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                                isChecked ? 'bg-primary/5 text-default-900' : 'text-default-700 hover:bg-default-50'
                              }`}
                            >
                              <span
                                className="flex items-center gap-2 min-w-0"
                                style={{ paddingLeft: `${r.depth * 14}px` }}
                              >
                                <input
                                  type="checkbox"
                                  className="form-checkbox rounded border-default-300 text-primary focus:ring-primary/20"
                                  checked={isChecked}
                                  disabled={isEditingSelf}
                                  onChange={() => void handleRoleToggle(r.id)}
                                />
                                <span className="truncate font-medium">{r.name}</span>
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                {isPrimary && (
                                  <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                    Primary
                                  </span>
                                )}
                                <span className="text-[10px] text-default-400">
                                  {r.is_system ? 'System' : 'Custom'}
                                </span>
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                    <div className="mt-3">
                      <label className="block text-xs font-semibold text-default-700">Primary Role</label>
                      <SearchableSelect
                        value={roleId}
                        disabled={isEditingSelf || selectedRoleIds.length === 0}
                        onChange={e => handlePrimaryRoleChange(e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Select a role</option>
                        {selectedRoleIds
                          .map(id => assignableRoles.find(role => role.id === id))
                          .filter((role): role is HierarchicalRoleItem => Boolean(role))
                          .map(role => (
                            <option key={role.id} value={role.id}>
                              {'— '.repeat(role.depth)}
                              {role.name}
                              {role.parent_role_name ? ` (Under ${role.parent_role_name})` : ''}
                            </option>
                          ))}
                      </SearchableSelect>
                    </div>
                    <p className="text-[11px] text-default-500 mt-1.5">
                      {isEditingSelf
                        ? 'You cannot change your own roles.'
                        : 'Select one or more roles. Users with multiple roles can switch their active role from the topbar.'}
                    </p>
                    {isEditing && !roleId && roleName && (
                      <p className="mt-1.5 text-[11px] text-amber-700">
                        This role name matches more than one role. Select the exact role before saving.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Reporting Manager (Optional)
                    </label>
                    <SearchableSelect
                      value={reportingToUserId}
                      onChange={e => setReportingToUserId(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">Follow Role Hierarchy Automatically</option>
                      {allUsers
                        .filter(u => !userId || u.id !== userId)
                        .map(u => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.role_name})
                          </option>
                        ))}
                    </SearchableSelect>
                    <p className="text-[11px] text-default-500 mt-1.5">
                      Direct supervisor who can also view and manage this user&apos;s staff record.
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold text-blue-900">
                      {showTeacherAllocations
                        ? 'Teacher Profile, Academic Allocations & Data Access Active (Section 5)'
                        : 'Staff HR Profile & Course/Batch Access Active (Section 5)'}
                    </p>
                    <p className="text-[11px] text-blue-700">
                      {showTeacherAllocations
                        ? 'Includes Photo, Department, Joining/Leaving dates, Qualifications, Experience, Course/Subject/Batch access & allocation, Salary & Documents.'
                        : 'Includes Employee ID, Photo, Department, Joining/Leaving dates, Qualifications, Experience, Course/Batch access, Salary & Documents.'}
                    </p>
                  </div>
                  {!isTeacherRole && (
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-blue-900 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={enableStaffProfile}
                        onChange={e => setEnableStaffProfile(e.target.checked)}
                        className="rounded border-blue-300 text-primary focus:ring-primary"
                      />
                      Enable Staff HR Record
                    </label>
                  )}
                </div>
                <FormStepFooter sections={formSections} stepIndex={1} onSelect={goToSection} />
              </FormSection>
              )}

              {/* SECTION 3: DATA ACCESS & OPTIONAL STAFF HR TABS */}
              {activeSection === formSections[2].id && (
              <FormSection
                id="staff-profile-tabs"
                title={
                  enableStaffProfile
                    ? showTeacherAllocations
                      ? '3. Data Access & Teacher Profile'
                      : '3. Data Access & Staff Profile'
                    : '3. Data Access'
                }
                icon={LuBriefcase}
              >
                {/* Clean Underline Sub-Tabs (Only shown when Staff Profile is enabled) */}
                {enableStaffProfile && (
                  <div className="flex flex-wrap border-b border-default-200 -mx-5 px-5 -mt-1">
                    {(
                      [
                        { key: 'allocations', label: 'Data Access', icon: LuBookOpen },
                        { key: 'identity', label: 'Identity & Employment', icon: LuUserRound },
                        { key: 'qualifications', label: 'Qualifications & Salary', icon: LuGraduationCap },
                        { key: 'documents', label: 'Documents', icon: LuFileText },
                      ] as Array<{ key: StaffTabKey; label: string; icon: IconType }>
                    ).map(tab => {
                      const TabIcon = tab.icon;
                      const active = activeStaffTab === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setActiveStaffTab(tab.key)}
                          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                            active
                              ? 'border-primary text-primary'
                              : 'border-transparent text-default-500 hover:text-default-800'
                          }`}
                        >
                          <TabIcon className="size-4" />
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* TAB 1: IDENTITY, PHOTO & PERSONAL */}
                {enableStaffProfile && activeStaffTab === 'identity' && (
                    <div className="space-y-5">
                      <div className="flex flex-wrap items-center gap-4">
                        {photoUrl ? (
                          <img
                            src={getFullPhotoUrl(photoUrl) || undefined}
                            alt={name || 'Staff'}
                            className="size-16 rounded-full object-cover border border-default-200"
                          />
                        ) : (
                          <div className="flex size-16 items-center justify-center rounded-full bg-default-100 text-default-400">
                            <LuUserRound className="size-7" />
                          </div>
                        )}
                        <div className="space-y-1">
                          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                            <LuUpload className="size-3.5" />
                            <span>{isUploadingPhoto ? 'Uploading...' : 'Upload Profile Photograph'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUploadingPhoto}
                              onChange={e => void handlePhotoUpload(e.target.files?.[0])}
                              className="hidden"
                            />
                          </label>
                          <p className="text-[11px] text-default-500">Used on Staff Directory and Dynamic ID Card.</p>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Employee ID</label>
                          <input
                            type="tel"
                            maxLength={40}
                            value={employeeId}
                            onChange={e => {
                              setEmployeeId(e.target.value);
                              setEmployeeIdEdited(true);
                            }}
                            placeholder="e.g. TCH-2026-001"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Alternate Phone</label>
                          <input
                            type="text"
                            value={alternatePhone}
                            onChange={e => setAlternatePhone(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Gender</label>
                          <SearchableSelect value={gender} onChange={e => setGender(e.target.value)} className={inputClass}>
                            <option value="">Select</option>
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                          </SearchableSelect>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Date of Birth</label>
                          <input type="date" value={dob} onChange={e => setDob(e.target.value)} className={inputClass} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Blood Group (for ID Card)</label>
                          <SearchableSelect value={bloodGroup} onChange={e => setBloodGroup(e.target.value)} className={inputClass}>
                            <option value="">Select</option>
                            {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                              <option key={bg} value={bg}>{bg}</option>
                            ))}
                          </SearchableSelect>
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Current Address</label>
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={currentAddress}
                            onChange={e => setCurrentAddress(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Permanent Address</label>
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={permanentAddress}
                            onChange={e => setPermanentAddress(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* DEPARTMENT & EMPLOYMENT (Grouped under Identity & Employment) */}
                  {enableStaffProfile && activeStaffTab === 'identity' && (
                    <div className="space-y-4 border-t border-default-200 pt-5 mt-5">
                      <h3 className="text-sm font-semibold text-default-900">Department &amp; Employment</h3>
                      <div className="grid gap-4 sm:grid-cols-3">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <label className="block text-xs font-semibold text-default-700">Department</label>
                            <Link
                              to={`/administration/departments/create?redirect=${encodeURIComponent(
                                isEditing && userId
                                  ? `/administration/users/edit/${userId}`
                                  : '/administration/users/create',
                              )}`}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                            >
                              <LuPlus className="size-3" /> Add Department
                            </Link>
                          </div>
                          <SearchableSelect
                            value={department}
                            onChange={e => setDepartment(e.target.value)}
                            className={inputClass}
                          >
                            <option value="">Select Department</option>
                            {departments.map(d => (
                              <option key={d.id} value={d.name}>
                                {d.name}
                              </option>
                            ))}
                            {department &&
                              !departments.some(
                                d => d.name.toLowerCase() === department.toLowerCase(),
                              ) && <option value={department}>{department}</option>}
                          </SearchableSelect>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Employment Type</label>
                          <SearchableSelect
                            value={employmentType}
                            onChange={e => setEmploymentType(e.target.value as StaffProfileItem['employment_type'])}
                            className={inputClass}
                          >
                            <option value="full_time">Full-Time</option>
                            <option value="part_time">Part-Time</option>
                            <option value="visiting">Visiting Faculty</option>
                            <option value="contract">Contract</option>
                          </SearchableSelect>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Employment Status</label>
                          <SearchableSelect
                            value={employmentStatus}
                            onChange={e => setEmploymentStatus(e.target.value as StaffProfileItem['employment_status'])}
                            className={inputClass}
                          >
                            <option value="active">Active</option>
                            <option value="probation">Probation</option>
                            <option value="on_leave">On Leave</option>
                            <option value="resigned">Resigned</option>
                            <option value="terminated">Terminated</option>
                            <option value="inactive">Inactive</option>
                          </SearchableSelect>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Joining Date</label>
                          <input
                            type="date"
                            value={joiningDate}
                            onChange={e => setJoiningDate(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Leaving Date</label>
                          <input
                            type="date"
                            value={leavingDate}
                            onChange={e => setLeavingDate(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-default-700">HR Remarks / Assignment Notes</label>
                        <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} className={inputClass} />
                      </div>
                    </div>
                  )}

                  {/* TAB 3: EDUCATIONAL QUALIFICATIONS & EXPERIENCE */}
                  {activeStaffTab === 'qualifications' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase text-default-600">Educational Qualification Details</h3>
                        <button
                          type="button"
                          onClick={() =>
                            setQualifications(prev => [
                              ...prev,
                              { degree: '', specialization: '', institution: '', passing_year: '', grade: '' },
                            ])
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <LuPlus className="size-3.5" /> Add Qualification
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {qualifications.map((q, idx) => (
                          <div key={idx} className="grid gap-2 sm:grid-cols-6 items-end rounded-lg border border-default-200 p-3 bg-default-50/40">
                            <input
                              placeholder="Degree (e.g. M.Sc)"
                              value={q.degree}
                              onChange={e =>
                                setQualifications(prev => prev.map((r, i) => (i === idx ? { ...r, degree: e.target.value } : r)))
                              }
                              className={inputClass}
                            />
                            <input
                              placeholder="Specialization"
                              value={q.specialization || ''}
                              onChange={e =>
                                setQualifications(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, specialization: e.target.value } : r)),
                                )
                              }
                              className={inputClass}
                            />
                            <input
                              placeholder="University / Institute"
                              value={q.institution || ''}
                              onChange={e =>
                                setQualifications(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, institution: e.target.value } : r)),
                                )
                              }
                              className={`${inputClass} sm:col-span-2`}
                            />
                            <input
                              placeholder="Year / Grade"
                              value={q.passing_year || ''}
                              onChange={e =>
                                setQualifications(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, passing_year: e.target.value } : r)),
                                )
                              }
                              className={inputClass}
                            />
                            <button
                              type="button"
                              onClick={() => setQualifications(prev => prev.filter((_, i) => i !== idx))}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                  <LuTrash2 className="size-4" />
                                </button>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <h3 className="text-xs font-bold uppercase text-default-600">Professional Experience</h3>
                          <label className="text-xs text-default-600 flex items-center gap-1.5">
                            Total Years:
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              value={totalExperienceYears}
                              onChange={e => setTotalExperienceYears(e.target.value)}
                              className="w-20 rounded border border-default-200 px-2 py-1 text-xs"
                            />
                          </label>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExperiences(prev => [
                              ...prev,
                              { organization: '', role_title: '', from_date: '', to_date: '', years: 0, remarks: '' },
                            ])
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <LuPlus className="size-3.5" /> Add Experience
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {experiences.map((ex, idx) => (
                          <div key={idx} className="grid gap-2 sm:grid-cols-6 items-end rounded-lg border border-default-200 p-3 bg-default-50/40">
                            <input
                              placeholder="Organization / School"
                              value={ex.organization}
                              onChange={e =>
                                setExperiences(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, organization: e.target.value } : r)),
                                )
                              }
                              className={`${inputClass} sm:col-span-2`}
                            />
                            <input
                              placeholder="Role / Title"
                              value={ex.role_title || ''}
                              onChange={e =>
                                setExperiences(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, role_title: e.target.value } : r)),
                                )
                              }
                              className={inputClass}
                            />
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              placeholder="Years"
                              value={ex.years ?? 0}
                              onChange={e =>
                                setExperiences(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, years: Number(e.target.value) } : r)),
                                )
                              }
                              className={inputClass}
                            />
                            <input
                              placeholder="Duration / Remarks"
                              value={ex.remarks || ''}
                              onChange={e =>
                                setExperiences(prev =>
                                  prev.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r)),
                                )
                              }
                              className={inputClass}
                            />
                            <button
                              type="button"
                              onClick={() => setExperiences(prev => prev.filter((_, i) => i !== idx))}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            >
                                  <LuTrash2 className="size-4" />
                                </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: DATA ACCESS (BRANCHES, COURSES, BATCHES, SUBJECTS FOR TEACHER) */}
                  {activeStaffTab === 'allocations' && (
                    <div className="space-y-5">
                      {isEditingSelf && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          You cannot edit your own branch, course, or batch access.
                        </p>
                      )}
                      {(invalidBatchNames.length > 0 || invalidSubjectNames.length > 0) && (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 space-y-1">
                          <p className="font-semibold">
                            Pending removals due to changed courses or branches (will be confirmed before saving):
                          </p>
                          {invalidBatchNames.length > 0 && (
                            <p>Batches to remove: {invalidBatchNames.join(', ')}</p>
                          )}
                          {invalidSubjectNames.length > 0 && (
                            <p>Subjects to remove: {invalidSubjectNames.join(', ')}</p>
                          )}
                        </div>
                      )}

                      {/* 1. BRANCHES */}
                      <div className="rounded-xl border border-default-200 bg-default-50 p-4 space-y-3">
                        <span className="text-xs font-semibold text-default-900 block">
                          1. Branch Access
                        </span>
                        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 text-xs">
                          <label className="flex items-center gap-2 cursor-pointer font-medium text-default-800">
                            <input
                              type="radio"
                              name="branchScope"
                              disabled={isEditingSelf}
                              checked={branchScope === 'all'}
                              onChange={() => setBranchScope('all')}
                              className="text-primary focus:ring-primary"
                            />
                            <span>All Branches (Full Institute Organization Access)</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer font-medium text-default-800">
                            <input
                              type="radio"
                              name="branchScope"
                              disabled={isEditingSelf}
                              checked={branchScope === 'assigned_branches'}
                              onChange={() => setBranchScope('assigned_branches')}
                              className="text-primary focus:ring-primary"
                            />
                            <span>Restricted to Specific Branch(es)</span>
                          </label>
                        </div>

                        {branchScope === 'assigned_branches' && (
                          <div className="pt-3 border-t border-default-200">
                            <p className="text-xs font-medium text-default-700 mb-2">
                              Check the locations this user can access:
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white p-3 rounded-lg border border-default-200">
                              {branches.map(b => (
                                <label key={b.id} className="flex items-center gap-2 text-xs text-default-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    disabled={isEditingSelf}
                                    checked={selectedBranches.includes(b.id)}
                                    onChange={e => {
                                      if (isEditingSelf) return;
                                      if (e.target.checked) {
                                        setSelectedBranches(prev => [...prev, b.id]);
                                      } else {
                                        setSelectedBranches(prev => prev.filter(x => x !== b.id));
                                      }
                                    }}
                                    className="size-4 rounded border-default-300 text-primary"
                                  />
                                  <div>
                                    <span className="font-semibold text-default-800">{b.name}</span>
                                    <span className="block text-[11px] text-default-500">{b.city || 'Campus'}</span>
                                  </div>
                                </label>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 2. COURSES */}
                      <div className="rounded-xl border border-default-200 bg-default-50 p-4 space-y-3">
                        <span className="block text-xs font-semibold text-default-900">
                          2. Course Access <span className="text-rose-500">*</span>
                        </span>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-xs">
                          <label className="flex items-center gap-2 cursor-pointer font-medium text-default-800">
                            <input
                              type="radio"
                              name="courseAccessScope"
                              disabled={isEditingSelf}
                              checked={courseAccessScope === 'assigned_courses'}
                              onChange={() => setCourseAccessScope('assigned_courses')}
                              className="text-primary focus:ring-primary"
                            />
                            <span>Allocated Courses Only (Restricted Access)</span>
                          </label>
                          {!isEditorCourseRestricted && (
                            <label className="flex items-center gap-2 cursor-pointer font-medium text-default-800">
                              <input
                                type="radio"
                                name="courseAccessScope"
                                disabled={isEditingSelf}
                                checked={courseAccessScope === 'all'}
                                onChange={() => setCourseAccessScope('all')}
                                className="text-primary focus:ring-primary"
                              />
                              <span>All Courses (Full Course Data Access)</span>
                            </label>
                          )}
                        </div>
                        <p className="text-[11px] text-default-500">
                          {courseAccessScope === 'assigned_courses'
                            ? 'This user will only access course records (students, admissions, enquiries, fees, exams) for the selected courses below. At least one course is required.'
                            : courseAccessScope === 'all'
                              ? 'This user has access to all courses across their allowed branches.'
                              : 'Select whether this user can access Allocated Courses Only or All Courses.'}
                        </p>

                        {(courseAccessScope === 'assigned_courses' || showTeacherAllocations) && (
                          <MultiSelectAutocomplete
                            id="staff-course-allocation"
                            label={
                              showTeacherAllocations
                                ? 'Courses (Data Access & Teaching Allocation)'
                                : 'Allowed Courses'
                            }
                            placeholder="Search & select courses..."
                            searchPlaceholder="Search courses by name or code..."
                            emptyText={
                              branchScope === 'assigned_branches' && selectedBranches.length === 0
                                ? 'Select at least one branch above first'
                                : 'No courses assigned to the selected branch(es)'
                            }
                            options={accessCourseOptions}
                            value={selectedCourseIds}
                            onChange={vals => {
                              if (!isEditingSelf) handleCourseAllocationChange(vals);
                            }}
                            helperText={
                              showTeacherAllocations
                                ? 'For teachers, this selection saves both course data access (when Allocated Only is selected) and teaching allocation. Select batches next to view their subjects.'
                                : 'Select at least one course for Allocated Courses Only access. Batches below filter automatically.'
                            }
                          />
                        )}
                      </div>

                      {/* 3. BATCHES */}
                      {(courseAccessScope === 'assigned_courses' || showTeacherAllocations) && (
                        <MultiSelectAutocomplete
                          id="staff-batch-allocation"
                          label="3. Batch Assignment"
                          placeholder={
                            selectedCourseIds.length === 0
                              ? 'Select course(s) above first...'
                              : 'Search & select dependent batches...'
                          }
                          searchPlaceholder="Search batches by name, class, course, or branch..."
                          emptyText={
                            selectedCourseIds.length === 0
                              ? 'Select at least one course above first'
                              : 'No batches created under the selected course(s)'
                          }
                          disabled={selectedCourseIds.length === 0 || isEditingSelf}
                          options={dependentBatchOptions}
                          value={selectedStaffBatchIds}
                          onChange={vals => {
                            if (!isEditingSelf) handleBatchAllocationChange(vals);
                          }}
                          helperText={
                            selectedCourseIds.length > 0
                              ? `Showing ${dependentBatchOptions.length} batch(es) across ${selectedCourseIds.length} selected course(s).`
                              : 'Dependent on Courses above.'
                          }
                        />
                      )}

                      {/* 4. SUBJECTS (TEACHER ROLE ONLY) */}
                      {showTeacherAllocations && (
                        <>
                          <MultiSelectAutocomplete
                            id="staff-subject-allocation"
                            label="4. Subject Allocation (Teacher Role)"
                            placeholder={
                              selectedCourseIds.length === 0
                                ? 'Select course(s) above first...'
                                : selectedStaffBatchIds.length === 0
                                  ? 'Select batch(es) above first...'
                                  : 'Search & select subjects from selected batch(es)...'
                            }
                            searchPlaceholder="Search subjects by name, code, or batch..."
                            emptyText={
                              selectedCourseIds.length === 0
                                ? 'Select at least one course above first'
                                : selectedStaffBatchIds.length === 0
                                  ? 'Select at least one batch above first'
                                  : 'No subjects mapped to the selected batch(es)'
                            }
                            disabled={selectedCourseIds.length === 0 || selectedStaffBatchIds.length === 0}
                            options={dependentSubjectOptions}
                            value={selectedSubjectIds}
                            onChange={setSelectedSubjectIds}
                            helperText={
                              selectedCourseIds.length === 0
                                ? 'Dependent on Courses above.'
                                : selectedStaffBatchIds.length === 0
                                  ? 'Select batch(es) above to view their subjects.'
                                  : `Showing ${dependentSubjectOptions.length} subject(s) across ${selectedStaffBatchIds.length} selected batch(es).`
                            }
                          />

                          <div className="sm:max-w-xs">
                            <label className="block text-xs font-semibold text-default-700">Max Weekly Teaching Hours</label>
                            <input
                              type="number"
                              min="1"
                              max="80"
                              value={maxWeeklyHours}
                              onChange={e => setMaxWeeklyHours(e.target.value)}
                              className={inputClass}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* SALARY & BANK DETAILS (Grouped under Qualifications & Salary) */}
                  {enableStaffProfile && activeStaffTab === 'qualifications' && (
                    <div className="space-y-4 border-t border-default-200 pt-5 mt-5">
                      <h3 className="text-sm font-semibold text-default-900">Salary &amp; Bank Details</h3>
                      <div className="grid gap-4 sm:grid-cols-5">
                        <div>
                          <label className="block text-xs font-semibold text-default-700">
                            Pay Basis{isTeacherRole && <span className="ml-1 text-rose-600">*</span>}
                          </label>
                          <SearchableSelect
                            required={isTeacherRole}
                            value={salaryType}
                            onChange={e => setSalaryType(e.target.value as StaffProfileItem['salary_type'])}
                            className={inputClass}
                          >
                            <option value="monthly">Monthly Fixed</option>
                            <option value="hourly">Per Hour</option>
                            <option value="per_lecture">Per Lecture</option>
                            <option value="per_day">Per Day</option>
                            <option value="contract">Fixed Contract</option>
                          </SearchableSelect>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">
                            {payBasisAmountLabel}{isTeacherRole && <span className="ml-1 text-rose-600">*</span>}
                          </label>
                          <input
                            type="number"
                            min={isTeacherRole ? '0.01' : '0'}
                            step="0.01"
                            required={isTeacherRole}
                            value={basicSalary}
                            onChange={e => setBasicSalary(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Monthly Allowances (INR)</label>
                          <input
                            type="number"
                            min="0"
                            value={allowances}
                            onChange={e => setAllowances(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Monthly Deductions (INR)</label>
                          <input
                            type="number"
                            min="0"
                            value={deductions}
                            onChange={e => setDeductions(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                          <span className="block text-[11px] font-semibold text-emerald-700">
                            {salaryType === 'monthly' || salaryType === 'contract' ? 'Net Monthly Pay' : 'Attendance-Based Rate'}
                          </span>
                          <span className="text-base font-bold text-emerald-900">
                            ₹{(salaryType === 'monthly' || salaryType === 'contract'
                              ? netSalary
                              : Number(basicSalary) || 0).toLocaleString('en-IN')}
                          </span>
                          {salaryType !== 'monthly' && salaryType !== 'contract' && (
                            <span className="block text-[10px] text-emerald-800">Final pay uses approved attendance.</span>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-3">
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Bank Name</label>
                          <input type="text" value={bankName} onChange={e => setBankName(e.target.value)} className={inputClass} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Account Number</label>
                          <input
                            type="text"
                            value={accountNumber}
                            onChange={e => setAccountNumber(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">IFSC Code</label>
                          <input type="text" value={ifscCode} onChange={e => setIfscCode(e.target.value)} className={inputClass} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">UPI ID</label>
                          <input type="text" value={upiId} onChange={e => setUpiId(e.target.value)} className={inputClass} />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">PAN Number</label>
                          <input type="text" value={panNumber} onChange={e => setPanNumber(e.target.value)} className={inputClass} />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 6: DOCUMENT UPLOADS */}
                  {activeStaffTab === 'documents' && (
                    <div className="space-y-4">
                      <div className="grid gap-3 sm:grid-cols-3 items-end">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <label className="block text-xs font-semibold text-default-700">Document Type</label>
                            <Link
                              to="/settings/system"
                              className="text-[11px] font-semibold text-primary hover:underline"
                            >
                              Configure in System Settings
                            </Link>
                          </div>
                          <SearchableSelect value={docTypeInput} onChange={e => setDocTypeInput(e.target.value)} className={inputClass}>
                            {staffDocTypes.length > 0 ? (
                              <>
                                {staffDocTypes.map(dt => (
                                  <option key={dt.id} value={dt.name}>
                                    {dt.name}{dt.is_mandatory ? ' *' : ''}
                                  </option>
                                ))}
                                <option value="other">Other Document</option>
                              </>
                            ) : (
                              <>
                                <option value="resume">Resume / CV</option>
                                <option value="identity_proof">Aadhaar / PAN / ID Proof</option>
                                <option value="qualification">Degree / Qualification Certificate</option>
                                <option value="experience_letter">Experience / Relieving Letter</option>
                                <option value="joining_letter">Appointment / Joining Letter</option>
                                <option value="other">Other Document</option>
                              </>
                            )}
                          </SearchableSelect>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-default-700">Document Title</label>
                          <input
                            type="text"
                            value={docTitleInput}
                            onChange={e => setDocTitleInput(e.target.value)}
                            placeholder="e.g. M.Sc Degree Certificate"
                            className={inputClass}
                          />
                        </div>
                        <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                          <LuUpload className="size-4" />
                          <span>{isUploadingDoc ? 'Uploading...' : 'Select & Attach File'}</span>
                          <input
                            type="file"
                            disabled={isUploadingDoc}
                            onChange={e => {
                              void handleDocumentPick(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {(existingDocs.length > 0 || queuedDocs.length > 0) && (
                        <div className="divide-y divide-default-150 rounded-lg border border-default-200">
                          {existingDocs.map(doc => (
                            <div key={doc.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                              <div>
                                <span className="font-semibold text-default-900">{doc.title}</span>
                                <span className="ml-2 rounded bg-default-100 px-2 py-0.5 text-[10px] uppercase text-default-600">
                                  {doc.document_type.replace('_', ' ')}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                <a
                                  href={getFullPhotoUrl(doc.file_url) || undefined}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-primary hover:underline"
                                >
                                  View
                                </a>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteExistingDoc(doc.id)}
                                  className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <LuTrash2 className="size-4" />
                                </button>
                              </div>
                            </div>
                          ))}
                          {queuedDocs.map((q, idx) => (
                            <div key={idx} className="flex items-center justify-between px-4 py-2.5 text-xs bg-amber-50/40">
                              <div>
                                <span className="font-semibold text-default-900">{q.title}</span>
                                <span className="ml-2 text-amber-700">(Will upload on save)</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setQueuedDocs(prev => prev.filter((_, i) => i !== idx))}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                  <LuTrash2 className="size-4" />
                                </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <FormStepFooter
                    sections={formSections}
                    stepIndex={2}
                    onSelect={goToSection}
                    finalActions={
                      <>
                        <Link
                          to={returnTo}
                          className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-xs hover:bg-default-50 transition"
                        >
                          Cancel
                        </Link>
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90 disabled:opacity-50 transition flex items-center gap-1.5"
                        >
                          <LuSave className="size-4" />
                          {isSubmitting ? 'Saving...' : isEditing ? 'Update User Profile' : 'Save & Create User'}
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

      {pendingConflicts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-default-200 bg-white p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-default-900">Confirm Access & Allocation Removals</h3>
              <p className="mt-1 text-xs text-default-600">
                Removing the selected course(s) or branch(es) will also remove or unassign the following dependent items:
              </p>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-3 text-xs">
              {pendingConflicts.removed_batches.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="font-semibold text-amber-900">Invalid Batches to Remove ({pendingConflicts.removed_batches.length})</p>
                  <ul className="mt-1 list-disc pl-4 text-amber-800">
                    {pendingConflicts.removed_batches.map(b => (
                      <li key={b.id}>{b.name}{b.code ? ` (${b.code})` : ''}</li>
                    ))}
                  </ul>
                </div>
              )}
              {pendingConflicts.removed_subjects.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="font-semibold text-amber-900">Invalid Subjects to Remove ({pendingConflicts.removed_subjects.length})</p>
                  <ul className="mt-1 list-disc pl-4 text-amber-800">
                    {pendingConflicts.removed_subjects.map(s => (
                      <li key={s.id}>{s.name}{s.code ? ` (${s.code})` : ''}</li>
                    ))}
                  </ul>
                </div>
              )}
              {pendingConflicts.batch_teacher_conflicts.length > 0 && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                  <p className="font-semibold text-rose-900">Batch Teacher Assignments to Clear ({pendingConflicts.batch_teacher_conflicts.length})</p>
                  <ul className="mt-1 list-disc pl-4 text-rose-800">
                    {pendingConflicts.batch_teacher_conflicts.map(b => (
                      <li key={b.id}>{b.name}{b.code ? ` (${b.code})` : ''}</li>
                    ))}
                  </ul>
                </div>
              )}
              {pendingConflicts.timetable_conflicts.length > 0 && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                  <p className="font-semibold text-rose-900">Active Timetable Slots to Deactivate ({pendingConflicts.timetable_conflicts.length})</p>
                  <ul className="mt-1 list-disc pl-4 text-rose-800">
                    {pendingConflicts.timetable_conflicts.map(sl => (
                      <li key={sl.id}>
                        {sl.course_name || 'Course'} / {sl.batch_name || 'Batch'}
                        {sl.subject_name ? ` — ${sl.subject_name}` : ''} ({sl.start_time}–{sl.end_time})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-default-200">
              <button
                type="button"
                onClick={() => setPendingConflicts(null)}
                className="rounded-lg border border-default-200 px-4 py-2 text-xs font-medium text-default-700 hover:bg-default-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void performSave(true)}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isSubmitting ? 'Saving...' : 'Confirm & Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default UserCreatePage;
