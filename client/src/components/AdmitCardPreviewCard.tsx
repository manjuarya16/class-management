import AdmitCardQRCode from '@/components/AdmitCardQRCode';
import {
  DEFAULT_ADMIT_CARD_TEXT,
  resolveAdmitCardThemeColors,
  type AdmitCardTemplateRecord,
} from '@/services/admitCardAllocationService';

type PreviewExam = {
  title: string;
  exam_category_name?: string | null;
  academic_year?: string | null;
  course_name?: string | null;
  batch_name?: string | null;
  subjects?: Array<{
    id?: string;
    subject_name?: string | null;
    subject_code?: string | null;
    exam_date?: string | null;
    start_time?: string | null;
    end_time?: string | null;
    room?: string | null;
    invigilator?: string | null;
  }>;
};

type PreviewStudent = {
  name: string;
  roll_number?: string | null;
  admission_no?: string | null;
  student_id?: string | null;
  course_name?: string | null;
  photo_url?: string | null;
};

type AdmitCardPreviewCardProps = {
  template: Pick<AdmitCardTemplateRecord, 'template_key' | 'text_config' | 'custom_theme_colors'>;
  exam?: PreviewExam;
  student?: PreviewStudent;
  qrValue?: string;
  instituteName?: string | null;
};

const defaultExam: PreviewExam = {
  title: 'Annual Examination',
  exam_category_name: 'Examination',
  academic_year: '2026 / 2027',
  course_name: 'Grade 10',
  batch_name: 'Sample Batch',
  subjects: [
    { id: 'math', subject_name: 'Mathematics', subject_code: 'MAT-101' },
    { id: 'science', subject_name: 'Science', subject_code: 'SCI-102' },
  ],
};

const defaultStudent: PreviewStudent = {
  name: 'Sample Student',
  roll_number: '001',
  admission_no: 'ADM-001',
};

const getDemoAdmitCardSerial = (academicYear: string, studentIdentifier: string) =>
  `AC-${academicYear.replace(/\s/g, '') || 'EXAM'}-${studentIdentifier || 'STUDENT'}`;

const formatExamDate = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
};

const formatExamTime = (value?: string | null) => value ? value.slice(0, 5) : '—';

