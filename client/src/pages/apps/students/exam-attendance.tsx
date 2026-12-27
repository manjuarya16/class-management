import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser';
import { CheckCircle2, LoaderCircle, QrCode, ScanLine, Users, X } from 'lucide-react';
import PageMeta from '@/components/PageMeta';
import Pagination from '@/components/Pagination';
import { usePagination } from '@/components/usePagination';
import { getStudentExamAttendance, getStudentExamEnrollments, markStudentExamAttendanceManually, markStudentExamAttendanceFromQr } from '@/store/studentStore';
import type { ExamEnrollmentStudent, StudentExamAttendanceRecord, StudentExamEnrollmentData } from '@/interfaces/studentInterface';
import { extractAdmitCardToken } from '@/utils/admitCardQr';

type AttendanceRow = ExamEnrollmentStudent & {
  attendance: StudentExamAttendanceRecord | null;
};

const getCameraErrorMessage = (reason: unknown) => {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return 'Camera scanning requires a secure connection. Open this site using HTTPS or localhost.';
  }

  if (reason instanceof Error) {
    if (reason.name === 'NotAllowedError' || reason.name === 'PermissionDeniedError') {
      return 'Camera access was denied. Click the site icon beside the address bar, set Camera to Allow, then retry. Also check your device camera privacy settings.';
    }
    if (reason.name === 'NotFoundError' || reason.name === 'DevicesNotFoundError') {
      return 'No camera was found. Connect a camera and try again.';
    }
    if (reason.name === 'NotReadableError' || reason.name === 'TrackStartError') {
      return 'The camera could not be opened. Close other apps using it and try again.';
    }
    return reason.message || 'Unable to access the camera. Check camera permissions and try again.';
  }

  return 'Unable to access the camera. Check camera permissions and try again.';
};

