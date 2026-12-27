export interface PayrollPeriod {
    month: string;
    start: string;
    end: string;
}
export interface MonthlyPayrollRow {
    staff_id: string;
    employee_id: string;
    full_name: string;
    designation: string | null;
    staff_type: 'teaching' | 'non_teaching';
    salary_type: string;
    basic_salary: string | number;
    allowances: string | number;
    deductions: string | number;
    full_days: string | number;
    half_days: string | number;
    paid_leave_days: string | number;
    approved_lectures: string | number;
    approved_minutes: string | number;
    pending_sessions: string | number;
}
export interface PayrollMutationResult {
    ok: boolean;
    status: number;
    message?: string;
    data?: unknown;
}
//# sourceMappingURL=payrollInterface.d.ts.map