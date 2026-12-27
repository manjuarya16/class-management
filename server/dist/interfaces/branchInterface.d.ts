export interface BranchRecord {
    id: string;
    institute_id: string;
    name: string;
    code: string;
    contact_person?: string | null;
    phone?: string | null;
    email?: string | null;
    address_line?: string | null;
    city?: string | null;
    state?: string | null;
    pincode?: string | null;
    is_main: boolean;
    status: string;
    capacity: number;
    operating_hours: string;
    batch_count?: number;
    student_count?: number;
    occupancy_rate?: number;
    available_capacity?: number;
    created_at?: string;
    updated_at?: string;
}
export interface BranchDeleteResult {
    ok: boolean;
    status: number;
    message: string;
}
export interface BranchTransferResult {
    ok: boolean;
    status: number;
    message: string;
    data?: Record<string, unknown> | null;
}
export interface BranchTransactionResult {
    ok: boolean;
    status: number;
    message: string;
    data?: Record<string, unknown> | null;
}
//# sourceMappingURL=branchInterface.d.ts.map