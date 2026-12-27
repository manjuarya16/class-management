import type { ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { LuChevronLeft, LuChevronRight } from 'react-icons/lu';

export type WizardSectionDef = {
  id: string;
  title: string;
  icon: IconType;
};

type FormStepTabsProps<T extends WizardSectionDef> = {
  sections: T[];
  activeSection: string;
  onSelect: (section: T) => void;
};

const getGridColsClass = (count: number): string => {
  if (count <= 2) return 'grid-cols-1 sm:grid-cols-2';
  if (count === 3) return 'grid-cols-1 sm:grid-cols-3';
  if (count === 4) return 'grid-cols-2 lg:grid-cols-4';
  if (count === 5) return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';
  if (count === 6) return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6';
  return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';
};

export const FormStepTabs = <T extends WizardSectionDef>({
  sections,
  activeSection,
  onSelect,
}: FormStepTabsProps<T>) => {
  const activeIndex = Math.max(
    0,
    sections.findIndex((s) => s.id === activeSection),
  );

  return (
    <div className="rounded-xl border border-default-200 bg-white p-2 shadow-sm">
      <nav
        className={`grid gap-1.5 ${getGridColsClass(sections.length)}`}
        aria-label="Form sections"
      >
        {sections.map((section, idx) => {
          const Icon = section.icon;
          const isActive = activeSection === section.id;
          const isCompleted = idx < activeIndex;
          const cleanTitle = section.title.replace(/^\d+\.\s*/, '');
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => onSelect(section)}
              aria-current={isActive ? 'step' : undefined}
              className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-start text-sm transition ${
                isActive
                  ? 'bg-primary text-white font-semibold shadow-xs'
                  : isCompleted
                    ? 'bg-primary/10 text-primary font-medium hover:bg-primary/15'
                    : 'text-default-600 hover:bg-default-50 hover:text-default-900'
              }`}
            >
              <span
                className={`flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : isCompleted
                      ? 'bg-primary text-white'
                      : 'bg-default-200 text-default-700'
                }`}
              >
                {idx + 1}
              </span>
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{cleanTitle}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

type FormStepFooterProps<T extends WizardSectionDef> = {
  sections: T[];
  stepIndex: number;
  onSelect: (section: T) => void;
  finalActions?: ReactNode;
};

export const FormStepFooter = <T extends WizardSectionDef>({
  sections,
  stepIndex,
  onSelect,
  finalActions,
}: FormStepFooterProps<T>) => {
  const prevSection = stepIndex > 0 ? sections[stepIndex - 1] : null;
  const nextSection = stepIndex < sections.length - 1 ? sections[stepIndex + 1] : null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-default-200 pt-4">
      <div>
        {prevSection ? (
          <button
            type="button"
            onClick={() => onSelect(prevSection)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-default-200 bg-white px-4 py-2 text-sm font-medium text-default-700 shadow-xs transition hover:bg-default-50"
          >
            <LuChevronLeft className="size-4" />
            Previous: {prevSection.title.replace(/^\d+\.\s*/, '')}
          </button>
        ) : (
          <span className="text-xs text-default-500">
            Step {stepIndex + 1} of {sections.length}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {nextSection ? (
          <button
            type="button"
            onClick={() => onSelect(nextSection)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-primary/90"
          >
            Next: {nextSection.title.replace(/^\d+\.\s*/, '')}
            <LuChevronRight className="size-4" />
          </button>
        ) : (
          finalActions
        )}
      </div>
    </div>
  );
};

export const FormStepSection = ({
  id,
  title,
  icon: Icon,
  children,
}: WizardSectionDef & { children: ReactNode }) => (
  <section id={id} className="rounded-xl border border-default-200 bg-white shadow-sm overflow-hidden">
    <div className="flex items-center gap-2.5 border-b border-default-200 bg-default-50 px-5 py-3.5">
      <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4" />
      </span>
      <h2 className="text-base font-semibold text-default-900">{title.replace(/^\d+\.\s*/, '')}</h2>
    </div>
    <div className="space-y-5 p-5">{children}</div>
  </section>
);
