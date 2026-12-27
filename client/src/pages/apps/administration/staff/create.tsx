import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FormStepFooter, FormStepSection as FormSection, FormStepTabs } from '@/components/FormStepWizard';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuBookOpen,
  LuBriefcase,

  LuCreditCard,
  LuFileText,
  LuGraduationCap,
  LuPlus,
  LuSave,
  LuTrash2,
  LuUpload,
  LuUserRound,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { showError, showSuccess, showWarning } from '@/utils/swal';
import { getFullPhotoUrl } from '@/store/admissionStore';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { type Course, type Subject } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getCourses = (params?: { for_admission?: boolean; active_only?: boolean }) => useCourseStore.getState().fetchCourses(params);
const getSubjects = (params?: { active_only?: boolean }) => useCourseStore.getState().fetchSubjects(params);
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);
import { getRoles, buildRoleHierarchy } from '@/store/userRoleStore';
import type { HierarchicalRoleItem } from '@/interfaces/userRoleInterface';
import { createStaff, deleteStaffDocument, getNextEmployeeId, getStaffById, updateStaff, uploadStaffDocument, uploadStaffPhotoFile } from '@/store/staffStore';
import type { StaffDocumentItem, StaffExperienceRow, StaffProfileItem, StaffQualificationRow } from '@/interfaces/staffInterface';

type FormSectionDef = {
  id: string;
  title: string;
  icon: IconType;
};

