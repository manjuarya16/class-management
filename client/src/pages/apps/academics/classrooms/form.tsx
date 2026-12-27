import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LuChevronLeft } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
import { classroomAvailabilityStatuses, classroomFacilities, classroomMaintenanceStatuses, classroomTypes, type Classroom, type ClassroomAvailabilityStatus, type ClassroomFacility, type ClassroomInput, type ClassroomMaintenanceStatus, type ClassroomType } from '@/interfaces/classroomInterface';
import { useClassroomStore } from '@/store';
const createClassroom = (input: Parameters<ReturnType<typeof useClassroomStore.getState>['createClassroom']>[0]) => useClassroomStore.getState().createClassroom(input);
const getClassroom = (id: string) => useClassroomStore.getState().fetchClassroom(id);
const updateClassroom = (id: string, input: Parameters<ReturnType<typeof useClassroomStore.getState>['updateClassroom']>[1]) => useClassroomStore.getState().updateClassroom(id, input);

type ClassroomForm = {
  branch_id: string;
  name: string;
  code: string;
  building_block: string;
  floor: string;
  room_number: string;
  classroom_type: ClassroomType;
  seating_capacity: string;
  description: string;
  availability_status: ClassroomAvailabilityStatus | '';
  facilities: ClassroomFacility[];
  maintenance_status: ClassroomMaintenanceStatus;
  is_active: boolean;
};

const emptyForm: ClassroomForm = {
  branch_id: '',
  name: '',
  code: '',
  building_block: '',
  floor: '',
  room_number: '',
  classroom_type: 'Classroom',
  seating_capacity: '30',
  description: '',
  availability_status: '',
  facilities: [],
  maintenance_status: 'Good',
  is_active: true,
};

