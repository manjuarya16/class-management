import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LuArrowLeft, LuBuilding2, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { showError, showSuccess, showWarning } from '@/utils/swal';
import { createStaffDepartment, getStaffDepartments, updateStaffDepartment } from '@/store/staffStore';

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const DepartmentCreatePage = () => {
  const navigate = useNavigate();
  const { deptId } = useParams<{ deptId?: string }>();
  const [searchParams] = useSearchParams();
  const isEditing = Boolean(deptId);
  const returnTo = searchParams.get('redirect') || '/administration/users-roles/departments';

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isEditing || !deptId) return;
    let active = true;
    const load = async () => {
      setIsLoading(true);
      try {
        const list = await getStaffDepartments();
        if (!active) return;
        const found = list.find(d => d.id === deptId);
        if (!found) {
          showError('Not Found', 'Could not locate the requested department.');
          navigate(returnTo);
          return;
        }
        setName(found.name);
        setDescription(found.description || '');
        setIsActive(found.is_active !== false);
      } catch (err) {
        showError('Load Failed', err instanceof Error ? err.message : 'Unable to load department');
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isEditing, deptId, navigate, returnTo]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 1) {
      showWarning('Required', 'Please enter a department name.');
      return;
    }
    if (name.trim().length > 100 || description.trim().length > 500) {
      showWarning('Input Too Long', 'Department names are limited to 100 characters and descriptions to 500 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        department_type: 'all' as const,
        description: description.trim(),
        is_active: isActive,
      };
      if (isEditing && deptId) {
        await updateStaffDepartment(deptId, payload);
        showSuccess('Department Updated', `Department "${payload.name}" updated successfully.`);
      } else {
        await createStaffDepartment(payload);
        showSuccess('Department Created', `Department "${payload.name}" added successfully.`);
      }
      navigate(returnTo);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Unable to save department';
      showError('Submission Failed', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title={isEditing ? 'Edit Department | Administration' : 'Add Department | Administration'} />
      <main className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={returnTo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              Back to List
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="py-16 text-center text-sm text-default-500">Loading department details...</div>
        ) : (
          <form onSubmit={e => void handleSubmit(e)} className="max-w-2xl space-y-5">
            <section className="card overflow-hidden rounded-xl border border-default-200 bg-white shadow-sm">
              <div className="flex items-center gap-2.5 border-b border-default-200 bg-default-50 px-5 py-3.5">
                <span className="flex size-7 items-center justify-center rounded-lg bg-blue-50 text-primary">
                  <LuBuilding2 className="size-4" />
                </span>
                <h2 className="font-semibold text-default-900">Department Details</h2>
              </div>

              <div className="space-y-4 p-5">
                <div>
                  <label className="block text-xs font-semibold text-default-700">
                    Department Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="e.g. IT Department, HR Department, Accounts Department"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-default-700">Description</label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={description}
                    onChange={e => setDescription(e.target.value)}
                    placeholder="Optional notes or responsibilities for this department..."
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-default-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={e => setIsActive(e.target.checked)}
                      className="size-4 rounded border-default-300 text-primary focus:ring-primary"
                    />
                    Active Department (Available in User &amp; Staff forms)
                  </label>
                </div>
              </div>
            </section>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Link
                to={returnTo}
                className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-sm hover:bg-default-50 transition"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50 transition"
              >
                <LuSave className="size-4" />
                {isSubmitting ? 'Saving...' : isEditing ? 'Update Department' : 'Save Department'}
              </button>
            </div>
          </form>
        )}
      </main>
    </>
  );
};

export default DepartmentCreatePage;