const sections: FormSectionDef[] = [
  { id: 'staff-identity', title: '1. Identity & Portal Access', icon: LuUserRound },
  { id: 'staff-personal', title: '2. Personal & Contact Info', icon: LuUserRound },
  { id: 'staff-employment', title: '3. Department & Employment', icon: LuBriefcase },
  { id: 'staff-qualifications', title: '4. Qualifications & Experience', icon: LuGraduationCap },
  { id: 'staff-allocations', title: '5. Course, Subject & Workload', icon: LuBookOpen },
  { id: 'staff-salary', title: '6. Salary & Bank Details', icon: LuCreditCard },
  { id: 'staff-documents', title: '7. Document Uploads', icon: LuFileText },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const StaffCreatePage = () => {
  const navigate = useNavigate();
  const { staffId } = useParams<{ staffId?: string }>();
  const isEditing = Boolean(staffId);

  const [activeSection, setActiveSection] = useState(sections[0].id);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [roles, setRoles] = useState<HierarchicalRoleItem[]>([]);

  // Section 1: Identity & Portal Login
  const [staffType, setStaffType] = useState<'teaching' | 'non_teaching'>('teaching');
  const [employeeId, setEmployeeId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [createLoginAccount, setCreateLoginAccount] = useState(true);
  const [roleId, setRoleId] = useState('');
  const [roleName, setRoleName] = useState('Teacher');
  const [password, setPassword] = useState('Password@123');
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);
  const [linkedUserId, setLinkedUserId] = useState<string | null>(null);

  // Section 2: Personal
  const [photoUrl, setPhotoUrl] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [alternatePhone, setAlternatePhone] = useState('');
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [permanentAddress, setPermanentAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  // Section 3: Employment
  const [department, setDepartment] = useState('');
  const [designation, setDesignation] = useState('');
  const [employmentType, setEmploymentType] = useState<StaffProfileItem['employment_type']>('full_time');
  const [employmentStatus, setEmploymentStatus] = useState<StaffProfileItem['employment_status']>('active');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().slice(0, 10));
  const [leavingDate, setLeavingDate] = useState('');
  const [notes, setNotes] = useState('');

  // Section 4: Qualifications & Experience
  const [totalExperienceYears, setTotalExperienceYears] = useState('0');
  const [qualifications, setQualifications] = useState<StaffQualificationRow[]>([
    { degree: '', specialization: '', institution: '', passing_year: '', grade: '' },
  ]);
  const [experiences, setExperiences] = useState<StaffExperienceRow[]>([
    { organization: '', role_title: '', from_date: '', to_date: '', years: 0, remarks: '' },
  ]);

  // Section 5: Allocations & Workload
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [maxWeeklyHours, setMaxWeeklyHours] = useState('24');

  // Section 6: Salary & Bank
  const [salaryType, setSalaryType] = useState<StaffProfileItem['salary_type']>('monthly');
  const [basicSalary, setBasicSalary] = useState('0');
  const [allowances, setAllowances] = useState('0');
  const [deductions, setDeductions] = useState('0');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [panNumber, setPanNumber] = useState('');

  // Section 7: Documents
  const [existingDocs, setExistingDocs] = useState<StaffDocumentItem[]>([]);
  const [queuedDocs, setQueuedDocs] = useState<Array<{ file: File; documentType: string; title: string }>>([]);
  const [docTypeInput, setDocTypeInput] = useState('resume');
  const [docTitleInput, setDocTitleInput] = useState('');
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  const netSalary = useMemo(() => {
    const val = (Number(basicSalary) || 0) + (Number(allowances) || 0) - (Number(deductions) || 0);
    return salaryType === 'monthly' || salaryType === 'contract'
      ? Math.max(0, Math.round(val * 100) / 100)
      : 0;
  }, [basicSalary, allowances, deductions, salaryType]);
  const requiresTeacherPayBasis = staffType === 'teaching' || /teacher|faculty|lecturer|instructor|professor|tutor/i.test(roleName);

  const payBasisAmountLabel =
    salaryType === 'monthly'
      ? 'Monthly Salary (INR)'
      : salaryType === 'contract'
        ? 'Monthly Contract Amount (INR)'
        : salaryType === 'hourly'
          ? 'Rate per Approved Hour (INR)'
          : salaryType === 'per_lecture'
            ? 'Rate per Approved Lecture (INR)'
            : 'Rate per Eligible Day (INR)';

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      try {
        const [brList, cList, subList, bList, roleList] = await Promise.all([
          getBranches().catch(() => []),
          getCourses().catch(() => []),
          getSubjects().catch(() => []),
          getBatches().catch(() => []),
          getRoles().catch(() => []),
        ]);
        if (!active) return;
        setBranches(brList);
        setCourses(cList);
        setSubjects(subList);
        setBatches(bList);
        const eligibleRoles = roleList.filter(r => {
          const lower = (r.name || '').toLowerCase();
          return !lower.includes('super admin') && lower !== 'student' && lower !== 'parent';
        });
        setRoles(buildRoleHierarchy(eligibleRoles).flat);
        const defaultRole =
          eligibleRoles.find(r => r.name === roleName && r.is_system) ||
          eligibleRoles.find(r => r.name === roleName);
        if (defaultRole) setRoleId(defaultRole.id);

        if (isEditing && staffId) {
          const sp = await getStaffById(staffId);
          if (!active) return;
          setStaffType(sp.staff_type);
          setEmployeeId(sp.employee_id);
          setFullName(sp.full_name);
          setEmail(sp.email || '');
          setPhone(sp.phone || '');
          setCreateLoginAccount(Boolean(sp.user_id || sp.email));
          setLinkedUserId(sp.user_id || null);
          const matchingRoles = eligibleRoles.filter(r => r.name === (sp.user_role_name || ''));
          const assignedRole = sp.user_assigned_role_id
            ? eligibleRoles.find(r => r.id === sp.user_assigned_role_id)
            : matchingRoles.length === 1
              ? matchingRoles[0]
              : undefined;
          setRoleId(assignedRole?.id || '');
          setRoleName(assignedRole?.name || sp.user_role_name || (sp.staff_type === 'teaching' ? 'Teacher' : 'Receptionist'));
          setSelectedBranchIds(sp.branch_ids || []);
          setPhotoUrl(sp.photo_url || '');
          setAlternatePhone(sp.alternate_phone || '');
          setGender(sp.gender || '');
          setDob(sp.date_of_birth ? String(sp.date_of_birth).slice(0, 10) : '');
          setBloodGroup(sp.blood_group || '');
          setCurrentAddress(sp.current_address || '');
          setPermanentAddress(sp.permanent_address || '');
          setEmergencyName(sp.emergency_contact_name || '');
          setEmergencyPhone(sp.emergency_contact_phone || '');
          setDepartment(sp.department || '');
          setDesignation(sp.designation || '');
          setEmploymentType(sp.employment_type);
          setEmploymentStatus(sp.employment_status);
          setJoiningDate(sp.joining_date ? String(sp.joining_date).slice(0, 10) : '');
          setLeavingDate(sp.leaving_date ? String(sp.leaving_date).slice(0, 10) : '');
          setNotes(sp.notes || '');
          setTotalExperienceYears(String(sp.total_experience_years ?? 0));
          setQualifications(
            sp.qualifications?.length ? sp.qualifications : [{ degree: '', specialization: '', institution: '', passing_year: '', grade: '' }],
          );
          setExperiences(
            sp.experiences?.length ? sp.experiences : [{ organization: '', role_title: '', from_date: '', to_date: '', years: 0, remarks: '' }],
          );
          setSelectedCourseIds(sp.course_ids || []);
          setSelectedSubjectIds(sp.subject_ids || []);
          setSelectedBatchIds(sp.batch_ids || []);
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
          const nextId = await getNextEmployeeId('teaching').catch(() => '');
          if (active && nextId) setEmployeeId(nextId);
        }
      } catch (err) {
        showError('Load Error', err instanceof Error ? err.message : 'Unable to load staff form data');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isEditing, staffId]);

  const handleStaffTypeChange = async (nextType: 'teaching' | 'non_teaching') => {
    setStaffType(nextType);
    if (!isEditing) {
      setRoleName(nextType === 'teaching' ? 'Teacher' : 'Receptionist');
      const nextId = await getNextEmployeeId(nextType).catch(() => '');
      if (nextId) setEmployeeId(nextId);
    }
  };

  const toggleId = (list: string[], id: string, setter: (val: string[]) => void) => {
    setter(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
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
    if (isEditing && staffId) {
      setIsUploadingDoc(true);
      try {
        const uploaded = await uploadStaffDocument(staffId, file, docTypeInput, title);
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
    if (!staffId) return;
    try {
      await deleteStaffDocument(staffId, docId);
      setExistingDocs(prev => prev.filter(d => d.id !== docId));
      showSuccess('Deleted', 'Document removed.');
    } catch (err) {
      showError('Failed', err instanceof Error ? err.message : 'Unable to delete document');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!employeeId.trim() || fullName.trim().length < 2) {
      showWarning('Required Details', 'Please enter the employee ID and staff member full name.');
      return;
    }
    const textLengths: Array<[string, number]> = [
      [employeeId, 50], [fullName, 150], [email, 254], [phone, 40], [alternatePhone, 40],
      [gender, 20], [bloodGroup, 15], [currentAddress, 500], [permanentAddress, 500],
      [emergencyName, 150], [emergencyPhone, 40], [department, 100], [designation, 120],
      [notes, 1500], [bankName, 120], [accountNumber, 60], [ifscCode, 30], [upiId, 100],
      [panNumber, 30], [roleName, 100], [password, 72],
    ];
    if (textLengths.some(([value, limit]) => value.trim().length > limit)
      || qualifications.length > 50 || experiences.length > 50
      || qualifications.some(row => (row.degree || '').length > 150 || (row.specialization || '').length > 150
        || (row.institution || '').length > 200 || (row.passing_year || '').length > 10 || (row.grade || '').length > 50)
      || experiences.some(row => (row.organization || '').length > 200 || (row.role_title || '').length > 150
        || (row.from_date || '').length > 10 || (row.to_date || '').length > 10 || (row.remarks || '').length > 500)) {
      showWarning('Input Too Long', 'One or more staff profile fields exceed the supported length.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showWarning('Invalid Email', 'Enter a valid staff email address.');
      return;
    }
    if ([phone, alternatePhone, emergencyPhone].some(value => value.trim() && !/^[+()\d\s.-]+$/.test(value.trim()))) {
      showWarning('Invalid Phone Number', 'Use digits and standard phone punctuation such as +, spaces, parentheses, dots, or hyphens.');
      return;
    }
    if ((accountNumber.trim() && !/^[A-Za-z0-9 -]+$/.test(accountNumber.trim()))
      || [ifscCode, panNumber].some(value => value.trim() && !/^[A-Za-z0-9]+$/.test(value.trim()))
      || (upiId.trim() && !/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$/.test(upiId.trim()))) {
      showWarning('Invalid Bank Details', 'Check the account number, IFSC/PAN details, and UPI ID formats.');
      return;
    }
    if (!Number.isFinite(Number(totalExperienceYears)) || Number(totalExperienceYears) < 0 || Number(totalExperienceYears) > 80
      || !Number.isInteger(Number(maxWeeklyHours)) || Number(maxWeeklyHours) < 1 || Number(maxWeeklyHours) > 80
      || [basicSalary, allowances, deductions].some(value => !Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1_000_000_000)) {
      showWarning('Invalid Numeric Details', 'Check experience, weekly hours, and salary values against their allowed ranges.');
      return;
    }
    if (createLoginAccount && !email.trim()) {
      showWarning('Email Required', 'Email is required to enable portal login credentials.');
      return;
    }
    if (createLoginAccount && !isEditing && password.length < 6) {
      showWarning('Password Too Short', 'The initial password must contain at least 6 characters.');
      return;
    }
    if (
      requiresTeacherPayBasis &&
      (!salaryType || !Number.isFinite(Number(basicSalary)) || Number(basicSalary) <= 0)
    ) {
      setActiveSection(sections[5].id);
      showWarning('Pay Rate Required', 'Select a pay basis and enter a rate greater than zero for teacher roles.');
      return;
    }

    setIsSubmitting(true);
    try {
      const cleanQuals = qualifications.filter(q => q.degree.trim().length > 0);
      const cleanExps = experiences.filter(ex => ex.organization.trim().length > 0);

      const payload = {
        employee_id: employeeId.trim(),
        staff_type: staffType,
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        alternate_phone: alternatePhone.trim(),
        gender,
        date_of_birth: dob || null,
        blood_group: bloodGroup.trim(),
        photo_url: photoUrl || null,
        current_address: currentAddress.trim(),
        permanent_address: permanentAddress.trim(),
        emergency_contact_name: emergencyName.trim(),
        emergency_contact_phone: emergencyPhone.trim(),
        department: department.trim(),
        designation: designation.trim(),
        employment_type: employmentType,
        employment_status: employmentStatus,
        joining_date: joiningDate || null,
        leaving_date: leavingDate || null,
        total_experience_years: Number(totalExperienceYears) || 0,
        qualifications: cleanQuals,
        experiences: cleanExps,
        course_ids: staffType === 'teaching' ? selectedCourseIds : [],
        subject_ids: staffType === 'teaching' ? selectedSubjectIds : [],
        batch_ids: staffType === 'teaching' ? selectedBatchIds : [],
        branch_ids: selectedBranchIds,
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
        create_login_account: createLoginAccount,
        role_name: roleName,
        role_id: roleId || null,
        branch_access_scope: (selectedBranchIds.length > 0 ? 'assigned_branches' : 'all') as 'all' | 'assigned_branches',
        batch_access_scope: (staffType === 'teaching' && selectedBatchIds.length > 0 ? 'assigned_batches' : 'all') as 'all' | 'assigned_batches',
        password: !isEditing && createLoginAccount ? password : undefined,
      };

      if (isEditing && staffId) {
        await updateStaff(staffId, payload);
        showSuccess('Staff Updated', `Profile for "${fullName}" updated successfully.`);
        navigate(`/administration/staff/${staffId}`);
      } else {
        const created = await createStaff(payload);
        for (const qDoc of queuedDocs) {
          await uploadStaffDocument(created.id, qDoc.file, qDoc.documentType, qDoc.title).catch(() => undefined);
        }
        showSuccess('Staff Registered', `"${fullName}" registered with Employee ID ${created.employee_id}.`);
        navigate(`/administration/staff/${created.id}`);
      }
    } catch (err: any) {
      showError('Save Failed', err?.response?.data?.message || err?.message || 'Unable to save staff profile');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title={isEditing ? 'Edit Staff Profile | Administration' : 'Register Teacher / Staff | Administration'} />
      <main className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex items-center gap-2.5">
            <Link
              to="/administration/staff"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              Back
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
            >
              <LuSave className="size-4" />
              {isSubmitting ? 'Saving...' : isEditing ? 'Update Staff Profile' : 'Save & Register Staff'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading staff form...</div>
        ) : (
          <div className="space-y-4">
            <FormStepTabs
              sections={sections}
              activeSection={activeSection}
              onSelect={sec => {
                setActiveSection(sec.id);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />

            <form onSubmit={handleSubmit} className="min-w-0">
              {/* 1. Identity & Portal Access */}
              {activeSection === sections[0].id && (
              <FormSection {...sections[0]}>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Staff Category *</label>
                    <SearchableSelect
                      value={staffType}
                      onChange={e => void handleStaffTypeChange(e.target.value as 'teaching' | 'non_teaching')}
                      className={inputClass}
                    >
                      <option value="teaching">Teaching Faculty</option>
                      <option value="non_teaching">Non-Teaching Staff</option>
                    </SearchableSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Employee ID *</label>
                    <input
                      type="text"
                      required
                      maxLength={50}
                      value={employeeId}
                      onChange={e => setEmployeeId(e.target.value)}
                      placeholder="e.g. TCH-2026-0001"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Full Name *</label>
                    <input
                      type="text"
                      required
                      maxLength={150}
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      placeholder="Enter full name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Official Email</label>
                    <input
                      type="email"
                      maxLength={254}
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="teacher@institute.edu"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Mobile Number</label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">System Role</label>
                    <SearchableSelect
                      value={roleId}
                      onChange={e => {
                        const selected = roles.find(role => role.id === e.target.value);
                        setRoleId(e.target.value);
                        setRoleName(selected?.name || '');
                      }}
                      className={inputClass}
                    >
                      {roles.map(r => (
                        <option key={r.id} value={r.id}>
                          {'— '.repeat(r.depth)}
                          {r.name}
                          {r.parent_role_name ? ` (Under ${r.parent_role_name})` : ''}
                          {r.is_system ? ' (Default System Role)' : ' (Custom Role)'}
                        </option>
                      ))}
                    </SearchableSelect>
                    {isEditing && createLoginAccount && !roleId && (
                      <p className="mt-1.5 text-[11px] text-amber-700">
                        This role name matches more than one role. Select the exact role before saving.
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-lg border border-default-200 bg-default-50 p-3.5 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-semibold text-default-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createLoginAccount}
                      onChange={e => setCreateLoginAccount(e.target.checked)}
                      className="size-4 rounded border-default-300 text-primary"
                    />
                    <span>Enable Portal Login Account (syncs credentials & Teacher Portal access)</span>
                  </label>
                  {createLoginAccount && !isEditing && (
                    <div className="sm:max-w-xs">
                      <label className="block text-xs font-medium text-default-600">Initial Login Password</label>
                      <input
                        type="text"
                        value={password}
                        maxLength={72}
                        onChange={e => setPassword(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  )}
                </div>

                {branches.length > 0 && (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="block text-xs font-semibold text-default-700">
                        Branch Assignment {isEditing ? '(Read-only)' : '(Leave all unchecked for All Branches)'}
                      </span>
                      {isEditing && (
                        <Link
                          to={linkedUserId ? `/administration/users-roles/edit/${linkedUserId}` : '/administration/users-roles'}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Manage in Edit User → Data Access
                        </Link>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {branches.map(b => (
                        <label
                          key={b.id}
                          className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                            isEditing ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                          } ${
                            selectedBranchIds.includes(b.id)
                              ? 'border-primary bg-blue-50 text-blue-700 font-semibold'
                              : 'border-default-200 bg-white text-default-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isEditing}
                            checked={selectedBranchIds.includes(b.id)}
                            onChange={() => !isEditing && toggleId(selectedBranchIds, b.id, setSelectedBranchIds)}
                          />
                          {b.name}
                        </label>
                      ))}
                    </div>
                  </div>
                )}
                <FormStepFooter
                  sections={sections}
                  stepIndex={0}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </FormSection>
              )}

              {/* 2. Personal & Contact Info */}
              {activeSection === sections[1].id && (
              <FormSection {...sections[1]}>
                <div className="flex flex-wrap items-center gap-4">
                  {photoUrl ? (
                    <img
                      src={getFullPhotoUrl(photoUrl) || undefined}
                      alt={fullName}
                      className="size-16 rounded-full object-cover border border-default-200"
                    />
                  ) : (
                    <div className="flex size-16 items-center justify-center rounded-full bg-default-100 text-default-400">
                      <LuUserRound className="size-7" />
                    </div>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                    <LuUpload className="size-3.5" />
                    <span>{isUploadingPhoto ? 'Uploading...' : 'Upload Profile Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingPhoto}
                      onChange={e => void handlePhotoUpload(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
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
                    <label className="block text-xs font-semibold text-default-700">Blood Group</label>
                    <SearchableSelect value={bloodGroup} onChange={e => setBloodGroup(e.target.value)} className={inputClass}>
                      <option value="">Select</option>
                      {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => (
                        <option key={bg} value={bg}>{bg}</option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Alternate Phone</label>
                    <input type="tel" maxLength={40} value={alternatePhone} onChange={e => setAlternatePhone(e.target.value)} className={inputClass} />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Emergency Contact Name</label>
                    <input type="text" maxLength={150} value={emergencyName} onChange={e => setEmergencyName(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Emergency Contact Phone</label>
                    <input type="tel" maxLength={40} value={emergencyPhone} onChange={e => setEmergencyPhone(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Current Address</label>
                    <textarea rows={2} maxLength={500} value={currentAddress} onChange={e => setCurrentAddress(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Permanent Address</label>
                    <textarea rows={2} maxLength={500} value={permanentAddress} onChange={e => setPermanentAddress(e.target.value)} className={inputClass} />
                  </div>
                </div>
                <FormStepFooter
                  sections={sections}
                  stepIndex={1}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </FormSection>
              )}

              {/* 3. Department & Employment */}
              {activeSection === sections[2].id && (
              <FormSection {...sections[2]}>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Department</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={department}
                      onChange={e => setDepartment(e.target.value)}
                      placeholder="e.g. Science, Mathematics, Admin"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Designation / Title</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={designation}
                      onChange={e => setDesignation(e.target.value)}
                      placeholder="e.g. Senior Lecturer, Lab Coordinator"
                      className={inputClass}
                    />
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
                    <input type="date" value={joiningDate} onChange={e => setJoiningDate(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Leaving Date</label>
                    <input type="date" value={leavingDate} onChange={e => setLeavingDate(e.target.value)} className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-default-700">HR Remarks / Notes</label>
                  <textarea rows={2} maxLength={1500} value={notes} onChange={e => setNotes(e.target.value)} className={inputClass} />
                </div>
                <FormStepFooter
                  sections={sections}
                  stepIndex={2}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </FormSection>
              )}

              {/* 4. Qualifications & Experience */}
              {activeSection === sections[3].id && (
              <FormSection {...sections[3]}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-default-600">Educational Qualifications</h3>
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
                        maxLength={150}
                        value={q.degree}
                        onChange={e =>
                          setQualifications(prev => prev.map((r, i) => (i === idx ? { ...r, degree: e.target.value } : r)))
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="Specialization"
                        maxLength={150}
                        value={q.specialization || ''}
                        onChange={e =>
                          setQualifications(prev => prev.map((r, i) => (i === idx ? { ...r, specialization: e.target.value } : r)))
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="University / Institute"
                        maxLength={200}
                        value={q.institution || ''}
                        onChange={e =>
                          setQualifications(prev => prev.map((r, i) => (i === idx ? { ...r, institution: e.target.value } : r)))
                        }
                        className={`${inputClass} sm:col-span-2`}
                      />
                      <input
                        placeholder="Year / Grade"
                        maxLength={10}
                        value={q.passing_year || ''}
                        onChange={e =>
                          setQualifications(prev => prev.map((r, i) => (i === idx ? { ...r, passing_year: e.target.value } : r)))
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
                        max="80"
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
                        maxLength={200}
                        value={ex.organization}
                        onChange={e =>
                          setExperiences(prev => prev.map((r, i) => (i === idx ? { ...r, organization: e.target.value } : r)))
                        }
                        className={`${inputClass} sm:col-span-2`}
                      />
                      <input
                        placeholder="Role / Title"
                        maxLength={150}
                        value={ex.role_title || ''}
                        onChange={e =>
                          setExperiences(prev => prev.map((r, i) => (i === idx ? { ...r, role_title: e.target.value } : r)))
                        }
                        className={inputClass}
                      />
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="80"
                        placeholder="Years"
                        value={ex.years ?? 0}
                        onChange={e =>
                          setExperiences(prev => prev.map((r, i) => (i === idx ? { ...r, years: Number(e.target.value) } : r)))
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="Duration / Remarks"
                        maxLength={500}
                        value={ex.remarks || ''}
                        onChange={e =>
                          setExperiences(prev => prev.map((r, i) => (i === idx ? { ...r, remarks: e.target.value } : r)))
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
                <FormStepFooter
                  sections={sections}
                  stepIndex={3}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </FormSection>
              )}

              {/* 5. Academic Allocations & Workload */}
              {activeSection === sections[4].id && (
              <FormSection {...sections[4]}>
                {isEditing && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
                    <span>
                      Course, batch, and subject allocations are read-only here so HR-only edits never change access.
                    </span>
                    <Link
                      to={linkedUserId ? `/administration/users-roles/edit/${linkedUserId}` : '/administration/users-roles'}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Edit in Edit User → Data Access
                    </Link>
                  </div>
                )}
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

                {staffType === 'teaching' ? (
                  <div className="space-y-4">
                    <div>
                      <span className="block text-xs font-semibold text-default-700 mb-2">Course Allocation ({selectedCourseIds.length} selected)</span>
                      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 max-h-44 overflow-y-auto rounded-lg border border-default-200 p-3">
                        {courses.map(c => (
                          <label key={c.id} className={`flex items-center gap-2 text-xs text-default-800 ${isEditing ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              disabled={isEditing}
                              checked={selectedCourseIds.includes(c.id)}
                              onChange={() => !isEditing && toggleId(selectedCourseIds, c.id, setSelectedCourseIds)}
                            />
                            <span className="truncate">{c.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-default-700 mb-2">Subject Allocation ({selectedSubjectIds.length} selected)</span>
                      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 max-h-44 overflow-y-auto rounded-lg border border-default-200 p-3">
                        {subjects.map(s => (
                          <label key={s.id} className={`flex items-center gap-2 text-xs text-default-800 ${isEditing ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              disabled={isEditing}
                              checked={selectedSubjectIds.includes(s.id)}
                              onChange={() => !isEditing && toggleId(selectedSubjectIds, s.id, setSelectedSubjectIds)}
                            />
                            <span className="truncate">{s.name} ({s.code})</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-default-700 mb-2">Batch Assignment ({selectedBatchIds.length} selected)</span>
                      <div className="grid gap-2 sm:grid-cols-2 max-h-48 overflow-y-auto rounded-lg border border-default-200 p-3">
                        {batches.map(b => (
                          <label key={b.id} className={`flex items-center gap-2 text-xs text-default-800 ${isEditing ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              disabled={isEditing}
                              checked={selectedBatchIds.includes(b.id)}
                              onChange={() => !isEditing && toggleId(selectedBatchIds, b.id, setSelectedBatchIds)}
                            />
                            <span className="truncate">
                              {b.name} ({b.course_name || 'Course'})
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-default-500">
                    Academic course/subject/batch allocations apply only to Teaching Faculty.
                  </p>
                )}
                <FormStepFooter
                  sections={sections}
                  stepIndex={4}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </FormSection>
              )}

              {/* 6. Salary & Bank */}
              {activeSection === sections[5].id && (
              <FormSection {...sections[5]}>
                <div className="grid gap-4 sm:grid-cols-5">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Pay Basis{requiresTeacherPayBasis && <span className="ml-1 text-rose-600">*</span>}
                    </label>
                    <SearchableSelect
                      required={requiresTeacherPayBasis}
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
                      {payBasisAmountLabel}{requiresTeacherPayBasis && <span className="ml-1 text-rose-600">*</span>}
                    </label>
                    <input
                      type="number"
                      min={requiresTeacherPayBasis ? '0.01' : '0'}
                      step="0.01"
                      required={requiresTeacherPayBasis}
                      value={basicSalary}
                      onChange={e => setBasicSalary(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Monthly Allowances (INR)</label>
                    <input type="number" min="0" max="1000000000" step="0.01" value={allowances} onChange={e => setAllowances(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Monthly Deductions (INR)</label>
                    <input type="number" min="0" max="1000000000" step="0.01" value={deductions} onChange={e => setDeductions(e.target.value)} className={inputClass} />
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                    <span className="block text-[11px] font-semibold text-emerald-700">
                      {salaryType === 'monthly' || salaryType === 'contract'
                        ? 'Net Monthly Pay'
                        : 'Attendance-based Rate'}
                    </span>
                    <span className="text-base font-bold text-emerald-900">
                      ₹{(salaryType === 'monthly' || salaryType === 'contract' ? netSalary : Number(basicSalary) || 0).toLocaleString('en-IN')}
                    </span>
                    {salaryType !== 'monthly' && salaryType !== 'contract' && (
                      <span className="block text-[10px] text-emerald-800">
                        Final pay uses approved attendance.
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Bank Name</label>
                    <input type="text" maxLength={120} value={bankName} onChange={e => setBankName(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Account Number</label>
                    <input type="text" maxLength={60} value={accountNumber} onChange={e => setAccountNumber(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">IFSC Code</label>
                    <input type="text" maxLength={30} value={ifscCode} onChange={e => setIfscCode(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">UPI ID</label>
                    <input type="text" maxLength={100} value={upiId} onChange={e => setUpiId(e.target.value)} className={inputClass} />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">PAN Number</label>
                    <input type="text" maxLength={30} value={panNumber} onChange={e => setPanNumber(e.target.value)} className={inputClass} />
                  </div>
                </div>
                <FormStepFooter
                  sections={sections}
                  stepIndex={5}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </FormSection>
              )}

              {/* 7. Documents */}
              {activeSection === sections[6].id && (
              <FormSection {...sections[6]}>
                <div className="grid gap-3 sm:grid-cols-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Document Type</label>
                    <SearchableSelect value={docTypeInput} onChange={e => setDocTypeInput(e.target.value)} className={inputClass}>
                      <option value="resume">Resume / CV</option>
                      <option value="identity_proof">Aadhaar / PAN / ID Proof</option>
                      <option value="qualification">Degree / Qualification Certificate</option>
                      <option value="experience_letter">Experience / Relieving Letter</option>
                      <option value="joining_letter">Appointment / Joining Letter</option>
                      <option value="other">Other Document</option>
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
                <FormStepFooter
                  sections={sections}
                  stepIndex={6}
                  onSelect={sec => {
                    setActiveSection(sec.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  finalActions={
                    <>
                      <Link
                        to="/administration/staff"
                        className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-xs hover:bg-default-50"
                      >
                        Cancel
                      </Link>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-primary/90 disabled:opacity-50"
                      >
                        <LuSave className="size-4" />
                        {isSubmitting ? 'Saving...' : isEditing ? 'Update Staff Profile' : 'Save & Register Staff'}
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

export default StaffCreatePage;