const buildClassroomCode = () => `CLS-${crypto.randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;

const toForm = (classroom: Classroom): ClassroomForm => ({
  branch_id: classroom.branch_id || '',
  name: classroom.name,
  code: classroom.code,
  building_block: classroom.building_block,
  floor: classroom.floor === null ? '' : String(classroom.floor),
  room_number: classroom.room_number,
  classroom_type: classroom.classroom_type,
  seating_capacity: String(classroom.seating_capacity),
  description: classroom.description,
  availability_status: classroom.availability_status || '',
  facilities: classroom.facilities,
  maintenance_status: classroom.maintenance_status,
  is_active: classroom.is_active,
});

const ClassroomFormPage = () => {
  const { classroomId } = useParams<{ classroomId: string }>();
  const isEditing = Boolean(classroomId);
  const navigate = useNavigate();
  const [form, setForm] = useState<ClassroomForm>(() => (
    isEditing ? emptyForm : { ...emptyForm, code: buildClassroomCode() }
  ));
  const [branches, setBranches] = useState<Branch[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof ClassroomForm, string>>>({});
  const [formError, setFormError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const setFieldValue = <K extends keyof ClassroomForm,>(
    field: K,
    value: ClassroomForm[K]
  ) => {
    setForm(current => ({ ...current, [field]: value }));
    setFieldErrors(current => ({ ...current, [field]: undefined }));
  };

  const fieldError = (field: keyof ClassroomForm) =>
    fieldErrors[field] ? (
      <p id={`classroom-${field}-error`} className="mt-1 text-xs font-medium text-red-600">
        {fieldErrors[field]}
      </p>
    ) : null;

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setLoadError('');
    Promise.all([
      getBranches({ for_dropdown: true }),
      classroomId ? getClassroom(classroomId) : Promise.resolve(null),
    ])
      .then(([branchList, classroom]) => {
        if (!active) return;
        setBranches(branchList);
        setForm(classroom ? toForm(classroom) : { ...emptyForm, code: buildClassroomCode() });
      })
      .catch(error => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'Unable to load classroom form data.');
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [classroomId]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setFieldErrors({});

    const classroomCode = form.code || buildClassroomCode();
    if (!form.code) setFieldValue('code', classroomCode);
    const seatingCapacity = Number(form.seating_capacity);
    const floor = form.floor.trim() === '' ? null : Number(form.floor);
    const errors: Partial<Record<keyof ClassroomForm, string>> = {};
    if (!form.name.trim()) errors.name = 'Classroom name is required.';
    else if (form.name.trim().length > 150) errors.name = 'Classroom name cannot exceed 150 characters.';
    if (!classroomCode.trim()) errors.code = 'Classroom code is required.';
    else if (classroomCode.trim().length > 30) errors.code = 'Classroom code cannot exceed 30 characters.';
    if (!form.room_number.trim()) errors.room_number = 'Room number is required.';
    else if (form.room_number.trim().length > 50) errors.room_number = 'Room number cannot exceed 50 characters.';
    if (form.building_block.trim().length > 120) errors.building_block = 'Building / block cannot exceed 120 characters.';
    if (form.description.trim().length > 2000) errors.description = 'Description cannot exceed 2,000 characters.';
    if (!Number.isInteger(seatingCapacity) || seatingCapacity < 1 || seatingCapacity > 10000) {
      errors.seating_capacity = 'Enter a whole number between 1 and 10,000.';
    }
    if (floor !== null && (!Number.isInteger(floor) || floor < -20 || floor > 200)) {
      errors.floor = 'Enter a whole number between -20 and 200.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setIsSaving(true);
    try {
      const input: ClassroomInput = {
        branch_id: form.branch_id || null,
        name: form.name.trim(),
        code: classroomCode.trim(),
        building_block: form.building_block.trim(),
        floor,
        room_number: form.room_number.trim(),
        classroom_type: form.classroom_type,
        seating_capacity: seatingCapacity,
        description: form.description.trim(),
        availability_status: form.availability_status || null,
        facilities: form.facilities,
        maintenance_status: form.maintenance_status,
        is_active: form.is_active,
      };
      const classroom = classroomId
        ? await updateClassroom(classroomId, input)
        : await createClassroom(input);
      navigate('/academics/classrooms', {
        state: {
          classroomNotice: `${classroom.name} was ${isEditing ? 'updated' : 'created'}.`,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save classroom.';
      if (message.toLowerCase().includes('classroom code')) {
        setFieldErrors(current => ({ ...current, code: message }));
      } else if (message.toLowerCase().includes('room number')) {
        setFieldErrors(current => ({ ...current, room_number: message }));
      } else {
        setFormError(message);
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit' : 'Add'} Classroom | Academics`} />
      <main className="space-y-5">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => navigate('/academics/classrooms')}
            className="btn border border-default-200 bg-white text-default-700"
          >
            <LuChevronLeft className="me-1.5 size-4" />
            Back to Classrooms
          </button>
        </div>

        {loadError && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {loadError}
          </p>
        )}

        {isLoading ? (
          <section className="card py-12 text-center text-sm text-default-500">
            Loading classroom...
          </section>
        ) : !loadError ? (
          <form
            noValidate
            onSubmit={event => void handleSubmit(event)}
            className="card space-y-5 p-5 sm:p-6"
          >
            {formError && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {formError}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-default-800">
                Branch <span className="font-normal text-default-500">· optional</span>
                <SearchableSelect
                  className="form-input mt-1.5 w-full"
                  value={form.branch_id}
                  onChange={event => setFieldValue('branch_id', event.target.value)}
                >
                  <option value="">No branch (institute-wide)</option>
                  {branches.map(branch => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name} ({branch.code})
                    </option>
                  ))}
                </SearchableSelect>
              </label>
              <label className="block text-sm font-medium text-default-800">
                Classroom Name *
                <input
                  required
                  maxLength={150}
                  className="form-input mt-1.5 w-full"
                  value={form.name}
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? 'classroom-name-error' : undefined}
                  onChange={event => {
                  setFieldValue('name', event.target.value);
                    if (!isEditing && !form.code) {
                      setFieldValue('code', buildClassroomCode());
                    }
                  }}
                  placeholder="e.g. Science Block Classroom"
                />
                {fieldError('name')}
              </label>
              <label className="block text-sm font-medium text-default-800">
                Classroom Code * <span className="font-normal text-default-500">· auto-generated</span>
                <input
                  required
                  readOnly
                  maxLength={30}
                  className="form-input mt-1.5 w-full bg-default-50 font-mono"
                  value={form.code}
                  aria-invalid={Boolean(fieldErrors.code)}
                  aria-describedby={fieldErrors.code ? 'classroom-code-error' : undefined}
                />
                {fieldError('code')}
              </label>
              <label className="block text-sm font-medium text-default-800">
                Building / Block
                <input
                  maxLength={120}
                  className="form-input mt-1.5 w-full"
                  value={form.building_block}
                  aria-invalid={Boolean(fieldErrors.building_block)}
                  aria-describedby={fieldErrors.building_block ? 'classroom-building_block-error' : undefined}
                  onChange={event => setFieldValue('building_block', event.target.value)}
                  placeholder="e.g. Science Block"
                />
                {fieldError('building_block')}
              </label>
              <label className="block text-sm font-medium text-default-800">
                Floor
                <input
                  type="number"
                  min={-20}
                  max={200}
                  step={1}
                  className="form-input mt-1.5 w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  value={form.floor}
                  aria-invalid={Boolean(fieldErrors.floor)}
                  aria-describedby={fieldErrors.floor ? 'classroom-floor-error' : undefined}
                  onChange={event => setFieldValue('floor', event.target.value)}
                  placeholder="e.g. 1"
                />
                {fieldError('floor')}
              </label>
              <label className="block text-sm font-medium text-default-800">
                Room Number *
                <input
                  required
                  maxLength={50}
                  className="form-input mt-1.5 w-full"
                  value={form.room_number}
                  aria-invalid={Boolean(fieldErrors.room_number)}
                  aria-describedby={
                    fieldErrors.room_number ? 'classroom-room_number-error' : undefined
                  }
                  onChange={event => setFieldValue('room_number', event.target.value)}
                  placeholder="e.g. 101"
                />
                {fieldError('room_number')}
              </label>
              <label className="block text-sm font-medium text-default-800">
                Classroom Type *
                <SearchableSelect
                  required
                  className="form-input mt-1.5 w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  value={form.classroom_type}
                  onChange={event =>
                    setFieldValue('classroom_type', event.target.value as ClassroomType)
                  }
                >
                  {classroomTypes.map(type => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
              <label className="block text-sm font-medium text-default-800">
                Seating Capacity *
                <input
                  required
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  className="form-input mt-1.5 w-full"
                  value={form.seating_capacity}
                  aria-invalid={Boolean(fieldErrors.seating_capacity)}
                  aria-describedby={
                    fieldErrors.seating_capacity
                      ? 'classroom-seating_capacity-error'
                      : undefined
                  }
                  onChange={event => setFieldValue('seating_capacity', event.target.value)}
                  placeholder="e.g. 40"
                />
                {fieldError('seating_capacity')}
              </label>
              <label className="block text-sm font-medium text-default-800">
                Availability Status
                <SearchableSelect
                  className="form-input mt-1.5 w-full"
                  value={form.availability_status}
                  onChange={event =>
                    setFieldValue(
                      'availability_status',
                      event.target.value as ClassroomAvailabilityStatus | ''
                    )
                  }
                >
                  <option value="">Select status</option>
                  {classroomAvailabilityStatuses.map(status => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </SearchableSelect>
              </label>
              <fieldset className="space-y-3 border-t border-default-200 pt-4 sm:col-span-2">
                <legend className="px-1 text-sm font-semibold text-default-900">
                  Facilities &amp; Equipment
                </legend>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                  {classroomFacilities.map(facility => (
                    <label
                      key={facility}
                      className="flex items-center gap-2 text-sm text-default-700"
                    >
                      <input
                        type="checkbox"
                        className="size-4 rounded border-default-300 text-primary focus:ring-primary"
                        checked={form.facilities.includes(facility)}
                        onChange={event =>
                          setFieldValue(
                            'facilities',
                            event.target.checked
                              ? [...form.facilities, facility]
                              : form.facilities.filter(item => item !== facility)
                          )
                        }
                      />
                      {facility}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset className="space-y-3 border-t border-default-200 pt-4 sm:col-span-2">
                <legend className="px-1 text-sm font-semibold text-default-900">
                  Maintenance Status
                </legend>
                <div className="flex flex-wrap gap-x-6 gap-y-3">
                  {classroomMaintenanceStatuses.map(status => (
                    <label
                      key={status}
                      className="flex items-center gap-2 text-sm text-default-700"
                    >
                      <input
                        type="radio"
                        name="maintenance_status"
                        className="size-4 border-default-300 text-primary focus:ring-primary"
                        checked={form.maintenance_status === status}
                        onChange={() => setFieldValue('maintenance_status', status)}
                      />
                      {status}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2 border-t border-default-200 pt-4 text-sm font-medium text-default-800 sm:col-span-2">
                <input
                  type="checkbox"
                  className="size-4 rounded border-default-300 text-primary focus:ring-primary"
                  checked={form.is_active}
                  onChange={event => setFieldValue('is_active', event.target.checked)}
                />
                Active Status
              </label>
              <label className="block text-sm font-medium text-default-800 sm:col-span-2">
                Description
                <textarea
                  maxLength={2000}
                  rows={3}
                  className="form-input mt-1.5 w-full"
                  value={form.description}
                  onChange={event => setFieldValue('description', event.target.value)}
                  placeholder="Optional classroom details"
                />
              </label>
            </div>
            <footer className="flex justify-end gap-2 border-t border-default-100 pt-4">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => navigate('/academics/classrooms')}
                className="btn border border-default-200 bg-white text-default-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="btn bg-primary text-white disabled:opacity-60"
              >
                {isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Classroom'}
              </button>
            </footer>
          </form>
        ) : null}
      </main>
    </>
  );
};

export default ClassroomFormPage;
