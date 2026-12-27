import { createElement, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LuArrowLeft,
  LuCheck,

  LuDownload,
  LuFileText,
  LuIdCard,
  LuSearch,
  LuTrendingUp,
  LuUserRound,

} from 'react-icons/lu';
import { renderToStaticMarkup } from 'react-dom/server';
import { QRCodeSVG } from 'qrcode.react';
import { jsPDF } from 'jspdf';
import PageMeta from '@/components/PageMeta';
import AdmitCardPreviewCard from '@/components/AdmitCardPreviewCard';
import { getFullPhotoUrl } from '@/store/admissionStore';
import {
  DEFAULT_ADMIT_CARD_TEXT,
  getAdmitCardAllocation,
  getAdmitCardTemplate,
  resolveAdmitCardThemeColors,
  type AdmitCardTemplateRecord,
} from '@/services/admitCardAllocationService';
import { getStudentExamEnrollments, getOrCreateStudentExamAdmitCardQr, getStudentProfile, enrollStudentsInExam, updateStudentExamEnrollment } from '@/store/studentStore';
import type { StudentExamAdmitCardQr, StudentExamEnrollmentData, StudentProfilePayload } from '@/interfaces/studentInterface';
import {
  getSystemSettings,
  type InstituteSystemSettingsPayload,
} from '@/services/systemSettingsService';
import { showConfirm, showError, showSuccess } from '@/utils/swal';

const formatDate = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN');
};

const getAdmitCardVerificationUrl = (path: string) =>
  new URL(path, window.location.origin).toString();

const getRgb = (hex: string): [number, number, number] => {
  const value = hex.replace('#', '');
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
};

const svgToPngDataUrl = async (svgMarkup: string): Promise<string> => {
  const svgDocument = /<svg\b[^>]*\bxmlns=/.test(svgMarkup)
    ? svgMarkup
    : svgMarkup.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
  const svgUrl = URL.createObjectURL(
    new Blob([svgDocument], { type: 'image/svg+xml;charset=utf-8' })
  );
  try {
    const image = new Image();
    const imageLoaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Unable to render the admit card QR code.'));
    });
    image.src = svgUrl;
    await imageLoaded;

    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to prepare the admit card QR code image.');
    context.drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
};