const StudentExamAttendance = () => {
  const { examId } = useParams<{ examId: string }>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastScanRef = useRef<{ token: string; at: number } | null>(null);
  const processedTokensRef = useRef(new Set<string>());
  const checkInInProgressRef = useRef(false);
  const [, setExamData] = useState<StudentExamEnrollmentData | null>(null);
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [savingAttendance, setSavingAttendance] = useState<{
    studentId: string;
    status: StudentExamAttendanceRecord['status'];
  } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const {
    currentPage,
    pageItems: pageRows,
    pageSize,
    setPage,
    totalItems,
  } = usePagination(rows);

  const loadAttendance = useCallback(async () => {
    if (!examId) {
      setError('Exam ID is missing.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError('');
    try {
      const [enrollmentData, attendanceRecords] = await Promise.all([
        getStudentExamEnrollments(examId),
        getStudentExamAttendance(examId),
      ]);
      const attendanceByStudent = new Map(
        attendanceRecords.map(record => [record.student_id, record])
      );
      setExamData(enrollmentData);
      setRows(
        enrollmentData.students.map(student => ({
          ...student,
          attendance: attendanceByStudent.get(student.id) || null,
        }))
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load exam attendance.');
    } finally {
      setIsLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  useEffect(() => {
    processedTokensRef.current.clear();
    lastScanRef.current = null;
  }, [examId]);

  const handleManualAttendance = async (
    student: ExamEnrollmentStudent,
    status: StudentExamAttendanceRecord['status']
  ) => {
    if (!examId || !student.is_eligible || !student.is_enrolled) return;

    setSavingAttendance({ studentId: student.id, status });
    setError('');
    setNotice('');
    try {
      const attendance = await markStudentExamAttendanceManually(examId, student.id, status);
      setRows(current =>
        current.map(row => (row.id === attendance.student_id ? { ...row, attendance } : row))
      );
      setNotice(`${student.name} marked ${status}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `Unable to mark student ${status}.`);
    } finally {
      setSavingAttendance(null);
    }
  };

  const handleScan = useCallback(
    async (qrValue: string) => {
      const token = extractAdmitCardToken(qrValue);
      if (!token) {
        setNotice('');
        setError(
          "QR validation failed. Scan the complete QR code printed on the student's admit card."
        );
        return;
      }

      const now = Date.now();
      if (
        processedTokensRef.current.has(token) ||
        checkInInProgressRef.current ||
        (lastScanRef.current?.token === token && now - lastScanRef.current.at < 5000)
      ) {
        return;
      }

      checkInInProgressRef.current = true;
      lastScanRef.current = { token, at: now };
      setIsCheckingIn(true);
      setError('');
      setNotice('');
      try {
        const attendance = await markStudentExamAttendanceFromQr(examId || '', token);
        processedTokensRef.current.add(token);
        setRows(current =>
          current.map(row => (row.id === attendance.student_id ? { ...row, attendance } : row))
        );
        setNotice(
          `${attendance.student_name}${attendance.roll_number ? ` (${attendance.roll_number})` : ''} marked present.`
        );
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Unable to mark student present.');
      } finally {
        checkInInProgressRef.current = false;
        setIsCheckingIn(false);
      }
    },
    [examId]
  );

  useEffect(() => {
    if (!isScanning) return;
    const video = videoRef.current;
    if (!video) {
      setError('The camera preview could not be started.');
      setIsScanning(false);
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(getCameraErrorMessage(null));
      setIsScanning(false);
      return;
    }

    let active = true;
    let controls: IScannerControls | null = null;
    const reader = new BrowserQRCodeReader();

    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: 'environment' } }, audio: false },
        video,
        (result, decodeError, scannerControls) => {
          controls = scannerControls;
          if (!active) return;
          if (result) {
            void handleScan(result.getText());
            return;
          }
          if (decodeError && decodeError.getKind() !== 'NotFoundException') {
            setNotice('');
            setError(
              'The QR code could not be read clearly. Keep the full code in frame and try again.'
            );
          }
        }
      )
      .then(scannerControls => {
        controls = scannerControls;
        if (!active) scannerControls.stop();
      })
      .catch(reason => {
        if (!active) return;
        setError(getCameraErrorMessage(reason));
        setIsScanning(false);
      });

    return () => {
      active = false;
      controls?.stop();
    };
  }, [handleScan, isScanning]);

  const presentCount = useMemo(
    () => rows.filter(row => row.attendance?.status === 'present').length,
    [rows]
  );
  const eligibleCount = useMemo(
    () => rows.filter(row => row.is_eligible && row.is_enrolled).length,
    [rows]
  );

  return (
    <>
      <PageMeta title="Exam Attendance" />
      <main className="space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/students/exams"
            className="btn border border-default-200 bg-white text-default-700"
          >
            Exam List
          </Link>
        </header>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="card flex flex-row items-center justify-start gap-3 p-4 text-left">
            <span className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Users className="size-5" />
            </span>
            <div>
              <p className="text-sm text-default-500">Eligible students</p>
              <p className="text-xl font-semibold text-default-900">{eligibleCount}</p>
            </div>
          </div>
          <div className="card flex flex-row items-center justify-start gap-3 p-4 text-left">
            <span className="flex size-10 items-center justify-center rounded-full bg-success/10 text-success">
              <CheckCircle2 className="size-5" />
            </span>
            <div>
              <p className="text-sm text-default-500">Present</p>
              <p className="text-xl font-semibold text-default-900">{presentCount}</p>
            </div>
          </div>
        </section>

        <section className="card p-4 sm:p-6">
          <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-8">
            <div className="relative mx-auto aspect-square w-full max-w-[380px] overflow-hidden rounded-2xl bg-default-900 shadow-inner">
              {isScanning ? (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Camera scanning student exam admit cards"
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/10">
                    <div className="relative size-[72%] rounded-3xl border border-white/60 shadow-[0_0_0_999px_rgba(15,23,42,0.18)]">
                      <span className="absolute -left-px -top-px size-8 rounded-tl-2xl border-l-4 border-t-4 border-primary" />
                      <span className="absolute -right-px -top-px size-8 rounded-tr-2xl border-r-4 border-t-4 border-primary" />
                      <span className="absolute -bottom-px -left-px size-8 rounded-bl-2xl border-b-4 border-l-4 border-primary" />
                      <span className="absolute -bottom-px -right-px size-8 rounded-br-2xl border-b-4 border-r-4 border-primary" />
                      <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-primary/80" />
                    </div>
                  </div>
                  <span className="absolute bottom-[3%] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-950/75 px-3 py-1.5 text-xs font-medium text-white">
                    Align admit-card QR code inside the frame
                  </span>
                </>
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-3 text-white">
                  <QrCode className="size-12 text-primary" />
                  <p className="text-sm text-white/75">Camera is stopped</p>
                </div>
              )}
            </div>

            <div className="mx-auto flex w-full max-w-xl flex-col items-start justify-center">
              <h2 className="font-semibold text-default-900">Scan student admit cards</h2>
              <p className="mt-2 text-sm text-default-500">
                Scan each enrolled student&apos;s exam QR code. A successful scan marks them present
                and updates the list below. You can also mark attendance manually if camera access
                is unavailable.
              </p>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setIsScanning(value => !value);
                }}
                className={`btn mt-4 inline-flex items-center gap-2 ${
                  isScanning
                    ? 'border border-default-200 bg-white text-default-700'
                    : 'bg-primary text-white'
                }`}
              >
                {isScanning ? <X className="size-4" /> : <ScanLine className="size-4" />}
                {isScanning ? 'Stop camera' : 'Start scanning'}
              </button>
              {isCheckingIn && (
                <p
                  role="status"
                  className="mt-3 inline-flex items-center gap-2 text-sm text-default-500"
                >
                  <LoaderCircle className="size-4 animate-spin" />
                  Marking student present...
                </p>
              )}
            </div>
          </div>
        </section>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="rounded-lg border border-success/20 bg-success/5 px-4 py-3 text-sm text-success"
          >
            {notice}
          </p>
        )}

        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-default-200 p-4">
            <div>
              <h2 className="font-semibold text-default-900">Students</h2>
              <p className="text-sm text-default-500">
                {presentCount} of {eligibleCount} eligible students present
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadAttendance()}
              disabled={isLoading}
              className="btn border border-default-200 bg-white text-default-700 disabled:opacity-50"
            >
              {isLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 p-10 text-sm text-default-500">
              <LoaderCircle className="size-4 animate-spin" />
              Loading students...
            </div>
          ) : rows.length === 0 ? (
            <p className="p-8 text-center text-sm text-default-500">
              No students are available for this exam.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Student</th>
                    <th className="px-4 py-3 font-medium">Roll number</th>
                    <th className="px-4 py-3 font-medium">Eligibility</th>
                    <th className="px-4 py-3 font-medium">Attendance</th>
                    <th className="px-4 py-3 font-medium">Marked at</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-default-100 text-sm text-default-800">
                  {pageRows.map(row => (
                    <tr key={row.id} className="text-default-700">
                      <td className="px-4 py-3 font-medium text-default-900">{row.name}</td>
                      <td className="px-4 py-3">{row.roll_number || row.admission_no || '—'}</td>
                      <td className="px-4 py-3">
                        {row.is_eligible && row.is_enrolled ? (
                          <span className="text-success">Enrolled</span>
                        ) : row.is_rejected ? (
                          <span className="text-danger">Rejected</span>
                        ) : (
                          <span className="text-default-500">Not enrolled</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.attendance?.status === 'present' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-success">
                            <CheckCircle2 className="size-4" />
                            Present
                          </span>
                        ) : row.attendance?.status === 'absent' ? (
                          <span className="font-medium text-danger">Absent</span>
                        ) : (
                          <span className="text-default-500">Not marked</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-default-500">
                        {row.attendance
                          ? new Date(row.attendance.marked_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {row.is_eligible && row.is_enrolled ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleManualAttendance(row, 'present')}
                                disabled={isLoading || isCheckingIn || savingAttendance !== null}
                                className="btn h-8 gap-1 border border-success/30 bg-success/5 px-2.5 text-xs text-success disabled:opacity-50"
                              >
                                {savingAttendance?.studentId === row.id &&
                                savingAttendance.status === 'present' ? (
                                  <LoaderCircle className="size-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="size-3.5" />
                                )}
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleManualAttendance(row, 'absent')}
                                disabled={isLoading || isCheckingIn || savingAttendance !== null}
                                className="btn h-8 gap-1 border border-danger/30 bg-danger/5 px-2.5 text-xs text-danger disabled:opacity-50"
                              >
                                {savingAttendance?.studentId === row.id &&
                                savingAttendance.status === 'absent' ? (
                                  <LoaderCircle className="size-3.5 animate-spin" />
                                ) : (
                                  <X className="size-3.5" />
                                )}
                                Absent
                              </button>
                            </div>
                        ) : (
                            <span className="text-xs text-default-400">Not eligible</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!isLoading && (
            <Pagination
              currentPage={currentPage}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
            />
          )}
        </section>
      </main>
    </>
  );
};

export default StudentExamAttendance;
