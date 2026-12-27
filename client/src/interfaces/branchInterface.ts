export interface Branch {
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
  status: 'active' | 'inactive' | 'under_renovation' | 'closed' | string;
  capacity: number;
  operating_hours: string;
  batch_count?: number;
  student_count?: number;
  occupancy_rate?: number;
  available_capacity?: number;
  created_at?: string;
  updated_at?: string;
}

export interface BranchTransfer {
  id: string;
  student_id?: string | null;
  student_name: string;
  roll_number?: string | null;
  student_email?: string | null;
  from_branch_id: string;
  from_branch_name?: string;
  from_branch_code?: string;
  to_branch_id: string;
  to_branch_name?: string;
  to_branch_code?: string;
  from_batch_id?: string | null;
  to_batch_id?: string | null;
  from_batch_name?: string | null;
  to_batch_name?: string | null;
  transfer_reason: string;
  status: string;
  transferred_by: string;
  transfer_date: string;
  created_at: string;
}

export interface MultiBranchSummary {
  total_branches: number;
  active_locations: number;
  total_capacity: number;
  total_students: number;
  overall_occupancy: number;
  total_fee_collected?: number;
  total_other_income?: number;
  total_expense?: number;
  main_branch?: {
    id: string;
    name: string;
    city?: string;
  } | null;
  branches_comparison: Array<{
    id: string;
    name: string;
    code: string;
    city: string;
    is_main: boolean;
    status: string;
    capacity: number;
    student_count: number;
    batch_count: number;
    fee_collected?: number;
    other_income?: number;
    total_expense?: number;
    net_cashflow?: number;
    occupancy_rate: number;
  }>;
}

export interface BranchTransaction {
  id: string;
  institute_id: string;
  branch_id: string | null;
  branch_name?: string;
  branch_code?: string;
  type: 'income' | 'expense';
  category: string;
  title: string;
  amount: number | string;
  payment_method: string;
  reference_no?: string | null;
  transaction_date: string;
  notes?: string | null;
  created_by_name?: string | null;
  source?: 'manual' | 'fee_payment';
  student_id?: string | null;
  created_at: string;
}

export interface BranchTransactionSummary {
  fee_collected?: number;
  other_income?: number;
  total_income: number;
  total_expense: number;
  net_balance: number;
}

export interface BranchFinanceBreakdown {
  branch_id: string | null;
  branch_name: string;
  fee_collected: number;
  other_income: number;
  total_expense: number;
  net_balance: number;
}

export interface OperationalBranchReport {
  branch_id: string;
  branch_name: string;
  branch_code: string;
  city?: string | null;
  is_main: boolean;
  status: string;
  capacity: number;
  students_total: number;
  active_students: number;
  admissions_count: number;
  enquiries_count: number;
  batches_count: number;
  staff_count: number;
  fee_collected: number;
  other_income: number;
  total_expense: number;
  net_cashflow: number;
  attendance_present: number;
  attendance_total: number;
  attendance_rate: number;
  occupancy_rate: number;
}

export interface TransferStudentPayload {
  student_id?: string | null;
  student_name: string;
  roll_number?: string;
  student_email?: string;
  from_branch_id: string;
  to_branch_id: string;
  to_batch_id?: string | null;
  from_batch_name?: string;
  to_batch_name?: string;
  transfer_reason: string;
}

export interface BranchTransactionPayload {
  branch_id: string;
  type: 'income' | 'expense';
  category: string;
  title: string;
  amount: number;
  payment_method: string;
  reference_no?: string | null;
  transaction_date?: string;
  notes?: string | null;
}

export interface BranchState {
  branches: Branch[];
  multiBranchSummary: MultiBranchSummary | null;
  transfers: BranchTransfer[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchBranches: (params?: { for_dropdown?: boolean; for_transfer?: boolean }) => Promise<Branch[]>;
  fetchMultiBranchSummary: () => Promise<MultiBranchSummary>;
  fetchOperationalReports: (params?: {
    branch_id?: string;
    from_date?: string;
    to_date?: string;
  }) => Promise<{ branches: OperationalBranchReport[]; totals: Record<string, number> }>;
  createBranch: (data: Partial<Branch>) => Promise<Branch>;
  updateBranch: (id: string, data: Partial<Branch>) => Promise<Branch>;
  deleteBranch: (id: string) => Promise<{ success: boolean; message: string }>;
  fetchBranchTransfers: (params?: { branch_id?: string }) => Promise<BranchTransfer[]>;
  transferStudent: (data: TransferStudentPayload) => Promise<BranchTransfer>;
  fetchBranchTransactions: (params?: {
    branch_id?: string;
    type?: 'income' | 'expense' | '';
    from_date?: string;
    to_date?: string;
    search?: string;
  }) => Promise<{ rows: BranchTransaction[]; summary: BranchTransactionSummary; by_branch?: BranchFinanceBreakdown[] }>;
  createBranchTransaction: (data: BranchTransactionPayload) => Promise<BranchTransaction>;
  updateBranchTransaction: (id: string, data: BranchTransactionPayload) => Promise<BranchTransaction>;
  deleteBranchTransaction: (id: string) => Promise<{ success: boolean; message: string }>;
}
