import {
  DEFAULT_RESULT_REPORT_TEXT,
  resolveResultReportThemeColors,
  type ResultReportTemplateSettings,
} from '@/services/examResultReportTemplateService';

type Props = {
  template: ResultReportTemplateSettings;
  instituteName?: string | null;
  compact?: boolean;
};

const ResultReportTemplatePreview = ({
  template,
  instituteName = 'Bright Horizon Institute',
  compact = false,
}: Props) => {
  const text = { ...DEFAULT_RESULT_REPORT_TEXT, ...template.text_config };
  const colors = resolveResultReportThemeColors(
    template.template_key,
    template.custom_theme_colors
  );
  const modern = template.template_key === 'modern';
  const formal = template.template_key === 'formal';
  const compactLayout = compact || template.template_key === 'compact';

  return (
    <article
      className={`overflow-hidden rounded-xl bg-white shadow-sm ${
        formal ? 'border-4 border-double' : 'border-2'
      } ${compactLayout ? 'text-xs' : ''}`}
      style={{ borderColor: colors.accent }}
    >
      <header
        className="px-5 py-4"
        style={{
          backgroundColor: modern ? colors.accent : colors.surface,
          color: modern ? '#ffffff' : '#111827',
        }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
          {instituteName || 'Institute'}
        </p>
        <h3 className="mt-1 text-base font-bold">{text.reportTitle}</h3>
        <p className="mt-1 text-xs opacity-80">Annual Examination · 2026 / 2027</p>
      </header>
      <div className={compactLayout ? 'space-y-3 p-3' : 'space-y-4 p-5'}>
        <section className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-default-900">Sample Student</p>
            <p className="mt-1 text-xs text-default-500">Roll No: 001 · Student ID: STU-001</p>
          </div>
          <span
            className="rounded-full px-3 py-1 text-xs font-semibold"
            style={{ backgroundColor: colors.surface, color: colors.accent }}
          >
            {text.resultLabel}: Pass
          </span>
        </section>

        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-default-700">
            {text.summaryHeading}
          </h4>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <PreviewMetric label={text.totalMarksLabel} value="248 / 300" color={colors} />
            <PreviewMetric label={text.percentageLabel} value="82.67%" color={colors} />
            <PreviewMetric label={text.gradeLabel} value="A" color={colors} />
            {text.showRank && <PreviewMetric label={text.rankLabel} value="#3" color={colors} />}
            {text.showAttendance && (
              <PreviewMetric label={text.attendanceLabel} value="3 / 3" color={colors} />
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-default-200">
          <h4
            className="px-3 py-2 text-xs font-semibold text-default-800"
            style={{ backgroundColor: colors.surface }}
          >
            {text.subjectTableHeading}
          </h4>
          <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-2 text-[10px] text-default-500">
            <span>Subject</span>
            <span>Marks</span>
            <span>Grade</span>
          </div>
          {[
            ['Mathematics', '86 / 100', 'A'],
            ['Science', '81 / 100', 'A'],
          ].map(([subject, marks, grade]) => (
            <div
              key={subject}
              className="grid grid-cols-[1fr_auto_auto] gap-3 border-t border-default-100 px-3 py-2 text-xs"
            >
              <span className="font-medium text-default-800">{subject}</span>
              <span>{marks}</span>
              <span className="font-semibold" style={{ color: colors.accent }}>
                {grade}
              </span>
            </div>
          ))}
        </section>
      </div>
    </article>
  );
};

const PreviewMetric = ({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: { accent: string; surface: string };
}) => (
  <div
    className="rounded-lg border border-default-200 p-2.5"
    style={{ backgroundColor: color.surface }}
  >
    <p className="text-[10px] text-default-500">{label}</p>
    <p className="mt-1 font-semibold text-default-900">{value}</p>
  </div>
);

export default ResultReportTemplatePreview;
