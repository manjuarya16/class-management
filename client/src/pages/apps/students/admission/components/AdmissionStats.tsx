import {
  LuCircleCheck,
  LuClock3,
  LuFileText,
  LuLayers,
} from 'react-icons/lu';
import type { AdmissionStatsProps } from '@/interfaces/admissionInterface';

const AdmissionStats = ({ applicants, isLoading, hasError }: AdmissionStatsProps) => {
  const approvedCount = applicants.filter(applicant => applicant.status === 'Approved').length;
  const assignedCount = applicants.filter(applicant => Boolean(applicant.courseId && applicant.batchId)).length;
  const unassignedCount = applicants.length - assignedCount;

  const stats = [
    {
      label: 'All Admissions',
      value: applicants.length,
      icon: LuFileText,
      iconClass: 'bg-pink-50 text-pink-500',
    },
    {
      label: 'Approved',
      value: approvedCount,
      icon: LuCircleCheck,
      iconClass: 'bg-green-50 text-green-500',
    },
    {
      label: 'Course & Batch Assigned',
      value: assignedCount,
      icon: LuLayers,
      iconClass: 'bg-blue-50 text-blue-500',
    },
    {
      label: 'Not Assigned Course & Batch',
      value: unassignedCount,
      icon: LuClock3,
      iconClass: 'bg-amber-50 text-amber-500',
    },
  ];

  const displayCount = (value: number) => (isLoading || hasError ? '—' : value.toLocaleString());

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Admission statistics">
      {stats.map(({ label, value, icon: Icon, iconClass }) => (
        <div key={label} className="card flex min-h-20 flex-row items-center gap-3.5 px-4 py-3">
          <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${iconClass}`}>
            <Icon className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-default-500">{label}</p>
            <p className="mt-0.5 text-xl font-semibold leading-tight text-default-900">
              {displayCount(value)}
            </p>
          </div>
        </div>
      ))}
    </section>
  );
};

export default AdmissionStats;
