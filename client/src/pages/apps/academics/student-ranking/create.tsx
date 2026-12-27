import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LuArrowLeft, LuAward, LuSave } from 'react-icons/lu';
import PageMeta from '@/components/PageMeta';
import { SearchableSelect } from '@/components/SearchableSelect';
import {
  createRankingSystem,
  getRankingSystems,
  updateRankingSystem,
  type RankingSystemInput,
  type RankingSystemStatus,
} from '@/services/rankingSystemService';
import { showError, showSuccess } from '@/utils/swal';

type RankingSystemForm = {
  name: string;
  status: RankingSystemStatus;
  description: string;
};

const initialForm: RankingSystemForm = {
  name: '',
  status: 'active',
  description: '',
};

const inputClass =
  'form-input w-full rounded-lg border-default-200 px-3 py-2.5 text-sm focus:border-primary focus:ring-primary/20';
const labelClass = 'mb-1.5 block text-sm font-medium text-default-800';

const StudentRankingSystemCreate = () => {
  const navigate = useNavigate();
  const { rankingSystemId } = useParams<{ rankingSystemId: string }>();
  const isEditing = Boolean(rankingSystemId);
  const [form, setForm] = useState<RankingSystemForm>(initialForm);
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!rankingSystemId) return;
    let active = true;
    setLoading(true);
    getRankingSystems()
      .then(systems => {
        const system = systems.find(item => item.id === rankingSystemId);
        if (!system) throw new Error('Ranking system not found.');
        if (active) {
          setForm({
            name: system.name,
            status: system.status,
            description: system.description || '',
          });
        }
      })
      .catch(reason => {
        if (active) {
          const message = reason instanceof Error ? reason.message : 'Unable to load ranking system.';
          setError(message);
          void showError('Load Failed', message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [rankingSystemId]);

  const updateForm = <K extends keyof RankingSystemForm>(field: K, value: RankingSystemForm[K]) => {
    setForm(current => ({ ...current, [field]: value }));
    setNameError('');
    setError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setNameError('Ranking system name is required.');
      return;
    }
    if (trimmedName.length > 100) {
      setNameError('Name must be 100 characters or fewer.');
      return;
    }
    if (form.description.length > 2000) {
      setError('Description must be 2000 characters or fewer.');
      return;
    }

    const input: RankingSystemInput = {
      name: trimmedName,
      status: form.status,
      description: form.description.trim(),
    };
    setSaving(true);
    setError('');
    try {
      if (rankingSystemId) {
        const updated = await updateRankingSystem(rankingSystemId, input);
        void showSuccess('Ranking System Updated', `${updated.name} has been updated.`);
      } else {
        const created = await createRankingSystem(input);
        void showSuccess('Ranking System Added', `${created.name} has been created.`);
      }
      navigate('/academics/student-ranking');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to save ranking system.';
      if (message.toLowerCase().includes('already exists')) {
        setNameError(message);
      } else {
        setError(message);
        void showError('Save Failed', message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageMeta title={`${isEditing ? 'Edit' : 'Create'} Student Ranking System | Academics`} />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-start">
          <Link to="/academics/student-ranking" className="btn border border-default-200 bg-white text-default-700">
            <LuArrowLeft className="me-2 size-4" />Back to Ranking Systems
          </Link>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        {loading ? (
          <section className="card p-10 text-center text-sm text-default-500">Loading ranking system...</section>
        ) : (
          <section className="card mx-auto max-w-3xl p-5 sm:p-7">
            <div className="mb-6 flex items-center gap-3 border-b border-default-200 pb-4">
              <span className="flex size-11 items-center justify-center rounded-lg bg-pink-50 text-pink-600">
                <LuAward className="size-5" />
              </span>
              <div>
                <h2 className="font-semibold text-default-900">Ranking System Details</h2>
                <p className="mt-0.5 text-xs text-default-500">
                  Configure the name, status, and description for this student ranking system.
                </p>
              </div>
            </div>

            <form onSubmit={event => void handleSubmit(event)} noValidate>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ranking-system-name" className={labelClass}>Name <span className="text-rose-600">*</span></label>
                  <input
                    id="ranking-system-name"
                    className={`${inputClass} ${nameError ? 'border-red-500' : ''}`}
                    value={form.name}
                    onChange={event => updateForm('name', event.target.value)}
                    maxLength={100}
                    placeholder="e.g. Annual Student Ranking"
                    aria-invalid={Boolean(nameError)}
                    aria-describedby={nameError ? 'ranking-system-name-error' : undefined}
                    required
                  />
                  {nameError && <p id="ranking-system-name-error" className="mt-1 text-xs text-red-600">{nameError}</p>}
                </div>

                <div>
                  <label htmlFor="ranking-system-status" className={labelClass}>Status</label>
                  <SearchableSelect
                    id="ranking-system-status"
                    className="form-select w-full rounded-lg border-default-200 ps-3 pe-8 py-2.5 text-sm focus:border-primary focus:ring-primary/20"
                    value={form.status}
                    onChange={event => updateForm('status', event.target.value as RankingSystemStatus)}
                  >
                    <option value="active">Active</option>
                    <option value="pending">Pending</option>
                    <option value="completed">Completed</option>
                    <option value="inactive">Inactive</option>
                    <option value="scheduled">Scheduled</option>
                  </SearchableSelect>
                </div>

                <div className="sm:col-span-2">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label htmlFor="ranking-system-description" className="text-sm font-medium text-default-800">
                      Description
                    </label>
                    <span className="text-xs text-default-400">{form.description.length}/2000</span>
                  </div>
                  <textarea
                    id="ranking-system-description"
                    className={`${inputClass} min-h-28 resize-y`}
                    value={form.description}
                    onChange={event => updateForm('description', event.target.value)}
                    maxLength={2000}
                    placeholder="Add details about this ranking system"
                    rows={4}
                  />
                </div>
              </div>

              <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-default-200 pt-4">
                <Link to="/academics/student-ranking" className="btn border border-default-200 bg-white text-default-700">
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn inline-flex items-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LuSave className="me-2 size-4" />
                  {saving
                    ? isEditing ? 'Saving...' : 'Creating...'
                    : isEditing ? 'Save Changes' : 'Add Ranking System'}
                </button>
              </div>
            </form>
          </section>
        )}
      </main>
    </>
  );
};

export default StudentRankingSystemCreate;