const AdmitCardPreviewCard = ({
  template,
  exam = defaultExam,
  student = defaultStudent,
  qrValue,
  instituteName = 'Bright Horizon Institute',
}: AdmitCardPreviewCardProps) => {
  const text = { ...DEFAULT_ADMIT_CARD_TEXT, ...template.text_config };
  const colors = resolveAdmitCardThemeColors(template.template_key, template.custom_theme_colors);
  const demoSerial = getDemoAdmitCardSerial(
    exam.academic_year || '',
    student.roll_number || student.student_id || student.admission_no || ''
  );
  const qrPayload = qrValue || demoSerial;
  const subjects = exam.subjects ?? defaultExam.subjects ?? [];

  return (
    <article
      className="overflow-hidden rounded-xl border-2 bg-white shadow-sm"
      style={{ borderColor: colors.accent }}
    >
      <header
        className="px-5 py-4 text-center text-white"
        style={{ backgroundColor: colors.accent }}
      >
        <p className="text-xs font-semibold uppercase tracking-wide">
          {instituteName || 'Institute'}
        </p>
      </header>
      <div className="p-5">
        <div className="rounded-lg p-3 text-center" style={{ backgroundColor: colors.surface }}>
          <h4 className="font-bold text-default-900">{exam.title}</h4>
          <p className="mt-1 text-xs text-default-600">
            {exam.exam_category_name || 'Examination'}
            {exam.academic_year ? ` · ${exam.academic_year}` : ''}
          </p>
          <p className="mt-1 text-xs text-default-600">
            {exam.course_name || 'Course'}
            {exam.batch_name ? ` · ${exam.batch_name}` : ''}
          </p>
        </div>
        <section className="mt-4 rounded-lg border border-default-200 p-4">
          <h5 className="text-xs font-bold uppercase tracking-wide text-default-700">
            {text.studentSectionHeading}
          </h5>
          <div className="mt-3 flex gap-4">
            {student.photo_url ? (
              <img
                src={student.photo_url}
                alt={student.name}
                className="size-20 rounded-md object-cover"
              />
            ) : (
              <div
                className="flex size-20 shrink-0 items-center justify-center rounded-md text-xl font-bold text-white"
                style={{ backgroundColor: colors.accent }}
              >
                {student.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <dl className="grid min-w-0 flex-1 grid-cols-1 gap-2 text-xs">
              {[
                [text.candidateNameLabel, student.name],
                [text.rollNumberLabel, student.roll_number || '—'],
                [text.admissionNumberLabel, student.admission_no || student.student_id || '—'],
                [text.courseLabel, exam.course_name || student.course_name || '—'],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex min-w-0 items-start justify-between gap-3 border-b border-default-100 py-1"
                >
                  <dt className="text-default-500">{label}</dt>
                  <dd className="text-right font-semibold text-default-900">{value}</dd>
                </div>
              ))}
            </dl>
            {text.showQrCode && <AdmitCardQRCode value={qrPayload} size={64} />}
          </div>
        </section>
        <section className="mt-4">
          <h5 className="mb-2 text-xs font-bold uppercase tracking-wide text-default-700">
            {text.scheduleSectionHeading}
          </h5>
          <div className="overflow-hidden rounded-lg border border-default-200">
            <table className="w-full table-fixed text-left text-[9px]">
              <thead>
                <tr
                  className="font-semibold text-default-600"
                  style={{ backgroundColor: colors.surface }}
                >
                  <th className="w-[30%] px-2 py-2">{text.subjectColumnLabel}</th>
                  <th className="w-[17%] px-1.5 py-2">{text.dateColumnLabel}</th>
                  <th className="w-[17%] px-1.5 py-2">{text.timeColumnLabel}</th>
                  <th className="w-[18%] px-1.5 py-2">{text.venueColumnLabel}</th>
                  <th className="w-[18%] px-1.5 py-2">{text.invigilatorColumnLabel}</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((subject, index) => (
                  <tr
                    key={subject.id || subject.subject_code || `${subject.subject_name}-${index}`}
                    className="border-t border-default-100 align-top"
                  >
                    <td className="break-words px-2 py-2">
                      <span className="font-medium text-default-900">
                        {index + 1}. {subject.subject_name || 'Subject'}
                      </span>
                      <span className="mt-0.5 block text-default-500">
                        {subject.subject_code || '—'}
                      </span>
                    </td>
                    <td className="break-words px-1.5 py-2 text-default-600">
                      {formatExamDate(subject.exam_date)}
                    </td>
                    <td className="break-words px-1.5 py-2 text-default-600">
                      {formatExamTime(subject.start_time)}
                      {subject.end_time ? ` – ${formatExamTime(subject.end_time)}` : ''}
                    </td>
                    <td className="break-words px-1.5 py-2 text-default-600">
                      {subject.room || '—'}
                    </td>
                    <td className="break-words px-1.5 py-2 text-default-600">
                      {subject.invigilator || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        {text.instructions.trim() && (
          <div className="mt-4 rounded-lg p-3" style={{ backgroundColor: colors.surface }}>
            <p className="text-xs font-semibold text-default-800">{text.instructionsHeading}</p>
            <p className="mt-1 whitespace-pre-line text-xs text-default-600">{text.instructions}</p>
          </div>
        )}
        <footer className="mt-8 grid grid-cols-2 gap-6 text-center text-[10px] text-default-600">
          <span className="border-t border-default-300 pt-2">{text.studentSignatureLabel}</span>
          <span className="border-t border-default-300 pt-2">{text.authoritySignatureLabel}</span>
        </footer>
      </div>
    </article>
  );
};

export default AdmitCardPreviewCard;
