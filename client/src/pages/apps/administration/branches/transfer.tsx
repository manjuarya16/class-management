import { useState, useEffect, useMemo, type ReactNode, type FormEvent } from 'react';
import SearchableSelect from '@/components/SearchableSelect';
import { Link, useNavigate } from 'react-router-dom';
import {
  LuArrowLeft,
  LuArrowRightLeft,
  LuBuilding2,

  LuFileText,
  LuUserRound,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import PageMeta from '@/components/PageMeta';
import { showSuccess, showError, showWarning } from '@/utils/swal';
import { type Branch } from '@/interfaces/branchInterface';
import { useBranchStore } from '@/store';
const getBranches = (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => useBranchStore.getState().fetchBranches(params);
const transferStudent = (data: Parameters<ReturnType<typeof useBranchStore.getState>['transferStudent']>[0]) => useBranchStore.getState().transferStudent(data);
import { getFeePaidStudents } from '@/store/studentStore';
import type { StudentFeeRecord } from '@/interfaces/studentInterface';
import { type Batch } from '@/interfaces/batchInterface';
import { useBatchStore } from '@/store';
const getBatches = (filters?: Parameters<ReturnType<typeof useBatchStore.getState>['fetchBatches']>[0]) => useBatchStore.getState().fetchBatches(filters);

type FormSectionDefinition = {
  id: string;
  title: string;
  icon: IconType;
};

const formSections: FormSectionDefinition[] = [
  { id: 'student-info', title: '1. Select Student', icon: LuUserRound },
  { id: 'branch-cohort', title: '2. Source & Target Branch / Batch', icon: LuBuilding2 },
  { id: 'transfer-details', title: '3. Reason & Audit Remarks', icon: LuFileText },
];

const inputClass =
  'mt-1 block w-full rounded-md border border-default-200 bg-white px-3 py-2 text-sm text-default-800 shadow-sm outline-none focus:border-primary focus:ring-0';

const FormSection = ({
  id,
  title,
  icon: Icon,
  children,
}: FormSectionDefinition & { children: ReactNode }) => (
  <section id={id} className="card scroll-mt-24 overflow-hidden border border-default-200 bg-white rounded-xl shadow-sm">
    <div className="flex items-center gap-2.5 bg-default-50 border-b border-default-200 px-5 py-3.5">
      <span className="flex size-7 items-center justify-center rounded-lg bg-blue-50 text-primary">
        <Icon className="size-4" />
      </span>
      <h2 className="font-semibold text-default-900">{title}</h2>
    </div>
    <div className="space-y-5 p-5">{children}</div>
  </section>
);

const BranchTransferPage = () => {
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState(formSections[0].id);
  const [sourceBranches, setSourceBranches] = useState<Branch[]>([]);
  const [destinationBranches, setDestinationBranches] = useState<Branch[]>([]);
  const [students, setStudents] = useState<StudentFeeRecord[]>([]);
  const [targetBatches, setTargetBatches] = useState<Batch[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Selection & Form Fields
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [studentName, setStudentName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [fromBranchId, setFromBranchId] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const [fromBatchName, setFromBatchName] = useState('');
  const [toBatchId, setToBatchId] = useState('');
  const [toBatchName, setToBatchName] = useState('');
  const [transferReason, setTransferReason] = useState('');

  useEffect(() => {
    const init = async () => {
      try {
        const [scopedBranches, allDestBranches, studentRes] = await Promise.all([
          getBranches({ for_dropdown: true }),
          getBranches({ for_dropdown: true, for_transfer: true }),
          getFeePaidStudents('active').catch(() => ({ students: [] as StudentFeeRecord[] })),
        ]);
        setSourceBranches(scopedBranches);
        setDestinationBranches(allDestBranches);
        setStudents(studentRes.students || []);

        const initialFrom = scopedBranches[0]?.id || allDestBranches[0]?.id || '';
        setFromBranchId(initialFrom);
        const initialTo = allDestBranches.find((b) => b.id !== initialFrom)?.id || '';
        setToBranchId(initialTo);
      } catch (err: unknown) {
        showError('Load Error', err instanceof Error ? err.message : 'Error fetching branches');
      } finally {
        setIsLoading(false);
      }
    };
    void init();
  }, []);

  useEffect(() => {
    if (!toBranchId) {
      setTargetBatches([]);
      setToBatchId('');
      setToBatchName('');
      return;
    }
    getBatches({ branch_id: toBranchId, for_admission: true })
      .then((list) => setTargetBatches(list))
      .catch(() => setTargetBatches([]));
  }, [toBranchId]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return students.slice(0, 100);
    return students
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.student_id || '').toLowerCase().includes(q) ||
          (s.roll_number || '').toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q),
      )
      .slice(0, 100);
  }, [students, studentSearch]);

  const handleSelectStudent = (stuId: string) => {
    setSelectedStudentId(stuId);
    const stu = students.find((s) => s.id === stuId);
    if (!stu) return;

    setStudentName(stu.name || '');
    setRollNumber(stu.roll_number || stu.student_id || '');
    setStudentEmail(stu.email || '');
    setFromBatchName(stu.batch_name || '');

    const mainBranch = sourceBranches.find((b) => b.is_main) || sourceBranches[0];
    const resolvedFromBranchId = stu.branch_id || mainBranch?.id || '';
    if (resolvedFromBranchId) {
      setFromBranchId(resolvedFromBranchId);
      if (toBranchId === resolvedFromBranchId) {
        const alt = destinationBranches.find((b) => b.id !== resolvedFromBranchId)?.id || '';
        setToBranchId(alt);
      }
    }
  };

  const goToSection = (section: FormSectionDefinition) => {
    setActiveSection(section.id);
    document.getElementById(section.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || !fromBranchId || !toBranchId || transferReason.trim().length < 3) {
      showWarning('Incomplete Fields', 'Please select a student, source/target branch, and transfer reason.');
      return;
    }
    if (studentName.trim().length < 2 || studentName.trim().length > 150
      || rollNumber.trim().length > 80 || studentEmail.trim().length > 254
      || fromBatchName.trim().length > 200 || toBatchName.trim().length > 200
      || transferReason.trim().length > 1000) {
      showWarning('Invalid Transfer Details', 'Please check the transfer field limits: names up to 150, roll numbers 80, batches 200, and reason 1,000 characters.');
      return;
    }
    if (studentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail.trim())) {
      showWarning('Invalid Student Email', 'Enter a valid student email address.');
      return;
    }

    if (fromBranchId === toBranchId) {
      showWarning('Invalid Selection', 'Source and target branches cannot be the same.');
      return;
    }

    setIsSubmitting(true);
    try {
      const selectedTargetBatch = targetBatches.find((b) => b.id === toBatchId);
      await transferStudent({
        student_id: selectedStudentId || null,
        student_name: studentName.trim(),
        roll_number: rollNumber.trim() || undefined,
        student_email: studentEmail.trim() || undefined,
        from_branch_id: fromBranchId,
        to_branch_id: toBranchId,
        to_batch_id: toBatchId || null,
        from_batch_name: fromBatchName.trim() || undefined,
        to_batch_name: selectedTargetBatch?.name || toBatchName.trim() || undefined,
        transfer_reason: transferReason.trim(),
      });

      showSuccess(
        'Transfer Completed',
        `Student "${studentName}" moved successfully and enrolled branch/batch records were updated.`,
      );
      navigate('/administration/branches');
    } catch (err: unknown) {
      showError('Transfer Failed', err instanceof Error ? err.message : 'Error processing transfer');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageMeta title="Inter-Branch Student Transfer | Administration" />
      <main className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center justify-end">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/administration/branches"
              className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-3.5 py-2 text-sm font-medium text-default-700 shadow-sm transition hover:bg-default-50"
            >
              <LuArrowLeft className="size-4" />
              Back to Branches
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-primary/90 disabled:opacity-50"
            >
              <LuArrowRightLeft className="size-4" />
              {isSubmitting ? 'Transferring...' : 'Process Inter-Branch Transfer'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-20 text-center text-sm text-default-500">Loading branch and student records...</div>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
            <aside className="card overflow-hidden lg:sticky lg:top-4 border border-default-200 bg-white rounded-xl shadow-sm">
              <h2 className="border-b border-default-200 bg-default-50 px-4 py-3 font-semibold text-default-800 text-sm">
                Form Sections
              </h2>
              <nav className="grid gap-1 p-2" aria-label="Transfer form sections">
                {formSections.map((section) => {
                  const Icon = section.icon;
                  const isActive = activeSection === section.id;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => goToSection(section)}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-start text-xs font-medium transition ${
                        isActive ? 'bg-blue-50 text-blue-700 font-semibold shadow-xs' : 'text-default-600 hover:bg-default-100'
                      }`}
                    >
                      <Icon className="size-4 shrink-0" />
                      <span>{section.title}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>

            <form onSubmit={handleSubmit} className="space-y-5">
              {/* SECTION 1: SELECT STUDENT */}
              <FormSection {...formSections[0]}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-blue-100 bg-blue-50/40 p-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Search Registered Student</label>
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Filter by name, roll no, or phone..."
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Select Active Student <span className="text-rose-500">*</span>
                    </label>
                    <SearchableSelect
                      value={selectedStudentId}
                      onChange={(e) => handleSelectStudent(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">-- Choose Enrolled Student --</option>
                      {filteredStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.roll_number || s.student_id || 'N/A'}) — {s.branch_name || 'Main Campus'}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-default-700">
                      Student Full Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={150}
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="e.g. Rahul S. Sharma"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Roll / Student ID</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={rollNumber}
                      onChange={(e) => setRollNumber(e.target.value)}
                      placeholder="e.g. ROLL-004"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-default-700">Student Email</label>
                    <input
                      type="email"
                      maxLength={254}
                      value={studentEmail}
                      onChange={(e) => setStudentEmail(e.target.value)}
                      placeholder="student@example.com"
                      className={inputClass}
                    />
                  </div>
                </div>
              </FormSection>

              {/* SECTION 2: ORIGIN & DESTINATION */}
              <FormSection {...formSections[1]}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="p-4 rounded-xl border border-default-200 bg-default-50/50 space-y-3">
                    <span className="text-xs font-bold uppercase text-default-600 block">Origin (Source Branch)</span>
                    <div>
                      <label className="block text-xs font-semibold text-default-700 mb-1">From Branch</label>
                      <SearchableSelect
                        value={fromBranchId}
                        onChange={(e) => setFromBranchId(e.target.value)}
                        className={inputClass}
                      >
                        {sourceBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.city || b.code})
                          </option>
                        ))}
                      </SearchableSelect>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-default-700 mb-1">Current Batch</label>
                      <input
                        type="text"
                        maxLength={200}
                        value={fromBatchName}
                        onChange={(e) => setFromBatchName(e.target.value)}
                        placeholder="Auto-filled from student record"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/30 space-y-3">
                    <span className="text-xs font-bold uppercase text-blue-700 block">Destination (Target Branch)</span>
                    <div>
                      <label className="block text-xs font-semibold text-default-700 mb-1">To Branch</label>
                      <SearchableSelect
                        value={toBranchId}
                        onChange={(e) => {
                          setToBranchId(e.target.value);
                          setToBatchId('');
                          setToBatchName('');
                        }}
                        className={inputClass}
                      >
                        <option value="">-- Select Target Branch --</option>
                        {destinationBranches
                          .filter((b) => b.id !== fromBranchId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.city || b.code})
                            </option>
                          ))}
                      </SearchableSelect>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-default-700 mb-1">
                        Assign Target Branch Batch (Optional)
                      </label>
                      <SearchableSelect
                        value={toBatchId}
                        onChange={(e) => {
                          const bId = e.target.value;
                          setToBatchId(bId);
                          const match = targetBatches.find((b) => b.id === bId);
                          setToBatchName(match ? match.name : '');
                        }}
                        className={inputClass}
                      >
                        <option value="">-- Unassigned / Allocate Later --</option>
                        {targetBatches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} ({b.code}) — {b.available_seats} seats free
                          </option>
                        ))}
                      </SearchableSelect>
                    </div>
                  </div>
                </div>
              </FormSection>

              {/* SECTION 3: REASON */}
              <FormSection {...formSections[2]}>
                <div>
                  <label className="block text-xs font-semibold text-default-700">
                    Transfer Justification &amp; Reason <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    maxLength={1000}
                    value={transferReason}
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="Provide specific justification (e.g. residential relocation, guardian request)..."
                    className={inputClass}
                  />
                </div>
              </FormSection>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-default-200">
                <Link
                  to="/administration/branches"
                  className="rounded-lg border border-default-200 bg-white px-5 py-2 text-sm font-medium text-default-700 shadow-sm hover:bg-default-50 transition"
                >
                  Cancel
                </Link>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-primary px-6 py-2 text-sm font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50 transition flex items-center gap-1.5"
                >
                  <LuArrowRightLeft className="size-4" />
                  {isSubmitting ? 'Processing...' : 'Confirm Inter-Branch Transfer'}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </>
  );
};

export default BranchTransferPage;
