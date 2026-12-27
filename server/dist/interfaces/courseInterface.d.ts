export interface CourseMutationResult {
    ok: boolean;
    status: number;
    message?: string;
    data?: unknown;
}
export interface FeeComponentInput {
    id?: string | null | undefined;
    branch_id?: string | null | undefined;
    name?: string | undefined;
    component_type?: string | undefined;
    amount?: number | undefined;
    due_date?: string | null | undefined;
    is_payable_on_apply?: boolean | undefined;
    is_refundable?: boolean | undefined;
    tax_percent?: number | undefined;
}
//# sourceMappingURL=courseInterface.d.ts.map