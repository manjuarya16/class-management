"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.doesScopeIncludeMainBranch = exports.ensureBranchSchema = void 0;
const db_1 = __importDefault(require("@src/db/db"));
let schemaReadyPromise = null;
const ensureBranchSchema = async () => {
    if (!schemaReadyPromise) {
        schemaReadyPromise = (async () => {
            await db_1.default.query(`
        ALTER TABLE public.courses
          ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;
        ALTER TABLE public.courses
          ADD COLUMN IF NOT EXISTS branch_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
        ALTER TABLE public.batches
          ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;
        ALTER TABLE public.students
          ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;
        ALTER TABLE public.student_enrollments
          ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;
        ALTER TABLE public.student_exams
          ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;
        ALTER TABLE public.student_attendance
          ADD COLUMN IF NOT EXISTS branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL;
        ALTER TABLE public.branch_transfers
          ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS application_id UUID REFERENCES public.applications(id) ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS from_batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
          ADD COLUMN IF NOT EXISTS to_batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL;

        CREATE TABLE IF NOT EXISTS public.branch_transactions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
          type VARCHAR(20) NOT NULL CHECK (type IN ('income', 'expense')),
          category VARCHAR(100) NOT NULL,
          title VARCHAR(200) NOT NULL,
          amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
          payment_method VARCHAR(40) NOT NULL DEFAULT 'cash',
          reference_no VARCHAR(120),
          transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
          notes TEXT,
          created_by UUID,
          created_by_name VARCHAR(150),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_branch_transactions_inst_branch
          ON public.branch_transactions (institute_id, branch_id, transaction_date DESC);
      `);
        })().catch((err) => {
            schemaReadyPromise = null;
            throw err;
        });
    }
    return schemaReadyPromise;
};
exports.ensureBranchSchema = ensureBranchSchema;
const doesScopeIncludeMainBranch = async (dbClient, instituteId, branchIds) => {
    if (!branchIds.length)
        return false;
    const res = await dbClient.query(`SELECT EXISTS (
       SELECT 1 FROM public.branches
       WHERE institute_id = $1::uuid AND id = ANY($2::uuid[]) AND is_main = TRUE
     ) AS has_main`, [instituteId, branchIds]);
    return Boolean(res.rows[0]?.has_main);
};
exports.doesScopeIncludeMainBranch = doesScopeIncludeMainBranch;
//# sourceMappingURL=ensureBranchSchema.js.map