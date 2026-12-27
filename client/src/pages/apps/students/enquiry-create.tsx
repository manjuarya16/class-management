import { useEffect, useState, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { createEnquiry, getEnquiryById, getEnquiryStaffOptions, updateEnquiry } from '@/store/enquiryStore';
import type { CreateEnquiryPayload, EnquiryStaffOption } from '@/interfaces/enquiryInterface';
import { type BranchOption, type CourseOption } from '@/interfaces/courseInterface';
import { useCourseStore } from '@/store';
const getBranches = () => useCourseStore.getState().fetchBranches();
const getCourseOptions = () => useCourseStore.getState().fetchCourseOptions();
import { enquiryStep0Schema, formatZodErrors } from '@/pages/portal/enquiry/enquiryValidation';
import type { Enquiry } from './enquiryData';
import { showError, showSuccess, showWarning } from '@/utils/swal';

const EnquiryCreate = () => {
  const navigate = useNavigate();
  const { enquiryId } = useParams<{ enquiryId: string }>();
  const [enquiry, setEnquiry] = useState<Enquiry | null>(null);
  const [isLoadingEnquiry, setIsLoadingEnquiry] = useState(Boolean(enquiryId));
  const [loadEnquiryError, setLoadEnquiryError] = useState('');
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [staffOptions, setStaffOptions] = useState<EnquiryStaffOption[]>([]);
  const [isLoadingCourses, setIsLoadingCourses] = useState(true);
  const [courseLoadError, setCourseLoadError] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    getCourseOptions()
      .then(options => { if (active) setCourses(options); })
      .catch((error: unknown) => {
        if (active) setCourseLoadError(error instanceof Error ? error.message : 'Unable to retrieve courses');
      })
      .finally(() => { if (active) setIsLoadingCourses(false); });
    getBranches().then(options => { if (active) setBranches(options); }).catch(() => undefined);
    getEnquiryStaffOptions().then(options => { if (active) setStaffOptions(options); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!enquiryId) return;
    let active = true;
    getEnquiryById(enquiryId)
      .then(record => { if (active) setEnquiry(record); })
      .catch((error: unknown) => {
        if (active) setLoadEnquiryError(error instanceof Error ? error.message : 'Unable to retrieve enquiry');
      })
      .finally(() => { if (active) setIsLoadingEnquiry(false); });
    return () => { active = false; };
  }, [enquiryId]);

  const fieldClass = (field: string) => `form-input mt-1 w-full${formErrors[field] ? ' border-red-500 bg-red-50 focus:border-red-500' : ''}`;
  const fieldError = (field: string) => formErrors[field]
    ? <span className="mt-1 block text-xs text-red-600" role="alert">{formErrors[field]}</span>
    : null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const studentName = String(formData.get('studentName') ?? '').trim();
    const source = String(formData.get('source') ?? '').trim();
    const parentName = String(formData.get('parentName') ?? '').trim();
    const dateOfBirth = String(formData.get('dateOfBirth') ?? '');
    const gender = String(formData.get('gender') ?? '');
    const mobile = String(formData.get('mobile') ?? '').trim();
    const email = String(formData.get('email') ?? '').trim();
    const guardianPhone = String(formData.get('guardianPhone') ?? '').trim();
    const guardianEmail = String(formData.get('guardianEmail') ?? '').trim();
    const courseId = String(formData.get('courseId') ?? '');
    const validation = enquiryStep0Schema.safeParse({
      student_name: studentName,
      date_of_birth: dateOfBirth,
      gender,
      phone: mobile,
      email,
      parent_name: parentName,
      guardian_phone: guardianPhone,
      guardian_email: guardianEmail,
      city: String(formData.get('city') ?? '').trim(),
    });
    const errors = validation.success ? {} : formatZodErrors(validation.error.issues);
    if (!source) {
      errors.source = 'Please select an enquiry source';
    }
    if (!courseId || !courses.some(course => course.id === courseId)) {
      errors.course_id = 'Please select a course / programme of interest';
    }
    setFormErrors(errors);
    if (Object.keys(errors).length) {
      showWarning('Required Fields', 'Please complete the highlighted enquiry fields.');
      return;
    }

    const payload: CreateEnquiryPayload = {
      student_name: studentName,
      date_of_birth: dateOfBirth,
      gender,
      source,
      parent_name: parentName,
      guardian_phone: guardianPhone,
      guardian_email: guardianEmail,
      phone: mobile,
      email,
      course_id: courseId,
      branch_name: String(formData.get('branchName') ?? ''),
      preferred_contact_time: String(formData.get('preferredContactTime') ?? 'Anytime'),
      message: String(formData.get('message') ?? '').trim(),
      assigned_to: String(formData.get('assignedTo') ?? '') || null,
      next_followup_at: String(formData.get('nextFollowUp') ?? '') || null,
      city: String(formData.get('city') ?? '').trim() || null,
    };
    setIsSubmitting(true);
    try {
      if (enquiryId) {
        await updateEnquiry(enquiryId, payload);
        showSuccess('Updated Successfully', 'Enquiry updated successfully.');
      } else {
        await createEnquiry(payload);
        showSuccess('Added Successfully', 'Enquiry added successfully.');
      }
      navigate('/students/enquiry', { replace: true });
    } catch (error: unknown) {
      showError('Save Failed', error instanceof Error ? error.message : 'Unable to save enquiry');
    } finally {
      setIsSubmitting(false);
    }
  };

  const limitPhone = (event: FormEvent<HTMLInputElement>) => {
    event.currentTarget.value = event.currentTarget.value.replace(/\D/g, '').slice(0, 10);
  };

  return (
    <>
      <PageMeta title="New Enquiry" />
      <main className="space-y-5">

        {isLoadingEnquiry || isLoadingCourses ? <div className="card p-6 text-sm text-default-500">{isLoadingEnquiry ? 'Loading enquiry...' : 'Loading course options...'}</div> : loadEnquiryError ? <div role="alert" className="card p-6 text-sm text-red-600">{loadEnquiryError}<div className="mt-4"><Link to="/students/enquiry" className="btn border border-default-200">Back to enquiries</Link></div></div> : <form className="card" noValidate onSubmit={handleSubmit} onChange={() => setFormErrors({})}>
          <div className="card-body space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-lg border border-default-200 p-4">
                <h2 className="mb-4 font-semibold text-default-800">Student Information</h2>
                <div className="space-y-3">
                  <label className="block text-sm font-medium text-default-700">Student Full Name <span className="text-rose-500">*</span><input name="studentName" className={fieldClass('student_name')} defaultValue={enquiry?.studentName ?? ''} required minLength={2} maxLength={150} aria-invalid={Boolean(formErrors.student_name)} />{fieldError('student_name')}</label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-sm font-medium text-default-700">Date of Birth <span className="text-rose-500">*</span><input name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} className={fieldClass('date_of_birth')} defaultValue={enquiry?.dateOfBirthInput ?? ''} required aria-invalid={Boolean(formErrors.date_of_birth)} />{fieldError('date_of_birth')}</label>
                    <label className="block text-sm font-medium text-default-700">Gender <span className="text-rose-500">*</span><SearchableSelect name="gender" className={fieldClass('gender')} defaultValue={enquiry?.gender ?? ''} required aria-invalid={Boolean(formErrors.gender)}><option value="">Select gender</option><option>Female</option><option>Male</option><option>Other</option></SearchableSelect>{fieldError('gender')}</label>
                  </div>
                  <label className="block text-sm font-medium text-default-700">Mobile Number <span className="text-rose-500">*</span><input name="mobile" type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" required placeholder="10-digit mobile number" className={fieldClass('phone')} defaultValue={enquiry?.mobile ?? ''} onInput={limitPhone} aria-invalid={Boolean(formErrors.phone)} />{fieldError('phone')}</label>
                  <label className="block text-sm font-medium text-default-700">Email<input name="email" type="email" maxLength={150} placeholder="name@example.com (optional)" className={fieldClass('email')} defaultValue={enquiry?.email ?? ''} aria-invalid={Boolean(formErrors.email)} />{fieldError('email')}</label>
                  <label className="block text-sm font-medium text-default-700">City<input name="city" type="text" maxLength={100} placeholder="City / Locality (optional)" className={fieldClass('city')} defaultValue={enquiry?.address ?? ''} aria-invalid={Boolean(formErrors.city)} />{fieldError('city')}</label>
                </div>
              </section>

              <section className="rounded-lg border border-default-200 p-4">
                <h2 className="mb-4 font-semibold text-default-800">Parent / Guardian Information</h2>
                <div className="space-y-3">
                  <label className="block text-sm font-medium text-default-700">Parent / Guardian Name<input name="parentName" maxLength={150} className={fieldClass('parent_name')} defaultValue={enquiry?.parentName ?? ''} placeholder="Parent / Guardian name (optional)" aria-invalid={Boolean(formErrors.parent_name)} />{fieldError('parent_name')}</label>
                  <label className="block text-sm font-medium text-default-700">Guardian Contact Number<input name="guardianPhone" type="tel" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" placeholder="10-digit guardian number (optional)" className={fieldClass('guardian_phone')} defaultValue={enquiry?.guardianPhone ?? ''} onInput={limitPhone} aria-invalid={Boolean(formErrors.guardian_phone)} />{fieldError('guardian_phone')}</label>
                  <label className="block text-sm font-medium text-default-700">Guardian Email Address<input name="guardianEmail" type="email" maxLength={150} placeholder="guardian@example.com (optional)" className={fieldClass('guardian_email')} defaultValue={enquiry?.guardianEmail ?? ''} aria-invalid={Boolean(formErrors.guardian_email)} />{fieldError('guardian_email')}</label>
                </div>
              </section>
            </div>

            <section className="rounded-lg border border-default-200 p-4">
              <h2 className="mb-4 font-semibold text-default-800">Admission Interest &amp; Contact Preferences</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-default-700">Programme / Course of Interest <span className="text-rose-500">*</span><SearchableSelect name="courseId" className={fieldClass('course_id')} defaultValue={enquiry?.courseId ?? ''} required aria-invalid={Boolean(formErrors.course_id)}><option value="">{isLoadingCourses ? 'Loading programmes...' : 'Select programme'}</option>{courses.map(course => <option key={course.id} value={course.id}>{course.name} ({course.code})</option>)}</SearchableSelect>{fieldError('course_id')}{courseLoadError && <span role="alert" className="mt-1 block text-xs text-red-600">{courseLoadError}</span>}{!isLoadingCourses && !courseLoadError && courses.length === 0 && <span className="mt-1 block text-xs text-default-500">No programmes are currently available.</span>}</label>
                <label className="block text-sm font-medium text-default-700">Preferred Campus / Branch<SearchableSelect name="branchName" className={fieldClass('branch_name')} defaultValue={enquiry?.branchName ?? ''}><option value="">Any Branch</option>{enquiry?.branchName && !branches.some(branch => branch.name === enquiry.branchName) && <option value={enquiry.branchName}>{enquiry.branchName}</option>}{branches.map(branch => <option key={branch.id} value={branch.name}>{branch.name}</option>)}</SearchableSelect></label>
                <label className="block text-sm font-medium text-default-700">Enquiry Source <span className="text-rose-500">*</span><SearchableSelect name="source" className={fieldClass('source')} defaultValue={enquiry?.source ?? ''} required aria-invalid={Boolean(formErrors.source)}><option value="">Select source</option><option>Website</option><option>Walk-in</option><option>Phone</option><option>Referral</option><option>Social Media</option><option>Advertisement</option><option>Other</option></SearchableSelect>{fieldError('source')}</label>
                <label className="block text-sm font-medium text-default-700">Preferred Contact Time<SearchableSelect name="preferredContactTime" className={fieldClass('preferred_contact_time')} defaultValue={enquiry?.preferredContactTime || 'Anytime'}><option value="Anytime">Anytime</option><option value="Morning (9 AM - 12 PM)">Morning (9 AM - 12 PM)</option><option value="Afternoon (12 PM - 3 PM)">Afternoon (12 PM - 3 PM)</option><option value="Evening (3 PM - 7 PM)">Evening (3 PM - 7 PM)</option></SearchableSelect></label>
                <label className="block text-sm font-medium text-default-700">Assign Counsellor / Staff<SearchableSelect name="assignedTo" className={fieldClass('assigned_to')} defaultValue={enquiry?.assignedToId ?? ''}><option value="">Unassigned</option>{staffOptions.map(staff => <option key={staff.id} value={staff.id}>{staff.name}{staff.designation ? ` (${staff.designation})` : ''}</option>)}</SearchableSelect></label>
                <label className="block text-sm font-medium text-default-700">Next Follow-up Date<input name="nextFollowUp" type="date" className={fieldClass('next_followup_at')} defaultValue={enquiry?.nextFollowUpInput ?? ''} /></label>
              </div>
              <label className="mt-3 block text-sm font-medium text-default-700">Your Message / Specific Questions<textarea name="message" maxLength={200} className="form-input mt-1 min-h-24 w-full resize-y" defaultValue={enquiry?.remarks ?? ''} placeholder="Ask us about fees, batch schedules, syllabus or admission requirements..." /></label>
            </section>
          </div>
          <div className="card-footer flex flex-wrap justify-end gap-2">
            <Link to="/students/enquiry" className="btn border border-default-200 bg-white text-default-700">Cancel</Link>
            <button type="submit" className="btn inline-flex items-center gap-2 bg-primary text-white" disabled={isSubmitting || isLoadingCourses || courses.length === 0}><LuSave className="size-4" />{isSubmitting ? 'Saving...' : enquiryId ? 'Update Enquiry' : 'Submit Enquiry'}</button>
          </div>
        </form>}
      </main>
    </>
  );
};

export default EnquiryCreate;