const downloadExamAdmitCard = async (
  profile: StudentProfilePayload,
  examData: StudentExamEnrollmentData,
  template: AdmitCardTemplateRecord,
  instituteProfile: InstituteSystemSettingsPayload['institute_profile'],
  qrPayload: string
): Promise<void> => {
  const { student } = profile;
  const text = { ...DEFAULT_ADMIT_CARD_TEXT, ...template.text_config };
  const colors = resolveAdmitCardThemeColors(template.template_key, template.custom_theme_colors);
  const [red, green, blue] = getRgb(colors.accent);
  const [surfaceRed, surfaceGreen, surfaceBlue] = getRgb(colors.surface);
  const qrPng = text.showQrCode
    ? await svgToPngDataUrl(
        renderToStaticMarkup(
          createElement(QRCodeSVG, {
            value: qrPayload,
            size: 128,
            level: 'M',
            title: 'Unique student admit-card QR code',
          })
        )
      )
    : null;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const margin = 16;
  let y = 18;

  pdf.setFillColor(red, green, blue);
  pdf.rect(0, 0, pageWidth, 31, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text(
    (instituteProfile?.name || profile.institute?.name || 'Institute').slice(0, 52),
    pageWidth / 2,
    17,
    {
      align: 'center',
    }
  );

  y = 42;
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  pdf.text(examData.exam.title, pageWidth / 2, y, {
    align: 'center',
    maxWidth: pageWidth - 2 * margin,
  });
  y += 7;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(
    `${examData.exam.exam_category_name || 'Examination'} · ${examData.exam.academic_year || ''}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 7;
  pdf.setFillColor(surfaceRed, surfaceGreen, surfaceBlue);
  pdf.roundedRect(margin, y, pageWidth - 2 * margin, 9, 2, 2, 'F');
  pdf.setFontSize(9);
  pdf.text(
    `${examData.exam.course_name || 'Course'}${examData.exam.batch_name ? ` · ${examData.exam.batch_name}` : ''}`,
    pageWidth / 2,
    y + 6,
    { align: 'center' }
  );
  y += 17;

  pdf.setDrawColor(203, 213, 225);
  const studentSectionHeight = 48;
  pdf.roundedRect(margin, y, pageWidth - 2 * margin, studentSectionHeight, 2, 2, 'S');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text(text.studentSectionHeading, margin + 5, y + 7);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  const studentDetails = [
    [text.candidateNameLabel, student.name],
    [text.rollNumberLabel, student.roll_number || '—'],
    [text.admissionNumberLabel, student.admission_no || student.student_id || '—'],
    [text.courseLabel, examData.exam.course_name || student.course_name || '—'],
  ];
  studentDetails.forEach(([label, value], index) => {
    const labelX = margin + 5;
    const valueX = margin + 52;
    const detailY = y + 16 + index * 7;
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, labelX, detailY, { maxWidth: 43 });
    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.text(String(value || '—').slice(0, 48), valueX, detailY, {
      maxWidth: pageWidth - margin - valueX - (qrPng ? 34 : 5),
    });
    pdf.setFont('helvetica', 'normal');
  });
  if (qrPng) {
    pdf.addImage(qrPng, 'PNG', pageWidth - margin - 28, y + 8, 24, 24);
  }
  y += studentSectionHeight + 8;

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.setTextColor(15, 23, 42);
  pdf.text(text.scheduleSectionHeading, margin, y);
  y += 7;
  pdf.setFillColor(surfaceRed, surfaceGreen, surfaceBlue);
  pdf.rect(margin, y, pageWidth - 2 * margin, 8, 'F');
  pdf.setFontSize(8);
  pdf.text('#', margin + 3, y + 5.5);
  pdf.text(text.subjectColumnLabel, margin + 13, y + 5.5);
  pdf.text('Code', pageWidth - margin - 3, y + 5.5, { align: 'right' });
  y += 8;
  pdf.setFont('helvetica', 'normal');
  examData.exam.subjects.forEach((subject, index) => {
    pdf.setDrawColor(226, 232, 240);
    pdf.line(margin, y + 8, pageWidth - margin, y + 8);
    pdf.text(String(index + 1), margin + 3, y + 5.5);
    pdf.text((subject.subject_name || 'Subject').slice(0, 56), margin + 13, y + 5.5, {
      maxWidth: pageWidth - 2 * margin - 58,
    });
    pdf.text((subject.subject_code || '—').slice(0, 18), pageWidth - margin - 3, y + 5.5, {
      align: 'right',
    });
    y += 9;
  });
  y += 7;

  if (text.instructions.trim()) {
    pdf.setFont('helvetica', 'bold');
    pdf.text(text.instructionsHeading, margin, y);
    y += 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    const instructions = pdf.splitTextToSize(text.instructions, pageWidth - 2 * margin);
    pdf.text(instructions, margin, y);
    y += instructions.length * 4 + 8;
  }

  y = Math.max(y + 15, 258);
  pdf.setDrawColor(148, 163, 184);
  pdf.line(margin, y, margin + 55, y);
  pdf.line(pageWidth - margin - 55, y, pageWidth - margin, y);
  pdf.setFontSize(8);
  pdf.text(text.studentSignatureLabel, margin + 27.5, y + 5, { align: 'center' });
  pdf.text(text.authoritySignatureLabel, pageWidth - margin - 27.5, y + 5, {
    align: 'center',
  });

  const safeName = (student.admission_no || student.student_id || student.name).replace(
    /[^a-z0-9_-]/gi,
    '_'
  );
  pdf.save(`Admit_Card_${safeName}.pdf`);
};

const downloadQrCodePng = async (value: string, fileName: string): Promise<void> => {
  const svgMarkup = renderToStaticMarkup(
    createElement(QRCodeSVG, {
      value,
      size: 512,
      level: 'H',
      title: 'Unique student admit-card QR code',
    })
  );
  const pngDataUrl = await svgToPngDataUrl(svgMarkup);
  const downloadLink = document.createElement('a');
  downloadLink.href = pngDataUrl;
  downloadLink.download = fileName;
  downloadLink.click();
};

const ExamAdmitCardPreview = ({
  profile,
  data,
  template,
  instituteProfile,
  qrPayload,
}: {
  profile: StudentProfilePayload;
  data: StudentExamEnrollmentData;
  template: AdmitCardTemplateRecord;
  instituteProfile: InstituteSystemSettingsPayload['institute_profile'];
  qrPayload: string;
}) => {
  const { student } = profile;
  return (
    <AdmitCardPreviewCard
      template={template}
      instituteName={instituteProfile?.name || profile.institute?.name}
      exam={{
        title: data.exam.title,
        exam_category_name: data.exam.exam_category_name,
        academic_year: data.exam.academic_year,
        course_name: data.exam.course_name,
        batch_name: data.exam.batch_name,
        subjects: data.exam.subjects.map(subject => ({
          id: subject.id,
          subject_name: subject.subject_name,
          subject_code: subject.subject_code,
        })),
      }}
      student={{
        name: student.name,
        roll_number: student.roll_number,
        admission_no: student.admission_no,
        student_id: student.student_id,
        course_name: student.course_name,
        photo_url: getFullPhotoUrl(student.photo_url),
      }}
      qrValue={qrPayload}
    />
  );
};

const StudentExamEnrollment = () => {
  const { examId, studentId } = useParams<{ examId: string; studentId: string }>();
  const [data, setData] = useState<StudentExamEnrollmentData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [studentProfile, setStudentProfile] = useState<StudentProfilePayload | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [template, setTemplate] = useState<AdmitCardTemplateRecord | null>(null);
  const [instituteProfile, setInstituteProfile] =
    useState<InstituteSystemSettingsPayload['institute_profile']>(null);
  const [templateError, setTemplateError] = useState('');
  const [admitCardQr, setAdmitCardQr] = useState<StudentExamAdmitCardQr | null>(null);
  const [admitCardQrOwner, setAdmitCardQrOwner] = useState<{
    examId: string;
    studentId: string;
  } | null>(null);
  const [isLoadingAdmitCardQr, setIsLoadingAdmitCardQr] = useState(false);
  const [admitCardQrError, setAdmitCardQrError] = useState('');
  const currentAdmitCardQr =
    admitCardQrOwner !== null &&
    admitCardQrOwner.examId === examId &&
    admitCardQrOwner.studentId === studentId
      ? admitCardQr
      : null;
  const currentAdmitCardQrUrl = currentAdmitCardQr
    ? getAdmitCardVerificationUrl(currentAdmitCardQr.qr_payload)
    : '';

  const loadData = useCallback(async () => {
    if (!examId) {
      setError('Exam ID is missing.');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const result = await getStudentExamEnrollments(examId);
      setData(result);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to load exam students.';
      setError(message);
      void showError('Load Failed', message);
    } finally {
      setIsLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    void loadData();
    getSystemSettings()
      .then(settings => setInstituteProfile(settings.institute_profile))
      .catch(reason => {
        setTemplateError(
          reason instanceof Error ? reason.message : 'Unable to load institute card details.'
        );
      });
  }, [examId, loadData]);

  useEffect(() => {
    if (!data || !examId) return;
    let active = true;
    setTemplate(null);
    setTemplateError('');
    getAdmitCardAllocation(examId, data.exam.batch_id)
      .then(allocation => {
        if (!allocation?.template_id) {
          throw new Error(
            'Allocate a saved admit card template to this exam before viewing cards.'
          );
        }
        return getAdmitCardTemplate(allocation.template_id);
      })
      .then(record => {
        if (active) setTemplate(record);
      })
      .catch(reason => {
        if (active) {
          setTemplateError(
            reason instanceof Error
              ? reason.message
              : 'Unable to load the assigned admit card template.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [data, examId]);

  useEffect(() => {
    const enrolledStudent = data?.students.find(
      student => student.id === studentId && student.is_enrolled
    );
    if (!examId || !studentId || !enrolledStudent) {
      setAdmitCardQr(null);
      setAdmitCardQrOwner(null);
      setAdmitCardQrError('');
      setIsLoadingAdmitCardQr(false);
      return;
    }

    let active = true;
    setAdmitCardQr(null);
    setAdmitCardQrOwner(null);
    setAdmitCardQrError('');
    setIsLoadingAdmitCardQr(true);
    getOrCreateStudentExamAdmitCardQr(examId, studentId)
      .then(qr => {
        if (active) {
          setAdmitCardQr(qr);
          setAdmitCardQrOwner({ examId, studentId });
        }
      })
      .catch(reason => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : 'Unable to load the student QR code.';
        setAdmitCardQrError(message);
        void showError('QR Code Unavailable', message);
      })
      .finally(() => {
        if (active) setIsLoadingAdmitCardQr(false);
      });
    return () => {
      active = false;
    };
  }, [data, examId, studentId]);

  useEffect(() => {
    if (!studentId) {
      setStudentProfile(null);
      return;
    }
    let active = true;
    setIsLoadingProfile(true);
    getStudentProfile(studentId)
      .then(profile => {
        if (active) setStudentProfile(profile);
      })
      .catch(reason => {
        if (active) {
          void showError(
            'Student Details Unavailable',
            reason instanceof Error ? reason.message : 'Unable to load student details.'
          );
          setStudentProfile(null);
        }
      })
      .finally(() => {
        if (active) setIsLoadingProfile(false);
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.students || []).filter(student =>
      [student.name, student.student_id, student.admission_no, student.roll_number].some(value =>
        value?.toLowerCase().includes(term)
      )
    );
  }, [data?.students, search]);
  const enrollmentComplete = Boolean(
    data?.enrollment_managed &&
      data.eligible_count > 0 &&
      data.enrolled_count > 0 &&
      data.students
        .filter(student => student.is_eligible)
        .every(student => student.is_enrolled || student.is_rejected)
  );

  const handleEnrollmentStatus = async (
    student: { id: string; name: string },
    status: 'enrolled' | 'rejected'
  ) => {
    if (!examId) return;
    if (status === 'rejected') {
      const confirmed = await showConfirm(
        'Do not allow this student?',
        `${student.name} will be excluded from this exam and will not receive marks.`,
        'Reject Student'
      );
      if (!confirmed) return;
    }
    setIsSaving(true);
    try {
      const result = await updateStudentExamEnrollment(examId, student.id, status);
      void showSuccess(
        status === 'rejected' ? 'Student Rejected' : 'Student Allowed',
        result.message
      );
      await loadData();
    } catch (reason) {
      void showError(
        'Enrollment Failed',
        reason instanceof Error ? reason.message : 'Unable to update exam enrollment.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmEnrollment = async () => {
    if (!examId || !data) return;
    const studentIds = data.students
      .filter(student => student.is_eligible && !student.is_rejected)
      .map(student => student.id);
    if (studentIds.length === 0) {
      void showError('No Eligible Students', 'There are no eligible students to enroll.');
      return;
    }

    setIsSaving(true);
    try {
      for (let index = 0; index < studentIds.length; index += 500) {
        await enrollStudentsInExam(examId, studentIds.slice(index, index + 500));
      }
      void showSuccess(
        'Enrollment Confirmed',
        `Enrollment confirmed for ${studentIds.length} student${studentIds.length === 1 ? '' : 's'}.`
      );
      await loadData();
    } catch (reason) {
      void showError(
        'Enrollment Failed',
        reason instanceof Error ? reason.message : 'Unable to confirm student enrollment.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadStudentQr = async () => {
    if (!currentAdmitCardQr || !studentProfile) return;
    const safeName = (
      studentProfile.student.admission_no ||
      studentProfile.student.student_id ||
      studentProfile.student.name
    ).replace(
      /[^a-z0-9_-]/gi,
      '_'
    );
    try {
      await downloadQrCodePng(currentAdmitCardQrUrl, `Exam_QR_${safeName}.png`);
    } catch (reason) {
      void showError(
        'QR Download Failed',
        reason instanceof Error ? reason.message : 'Unable to download the QR code.'
      );
    }
  };

  const allocationUrl = examId
    ? `/students/exams/${encodeURIComponent(examId)}/admit-card-allocation${
        data?.exam.batch_id ? `?batch_id=${encodeURIComponent(data.exam.batch_id)}` : ''
      }`
    : '/students/exams';

  return (
    <>
      <PageMeta title={data ? `Enroll Students | ${data.exam.title}` : 'Exam Student Enrollment'} />
      <main className="space-y-5">
        <div className="flex flex-col justify-end gap-4 sm:flex-row sm:items-start">
          <Link
            to="/students/exams"
            className="btn shrink-0 border border-default-200 bg-white text-default-700"
          >
            <LuArrowLeft className="me-2 size-4" />
            Back to Exams
          </Link>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        {isLoading ? (
          <section className="card p-10 text-center text-sm text-default-500">
            Loading exam students...
          </section>
        ) : data ? (
          <>
            <section className="grid gap-4 sm:grid-cols-3">
              <article className="card h-full p-4 sm:col-span-2">
                <h2 className="font-semibold text-default-900">{data.exam.title}</h2>
                <p className="mt-1 text-sm text-default-500">
                  {data.exam.course_name || 'Course'}
                  {data.exam.batch_name ? ` · ${data.exam.batch_name}` : ' · All batches'}
                  {data.exam.exam_category_name ? ` · ${data.exam.exam_category_name}` : ''}
                </p>
                <p className="mt-2 text-xs text-default-500">
                  Eligibility: active student profile and course/batch enrollment in the selected
                  branches.
                </p>
              </article>
              <article className="card flex h-full flex-row items-center justify-around gap-3 p-4 text-center">
                <div>
                  <p className="text-2xl font-semibold text-default-900">{data.enrolled_count}</p>
                  <p className="text-xs text-default-500">Enrolled</p>
                </div>
                <span className="h-10 border-s border-default-200" />
                <div>
                  <p className="text-2xl font-semibold text-default-900">{data.eligible_count}</p>
                  <p className="text-xs text-default-500">Eligible</p>
                </div>
              </article>
            </section>

            {!data.exam.is_active && (
              <p
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
              >
                This exam remains inactive until all workflow steps are complete. Confirm enrollment
                here, then verify and calculate results to activate it automatically.
              </p>
            )}

            {studentId ? (
              <section className="card p-5">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-default-200 pb-4">
                  <div className="flex items-center gap-2">
                    <LuUserRound className="size-5 text-primary" />
                    <div>
                      <h2 className="font-semibold text-default-900">
                        Student Details &amp; Admit Card
                      </h2>
                      {studentProfile && (
                        <p className="text-xs text-default-500">{studentProfile.student.name}</p>
                      )}
                    </div>
                  </div>
                  <Link
                    to={`/students/exams/${encodeURIComponent(examId || '')}/enrollments`}
                    className="btn border border-default-200 bg-white text-default-700"
                  >
                    <LuArrowLeft className="me-2 size-4" />
                    Back to Enrollment
                  </Link>
                </div>

                {isLoadingProfile ? (
                  <p className="py-12 text-center text-sm text-default-500">
                    Loading student profile...
                  </p>
                ) : studentProfile ? (
                  <div className="grid gap-5 lg:grid-cols-2">
                    <section>
                      <div className="flex items-center gap-4">
                        {getFullPhotoUrl(studentProfile.student.photo_url) ? (
                          <img
                            src={getFullPhotoUrl(studentProfile.student.photo_url) || ''}
                            alt={studentProfile.student.name}
                            className="size-20 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex size-20 items-center justify-center rounded-xl bg-primary/10 text-2xl font-bold text-primary">
                            {studentProfile.student.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <h3 className="text-lg font-semibold text-default-900">
                            {studentProfile.student.name}
                          </h3>
                          <p className="text-sm text-default-500">
                            {studentProfile.student.student_id ||
                              studentProfile.student.admission_no ||
                              '—'}
                          </p>
                          <Link
                            to={`/students/${encodeURIComponent(studentProfile.student.id)}`}
                            className="mt-1 inline-block text-xs font-medium text-primary hover:underline"
                          >
                            Open full student profile
                          </Link>
                        </div>
                      </div>
                      <dl className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {[
                          ['Admission No.', studentProfile.student.admission_no],
                          ['Roll Number', studentProfile.student.roll_number],
                          ['Gender', studentProfile.student.gender],
                          ['Date of Birth', formatDate(studentProfile.student.date_of_birth)],
                          ['Email', studentProfile.student.email],
                          ['Phone', studentProfile.student.phone],
                          ['Guardian', studentProfile.student.guardian_name],
                          ['Guardian Phone', studentProfile.student.guardian_phone],
                          ['Address', studentProfile.student.address],
                          [
                            'City / State',
                            [studentProfile.student.city, studentProfile.student.state]
                              .filter(Boolean)
                              .join(', '),
                          ],
                          ['Course', studentProfile.student.course_name || data.exam.course_name],
                          ['Batch', studentProfile.student.batch_name || data.exam.batch_name],
                          ['Status', studentProfile.student.status],
                          ['Active Enrollments', studentProfile.student.active_enrollment_count],
                        ].map(([label, value]) => (
                          <div key={label} className="rounded-lg bg-default-50 px-3 py-2">
                            <dt className="text-xs font-medium uppercase tracking-wide text-default-500">
                              {label}
                            </dt>
                            <dd className="mt-1 break-words text-xs font-medium text-default-800">
                              {value || '—'}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>

                    <section>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-default-900">Exam Admit Card</h3>
                        {template && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDownloadStudentQr()}
                              disabled={!currentAdmitCardQr || isLoadingAdmitCardQr}
                              className="btn inline-flex items-center border border-primary bg-white text-primary disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <LuDownload className="me-1.5 size-4" />
                              Download QR
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void downloadExamAdmitCard(
                                  studentProfile,
                                  data,
                                  template,
                                  instituteProfile,
                                  currentAdmitCardQrUrl
                                ).catch(reason =>
                                  showError(
                                    'Download Failed',
                                    reason instanceof Error
                                      ? reason.message
                                      : 'Unable to generate the admit card PDF.'
                                  )
                                )
                              }
                              disabled={
                                !data.students.find(student => student.id === studentId)?.is_enrolled ||
                                !currentAdmitCardQr
                              }
                              className="btn inline-flex items-center bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <LuDownload className="me-1.5 size-4" />
                              Download PDF
                            </button>
                          </div>
                        )}
                      </div>
                      {templateError ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                          <p>{templateError}</p>
                          <Link
                            to={allocationUrl}
                            className="mt-2 inline-flex items-center gap-1 font-medium underline"
                          >
                            <LuIdCard className="size-4" />
                            Allocate a template
                          </Link>
                        </div>
                      ) : template ? (
                        data.students.find(student => student.id === studentId)?.is_enrolled ? (
                          currentAdmitCardQr ? (
                            <ExamAdmitCardPreview
                              profile={studentProfile}
                              data={data}
                              template={template}
                              instituteProfile={instituteProfile}
                              qrPayload={currentAdmitCardQrUrl}
                            />
                          ) : (
                            <p className="py-10 text-center text-sm text-default-500">
                              {isLoadingAdmitCardQr
                                ? 'Loading the unique admit-card QR code...'
                                : admitCardQrError || 'The unique QR code could not be loaded.'}
                            </p>
                          )
                        ) : (
                          <div className="rounded-xl border border-default-200 bg-default-50 p-6 text-center text-sm text-default-600">
                            This student is not allowed to receive an exam admit card.
                          </div>
                        )
                      ) : (
                        <p className="py-10 text-center text-sm text-default-500">
                          Loading the assigned admit card template...
                        </p>
                      )}
                    </section>
                  </div>
                ) : (
                  <p role="alert" className="py-12 text-center text-sm text-danger">
                    Student details could not be loaded.
                  </p>
                )}
              </section>
            ) : (
              <section className="card min-w-0 p-4">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-default-900">Course Students</h2>
                    <p className="mt-1 text-xs text-default-500">
                      Students not actively enrolled in this exam’s course/batch cannot be added.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConfirmEnrollment()}
                      disabled={
                        isSaving ||
                        enrollmentComplete ||
                        data.students.every(student => !student.is_eligible || student.is_rejected)
                      }
                      className="btn bg-primary text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {enrollmentComplete ? 'Enrollment confirmed' : 'Confirm enrollment'}
                    </button>
                    <label className="relative w-full sm:w-80 shrink-0">
                      <LuSearch className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-default-400" />
                      <input
                        className="form-input w-full ps-9"
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Search name, ID, or roll"
                      />
                    </label>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-default-200">
                  <table className="w-full text-start text-sm">
                    <thead className="border-b border-default-200 bg-default-50 text-xs font-semibold uppercase tracking-wide text-default-600">
                      <tr>
                        <th className="px-3 py-2.5">Student</th>
                        <th className="px-3 py-2.5">Admission / Roll No.</th>
                        <th className="px-3 py-2.5">Branch</th>
                        <th className="px-3 py-2.5">Course / Batch</th>
                        <th className="px-3 py-2.5">Eligibility</th>
                        <th className="px-3 py-2.5">Exam Enrollment</th>
                        <th className="px-3 py-2.5">Reports</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-default-100 text-sm text-default-800">
                      {filteredStudents.map(student => (
                        <tr key={student.id}>
                          <td className="px-3 py-2.5">
                            <Link
                              to={`/students/exams/${encodeURIComponent(examId || '')}/enrollments/${encodeURIComponent(student.id)}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {student.name}
                            </Link>
                            <span className="block text-[13px] text-default-500">
                              {student.student_id || student.admission_no || 'Student'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            {student.admission_no || '—'} / {student.roll_number || '—'}
                          </td>
                          <td className="px-3 py-2.5">{student.branch_name || '—'}</td>
                          <td className="px-3 py-2.5">
                            {data.exam.course_name || student.course_name || '—'}
                            <span className="block text-[13px] text-default-500">
                              {data.exam.batch_name || 'All batches'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`rounded-full px-2 py-1 text-xs font-semibold ${
                                student.is_eligible
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {student.is_eligible ? 'Eligible' : 'Not eligible'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            {student.is_enrolled ? (
                              <div className="flex items-center gap-2">
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                                  <LuCheck className="size-3.5" />
                                  Enrolled
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleEnrollmentStatus(student, 'rejected')}
                                  disabled={isSaving}
                                  className="btn border border-danger/30 bg-danger/10 px-2 py-1 text-xs font-medium text-danger hover:bg-danger/15 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Reject / Not allow
                                </button>
                              </div>
                            ) : student.is_rejected ? (
                              <div className="flex items-center gap-2">
                                <span className="rounded-full bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-700">
                                  Not allowed
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleEnrollmentStatus(student, 'enrolled')}
                                  disabled={isSaving}
                                  className="btn border border-emerald-300 px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Allow
                                </button>
                              </div>
                            ) : student.has_results ? (
                              <span className="text-[13px] text-default-500">Result recorded</span>
                            ) : (
                              <span className="text-[13px] text-default-500">Not enrolled</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {student.has_published_results &&
                            student.is_eligible &&
                            !student.is_rejected ? (
                              <div className="flex flex-wrap gap-1.5">
                                <Link
                                  to={`/students/exams/${encodeURIComponent(examId || '')}/students/${encodeURIComponent(student.id)}/report`}
                                  aria-label={`Generate exam report for ${student.name}`}
                                  className="btn inline-flex items-center gap-1.5 border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10"
                                >
                                  <LuFileText className="size-3.5" />
                                  Report
                                </Link>
                                <Link
                                  to={`/students/exams/${encodeURIComponent(examId || '')}/students/${encodeURIComponent(student.id)}/performance`}
                                  aria-label={`View performance analysis for ${student.name}`}
                                  className="btn inline-flex items-center gap-1.5 border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                                >
                                  <LuTrendingUp className="size-3.5" />
                                  Performance Analysis
                                </Link>
                              </div>
                            ) : (
                              <span className="text-xs text-default-400">
                                {!student.is_eligible || student.is_rejected
                                  ? 'Unavailable'
                                  : student.has_results
                                    ? 'Awaiting published results'
                                    : 'Reports available after results are published'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {filteredStudents.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-3 py-10 text-center text-sm text-default-500"
                          >
                            {data.students.length
                              ? 'No students match your search.'
                              : 'No active students are enrolled in this course/batch.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        ) : null}
      </main>
    </>
  );
};

export default StudentExamEnrollment;
