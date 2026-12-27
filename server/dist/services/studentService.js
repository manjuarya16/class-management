"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const db_1 = __importDefault(require("@src/db/db"));
const userScope_1 = require("@src/utils/userScope");
const ensureStaffTeacherSchema_1 = require("@src/db/ensureStaffTeacherSchema");
const attendanceAccess_1 = require("@src/utils/attendanceAccess");
const ensureBranchSchema_1 = require("@src/db/ensureBranchSchema");
const studentCredentials_1 = require("@src/services/studentCredentials");
const examTypeService_1 = require("@src/services/examTypeService");
const examFormatService_1 = require("@src/services/examFormatService");
const examConfigurationService_1 = require("@src/services/examConfigurationService");
const studentAttendanceCardQr_1 = require("@src/utils/studentAttendanceCardQr");
const instituteConfigHelper_1 = require("@src/services/instituteConfigHelper");
const gradeService_1 = require("@src/services/gradeService");
const admitCardAllocationService_1 = require("@src/services/admitCardAllocationService");
const feeLedgerHelper_1 = require("@src/services/feeLedgerHelper");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const admitCardAvailabilityPredicate = `
  availability.enabled IS TRUE
  AND availability.allow_download IS TRUE
  AND (
    availability.download_deadline IS NULL
    OR availability.download_deadline >= CURRENT_DATE
  )
  AND (
    (
      availability.availability_mode = 'manual'
      AND availability.manual_published IS TRUE
    )
    OR (
      availability.availability_mode = 'scheduled'
      AND availability.available_from IS NOT NULL
      AND availability.available_from + availability.available_time <= LOCALTIMESTAMP
    )
  )
`;
let examDraftTableReady = null;
let examEnrollmentTablesReady = null;
let examAdmitCardQrTableReady = null;
let examAttendanceTableReady = null;
const examEnrollmentSchema = zod_1.z.object({
    student_ids: zod_1.z.array(uuidSchema).min(1, 'Select at least one eligible student').max(500),
});
const calculateExamResultsSchema = zod_1.z.object({
    verified_subject_ids: zod_1.z.array(uuidSchema).min(1).max(500),
});
const saveExamSubjectVerificationSchema = zod_1.z.object({
    subject_exam_id: uuidSchema,
    verified: zod_1.z.boolean(),
});
const publishExamResultsSchema = zod_1.z.object({});
const examEnrollmentStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['enrolled', 'rejected']),
    reason: zod_1.z.string().trim().max(500).optional(),
});
const examAttendanceScanSchema = zod_1.z.object({
    token: zod_1.z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid admit-card QR code'),
});
const examAttendanceManualSchema = zod_1.z.object({
    status: zod_1.z.enum(['present', 'absent']),
});
const examAdmitCardRollNumberSchema = zod_1.z.object({
    roll_number: zod_1.z.string().trim().min(1, 'Enter your roll number.').max(100),
});
const admitCardVerifyRateBuckets = new Map();
const checkAdmitCardVerifyRateLimit = (ip) => {
    const now = Date.now();
    const key = ip || 'unknown';
    const bucket = admitCardVerifyRateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
        admitCardVerifyRateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
        return true;
    }
    if (bucket.count >= 20)
        return false;
    bucket.count += 1;
    return true;
};
const getExamStudentEligibilitySql = (studentAlias, branchParameter = 6, courseExpression = '$3::uuid', batchExpression = '$4::uuid', branchIdsExpression = `$${branchParameter}::uuid[]`) => `
  (
    EXISTS (
      SELECT 1
      FROM public.student_enrollments AS active_enrollment
      LEFT JOIN public.batches AS active_batch
        ON active_batch.id = active_enrollment.batch_id
       AND active_batch.institute_id = active_enrollment.institute_id
      LEFT JOIN public.applications AS active_application
        ON active_application.id = ${studentAlias}.application_id
       AND active_application.institute_id = ${studentAlias}.institute_id
       AND LOWER(active_application.status) IN ('approved', 'admitted')
      WHERE active_enrollment.student_id = ${studentAlias}.id
        AND active_enrollment.institute_id = ${studentAlias}.institute_id
        AND active_enrollment.course_id = ${courseExpression}
        AND active_enrollment.status = 'active'
        AND (${batchExpression} IS NULL OR active_enrollment.batch_id = ${batchExpression})
        AND (
          ${branchIdsExpression} IS NULL
          OR cardinality(${branchIdsExpression}) = 0
          OR COALESCE(
            active_enrollment.branch_id,
            active_batch.branch_id,
            ${studentAlias}.branch_id,
            active_application.branch_id
          ) = ANY(${branchIdsExpression})
        )
    )
    OR EXISTS (
      SELECT 1
      FROM LATERAL (
        SELECT application.id, application.institute_id, application.course_id,
               application.branch_id, application.batch_id
        FROM public.applications AS application
        WHERE application.institute_id = ${studentAlias}.institute_id
          AND (
            application.id = ${studentAlias}.application_id
            OR (
              ${studentAlias}.application_id IS NULL
              AND application.applicant_id = ${studentAlias}.applicant_id
            )
          )
          AND LOWER(application.status) IN ('approved', 'admitted')
        ORDER BY (application.id = ${studentAlias}.application_id) DESC NULLS LAST,
                 application.created_at DESC
        LIMIT 1
      ) AS active_application
      LEFT JOIN LATERAL (
        SELECT batch_student.batch_id
        FROM public.batch_students AS batch_student
        WHERE batch_student.application_id = active_application.id
          AND batch_student.institute_id = active_application.institute_id
          AND LOWER(batch_student.status) = 'active'
        ORDER BY batch_student.updated_at DESC NULLS LAST, batch_student.created_at DESC
        LIMIT 1
      ) AS current_batch ON true
      LEFT JOIN public.batches AS active_batch
        ON active_batch.id = COALESCE(
          current_batch.batch_id,
          ${studentAlias}.batch_id,
          active_application.batch_id
        )
       AND active_batch.institute_id = ${studentAlias}.institute_id
      WHERE COALESCE(
              active_application.course_id,
              active_batch.course_id,
              ${studentAlias}.course_id
            ) = ${courseExpression}
        AND (
          ${batchExpression} IS NULL
          OR COALESCE(
            current_batch.batch_id,
            ${studentAlias}.batch_id,
            active_application.batch_id
          ) = ${batchExpression}
        )
        AND (
          ${branchIdsExpression} IS NULL
          OR cardinality(${branchIdsExpression}) = 0
          OR COALESCE(
            active_batch.branch_id,
            active_application.branch_id,
            ${studentAlias}.branch_id
          ) = ANY(${branchIdsExpression})
        )
    )
  )
`;
const getExamEnrollmentProgress = async (dbClient, instituteId, examIds, courseId, batchId, branchIds = null) => {
    const result = await dbClient.query(`SELECT COUNT(DISTINCT student.id)::int AS eligible_count,
            COUNT(DISTINCT student.id) FILTER (
              WHERE enrollment.status IN ('enrolled', 'rejected')
            )::int AS addressed_count,
            COUNT(DISTINCT student.id) FILTER (
              WHERE COALESCE(enrollment.status, 'enrolled') = 'enrolled'
            )::int AS enrolled_count
     FROM public.students AS student
     LEFT JOIN public.student_exam_enrollments AS enrollment
       ON enrollment.student_id = student.id
      AND enrollment.institute_id = $1::uuid
      AND enrollment.exam_id = ANY($2::uuid[])
     WHERE student.institute_id = $1::uuid
       AND LOWER(COALESCE(student.status, 'active')) = 'active'
       AND ${getExamStudentEligibilitySql('student', 5)}`, [instituteId, examIds, courseId, batchId, branchIds]);
    const progress = result.rows[0];
    return {
        eligible_count: Number(progress?.eligible_count || 0),
        addressed_count: Number(progress?.addressed_count || 0),
        enrolled_count: Number(progress?.enrolled_count || 0),
    };
};
const ensureExamEnrollmentTables = async () => {
    if (!examEnrollmentTablesReady) {
        examEnrollmentTablesReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_enrollment_settings (
          exam_id UUID PRIMARY KEY REFERENCES public.student_exams(id) ON DELETE CASCADE,
          institute_id UUID NOT NULL,
          enrollment_required BOOLEAN NOT NULL DEFAULT true,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS public.student_exam_enrollments (
          exam_id UUID NOT NULL REFERENCES public.student_exams(id) ON DELETE CASCADE,
          institute_id UUID NOT NULL,
          student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
          enrolled_by UUID,
          enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (exam_id, student_id)
        );
        ALTER TABLE public.student_exam_enrollments
          ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'enrolled',
          ADD COLUMN IF NOT EXISTS reason TEXT,
          ADD COLUMN IF NOT EXISTS rejected_by UUID,
          ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ;
        CREATE INDEX IF NOT EXISTS student_exam_enrollments_student_idx
          ON public.student_exam_enrollments (institute_id, student_id);
        CREATE TABLE IF NOT EXISTS public.student_exam_calculated_results (
          institute_id UUID NOT NULL,
          exam_id UUID NOT NULL REFERENCES public.student_exams(id) ON DELETE CASCADE,
          student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
          total_marks NUMERIC(10, 2) NOT NULL,
          max_marks NUMERIC(10, 2) NOT NULL,
          percentage NUMERIC(6, 2) NOT NULL,
          grade VARCHAR(10) NOT NULL,
          result_status VARCHAR(10) NOT NULL CHECK (result_status IN ('pass', 'fail')),
          rank INTEGER NOT NULL,
          subject_count INTEGER NOT NULL,
          attended_subject_count INTEGER NOT NULL,
          absent_subject_count INTEGER NOT NULL,
          calculated_by UUID,
          calculated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          published_by UUID,
          published_at TIMESTAMPTZ,
          PRIMARY KEY (exam_id, student_id)
        );
        ALTER TABLE public.student_exam_calculated_results
          ADD COLUMN IF NOT EXISTS published_by UUID,
          ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS ranking_generated_at TIMESTAMPTZ;
        ALTER TABLE public.student_exams
          ADD COLUMN IF NOT EXISTS result_verified BOOLEAN NOT NULL DEFAULT false;
      `)
            .then(() => undefined)
            .catch((error) => {
            examEnrollmentTablesReady = null;
            throw error;
        });
    }
    await examEnrollmentTablesReady;
};
const ensureExamAdmitCardQrTable = async () => {
    if (!examAdmitCardQrTableReady) {
        examAdmitCardQrTableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_admit_card_qr_tokens (
          institute_id UUID NOT NULL,
          exam_id UUID NOT NULL REFERENCES public.student_exams(id) ON DELETE CASCADE,
          exam_group_key TEXT NOT NULL,
          student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
          token VARCHAR(64) NOT NULL UNIQUE,
          qr_payload TEXT NOT NULL,
          qr_format VARCHAR(20) NOT NULL DEFAULT 'QR_CODE',
          qr_version SMALLINT NOT NULL DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (institute_id, exam_group_key, student_id)
        )
      `)
            .then(() => db_1.default.query(`
          ALTER TABLE public.student_exam_admit_card_qr_tokens
            ADD COLUMN IF NOT EXISTS downloaded_at TIMESTAMPTZ
        `))
            .then(() => undefined)
            .catch((error) => {
            examAdmitCardQrTableReady = null;
            throw error;
        });
    }
    await examAdmitCardQrTableReady;
};
const ensureExamAttendanceTable = async () => {
    if (!examAttendanceTableReady) {
        examAttendanceTableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_attendance (
          institute_id UUID NOT NULL,
          exam_id UUID NOT NULL REFERENCES public.student_exams(id) ON DELETE CASCADE,
          student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
          status VARCHAR(10) NOT NULL DEFAULT 'present'
            CHECK (status IN ('present', 'absent')),
          attendance_method VARCHAR(10) NOT NULL DEFAULT 'qr'
            CHECK (attendance_method IN ('qr', 'manual')),
          marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          marked_by UUID,
          PRIMARY KEY (institute_id, exam_id, student_id)
        )
      `)
            .then(() => undefined)
            .catch((error) => {
            examAttendanceTableReady = null;
            throw error;
        });
    }
    await examAttendanceTableReady;
};
const ensureExamCategoryColumn = async () => {
    await Promise.all([(0, examTypeService_1.ensureExamTypeTable)(), (0, examFormatService_1.ensureExamFormatTable)()]);
    await db_1.default.query(`
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS exam_type_id UUID REFERENCES public.institute_exam_types(id) ON DELETE RESTRICT;
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS exam_format_id UUID REFERENCES public.institute_exam_formats(id) ON DELETE RESTRICT;
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS branch_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS start_time TIME NOT NULL DEFAULT '09:00';
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS end_time TIME;
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 120;
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS room VARCHAR(100) NOT NULL DEFAULT '';
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS invigilator VARCHAR(150) NOT NULL DEFAULT '';
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS exam_status VARCHAR(10) NOT NULL DEFAULT 'inactive';
    ALTER TABLE public.student_exams
      ALTER COLUMN exam_status SET DEFAULT 'inactive';
    ALTER TABLE public.student_exams
      ADD COLUMN IF NOT EXISTS calculate_percentage BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS enable_student_ranking BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS grading_system VARCHAR(40) NOT NULL DEFAULT 'Standard Grading',
      ADD COLUMN IF NOT EXISTS allow_supplementary_exam BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS result_publishing BOOLEAN NOT NULL DEFAULT true;
    CREATE INDEX IF NOT EXISTS student_exams_exam_type_idx
      ON public.student_exams (exam_type_id);
  `);
};
const areActiveExamBranches = async (dbClient, instituteId, branchIds) => {
    if (branchIds.length === 0)
        return true;
    const result = await dbClient.query(`SELECT id
     FROM public.branches
     WHERE institute_id = $1::uuid
       AND id = ANY($2::uuid[])
       AND LOWER(COALESCE(status, 'active')) = 'active'`, [instituteId, branchIds]);
    return result.rows.length === branchIds.length;
};
const resolveExamBranchIds = (req, requestedBranchIds, legacyBranchId) => {
    const requested = requestedBranchIds?.length
        ? requestedBranchIds
        : legacyBranchId
            ? [legacyBranchId]
            : [];
    const scope = (0, userScope_1.getUserScope)(req);
    if (!scope.isBranchRestricted)
        return { branchIds: requested, error: null };
    if (scope.branchIds.length === 0) {
        return { branchIds: [], error: 'Permission denied: no branch assigned.' };
    }
    const branchIds = requested.length ? requested : scope.branchIds;
    if (branchIds.some(branchId => !scope.branchIds.includes(branchId))) {
        return { branchIds: [], error: 'Permission denied: cannot create an exam for another branch.' };
    }
    return { branchIds, error: null };
};
const ensureExamDraftTable = async () => {
    await ensureExamCategoryColumn();
    if (!examDraftTableReady) {
        examDraftTableReady = db_1.default
            .query(`
        CREATE TABLE IF NOT EXISTS public.student_exam_drafts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL,
          title VARCHAR(180) NOT NULL,
          exam_type_id UUID NOT NULL REFERENCES public.institute_exam_types(id) ON DELETE RESTRICT,
          exam_format_id UUID REFERENCES public.institute_exam_formats(id) ON DELETE RESTRICT,
          course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
          branch_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
          exam_status VARCHAR(10) NOT NULL DEFAULT 'inactive',
          calculate_percentage BOOLEAN NOT NULL DEFAULT true,
          enable_student_ranking BOOLEAN NOT NULL DEFAULT true,
          grading_system VARCHAR(40) NOT NULL DEFAULT 'Standard Grading',
          allow_supplementary_exam BOOLEAN NOT NULL DEFAULT true,
          result_publishing BOOLEAN NOT NULL DEFAULT true,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS student_exam_drafts_list
          ON public.student_exam_drafts (institute_id, created_at DESC);
        ALTER TABLE public.student_exam_drafts
          ADD COLUMN IF NOT EXISTS exam_format_id UUID
          REFERENCES public.institute_exam_formats(id) ON DELETE RESTRICT;
        ALTER TABLE public.student_exam_drafts
          ADD COLUMN IF NOT EXISTS branch_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
        ALTER TABLE public.student_exam_drafts
          ADD COLUMN IF NOT EXISTS exam_status VARCHAR(10) NOT NULL DEFAULT 'inactive',
          ADD COLUMN IF NOT EXISTS calculate_percentage BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS enable_student_ranking BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS grading_system VARCHAR(40) NOT NULL DEFAULT 'Standard Grading',
          ADD COLUMN IF NOT EXISTS allow_supplementary_exam BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS result_publishing BOOLEAN NOT NULL DEFAULT true;
        ALTER TABLE public.student_exam_drafts
          ALTER COLUMN exam_status SET DEFAULT 'inactive';
      `)
            .then(() => undefined)
            .catch((error) => {
            examDraftTableReady = null;
            throw error;
        });
    }
    await examDraftTableReady;
};
const isPastAttendanceEditBlocked = (attendanceDate, allowPastEditDays) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(attendanceDate.trim());
    if (!match)
        return false;
    const targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const diffDays = Math.floor((todayUtc - targetUtc) / 86400000);
    return diffDays > Math.max(0, allowPastEditDays);
};
const studentStatusSchema = zod_1.z.object({
    status: zod_1.z.enum(['active', 'inactive', 'completed', 'discontinued']),
    reason: zod_1.z.string().trim().max(500).optional().default(''),
});
const studentProfileUpdateSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(150).optional(),
    phone: zod_1.z.string().trim().max(30).optional(),
    email: zod_1.z.string().trim().email().max(150).nullable().optional(),
    date_of_birth: zod_1.z.string().trim().max(20).nullable().optional(),
    gender: zod_1.z.string().trim().max(30).nullable().optional(),
    guardian_name: zod_1.z.string().trim().max(150).nullable().optional(),
    guardian_phone: zod_1.z.string().trim().max(30).nullable().optional(),
    guardian_email: zod_1.z.string().trim().email().max(150).nullable().optional(),
    address: zod_1.z.string().trim().max(500).nullable().optional(),
    city: zod_1.z.string().trim().max(100).nullable().optional(),
    state: zod_1.z.string().trim().max(100).nullable().optional(),
    pincode: zod_1.z.string().trim().max(20).nullable().optional(),
    roll_number: zod_1.z.string().trim().max(50).nullable().optional(),
    academic_year: zod_1.z.string().trim().max(30).nullable().optional(),
    blood_group: zod_1.z.string().trim().max(20).nullable().optional(),
});
const addEnrollmentSchema = zod_1.z.object({
    course_id: zod_1.z.string().uuid('Valid course is required'),
    branch_id: zod_1.z.string().uuid().nullable().optional(),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    roll_number: zod_1.z.string().trim().max(50).nullable().optional(),
    subject_ids: zod_1.z.array(zod_1.z.string().uuid()).optional().default([]),
    notes: zod_1.z.string().trim().max(500).optional().default(''),
});
const updateEnrollmentSchema = zod_1.z.object({
    subject_ids: zod_1.z.array(zod_1.z.string().uuid()).optional(),
    status: zod_1.z.enum(['active', 'completed', 'transferred', 'discontinued', 'inactive']).optional(),
    notes: zod_1.z.string().trim().max(500).optional(),
});
const transferBatchSchema = zod_1.z.object({
    target_batch_id: zod_1.z.string().uuid('Valid target batch is required'),
    enrollment_id: zod_1.z.string().uuid().nullable().optional(),
    transfer_reason: zod_1.z.string().trim().min(1, 'Reason is required').max(500),
});
const attendanceEntrySchema = zod_1.z.object({
    attendance_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required'),
    status: zod_1.z.enum(['present', 'absent', 'late', 'excused']),
    course_id: zod_1.z.string().uuid().nullable().optional(),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    remarks: zod_1.z.string().trim().max(500).optional().default(''),
});
const bulkAttendanceSchema = zod_1.z.object({
    attendance_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date (YYYY-MM-DD) is required'),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    course_id: zod_1.z.string().uuid().nullable().optional(),
    entries: zod_1.z
        .array(zod_1.z.object({
        student_id: zod_1.z.string().uuid(),
        status: zod_1.z.enum(['present', 'absent', 'late', 'excused']),
        remarks: zod_1.z.string().trim().max(300).optional().default(''),
    }))
        .min(1, 'At least one student attendance entry is required'),
});
const examDateSchema = zod_1.z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid exam date is required')
    .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Valid exam date is required');
const examBranchIdsSchema = zod_1.z
    .array(uuidSchema)
    .max(100, 'Select no more than 100 branches')
    .default([])
    .refine(branchIds => new Set(branchIds).size === branchIds.length, 'Branches must be unique');
const timeSchema = zod_1.z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Valid exam time is required')
    .refine((value) => {
    const [hours = 0, minutes = 0] = value.split(':').map(Number);
    return hours < 24 && minutes < 60;
}, 'Valid exam time is required');
const getEndTimeFromDuration = (startTime, durationMinutes) => {
    const [hours = 0, minutes = 0] = startTime.split(':').map(Number);
    const endMinutes = (hours * 60 + minutes + durationMinutes) % (24 * 60);
    return `${String(Math.floor(endMinutes / 60)).padStart(2, '0')}:${String(endMinutes % 60).padStart(2, '0')}`;
};
const matchesExamDuration = (startTime, endTime, durationMinutes) => {
    const [startHours = 0, startMinutes = 0] = startTime.split(':').map(Number);
    const [endHours = 0, endMinutes = 0] = endTime.split(':').map(Number);
    return endHours * 60 + endMinutes - (startHours * 60 + startMinutes) === durationMinutes;
};
const createExamSchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(1, 'Exam title is required').max(180),
    branch_id: zod_1.z.string().uuid().nullable().optional(),
    exam_type_id: zod_1.z.string().uuid(),
    course_id: zod_1.z.string().uuid().nullable().optional(),
    batch_id: zod_1.z.string().uuid().nullable().optional(),
    subject_id: zod_1.z.string().uuid().nullable().optional(),
    subject_name: zod_1.z.string().trim().max(150).nullable().optional(),
    exam_date: examDateSchema,
    start_time: timeSchema,
    end_time: timeSchema.optional(),
    duration_minutes: zod_1.z.coerce.number().int().min(15).max(720),
    room: zod_1.z.string().trim().min(1, 'Room is required').max(100),
    invigilator: zod_1.z.string().trim().min(1, 'Invigilator is required').max(150),
    max_marks: zod_1.z.coerce.number().positive().max(10000),
    passing_marks: zod_1.z.coerce.number().nonnegative().max(10000),
});
const examDraftSchema = zod_1.z.object({
    title: zod_1.z.string().trim().min(1, 'Exam title is required').max(180),
    branch_ids: examBranchIdsSchema,
    exam_type_id: zod_1.z.string().uuid(),
    exam_format_id: zod_1.z.string().uuid(),
    course_id: zod_1.z.string().uuid(),
    exam_status: zod_1.z.enum(['active', 'inactive']).default('inactive'),
    settings: zod_1.z
        .object({
        calculate_percentage: zod_1.z.boolean(),
        enable_student_ranking: zod_1.z.boolean(),
        grading_system: zod_1.z.enum(['Standard Grading', 'Percentage Grading', 'Grade Point System']),
        allow_supplementary_exam: zod_1.z.boolean(),
        result_publishing: zod_1.z.boolean(),
    })
        .default({
        calculate_percentage: true,
        enable_student_ranking: true,
        grading_system: 'Standard Grading',
        allow_supplementary_exam: true,
        result_publishing: true,
    }),
});
const subjectExamScheduleSchema = zod_1.z
    .object({
    subject_id: zod_1.z.string().uuid(),
    exam_date: examDateSchema,
    start_time: timeSchema,
    end_time: timeSchema,
    duration_minutes: zod_1.z.coerce.number().int().min(15).max(720),
    room: zod_1.z.string().trim().min(1, 'Room is required').max(100),
    invigilator: zod_1.z.string().trim().min(1, 'Invigilator is required').max(150),
})
    .superRefine((schedule, context) => {
    const [startHours = 0, startMinutes = 0] = schedule.start_time.split(':').map(Number);
    const [endHours = 0, endMinutes = 0] = schedule.end_time.split(':').map(Number);
    const duration = endHours * 60 + endMinutes - (startHours * 60 + startMinutes);
    if (duration <= 0) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: 'End time must be after start time',
            path: ['end_time'],
        });
    }
    else if (duration !== schedule.duration_minutes) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: 'Duration must match the start and end times',
            path: ['duration_minutes'],
        });
    }
});
const createExamSchedulesSchema = createExamSchema
    .omit({
    subject_id: true,
    subject_name: true,
    exam_date: true,
    start_time: true,
    end_time: true,
    duration_minutes: true,
    room: true,
    invigilator: true,
})
    .extend({
    draft_id: zod_1.z.string().uuid().optional(),
    branch_ids: examBranchIdsSchema.optional(),
    course_id: zod_1.z.string().uuid(),
    schedules: zod_1.z.array(subjectExamScheduleSchema).min(1, 'Select at least one course subject to schedule').max(100),
})
    .superRefine((input, context) => {
    const subjectIds = input.schedules.map((schedule) => schedule.subject_id);
    if (new Set(subjectIds).size !== subjectIds.length) {
        context.addIssue({
            code: zod_1.z.ZodIssueCode.custom,
            message: 'A subject can only be scheduled once per exam group',
            path: ['schedules'],
        });
    }
});
const scheduleExamStatusSchema = zod_1.z.object({
    status: zod_1.z.literal('scheduled'),
});
const singleExamResultSchema = zod_1.z.object({
    exam_name: zod_1.z.string().trim().min(1, 'Exam name is required').max(180),
    subject_name: zod_1.z.string().trim().max(150).optional().default(''),
    exam_date: zod_1.z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid exam date is required'),
    max_marks: zod_1.z.coerce.number().positive(),
    obtained_marks: zod_1.z.coerce.number().nonnegative().nullable().optional(),
    result_status: zod_1.z.enum(['pass', 'fail', 'absent']).optional(),
    remarks: zod_1.z.string().trim().max(500).optional().default(''),
});
const bulkExamResultsSchema = zod_1.z.object({
    results: zod_1.z
        .array(zod_1.z.object({
        student_id: zod_1.z.string().uuid(),
        obtained_marks: zod_1.z.coerce.number().nonnegative().nullable().optional(),
        result_status: zod_1.z.enum(['pass', 'fail', 'absent']).optional(),
        remarks: zod_1.z.string().trim().max(300).optional().default(''),
    }))
        .min(1),
});
const bulkImportRowSchema = zod_1.z.object({
    student_name: zod_1.z.string().trim().min(1, 'Student name is required').max(150),
    phone: zod_1.z.string().trim().min(6, 'Phone is required').max(30),
    email: zod_1.z.string().trim().max(150).optional().default(''),
    date_of_birth: zod_1.z.string().trim().max(30).optional().default(''),
    gender: zod_1.z.string().trim().max(30).optional().default(''),
    guardian_name: zod_1.z.string().trim().max(150).optional().default(''),
    guardian_phone: zod_1.z.string().trim().max(30).optional().default(''),
    guardian_email: zod_1.z.string().trim().max(150).optional().default(''),
    address: zod_1.z.string().trim().max(500).optional().default(''),
    city: zod_1.z.string().trim().max(100).optional().default(''),
    state: zod_1.z.string().trim().max(100).optional().default(''),
    pincode: zod_1.z.string().trim().max(20).optional().default(''),
    course_name_or_code: zod_1.z.string().trim().max(150).optional().default(''),
    course_id: zod_1.z.string().uuid().optional(),
    branch_name: zod_1.z.string().trim().max(150).optional().default(''),
    branch_id: zod_1.z.string().uuid().optional(),
    batch_name: zod_1.z.string().trim().max(150).optional().default(''),
    batch_id: zod_1.z.string().uuid().optional(),
    roll_number: zod_1.z.string().trim().max(50).optional().default(''),
    academic_year: zod_1.z.string().trim().max(30).optional().default(''),
    paid_amount: zod_1.z.coerce.number().nonnegative().optional().default(0),
    payment_method: zod_1.z.string().trim().max(40).optional().default('cash'),
});
const bulkImportSchema = zod_1.z.object({
    rows: zod_1.z.array(bulkImportRowSchema).min(1, 'Provide at least one student row').max(500),
});
const computeGrade = (obtained, maxMarks, passingMarks, gradeRules) => {
    const pct = maxMarks > 0 ? (obtained / maxMarks) * 100 : 0;
    const passed = passingMarks !== undefined ? obtained >= passingMarks : pct >= 35;
    if (!passed) {
        const failGrade = gradeRules?.find(rule => rule.grade.trim().toUpperCase() === 'F')?.grade;
        return { grade: failGrade || 'F', status: 'fail' };
    }
    if (gradeRules) {
        const percentage = Number(pct.toFixed(2));
        const matchingGrade = gradeRules.find(rule => percentage >= rule.marks_from && percentage <= rule.marks_upto);
        return { grade: matchingGrade?.grade || 'N/A', status: 'pass' };
    }
    if (pct >= 90)
        return { grade: 'A+', status: 'pass' };
    if (pct >= 80)
        return { grade: 'A', status: 'pass' };
    if (pct >= 70)
        return { grade: 'B+', status: 'pass' };
    if (pct >= 60)
        return { grade: 'B', status: 'pass' };
    if (pct >= 50)
        return { grade: 'C', status: 'pass' };
    return { grade: 'D', status: 'pass' };
};
const getSessionAuth = (req) => {
    const user = req.user;
    const instituteId = typeof user?.institute_id === 'string' && uuidSchema.safeParse(user.institute_id).success ? user.institute_id : null;
    const staffId = typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
    return { instituteId, staffId };
};
const getStudentPortalIdentity = (req) => {
    const user = req.user;
    const applicantId = typeof user?.applicant_id === 'string' ? user.applicant_id : user?.id;
    if ((user?.user_type !== 'student' && user?.role_name !== 'student') ||
        typeof applicantId !== 'string' ||
        !uuidSchema.safeParse(applicantId).success ||
        typeof user?.institute_id !== 'string' ||
        !uuidSchema.safeParse(user.institute_id).success)
        return null;
    const applicationId = typeof user.application_id === 'string' && uuidSchema.safeParse(user.application_id).success
        ? user.application_id
        : null;
    return { applicantId, applicationId, instituteId: user.institute_id };
};
const loadExamGroupSubjectMarks = async (dbClient, instituteId, examIds, studentIds) => {
    const result = await dbClient.query(`SELECT student.id AS student_id, exam.id AS exam_id,
            COALESCE(exam.subject_name, subject.name, 'Subject') AS subject_name,
            result.obtained_marks, exam.max_marks, result.grade, result.result_status
     FROM unnest($1::uuid[]) AS expected(student_id)
     JOIN public.students AS student
       ON student.id = expected.student_id AND student.institute_id = $2::uuid
     CROSS JOIN public.student_exams AS exam
     LEFT JOIN public.subjects AS subject ON subject.id = exam.subject_id
     LEFT JOIN public.student_exam_results AS result
       ON result.exam_id = exam.id
      AND result.institute_id = $2::uuid
      AND result.student_id = student.id
     WHERE exam.institute_id = $2::uuid AND exam.id = ANY($3::uuid[])
     ORDER BY exam.exam_date ASC NULLS LAST,
              COALESCE(subject.name, exam.subject_name) ASC, exam.id ASC`, [studentIds, instituteId, examIds]);
    const subjectMarks = new Map();
    for (const row of result.rows) {
        const marks = subjectMarks.get(row.student_id) || [];
        marks.push({
            exam_id: row.exam_id,
            subject_name: row.subject_name,
            obtained_marks: row.obtained_marks === null ? null : Number(row.obtained_marks),
            max_marks: Number(row.max_marks),
            grade: row.grade,
            result_status: row.result_status,
        });
        subjectMarks.set(row.student_id, marks);
    }
    return subjectMarks;
};
const loadExamResultReview = async (dbClient, examId, instituteId) => {
    const examResult = await dbClient.query(`SELECT exam.id, exam.title, exam.course_id, exam.batch_id, exam.exam_type_id,
            exam.branch_id, exam.branch_ids,
            exam.exam_status,
            exam.calculate_percentage, exam.enable_student_ranking, exam.result_publishing,
            course.name AS course_name, batch.name AS batch_name,
            exam_type.name AS exam_category_name, exam_type.academic_year
     FROM public.student_exams AS exam
     LEFT JOIN public.courses AS course ON course.id = exam.course_id
     LEFT JOIN public.batches AS batch ON batch.id = exam.batch_id
     LEFT JOIN public.institute_exam_types AS exam_type
       ON exam_type.id = exam.exam_type_id AND exam_type.institute_id = exam.institute_id
     WHERE exam.id = $1::uuid AND exam.institute_id = $2::uuid`, [examId, instituteId]);
    const exam = examResult.rows[0];
    if (!exam)
        return null;
    const subjectsResult = await dbClient.query(`SELECT exam.id, COALESCE(exam.subject_name, subject.name, 'Subject') AS subject_name,
            subject.code AS subject_code, exam.exam_date::text AS exam_date,
            exam.max_marks, exam.passing_marks, exam.result_verified
     FROM public.student_exams AS exam
     LEFT JOIN public.subjects AS subject ON subject.id = exam.subject_id
     WHERE exam.institute_id = $1::uuid
       AND exam.title = $2
       AND exam.course_id IS NOT DISTINCT FROM $3::uuid
       AND exam.batch_id IS NOT DISTINCT FROM $4::uuid
       AND exam.exam_type_id IS NOT DISTINCT FROM $5::uuid
       AND exam.branch_id IS NOT DISTINCT FROM $6::uuid
       AND exam.branch_ids IS NOT DISTINCT FROM $7::uuid[]
     ORDER BY exam.exam_date ASC NULLS LAST, COALESCE(subject.name, exam.subject_name) ASC, exam.id ASC`, [
        instituteId,
        exam.title,
        exam.course_id,
        exam.batch_id,
        exam.exam_type_id,
        exam.branch_id,
        exam.branch_ids || [],
    ]);
    const subjects = subjectsResult.rows;
    const examIds = subjects.map(subject => subject.id);
    const studentsResult = exam.course_id
        ? await dbClient.query(`SELECT student.id
         FROM public.students AS student
         WHERE student.institute_id = $1::uuid
           AND LOWER(COALESCE(student.status, 'active')) = 'active'
           AND ${getExamStudentEligibilitySql('student', 5)}
           AND NOT EXISTS (
             SELECT 1 FROM public.student_exam_enrollments AS rejected
             WHERE rejected.institute_id = $1::uuid
               AND rejected.exam_id = ANY($2::uuid[])
               AND rejected.student_id = student.id
               AND COALESCE(rejected.status, 'enrolled') = 'rejected'
           )
         ORDER BY COALESCE(student.roll_number, student.student_id, student.name) ASC`, [
            instituteId,
            examIds,
            exam.course_id,
            exam.batch_id,
            exam.branch_ids?.length ? exam.branch_ids : exam.branch_id ? [exam.branch_id] : null,
        ])
        : { rows: [] };
    const studentIds = studentsResult.rows.map(student => student.id);
    const statsResult = await dbClient.query(`SELECT exam.id AS exam_id,
            COUNT(DISTINCT result.student_id) FILTER (
              WHERE result.result_status = 'absent'
                 OR (result.result_status IN ('pass', 'fail') AND result.obtained_marks IS NOT NULL)
            )::int AS result_count,
            COUNT(DISTINCT result.student_id) FILTER (
              WHERE result.result_status IN ('pass', 'fail') AND result.obtained_marks IS NOT NULL
            )::int AS marks_count,
            COUNT(DISTINCT result.student_id) FILTER (
              WHERE result.result_status = 'absent'
            )::int AS absent_count
     FROM public.student_exams AS exam
     LEFT JOIN public.student_exam_results AS result
       ON result.exam_id = exam.id
      AND result.institute_id = $2::uuid
      AND result.student_id = ANY($3::uuid[])
     WHERE exam.id = ANY($1::uuid[]) AND exam.institute_id = $2::uuid
     GROUP BY exam.id`, [examIds, instituteId, studentIds]);
    const statsByExam = new Map(statsResult.rows.map(row => [row.exam_id, row]));
    const reviewSubjects = subjects.map(subject => {
        const stats = statsByExam.get(subject.id);
        const resultCount = Number(stats?.result_count || 0);
        return {
            ...subject,
            max_marks: Number(subject.max_marks),
            passing_marks: Number(subject.passing_marks),
            result_count: resultCount,
            marks_count: Number(stats?.marks_count || 0),
            absent_count: Number(stats?.absent_count || 0),
            pending_count: Math.max(0, studentIds.length - resultCount),
        };
    });
    return {
        exam,
        exam_ids: examIds,
        anchor_exam_id: examIds[0] || null,
        student_ids: studentIds,
        subjects: reviewSubjects,
    };
};
const updateExamGroupRanks = async (dbClient, instituteId, review, markGenerated) => {
    if (!review.anchor_exam_id) {
        throw new Error('No subject schedules are available for ranking.');
    }
    const rankingRows = await dbClient.query(`SELECT calculated.student_id, student.student_id AS student_code,
            student.name, student.roll_number, calculated.total_marks,
            calculated.percentage
     FROM public.student_exam_calculated_results AS calculated
     JOIN public.students AS student ON student.id = calculated.student_id
     WHERE calculated.institute_id = $1::uuid
       AND calculated.exam_id = $2::uuid
       AND calculated.student_id = ANY($3::uuid[])`, [instituteId, review.anchor_exam_id, review.student_ids]);
    const rankingScore = (row) => Number(review.exam.calculate_percentage ? row.percentage : row.total_marks);
    rankingRows.rows.sort((left, right) => rankingScore(right) - rankingScore(left) ||
        String(left.roll_number || left.student_code || left.name).localeCompare(String(right.roll_number || right.student_code || right.name)));
    let currentRank = 0;
    let previousScore = null;
    const rankUpdates = rankingRows.rows.map((row, index) => {
        const score = rankingScore(row);
        if (review.exam.enable_student_ranking && score !== previousScore) {
            currentRank = index + 1;
        }
        const rank = review.exam.enable_student_ranking ? currentRank : 0;
        previousScore = score;
        return { student_id: row.student_id, rank };
    });
    const updated = await dbClient.query(`UPDATE public.student_exam_calculated_results AS calculated
     SET rank = ranked.rank,
         ranking_generated_at = CASE
           WHEN $5::boolean THEN now()
           ELSE calculated.ranking_generated_at
         END
     FROM unnest($3::uuid[], $4::int[]) AS ranked(student_id, rank)
     WHERE calculated.institute_id = $1::uuid
       AND calculated.exam_id = $2::uuid
       AND calculated.student_id = ranked.student_id
     RETURNING calculated.ranking_generated_at`, [
        instituteId,
        review.anchor_exam_id,
        rankUpdates.map(row => row.student_id),
        rankUpdates.map(row => row.rank),
        markGenerated,
    ]);
    return updated.rows[0]?.ranking_generated_at || null;
};
/**
 * Resolves either a `students.id` or an `applications.id` to a `public.students` row.
 * If the caller passed an `applications.id` that has not yet been materialized in `public.students`,
 * creates the student row when `materializeIfApplicationOnly` is true.
 */
const resolveStudentRecord = async (dbClient, instituteId, idOrApplicationId, materializeIfApplicationOnly = false) => {
    const existingRes = await dbClient.query(`SELECT *
     FROM public.students
     WHERE institute_id = $1::uuid
       AND (id = $2::uuid OR application_id = $2::uuid)
     LIMIT 1`, [instituteId, idOrApplicationId]);
    if (existingRes.rows[0]) {
        return existingRes.rows[0];
    }
    if (!materializeIfApplicationOnly) {
        return null;
    }
    const appRes = await dbClient.query(`SELECT * FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [idOrApplicationId, instituteId]);
    const app = appRes.rows[0];
    if (!app)
        return null;
    const answers = (app.answers || {});
    const studentName = (app.student_name || '').trim() || 'Student';
    const nameParts = studentName.split(/\s+/);
    const firstName = nameParts[0] || studentName;
    const lastName = nameParts.slice(1).join(' ') || '';
    const studentCode = `STU-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const phone = answers.student_phone || app.guardian_phone || '0000000000';
    const email = answers.student_email || app.guardian_email || null;
    const inserted = await dbClient.query(`INSERT INTO public.students (
       institute_id, student_id, application_id, applicant_id,
       first_name, last_name, name, date_of_birth, gender,
       phone, email, guardian_name, guardian_phone, guardian_email,
       address, city, state, pincode,
       course_id, branch_id, batch_id,
       status, admission_date, fee_status,
       academic_year, admission_no, roll_number, blood_group, religion, category, caste, mother_tongue, languages_known, photo_url
     ) VALUES (
       $1::uuid, $2, $3::uuid, $4::uuid,
       $5, $6, $7, $8, $9,
       $10, $11, $12, $13, $14,
       $15, $16, $17, $18,
       $19::uuid, $20::uuid, $21::uuid,
       'active', COALESCE($22::date, CURRENT_DATE), 'paid',
       $23, $24, $25, $26, $27, $28, $29, $30, $31, $32
     ) RETURNING *`, [
        instituteId,
        studentCode,
        app.id,
        app.applicant_id,
        firstName,
        lastName,
        studentName,
        app.date_of_birth || null,
        app.gender || null,
        phone,
        email,
        app.guardian_name || null,
        app.guardian_phone || null,
        app.guardian_email || null,
        answers.address || null,
        answers.city || null,
        answers.state || null,
        answers.pincode || null,
        app.course_id || null,
        app.branch_id || null,
        app.batch_id || null,
        app.admission_date || null,
        app.academic_year || null,
        app.application_no || null,
        app.roll_number || null,
        app.blood_group || null,
        app.religion || null,
        app.category || null,
        app.caste || null,
        app.mother_tongue || null,
        app.languages_known || null,
        app.photo_url || null,
    ]);
    const row = inserted.rows[0];
    if (row && app.course_id) {
        await dbClient.query(`INSERT INTO public.student_enrollments (
         institute_id, student_id, course_id, branch_id, batch_id, roll_number, status, enrolled_at
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, 'active', COALESCE($7::date, CURRENT_DATE))`, [instituteId, row.id, app.course_id, app.branch_id || null, app.batch_id || null, app.roll_number || null, app.admission_date || null]);
    }
    return row;
};
const canAccessStudentRecord = async (dbClient, instituteId, scope, student) => {
    if (!scope.isBranchRestricted && !scope.isBatchRestricted && !scope.isCourseRestricted)
        return true;
    if (scope.isBranchRestricted && scope.branchIds.length === 0)
        return false;
    if (scope.isBatchRestricted && scope.batchIds.length === 0)
        return false;
    if (scope.isCourseRestricted && scope.courseIds.length === 0)
        return false;
    const includeMain = scope.isBranchRestricted
        ? await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(dbClient, instituteId, scope.branchIds)
        : true;
    const primaryBranchOk = !scope.isBranchRestricted
        || (student.branch_id ? scope.branchIds.includes(student.branch_id) : includeMain);
    const primaryCourseOk = !scope.isCourseRestricted
        || (student.course_id ? scope.courseIds.includes(student.course_id) : false);
    const primaryBatchOk = !scope.isBatchRestricted
        || (student.batch_id ? scope.batchIds.includes(student.batch_id) : false);
    if (primaryBranchOk && primaryCourseOk && primaryBatchOk)
        return true;
    const params = [student.id, instituteId];
    let enrWhere = '';
    if (scope.isBranchRestricted) {
        params.push(scope.branchIds);
        const brIdx = params.length;
        const effBr = `COALESCE(se.branch_id, b.branch_id, st.branch_id, app.branch_id)`;
        enrWhere += includeMain
            ? ` AND (${effBr} = ANY($${brIdx}::uuid[]) OR ${effBr} IS NULL)`
            : ` AND ${effBr} = ANY($${brIdx}::uuid[])`;
    }
    if (scope.isCourseRestricted) {
        params.push(scope.courseIds);
        const crIdx = params.length;
        const effCr = `COALESCE(se.course_id, b.course_id, st.course_id, app.course_id)`;
        enrWhere += ` AND ${effCr} = ANY($${crIdx}::uuid[])`;
    }
    if (scope.isBatchRestricted) {
        params.push(scope.batchIds);
        enrWhere += ` AND se.batch_id = ANY($${params.length}::uuid[])`;
    }
    const res = await dbClient.query(`SELECT EXISTS (
       SELECT 1
       FROM public.student_enrollments se
       JOIN public.students st ON st.id = se.student_id
       LEFT JOIN public.applications app ON app.id = st.application_id
       LEFT JOIN public.batches b ON b.id = se.batch_id
       WHERE se.student_id = $1::uuid AND se.institute_id = $2::uuid
         AND LOWER(COALESCE(se.status, 'active')) = 'active'
         ${enrWhere}
     ) AS ok`, params);
    return Boolean(res.rows[0]?.ok);
};
const getTeacherExamRestriction = async (dbClient, instituteId, req) => {
    const user = req.user;
    const userId = typeof user?.id === 'string' && uuidSchema.safeParse(user.id).success ? user.id : null;
    if (!userId || user?.is_admin || user?.is_institute_admin) {
        return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
    }
    const roleNames = [
        user?.role,
        user?.role_name,
        ...(Array.isArray(user?.roles) ? user.roles.map(r => r.name || r.role_name) : []),
    ]
        .filter((v) => typeof v === 'string')
        .map(v => v.trim().toLowerCase());
    const isTeacherRole = user?.staff_type === 'teaching' ||
        roleNames.some(r => r === 'teacher' || r === 'faculty' || r === 'instructor');
    let isTeachingStaff = isTeacherRole;
    if (!isTeachingStaff) {
        const staffRes = await dbClient.query(`SELECT role_name FROM public.institute_users WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [userId, instituteId]);
        const dbRole = String(staffRes.rows[0]?.role_name || '').trim().toLowerCase();
        isTeachingStaff = dbRole === 'teacher' || dbRole === 'faculty' || dbRole === 'instructor';
    }
    if (!isTeachingStaff) {
        return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
    }
    const alloc = await (0, ensureStaffTeacherSchema_1.getTeacherEffectiveAllocations)(dbClient, instituteId, userId, { isFullAdmin: false });
    if (alloc.isUnscopedAdmin) {
        return { isTeacher: false, batchIds: [], subjectIds: [], courseIds: [] };
    }
    return {
        isTeacher: true,
        batchIds: alloc.batchIds,
        subjectIds: alloc.subjectIds,
        courseIds: alloc.courseIds,
    };
};
const hasOutOfScopeBatchesForCourse = async (dbClient, instituteId, courseId, scope) => {
    if (!scope.isBatchRestricted && !scope.isBranchRestricted)
        return false;
    const params = [instituteId, courseId];
    const conditions = [];
    if (scope.isBatchRestricted) {
        params.push(scope.batchIds);
        conditions.push(`NOT (id = ANY($${params.length}::uuid[]))`);
    }
    if (scope.isBranchRestricted) {
        const includeMain = await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(dbClient, instituteId, scope.branchIds);
        params.push(scope.branchIds);
        conditions.push(includeMain
            ? `(branch_id IS NOT NULL AND NOT (branch_id = ANY($${params.length}::uuid[])))`
            : `(branch_id IS NULL OR NOT (branch_id = ANY($${params.length}::uuid[])))`);
    }
    if (conditions.length === 0)
        return false;
    const res = await dbClient.query(`SELECT EXISTS (
       SELECT 1 FROM public.batches
       WHERE institute_id = $1::uuid AND course_id = $2::uuid AND (${conditions.join(' OR ')})
     ) AS has_other`, params);
    return Boolean(res.rows[0]?.has_other);
};
const assertExamScopeAccess = async (dbClient, instituteId, req, exam, options) => {
    const scope = (0, userScope_1.getUserScope)(req);
    let branchId = exam.branch_id ?? exam.batch_branch_id ?? null;
    let courseId = exam.course_id ?? null;
    let batchId = exam.batch_id ?? null;
    let subjectId = exam.subject_id ?? null;
    if (exam.id && (branchId === null || subjectId === undefined)) {
        const rowRes = await dbClient.query(`SELECT e.branch_id, b.branch_id AS batch_branch_id, e.course_id, e.batch_id, e.subject_id
       FROM public.student_exams e
       LEFT JOIN public.batches b ON b.id = e.batch_id
       WHERE e.id = $1::uuid AND e.institute_id = $2::uuid`, [exam.id, instituteId]);
        const row = rowRes.rows[0];
        if (row) {
            branchId = row.branch_id ?? row.batch_branch_id;
            courseId = courseId ?? row.course_id;
            batchId = batchId ?? row.batch_id;
            subjectId = subjectId ?? row.subject_id;
        }
    }
    const allowed = await (0, userScope_1.canAccessScopedRecord)(dbClient, instituteId, scope, branchId, batchId, {
        recordCourseId: courseId,
    });
    if (!allowed) {
        return { ok: false, status: 403, message: 'Permission denied for this exam.' };
    }
    if (options?.requireUnsharedBatch && !batchId && courseId && (0, userScope_1.isUserScopeRestricted)(req)) {
        const shared = await hasOutOfScopeBatchesForCourse(dbClient, instituteId, courseId, scope);
        if (shared) {
            return {
                ok: false,
                status: 403,
                message: 'Permission denied: cannot modify a course-wide exam shared outside your scope.',
            };
        }
    }
    const teacher = await getTeacherExamRestriction(dbClient, instituteId, req);
    if (teacher.isTeacher) {
        if (!batchId || !teacher.batchIds.includes(batchId)) {
            return { ok: false, status: 403, message: 'Permission denied: exam is outside your allocated batches.' };
        }
        if (options?.checkTeacherSubject && (!subjectId || !teacher.subjectIds.includes(subjectId))) {
            return { ok: false, status: 403, message: 'Permission denied: exam is outside your allocated subjects.' };
        }
    }
    return { ok: true };
};
const studentService = {
    listAll: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const rawStatusFilter = typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'active';
        const statusFilter = ['active', 'inactive', 'completed', 'discontinued', 'all'].includes(rawStatusFilter) ? rawStatusFilter : 'active';
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const requestedBranchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            const params = [instituteId];
            let studentScopeSql = '';
            let appScopeSql = '';
            let activeEnrollmentFilterSql = '';
            if (scope.isBranchRestricted && scope.branchIds.length === 0) {
                res.status(200).json({
                    success: true,
                    data: [],
                    stats: { total_students: 0, full_paid_count: 0, installment_count: 0, total_collected: 0 },
                });
                return;
            }
            if (scope.isBatchRestricted && scope.batchIds.length === 0) {
                res.status(200).json({
                    success: true,
                    data: [],
                    stats: { total_students: 0, full_paid_count: 0, installment_count: 0, total_collected: 0 },
                });
                return;
            }
            if (scope.isCourseRestricted && scope.courseIds.length === 0) {
                res.status(200).json({
                    success: true,
                    data: [],
                    stats: { total_students: 0, full_paid_count: 0, installment_count: 0, total_collected: 0 },
                });
                return;
            }
            if (scope.isBranchRestricted || scope.isBatchRestricted || scope.isCourseRestricted) {
                const includeMain = scope.isBranchRestricted
                    ? await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(db_1.default, instituteId, scope.branchIds)
                    : true;
                let brParamIdx = null;
                let btParamIdx = null;
                let crParamIdx = null;
                if (scope.isBranchRestricted) {
                    params.push(scope.branchIds);
                    brParamIdx = params.length;
                }
                if (scope.isBatchRestricted) {
                    params.push(scope.batchIds);
                    btParamIdx = params.length;
                }
                if (scope.isCourseRestricted) {
                    params.push(scope.courseIds);
                    crParamIdx = params.length;
                }
                const primaryParts = [];
                const enrParts = [];
                const activeEnrParts = [];
                if (brParamIdx !== null) {
                    const stBr = `COALESCE(s.branch_id, app.branch_id)`;
                    primaryParts.push(includeMain
                        ? `(${stBr} = ANY($${brParamIdx}::uuid[]) OR ${stBr} IS NULL)`
                        : `${stBr} = ANY($${brParamIdx}::uuid[])`);
                    const enrBr = `COALESCE(se_sc.branch_id, eb_sc.branch_id, s.branch_id, app.branch_id)`;
                    enrParts.push(includeMain
                        ? `(${enrBr} = ANY($${brParamIdx}::uuid[]) OR ${enrBr} IS NULL)`
                        : `${enrBr} = ANY($${brParamIdx}::uuid[])`);
                    const listEnrBr = `COALESCE(se.branch_id, eb.branch_id, s.branch_id, app.branch_id)`;
                    activeEnrParts.push(includeMain
                        ? `(${listEnrBr} = ANY($${brParamIdx}::uuid[]) OR ${listEnrBr} IS NULL)`
                        : `${listEnrBr} = ANY($${brParamIdx}::uuid[])`);
                    appScopeSql += includeMain
                        ? ` AND (app.branch_id = ANY($${brParamIdx}::uuid[]) OR app.branch_id IS NULL)`
                        : ` AND app.branch_id = ANY($${brParamIdx}::uuid[])`;
                }
                if (crParamIdx !== null) {
                    primaryParts.push(`COALESCE(s.course_id, app.course_id) = ANY($${crParamIdx}::uuid[])`);
                    enrParts.push(`COALESCE(se_sc.course_id, eb_sc.course_id, s.course_id, app.course_id) = ANY($${crParamIdx}::uuid[])`);
                    activeEnrParts.push(`COALESCE(se.course_id, eb.course_id, s.course_id, app.course_id) = ANY($${crParamIdx}::uuid[])`);
                    appScopeSql += ` AND app.course_id = ANY($${crParamIdx}::uuid[])`;
                }
                if (btParamIdx !== null) {
                    primaryParts.push(`COALESCE(s.batch_id, app.batch_id) = ANY($${btParamIdx}::uuid[])`);
                    enrParts.push(`se_sc.batch_id = ANY($${btParamIdx}::uuid[])`);
                    activeEnrParts.push(`se.batch_id = ANY($${btParamIdx}::uuid[])`);
                    appScopeSql += ` AND app.batch_id = ANY($${btParamIdx}::uuid[])`;
                }
                studentScopeSql += ` AND (
          (${primaryParts.join(' AND ')})
          OR EXISTS (
            SELECT 1 FROM public.student_enrollments se_sc
            LEFT JOIN public.batches eb_sc ON eb_sc.id = se_sc.batch_id
            WHERE se_sc.student_id = s.id
              AND se_sc.institute_id = s.institute_id
              AND LOWER(COALESCE(se_sc.status, 'active')) = 'active'
              AND ${enrParts.join(' AND ')}
          )
        )`;
                activeEnrollmentFilterSql = activeEnrParts.map((p) => ` AND ${p}`).join('');
            }
            if (requestedBranchId) {
                if (scope.isBranchRestricted && !scope.branchIds.includes(requestedBranchId)) {
                    res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                    return;
                }
                params.push(requestedBranchId);
                const reqBrIdx = params.length;
                studentScopeSql += ` AND (s.branch_id = $${reqBrIdx}::uuid OR app.branch_id = $${reqBrIdx}::uuid OR EXISTS (
          SELECT 1 FROM public.student_enrollments se_rb
          LEFT JOIN public.batches eb_rb ON eb_rb.id = se_rb.batch_id
          WHERE se_rb.student_id = s.id AND se_rb.institute_id = s.institute_id AND LOWER(COALESCE(se_rb.status, 'active')) = 'active'
            AND COALESCE(se_rb.branch_id, eb_rb.branch_id, s.branch_id, app.branch_id) = $${reqBrIdx}::uuid
        ))`;
                appScopeSql += ` AND app.branch_id = $${reqBrIdx}::uuid`;
            }
            const studentStatusSql = statusFilter === 'all'
                ? ''
                : statusFilter === 'active'
                    ? ` AND LOWER(COALESCE(s.status, 'active')) = 'active'
                AND LOWER(COALESCE(s.fee_status, '')) <> 'refunded'
                AND (app.id IS NULL OR LOWER(COALESCE(app.status, '')) NOT IN ('withdrawn', 'rejected'))`
                    : ` AND LOWER(COALESCE(s.status, 'active')) = '${statusFilter}'`;
            const feePaidConditionSql = statusFilter === 'active'
                ? `
            AND (
              (
                EXISTS (
                  SELECT 1 FROM public.payments p
                  WHERE (
                      p.student_id = s.id
                      OR p.application_id = s.application_id
                      OR p.application_id IN (
                        SELECT se.application_id FROM public.student_enrollments se
                        WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                      )
                    )
                    AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
                )
                AND (
                  COALESCE((
                    SELECT SUM(p.amount)
                    FROM public.payments p
                    WHERE (
                        p.student_id = s.id
                        OR p.application_id = s.application_id
                        OR p.application_id IN (
                          SELECT se.application_id FROM public.student_enrollments se
                          WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                        )
                      )
                      AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
                  ), 0)
                  - COALESCE((
                    SELECT SUM(r.amount)
                    FROM public.admission_refunds r
                    WHERE (
                        r.application_id = s.application_id
                        OR r.application_id IN (
                          SELECT se.application_id FROM public.student_enrollments se
                          WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                        )
                      )
                      AND r.status = 'processed'
                  ), 0)
                ) > 0
              )
              OR (
                NOT EXISTS (
                  SELECT 1 FROM public.payments p
                  WHERE (
                      p.student_id = s.id
                      OR p.application_id = s.application_id
                      OR p.application_id IN (
                        SELECT se.application_id FROM public.student_enrollments se
                        WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                      )
                    )
                    AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
                )
                AND NOT EXISTS (
                  SELECT 1 FROM public.admission_refunds r
                  WHERE (
                      r.application_id = s.application_id
                      OR r.application_id IN (
                        SELECT se.application_id FROM public.student_enrollments se
                        WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                      )
                    )
                    AND r.status = 'processed'
                )
                AND (
                  s.fee_status = 'paid'
                  OR s.fee_status = 'partial'
                  OR (app.answers->>'payment_status') ILIKE '%paid%'
                  OR (app.answers->>'payment_status') ILIKE '%partial%'
                  OR (
                    NULLIF(BTRIM(app.answers->>'paid_amount'), '') ~ '^[0-9]+(\.[0-9]+)?$'
                    AND (app.answers->>'paid_amount')::numeric > 0
                  )
                )
              )
            )`
                : '';
            const includeUnmaterializedApps = statusFilter === 'active' || statusFilter === 'all';
            const query = `
        WITH paid_from_students AS (
          SELECT
            s.id,
            s.student_id,
            s.name,
            s.first_name,
            s.last_name,
            s.email,
            s.phone,
            s.gender,
            s.date_of_birth,
            s.admission_date,
            s.status,
            s.fee_status,
            s.academic_year,
            s.admission_no,
            s.roll_number,
            s.photo_url,
            s.blood_group,
            s.religion,
            s.category,
            s.caste,
            s.mother_tongue,
            s.languages_known,
            s.address,
            s.city,
            s.state,
            s.pincode,
            s.guardian_name,
            s.guardian_phone,
            s.guardian_email,
            s.created_at,
            s.application_id,
            s.course_id,
            s.branch_id,
            s.batch_id,
            c.name AS course_name,
            c.code AS course_code,
            br.name AS branch_name,
            b.name AS batch_name,
            app.application_no AS app_no,
            app.answers->>'fee_plan' AS fee_plan,
            app.answers->>'installment_count' AS installment_count,
            app.answers->>'total_fee_amount' AS total_fee_amount,
            app.answers->>'paid_amount' AS portal_paid_amount,
            app.answers->>'payment_status' AS portal_payment_status,
            app.answers->>'razorpay_payment_id' AS razorpay_payment_id,
            TRUE AS is_student_record,
            COALESCE((
              SELECT COUNT(*)::int FROM public.student_enrollments se
              LEFT JOIN public.batches eb ON eb.id = se.batch_id
              WHERE se.student_id = s.id AND se.institute_id = s.institute_id
                AND LOWER(COALESCE(se.status, 'active')) = 'active'
              ${activeEnrollmentFilterSql}
            ), 1) AS active_enrollment_count,
            COALESCE((
              SELECT json_agg(json_build_object(
                'course_id', se.course_id,
                'course_name', ec.name,
                'course_code', ec.code,
                'branch_name', COALESCE(ebr.name, enrollment_branch.name),
                'batch_name', eb.name,
                'batch_code', eb.code
              ) ORDER BY se.created_at ASC)
              FROM public.student_enrollments se
              JOIN public.courses ec ON ec.id = se.course_id
              LEFT JOIN public.branches ebr ON ebr.id = se.branch_id
              LEFT JOIN public.batches eb ON eb.id = se.batch_id
              LEFT JOIN public.branches enrollment_branch ON enrollment_branch.id = eb.branch_id
              WHERE se.student_id = s.id AND se.institute_id = s.institute_id
                AND LOWER(COALESCE(se.status, 'active')) = 'active'
              ${activeEnrollmentFilterSql}
            ), '[]'::json) AS active_enrollments,
            COALESCE(GREATEST(
              COALESCE((
                SELECT SUM(p.amount)
                FROM public.payments p
                WHERE (
                    p.student_id = s.id
                    OR p.application_id = s.application_id
                    OR p.application_id IN (
                      SELECT se.application_id FROM public.student_enrollments se
                      WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                    )
                  )
                  AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
              ), 0)
              - COALESCE((
                SELECT SUM(r.amount)
                FROM public.admission_refunds r
                WHERE (
                    r.application_id = s.application_id
                    OR r.application_id IN (
                      SELECT se.application_id FROM public.student_enrollments se
                      WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                    )
                  )
                  AND r.status = 'processed'
              ), 0),
              0
            ), 0) AS total_paid_payments,
            (
              SELECT COUNT(*)
              FROM public.payments p
              WHERE (
                  p.student_id = s.id
                  OR p.application_id = s.application_id
                  OR p.application_id IN (
                    SELECT se.application_id FROM public.student_enrollments se
                    WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                  )
                )
                AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
            ) AS payments_count,
            COALESCE((
              SELECT SUM(r.amount)
              FROM public.admission_refunds r
              WHERE (
                  r.application_id = s.application_id
                  OR r.application_id IN (
                    SELECT se.application_id FROM public.student_enrollments se
                    WHERE se.student_id = s.id AND se.institute_id = s.institute_id AND se.application_id IS NOT NULL
                  )
                )
                AND r.status = 'processed'
            ), 0) AS total_refunded
          FROM public.students s
          LEFT JOIN public.courses c ON c.id = s.course_id
          LEFT JOIN public.branches br ON br.id = s.branch_id
          LEFT JOIN public.batches b ON b.id = s.batch_id
          LEFT JOIN public.applications app ON app.id = s.application_id
          WHERE s.institute_id = $1::uuid
            ${studentScopeSql}
            ${studentStatusSql}
            ${feePaidConditionSql}
        )
        ${includeUnmaterializedApps
                ? `,
        paid_from_applications AS (
          SELECT
            app.id,
            CONCAT('STU-', EXTRACT(YEAR FROM app.created_at), '-', SUBSTRING(app.id::text, 1, 4)) AS student_id,
            app.student_name AS name,
            SPLIT_PART(app.student_name, ' ', 1) AS first_name,
            SUBSTRING(app.student_name FROM LENGTH(SPLIT_PART(app.student_name, ' ', 1)) + 2) AS last_name,
            COALESCE(app.answers->>'student_email', app.guardian_email) AS email,
            COALESCE(app.answers->>'student_phone', app.guardian_phone) AS phone,
            app.gender,
            app.date_of_birth,
            COALESCE(app.admission_date, app.created_at) AS admission_date,
            'active' AS status,
            CASE
              WHEN EXISTS (
                SELECT 1 FROM public.payments p
                WHERE p.application_id = app.id
                  AND p.cancelled_at IS NULL
                  AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
              ) OR (app.answers->>'payment_status') ILIKE '%paid%' THEN 'paid'
              WHEN (app.answers->>'payment_status') ILIKE '%partial%' THEN 'partial'
              ELSE 'due'
            END AS fee_status,
            app.academic_year,
            app.application_no AS admission_no,
            app.roll_number,
            app.photo_url,
            app.blood_group,
            app.religion,
            app.category,
            app.caste,
            app.mother_tongue,
            app.languages_known,
            app.answers->>'address' AS address,
            app.answers->>'city' AS city,
            app.answers->>'state' AS state,
            app.answers->>'pincode' AS pincode,
            app.guardian_name,
            app.guardian_phone,
            app.guardian_email,
            app.created_at,
            app.id AS application_id,
            app.course_id,
            app.branch_id,
            app.batch_id,
            c.name AS course_name,
            c.code AS course_code,
            br.name AS branch_name,
            b.name AS batch_name,
            app.application_no AS app_no,
            app.answers->>'fee_plan' AS fee_plan,
            app.answers->>'installment_count' AS installment_count,
            app.answers->>'total_fee_amount' AS total_fee_amount,
            app.answers->>'paid_amount' AS portal_paid_amount,
            app.answers->>'payment_status' AS portal_payment_status,
            app.answers->>'razorpay_payment_id' AS razorpay_payment_id,
            FALSE AS is_student_record,
            1 AS active_enrollment_count,
            '[]'::json AS active_enrollments,
            COALESCE(GREATEST(
              COALESCE((
                SELECT SUM(p.amount)
                FROM public.payments p
                WHERE p.application_id = app.id
                  AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
              ), 0)
              - COALESCE((
                SELECT SUM(r.amount)
                FROM public.admission_refunds r
                WHERE r.application_id = app.id
                  AND r.status = 'processed'
              ), 0),
              0
            ), 0) AS total_paid_payments,
            (
              SELECT COUNT(*)
              FROM public.payments p
              WHERE p.application_id = app.id
                AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
            ) AS payments_count,
            COALESCE((
              SELECT SUM(r.amount)
              FROM public.admission_refunds r
              WHERE r.application_id = app.id
                AND r.status = 'processed'
            ), 0) AS total_refunded
          FROM public.applications app
          LEFT JOIN public.courses c ON c.id = app.course_id
          LEFT JOIN public.branches br ON br.id = app.branch_id
          LEFT JOIN public.batches b ON b.id = app.batch_id
          WHERE app.institute_id = $1::uuid
            ${appScopeSql}
            AND LOWER(COALESCE(app.status, '')) NOT IN ('withdrawn', 'rejected')
            AND NOT EXISTS (
              SELECT 1 FROM public.students st
              WHERE st.application_id = app.id AND st.institute_id = app.institute_id
            )
            AND NOT EXISTS (
              SELECT 1 FROM public.student_enrollments se
              JOIN public.students st ON st.id = se.student_id
              WHERE st.institute_id = app.institute_id
                AND (
                  se.application_id = app.id
                  OR (
                    st.applicant_id IS NOT NULL
                    AND st.applicant_id = app.applicant_id
                    AND se.course_id = app.course_id
                    AND LOWER(BTRIM(st.name)) = LOWER(BTRIM(app.student_name))
                  )
                )
            )
            ${statusFilter === 'all' ? '' : `
            AND (
              (
                EXISTS (
                  SELECT 1 FROM public.payments p
                  WHERE p.application_id = app.id
                    AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
                )
                AND (
                  COALESCE((
                    SELECT SUM(p.amount)
                    FROM public.payments p
                    WHERE p.application_id = app.id
                      AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
                  ), 0)
                  - COALESCE((
                    SELECT SUM(r.amount)
                    FROM public.admission_refunds r
                    WHERE r.application_id = app.id
                      AND r.status = 'processed'
                  ), 0)
                ) > 0
              )
              OR (
                NOT EXISTS (
                  SELECT 1 FROM public.payments p
                  WHERE p.application_id = app.id
                    AND p.cancelled_at IS NULL AND LOWER(p.status) IN ('paid', 'captured', 'succeeded', 'completed', 'partially_refunded', 'refunded')
                )
                AND NOT EXISTS (
                  SELECT 1 FROM public.admission_refunds r
                  WHERE r.application_id = app.id
                    AND r.status = 'processed'
                )
                AND (
                  (app.answers->>'payment_status') ILIKE '%paid%'
                  OR (app.answers->>'payment_status') ILIKE '%partial%'
                  OR (
                    NULLIF(BTRIM(app.answers->>'paid_amount'), '') ~ '^[0-9]+(\\.[0-9]+)?$'
                    AND (app.answers->>'paid_amount')::numeric > 0
                  )
                )
              )
            )`}
        )
        SELECT * FROM paid_from_students
        UNION ALL
        SELECT * FROM paid_from_applications
        ORDER BY created_at DESC`
                : `
        SELECT * FROM paid_from_students
        ORDER BY created_at DESC`}
      `;
            const result = await db_1.default.query(query, params);
            const students = result.rows;
            let fullPaidCount = 0;
            let installmentCount = 0;
            let totalCollected = 0;
            for (const s of students) {
                const hasLedger = Number(s.payments_count || 0) > 0 || Number(s.total_refunded || 0) > 0;
                const paid = hasLedger ? Number(s.total_paid_payments || 0) : Number(s.total_paid_payments || s.portal_paid_amount || 0);
                totalCollected += paid;
                if (paid > 0) {
                    if (s.fee_plan === 'installment') {
                        installmentCount++;
                    }
                    else {
                        fullPaidCount++;
                    }
                }
            }
            res.status(200).json({
                success: true,
                data: students,
                stats: {
                    total_students: students.length,
                    full_paid_count: fullPaidCount,
                    installment_count: installmentCount,
                    total_collected: totalCollected,
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not list students');
            res.status(500).json({ success: false, message: 'Unable to retrieve students' });
        }
    },
    getById: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        if ((0, attendanceAccess_1.getAttendanceAccess)(req).isStudent) {
            res.status(403).json({ success: false, message: 'Use the student portal to view your own records.' });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
            if (!student) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            await client.query('COMMIT');
            const enrollmentParams = [student.id, instituteId];
            let enrollmentScopeSql = '';
            if (scope.isBranchRestricted) {
                const includeMain = await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(db_1.default, instituteId, scope.branchIds);
                enrollmentParams.push(scope.branchIds);
                const brIdx = enrollmentParams.length;
                const effBr = `COALESCE(se.branch_id, b.branch_id, $${enrollmentParams.length + 1}::uuid)`;
                enrollmentParams.push(student.branch_id || null);
                enrollmentScopeSql += includeMain
                    ? ` AND (${effBr} = ANY($${brIdx}::uuid[]) OR ${effBr} IS NULL)`
                    : ` AND ${effBr} = ANY($${brIdx}::uuid[])`;
            }
            if (scope.isCourseRestricted) {
                enrollmentParams.push(scope.courseIds);
                const crIdx = enrollmentParams.length;
                const effCr = `COALESCE(se.course_id, b.course_id, $${enrollmentParams.length + 1}::uuid)`;
                enrollmentParams.push(student.course_id || null);
                enrollmentScopeSql += ` AND ${effCr} = ANY($${crIdx}::uuid[])`;
            }
            if (scope.isBatchRestricted) {
                enrollmentParams.push(scope.batchIds);
                enrollmentScopeSql += ` AND se.batch_id = ANY($${enrollmentParams.length}::uuid[])`;
            }
            const appIdsRes = await db_1.default.query(`SELECT DISTINCT a.id, a.course_id, a.branch_id, a.batch_id
         FROM public.applications a
         WHERE a.institute_id = $3::uuid
           AND a.id IN (
             SELECT $1::uuid WHERE $1::uuid IS NOT NULL
             UNION
             SELECT application_id FROM public.student_enrollments
             WHERE student_id = $2::uuid AND institute_id = $3::uuid AND application_id IS NOT NULL
             UNION
             SELECT a2.id FROM public.applications a2
             WHERE a2.institute_id = $3::uuid
               AND $4::uuid IS NOT NULL
               AND a2.applicant_id = $4::uuid
               AND LOWER(BTRIM(a2.student_name)) = LOWER(BTRIM($5::text))
               AND LOWER(COALESCE(a2.status, '')) NOT IN ('withdrawn', 'rejected')
               AND NOT EXISTS (
                 SELECT 1 FROM public.students other_s
                 WHERE other_s.institute_id = a2.institute_id
                   AND other_s.application_id = a2.id
                   AND other_s.id <> $2::uuid
               )
           )`, [student.application_id || null, student.id, instituteId, student.applicant_id || null, student.name || '']);
            const scopedAppRows = [];
            for (const appRow of appIdsRes.rows) {
                if (await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, appRow.branch_id, appRow.batch_id, {
                    recordCourseId: appRow.course_id,
                })) {
                    scopedAppRows.push(appRow);
                }
            }
            const linkedAppIds = scopedAppRows.map((r) => r.id);
            const courseFilterParams = [];
            let feeCourseScopeSql = '';
            let examScopeSql = '';
            const examParams = [student.id, instituteId];
            if (scope.isCourseRestricted) {
                courseFilterParams.push(scope.courseIds);
                feeCourseScopeSql = ` AND fc.course_id = ANY($5::uuid[])`;
                examParams.push(scope.courseIds);
                examScopeSql += ` AND ser.course_id = ANY($${examParams.length}::uuid[])`;
            }
            if (scope.isBatchRestricted) {
                examParams.push(scope.batchIds);
                examScopeSql += ` AND ser.batch_id = ANY($${examParams.length}::uuid[])`;
            }
            const attendanceAccess = (0, attendanceAccess_1.getAttendanceAccess)(req);
            const attendanceParams = [student.id, instituteId];
            let attendanceScopeSql = '';
            if (!attendanceAccess.isInstitutionAdmin && !attendanceAccess.isTeacher) {
                attendanceScopeSql = 'AND false';
            }
            else if (attendanceAccess.isTeacher) {
                const { staffId } = getSessionAuth(req);
                if (!staffId) {
                    res.status(401).json({ success: false, message: 'A valid staff session is required' });
                    return;
                }
                attendanceParams.push(staffId, scope.isBatchRestricted ? scope.batchIds : [], scope.isBranchRestricted, scope.branchIds);
                attendanceScopeSql = `AND EXISTS (
          SELECT 1
          FROM public.batches assigned_batch
          JOIN public.institute_users iu
            ON iu.id = $3::uuid AND iu.institute_id = $2::uuid
          WHERE assigned_batch.id = sa.batch_id
            AND assigned_batch.institute_id = $2::uuid
            AND (
              assigned_batch.teacher_id = $3::uuid
              OR LOWER(TRIM(COALESCE(assigned_batch.teacher_name, ''))) = LOWER(TRIM(iu.name))
              OR assigned_batch.id = ANY($4::uuid[])
            )
            AND (NOT $5::boolean OR assigned_batch.branch_id = ANY($6::uuid[]))
        )`;
            }
            if (scope.isCourseRestricted) {
                attendanceParams.push(scope.courseIds);
                attendanceScopeSql += ` AND sa.course_id = ANY($${attendanceParams.length}::uuid[])`;
            }
            if (scope.isBatchRestricted) {
                attendanceParams.push(scope.batchIds);
                attendanceScopeSql += ` AND sa.batch_id = ANY($${attendanceParams.length}::uuid[])`;
            }
            if (scope.isBranchRestricted) {
                attendanceParams.push(scope.branchIds);
                attendanceScopeSql += ` AND (sa.branch_id = ANY($${attendanceParams.length}::uuid[]) OR sa.branch_id IS NULL)`;
            }
            const [instituteRes, courseRes, applicationRes, enrollmentsRes, batchHistoryRes, documentsRes, paymentsRes, refundsRes, feesRes, attendanceRes, examResultsRes] = await Promise.all([
                db_1.default.query(`SELECT id, name, slug, email, phone, logo_url
           FROM public.institutes WHERE id = $1::uuid`, [instituteId]),
                student.course_id ? db_1.default.query(`SELECT id, name, code FROM public.courses WHERE id = $1::uuid`, [student.course_id]) : Promise.resolve({ rows: [] }),
                student.application_id
                    ? db_1.default.query(`SELECT id, application_no, status, academic_year, roll_number, admission_date, answers, admin_remarks
               FROM public.applications WHERE id = $1::uuid AND institute_id = $2::uuid`, [student.application_id, instituteId])
                    : Promise.resolve({ rows: [] }),
                db_1.default.query(`SELECT se.*,
                  c.name AS course_name, c.code AS course_code,
                  br.name AS branch_name,
                  b.name AS batch_name, b.code AS batch_code,
                  COALESCE((
                    SELECT json_agg(json_build_object(
                      'id', sub.id,
                      'code', sub.code,
                      'name', sub.name,
                      'type', sub.type,
                      'credits', sub.credits,
                      'is_mandatory', cs.is_mandatory
                    ) ORDER BY sub.name)
                    FROM public.course_subjects cs
                    JOIN public.subjects sub ON sub.id = cs.subject_id
                    WHERE cs.course_id = se.course_id AND cs.institute_id = se.institute_id
                  ), '[]'::json) AS available_subjects
           FROM public.student_enrollments se
           JOIN public.courses c ON c.id = se.course_id
           LEFT JOIN public.branches br ON br.id = se.branch_id
           LEFT JOIN public.batches b ON b.id = se.batch_id
           WHERE se.student_id = $1::uuid AND se.institute_id = $2::uuid ${enrollmentScopeSql}
           ORDER BY se.created_at ASC`, enrollmentParams),
                linkedAppIds.length > 0
                    ? db_1.default.query(`SELECT bs.id, bs.batch_id, b.name AS batch_name, b.code AS batch_code,
                      bs.enrollment_date, bs.status, bs.transfer_reason, bs.transferred_to_batch_id,
                      tb.name AS transferred_to_batch_name, bs.created_at, bs.updated_at
               FROM public.batch_students bs
               LEFT JOIN public.batches b ON b.id = bs.batch_id
               LEFT JOIN public.batches tb ON tb.id = bs.transferred_to_batch_id
               WHERE bs.application_id = ANY($1::uuid[]) AND bs.institute_id = $2::uuid
               ORDER BY bs.created_at DESC`, [linkedAppIds, instituteId])
                    : Promise.resolve({ rows: [] }),
                linkedAppIds.length > 0
                    ? db_1.default.query(`SELECT id, file_name, storage_key, mime_type, verification, reviewer_note
               FROM public.application_documents
               WHERE application_id = ANY($1::uuid[]) AND institute_id = $2::uuid
               ORDER BY id ASC`, [linkedAppIds, instituteId])
                    : Promise.resolve({ rows: [] }),
                linkedAppIds.length > 0
                    ? db_1.default.query(`SELECT p.id, p.receipt_no, p.application_id, p.course_id, p.amount, p.currency, p.provider,
                      p.method, p.provider_payment_id AS reference, p.payment_category, p.notes,
                      p.cancelled_at, p.cancellation_reason, p.status, p.paid_at, p.created_at,
                      fc.name AS fee_component, a.application_no, c.name AS course_name,
                      COALESCE((SELECT SUM(r.amount) FROM public.admission_refunds r WHERE r.payment_id = p.id AND r.status = 'processed'), 0) AS refunded_amount
               FROM public.payments p
               LEFT JOIN public.fee_components fc ON fc.id = p.fee_component_id
               LEFT JOIN public.applications a ON a.id = p.application_id
               LEFT JOIN public.courses c ON c.id = COALESCE(p.course_id, a.course_id)
               WHERE p.application_id = ANY($1::uuid[]) AND p.institute_id = $2::uuid
               ORDER BY COALESCE(p.paid_at, p.created_at) DESC, p.id DESC`, [linkedAppIds, instituteId])
                    : Promise.resolve({ rows: [] }),
                linkedAppIds.length > 0
                    ? db_1.default.query(`SELECT id, payment_id, amount, currency, reason, notes, mode, provider,
                      provider_refund_id, manual_reference, status, processed_at, created_at
               FROM public.admission_refunds
               WHERE application_id = ANY($1::uuid[]) AND institute_id = $2::uuid
               ORDER BY created_at DESC`, [linkedAppIds, instituteId])
                    : Promise.resolve({ rows: [] }),
                db_1.default.query(`SELECT DISTINCT fc.id, fc.course_id, c.name AS course_name, c.code AS course_code,
                  fc.name, fc.component_type, fc.amount, fc.tax_percent, fc.is_payable_on_apply,
                  fc.is_refundable, TO_CHAR(fc.due_date, 'YYYY-MM-DD') AS due_date, fc.sort_order
           FROM public.fee_components fc
           LEFT JOIN public.courses c ON c.id = fc.course_id
           WHERE fc.institute_id = $1::uuid
             AND (
               fc.course_id = $2::uuid
               OR fc.course_id IN (
                 SELECT se.course_id
                 FROM public.student_enrollments se
                 WHERE se.student_id = $3::uuid AND se.institute_id = $1::uuid AND se.status = 'active'
               )
             )
             AND (fc.branch_id IS NULL OR fc.branch_id = $4::uuid)
             ${feeCourseScopeSql}
           ORDER BY fc.sort_order ASC, fc.name ASC`, [instituteId, student.course_id || null, student.id, student.branch_id || null, ...courseFilterParams]),
                db_1.default.query(`SELECT sa.*, c.name AS course_name, b.name AS batch_name
           FROM public.student_attendance sa
           LEFT JOIN public.courses c ON c.id = sa.course_id
           LEFT JOIN public.batches b ON b.id = sa.batch_id
           WHERE sa.student_id = $1::uuid AND sa.institute_id = $2::uuid
             ${attendanceScopeSql}
           ORDER BY sa.attendance_date DESC, sa.created_at DESC`, attendanceParams),
                db_1.default.query(`SELECT ser.*, c.name AS course_name, b.name AS batch_name
           FROM public.student_exam_results ser
           LEFT JOIN public.courses c ON c.id = ser.course_id
           LEFT JOIN public.batches b ON b.id = ser.batch_id
           WHERE ser.student_id = $1::uuid AND ser.institute_id = $2::uuid
             ${examScopeSql}
           ORDER BY ser.exam_date DESC, ser.created_at DESC`, examParams),
            ]);
            const branchRes = student.branch_id ? await db_1.default.query(`SELECT id, name FROM public.branches WHERE id = $1::uuid`, [student.branch_id]) : { rows: [] };
            const batchRes = student.batch_id ? await db_1.default.query(`SELECT id, name, code FROM public.batches WHERE id = $1::uuid`, [student.batch_id]) : { rows: [] };
            const attendanceRows = attendanceRes.rows;
            const attendanceSummary = {
                total: attendanceRows.length,
                present: attendanceRows.filter((r) => r.status === 'present').length,
                absent: attendanceRows.filter((r) => r.status === 'absent').length,
                late: attendanceRows.filter((r) => r.status === 'late').length,
                excused: attendanceRows.filter((r) => r.status === 'excused').length,
                percentage: attendanceRows.length > 0
                    ? Number((((attendanceRows.filter((r) => r.status === 'present' || r.status === 'late').length) /
                        attendanceRows.length) *
                        100).toFixed(1))
                    : 0,
            };
            const examRows = examResultsRes.rows;
            const numericExams = examRows.filter((e) => e.obtained_marks !== null && Number(e.max_marks) > 0);
            const examSummary = {
                total_exams: examRows.length,
                passed: examRows.filter((e) => e.result_status === 'pass').length,
                failed: examRows.filter((e) => e.result_status === 'fail').length,
                absent: examRows.filter((e) => e.result_status === 'absent').length,
                average_percentage: numericExams.length > 0
                    ? Number((numericExams.reduce((sum, item) => sum + (Number(item.obtained_marks) / Number(item.max_marks)) * 100, 0) / numericExams.length).toFixed(1))
                    : 0,
            };
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const appSummariesRaw = await Promise.all(linkedAppIds.map((aid) => (0, feeLedgerHelper_1.getApplicationFeeSummary)(db_1.default, instituteId, aid)));
            const feeSummaries = appSummariesRaw.filter((s) => Boolean(s));
            const aggregatedFeeSummary = {
                base_fee: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.base_fee, 0)),
                discount_total: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.discount_total, 0)),
                waiver_total: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.waiver_total, 0)),
                late_fee_total: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.late_fee_total, 0)),
                net_payable: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.net_payable, 0)),
                net_paid: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.net_paid, 0)),
                balance_due: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.balance_due, 0)),
                advance_credit: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.advance_credit, 0)),
                overdue_amount: (0, feeLedgerHelper_1.roundMoney)(feeSummaries.reduce((acc, s) => acc + s.overdue_amount, 0)),
            };
            const allInstallments = feeSummaries.flatMap((s) => s.installments.map((inst) => ({
                ...inst,
                application_id: s.application_id,
                course_id: s.course_id,
                course_name: s.course_name,
            })));
            const allAdjustments = feeSummaries.flatMap((s) => s.adjustments.map((adj) => ({
                ...adj,
                course_name: s.course_name,
            })));
            res.status(200).json({
                success: true,
                data: {
                    student: {
                        ...student,
                        course_name: courseRes.rows[0]?.name ?? null,
                        course_code: courseRes.rows[0]?.code ?? null,
                        branch_name: branchRes.rows[0]?.name ?? null,
                        batch_name: batchRes.rows[0]?.name ?? null,
                        batch_code: batchRes.rows[0]?.code ?? null,
                    },
                    institute: instituteRes.rows[0] ?? null,
                    application: applicationRes.rows[0] ?? null,
                    enrollments: enrollmentsRes.rows,
                    batch_history: batchHistoryRes.rows,
                    documents: documentsRes.rows,
                    payments: paymentsRes.rows,
                    refunds: refundsRes.rows,
                    fee_components: feesRes.rows,
                    fee_summaries: feeSummaries,
                    fee_summary: aggregatedFeeSummary,
                    installments: allInstallments,
                    adjustments: allAdjustments,
                    attendance: attendanceRows,
                    attendance_summary: attendanceSummary,
                    exam_results: examRows,
                    exam_summary: examSummary,
                    system_settings: instituteConfig,
                },
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not retrieve student profile');
            res.status(500).json({
                success: false,
                message: 'Unable to retrieve student profile',
            });
        }
        finally {
            client.release();
        }
    },
    getAttendanceCardQrToken: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        if ((0, attendanceAccess_1.getAttendanceAccess)(req).isStudent) {
            res.status(403).json({ success: false, message: 'Use the student portal to view your attendance QR code.' });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        try {
            const result = await db_1.default.query(`SELECT id
         FROM public.students
         WHERE id = $1::uuid
           AND institute_id = $2::uuid
           AND LOWER(COALESCE(status, 'active')) = 'active'
         LIMIT 1`, [parsedId.data, instituteId]);
            const student = result.rows[0];
            if (!student) {
                res.status(404).json({ success: false, message: 'Active student was not found' });
                return;
            }
            const token = await (0, studentAttendanceCardQr_1.createStudentAttendanceCardQrToken)(instituteId, student.id);
            res.status(200).json({ success: true, data: { token } });
        }
        catch (error) {
            logger.error({ error, instituteId, studentId: parsedId.data }, 'Could not create student attendance ID card QR code');
            res.status(500).json({ success: false, message: 'Unable to create the student attendance QR code' });
        }
    },
    updateProfile: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const parsedBody = studentProfileUpdateSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid profile data',
            });
            return;
        }
        const data = parsedBody.data;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
            if (!student) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            const fullName = data.name?.trim() || student.name;
            const parts = fullName.split(/\s+/);
            const firstName = parts[0] || fullName;
            const lastName = parts.slice(1).join(' ') || '';
            await client.query(`UPDATE public.students
         SET name = $2,
             first_name = $3,
             last_name = $4,
             phone = COALESCE($5, phone),
             email = CASE WHEN $6::boolean THEN $7 ELSE email END,
             date_of_birth = COALESCE($8::date, date_of_birth),
             gender = COALESCE($9, gender),
             guardian_name = CASE WHEN $10::boolean THEN $11 ELSE guardian_name END,
             guardian_phone = CASE WHEN $12::boolean THEN $13 ELSE guardian_phone END,
             guardian_email = CASE WHEN $14::boolean THEN $15 ELSE guardian_email END,
             address = CASE WHEN $16::boolean THEN $17 ELSE address END,
             city = CASE WHEN $18::boolean THEN $19 ELSE city END,
             state = CASE WHEN $20::boolean THEN $21 ELSE state END,
             pincode = CASE WHEN $22::boolean THEN $23 ELSE pincode END,
             roll_number = CASE WHEN $24::boolean THEN $25 ELSE roll_number END,
             academic_year = CASE WHEN $26::boolean THEN $27 ELSE academic_year END,
             blood_group = CASE WHEN $28::boolean THEN $29 ELSE blood_group END,
             updated_at = NOW()
         WHERE id = $1::uuid`, [
                student.id,
                fullName,
                firstName,
                lastName,
                data.phone ?? null,
                data.email !== undefined,
                data.email ?? null,
                data.date_of_birth || null,
                data.gender ?? null,
                data.guardian_name !== undefined,
                data.guardian_name ?? null,
                data.guardian_phone !== undefined,
                data.guardian_phone ?? null,
                data.guardian_email !== undefined,
                data.guardian_email ?? null,
                data.address !== undefined,
                data.address ?? null,
                data.city !== undefined,
                data.city ?? null,
                data.state !== undefined,
                data.state ?? null,
                data.pincode !== undefined,
                data.pincode ?? null,
                data.roll_number !== undefined,
                data.roll_number ?? null,
                data.academic_year !== undefined,
                data.academic_year ?? null,
                data.blood_group !== undefined,
                data.blood_group ?? null,
            ]);
            if (student.application_id) {
                await client.query(`UPDATE public.applications
           SET student_name = $2,
               guardian_name = CASE WHEN $3::boolean THEN $4 ELSE guardian_name END,
               guardian_phone = CASE WHEN $5::boolean THEN $6 ELSE guardian_phone END,
               guardian_email = CASE WHEN $7::boolean THEN $8 ELSE guardian_email END,
               roll_number = CASE WHEN $9::boolean THEN $10 ELSE roll_number END,
               academic_year = CASE WHEN $11::boolean THEN $12 ELSE academic_year END,
               answers = COALESCE(answers, '{}'::jsonb) || jsonb_build_object(
                 'student_phone', COALESCE($13::text, answers->>'student_phone'),
                 'student_email', COALESCE($14::text, answers->>'student_email'),
                 'address', COALESCE($15::text, answers->>'address'),
                 'city', COALESCE($16::text, answers->>'city'),
                 'state', COALESCE($17::text, answers->>'state'),
                 'pincode', COALESCE($18::text, answers->>'pincode')
               )
           WHERE id = $1::uuid`, [
                    student.application_id,
                    fullName,
                    data.guardian_name !== undefined,
                    data.guardian_name ?? null,
                    data.guardian_phone !== undefined,
                    data.guardian_phone ?? null,
                    data.guardian_email !== undefined,
                    data.guardian_email ?? null,
                    data.roll_number !== undefined,
                    data.roll_number ?? null,
                    data.academic_year !== undefined,
                    data.academic_year ?? null,
                    data.phone ?? null,
                    data.email ?? null,
                    data.address ?? null,
                    data.city ?? null,
                    data.state ?? null,
                    data.pincode ?? null,
                ]);
            }
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: 'Student profile updated successfully.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not update student profile');
            res.status(500).json({ success: false, message: 'Unable to update student profile' });
        }
        finally {
            client.release();
        }
    },
    updateStatus: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const parsedBody = studentStatusSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid status',
            });
            return;
        }
        const { status, reason } = parsedBody.data;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
            if (!student) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            if (scope.isCourseRestricted || scope.isBranchRestricted || scope.isBatchRestricted) {
                const activeEnrRows = await client.query(`SELECT COALESCE(se.course_id, b.course_id, $3::uuid) AS course_id,
                  COALESCE(se.branch_id, b.branch_id, $4::uuid) AS branch_id,
                  se.batch_id
           FROM public.student_enrollments se
           LEFT JOIN public.batches b ON b.id = se.batch_id
           WHERE se.student_id = $1::uuid AND se.institute_id = $2::uuid
             AND LOWER(COALESCE(se.status, 'active')) = 'active'`, [student.id, instituteId, student.course_id || null, student.branch_id || null]);
                for (const enr of activeEnrRows.rows) {
                    if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, enr.branch_id, enr.batch_id, {
                        recordCourseId: enr.course_id,
                    }))) {
                        await client.query('ROLLBACK');
                        res.status(403).json({
                            success: false,
                            message: 'Permission denied: this student has active enrollments outside your assigned course/branch/batch scope, so you cannot change their overall status.',
                        });
                        return;
                    }
                }
            }
            await client.query(`UPDATE public.students SET status = $2::text, updated_at = NOW() WHERE id = $1::uuid`, [student.id, status]);
            // Collect all application IDs linked to this student (primary + additional courses)
            const linkedAppsRes = await client.query(`SELECT DISTINCT app_id AS id FROM (
           SELECT $1::uuid AS app_id WHERE $1::uuid IS NOT NULL
           UNION
           SELECT application_id AS app_id FROM public.student_enrollments
           WHERE student_id = $2::uuid AND institute_id = $3::uuid AND application_id IS NOT NULL
         ) linked`, [student.application_id || null, student.id, instituteId]);
            const linkedAppIds = linkedAppsRes.rows.map((r) => r.id);
            if (status === 'active') {
                // Reactivate paused/discontinued course enrollments
                await client.query(`UPDATE public.student_enrollments
           SET status = 'active',
               notes = COALESCE(NULLIF($3::text, ''), notes),
               updated_at = NOW()
           WHERE student_id = $1::uuid
             AND institute_id = $2::uuid
             AND status IN ('inactive', 'discontinued')`, [student.id, instituteId, reason]);
                // Restore batch roster rows only if those batches still have capacity
                if (linkedAppIds.length > 0) {
                    const restorable = await client.query(`SELECT DISTINCT ON (bs.batch_id) bs.id, bs.batch_id
             FROM public.batch_students bs
             JOIN public.batches b ON b.id = bs.batch_id AND b.institute_id = bs.institute_id
             WHERE bs.application_id = ANY($1::uuid[])
               AND bs.institute_id = $2::uuid
               AND LOWER(bs.status) IN ('inactive', 'withdrawn')
               AND (b.capacity <= 0 OR COALESCE(b.filled_seats, 0) < b.capacity)
             ORDER BY bs.batch_id, bs.updated_at DESC`, [linkedAppIds, instituteId]);
                    for (const row of restorable.rows) {
                        await client.query(`UPDATE public.batch_students
               SET status = 'active',
                   transfer_reason = COALESCE(NULLIF($2::text, ''), transfer_reason),
                   updated_at = NOW()
               WHERE id = $1::uuid`, [row.id, reason]);
                        await client.query(`UPDATE public.batches
               SET filled_seats = COALESCE(filled_seats, 0) + 1
               WHERE id = $1::uuid AND institute_id = $2::uuid`, [row.batch_id, instituteId]);
                    }
                }
            }
            else {
                await client.query(`UPDATE public.student_enrollments
           SET status = $2::text,
               updated_at = NOW(),
               completed_at = CASE WHEN $2::text = 'completed' THEN CURRENT_DATE ELSE completed_at END,
               notes = COALESCE(NULLIF($4::text, ''), notes)
           WHERE student_id = $1::uuid AND institute_id = $3::uuid AND status = 'active'`, [student.id, status, instituteId, reason]);
                const batchRowStatus = status === 'completed' ? 'completed' : status === 'inactive' ? 'inactive' : 'withdrawn';
                if (linkedAppIds.length > 0) {
                    const updatedBatches = await client.query(`UPDATE public.batch_students
             SET status = $3::text,
                 transfer_reason = COALESCE(NULLIF($4::text, ''), transfer_reason),
                 updated_at = NOW()
             WHERE application_id = ANY($1::uuid[]) AND institute_id = $2::uuid AND LOWER(status) = 'active'
             RETURNING batch_id`, [linkedAppIds, instituteId, batchRowStatus, reason]);
                    for (const row of updatedBatches.rows) {
                        await client.query(`UPDATE public.batches SET filled_seats = GREATEST(COALESCE(filled_seats, 0) - 1, 0)
               WHERE id = $1::uuid AND institute_id = $2::uuid`, [row.batch_id, instituteId]);
                    }
                }
            }
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: `Student status updated to ${status}.`,
                data: { id: student.id, status },
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not update student status');
            res.status(500).json({ success: false, message: 'Unable to update student status' });
        }
        finally {
            client.release();
        }
    },
    addEnrollment: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const parsedBody = addEnrollmentSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid enrollment data',
            });
            return;
        }
        const { course_id, branch_id, batch_id, roll_number, subject_ids, notes } = parsedBody.data;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
            if (!student) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            if (scope.isBranchRestricted && branch_id && !scope.branchIds.includes(branch_id)) {
                await client.query('ROLLBACK');
                res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                return;
            }
            if (scope.isCourseRestricted && !scope.courseIds.includes(course_id)) {
                await client.query('ROLLBACK');
                res.status(403).json({ success: false, message: 'Permission denied for selected course.' });
                return;
            }
            if (scope.isBatchRestricted && (!batch_id || !scope.batchIds.includes(batch_id))) {
                await client.query('ROLLBACK');
                res.status(403).json({ success: false, message: 'Permission denied for selected batch.' });
                return;
            }
            if ((student.status || 'active').toLowerCase() !== 'active') {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Only Active students can be enrolled in additional courses (current status: ${student.status}).`,
                });
                return;
            }
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            if (!instituteConfig.class_course_settings.enable_multi_course_enrollment) {
                const existingAnyActive = await client.query(`SELECT 1 FROM public.student_enrollments
           WHERE institute_id = $1::uuid AND student_id = $2::uuid AND status = 'active'
           LIMIT 1`, [instituteId, student.id]);
                if (existingAnyActive.rows.length > 0) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Multiple course enrollments are disabled in System Settings.',
                    });
                    return;
                }
            }
            const duplicate = await client.query(`SELECT 1 FROM public.student_enrollments
         WHERE institute_id = $1::uuid AND student_id = $2::uuid AND course_id = $3::uuid
           AND COALESCE(batch_id::text, '') = COALESCE($4::text, '') AND status = 'active'
         LIMIT 1`, [instituteId, student.id, course_id, batch_id || null]);
            if (duplicate.rows.length > 0) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Student already has an active enrollment for this course/batch.',
                });
                return;
            }
            if (batch_id) {
                const batchCapRes = await client.query(`SELECT id, name, capacity, filled_seats FROM public.batches
           WHERE id = $1::uuid AND institute_id = $2::uuid
           FOR UPDATE`, [batch_id, instituteId]);
                const batchRow = batchCapRes.rows[0];
                if (!batchRow) {
                    await client.query('ROLLBACK');
                    res.status(404).json({ success: false, message: 'Selected batch not found' });
                    return;
                }
                if (batchRow.capacity > 0 && batchRow.filled_seats >= batchRow.capacity) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: `Batch "${batchRow.name}" is already at full capacity`,
                    });
                    return;
                }
            }
            const resolvedSubjectIds = Array.isArray(subject_ids) && subject_ids.length > 0 ? subject_ids : await (0, instituteConfigHelper_1.getDefaultEnrollmentSubjectIds)(client, instituteId, course_id, batch_id || null);
            const inserted = await client.query(`INSERT INTO public.student_enrollments (
           institute_id, student_id, course_id, branch_id, batch_id, roll_number, subject_ids, status, notes
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7::jsonb, 'active', NULLIF($8, ''))
         RETURNING *`, [instituteId, student.id, course_id, branch_id || null, batch_id || null, roll_number || student.roll_number || null, JSON.stringify(resolvedSubjectIds), notes]);
            if (batch_id) {
                await client.query(`INSERT INTO public.batch_students (
             institute_id, batch_id, student_name, student_email, student_phone,
             application_id, enrollment_date, status, roll_number, created_at, updated_at
           ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, CURRENT_DATE, 'active', $7, NOW(), NOW())`, [instituteId, batch_id, student.name, student.email, student.phone, student.application_id, roll_number || student.roll_number || null]);
                await client.query(`UPDATE public.batches SET filled_seats = COALESCE(filled_seats, 0) + 1
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [batch_id, instituteId]);
            }
            await client.query('COMMIT');
            res.status(201).json({
                success: true,
                data: inserted.rows[0],
                message: 'Course/batch enrollment added.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not add enrollment');
            res.status(500).json({
                success: false,
                message: 'Unable to add course/batch enrollment',
            });
        }
        finally {
            client.release();
        }
    },
    updateEnrollment: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        const parsedEnrollId = uuidSchema.safeParse(req.params.enrollmentId);
        if (!parsedId.success || !parsedEnrollId.success) {
            res.status(400).json({ success: false, message: 'Invalid student or enrollment ID' });
            return;
        }
        const parsedBody = updateEnrollmentSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({ success: false, message: 'Invalid enrollment update payload' });
            return;
        }
        const { subject_ids, status, notes } = parsedBody.data;
        try {
            const student = await resolveStudentRecord(db_1.default, instituteId, parsedId.data, false);
            if (!student) {
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await canAccessStudentRecord(db_1.default, instituteId, scope, student))) {
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            const existingEnrRes = await db_1.default.query(`SELECT se.id,
                COALESCE(se.course_id, b.course_id, $4::uuid) AS course_id,
                COALESCE(se.branch_id, b.branch_id, $5::uuid) AS branch_id,
                se.batch_id
         FROM public.student_enrollments se
         LEFT JOIN public.batches b ON b.id = se.batch_id
         WHERE se.id = $1::uuid AND se.student_id = $2::uuid AND se.institute_id = $3::uuid
         LIMIT 1`, [parsedEnrollId.data, student.id, instituteId, student.course_id || null, student.branch_id || null]);
            const existingEnr = existingEnrRes.rows[0];
            if (!existingEnr) {
                res.status(404).json({ success: false, message: 'Enrollment record not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(db_1.default, instituteId, scope, existingEnr.branch_id, existingEnr.batch_id, {
                recordCourseId: existingEnr.course_id,
            }))) {
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: enrollment is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            const updated = await db_1.default.query(`UPDATE public.student_enrollments
         SET subject_ids = COALESCE($3::jsonb, subject_ids),
             status = COALESCE($4, status),
             completed_at = CASE WHEN $4 = 'completed' THEN CURRENT_DATE ELSE completed_at END,
             notes = COALESCE($5, notes),
             updated_at = NOW()
         WHERE id = $1::uuid AND student_id = $2::uuid AND institute_id = $6::uuid
         RETURNING *`, [parsedEnrollId.data, student.id, subject_ids !== undefined ? JSON.stringify(subject_ids) : null, status ?? null, notes ?? null, instituteId]);
            if (!updated.rows[0]) {
                res.status(404).json({ success: false, message: 'Enrollment record not found' });
                return;
            }
            res.status(200).json({
                success: true,
                data: updated.rows[0],
                message: 'Enrollment updated.',
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not update enrollment');
            res.status(500).json({ success: false, message: 'Unable to update enrollment' });
        }
    },
    transferBatch: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const parsedBody = transferBatchSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid transfer data',
            });
            return;
        }
        const { target_batch_id, enrollment_id, transfer_reason } = parsedBody.data;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const student = await resolveStudentRecord(client, instituteId, parsedId.data, true);
            if (!student) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (!(await canAccessStudentRecord(client, instituteId, scope, student))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: student is outside your assigned branch, course, or batch scope.',
                });
                return;
            }
            if (scope.isBatchRestricted && !scope.batchIds.includes(target_batch_id)) {
                await client.query('ROLLBACK');
                res.status(403).json({ success: false, message: 'Permission denied for target batch.' });
                return;
            }
            if ((student.status || 'active').toLowerCase() !== 'active') {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Only Active students can be transferred between batches (current status: ${student.status}).`,
                });
                return;
            }
            const targetBatchRes = await client.query(`SELECT id, name, course_id, branch_id, capacity, filled_seats
         FROM public.batches
         WHERE id = $1::uuid AND institute_id = $2::uuid
         FOR UPDATE`, [target_batch_id, instituteId]);
            const targetBatch = targetBatchRes.rows[0];
            if (!targetBatch) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Target batch not found' });
                return;
            }
            if (!(await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, targetBatch.branch_id, targetBatch.id, {
                recordCourseId: targetBatch.course_id,
            }))) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Permission denied: target batch/course/branch is outside your assigned scope.',
                });
                return;
            }
            if (targetBatch.capacity > 0 && targetBatch.filled_seats >= targetBatch.capacity) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: `Target batch "${targetBatch.name}" is already at full capacity`,
                });
                return;
            }
            let sourceBatchId = student.batch_id;
            if (enrollment_id) {
                const enrollRes = await client.query(`SELECT batch_id FROM public.student_enrollments WHERE id = $1::uuid AND student_id = $2::uuid AND institute_id = $3::uuid`, [
                    enrollment_id,
                    student.id,
                    instituteId,
                ]);
                sourceBatchId = enrollRes.rows[0]?.batch_id ?? sourceBatchId;
            }
            if (sourceBatchId && sourceBatchId === target_batch_id) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Student is already in the selected batch',
                });
                return;
            }
            // Mark old batch_students rows as Transferred
            if (sourceBatchId) {
                const prevRows = await client.query(`UPDATE public.batch_students
           SET status = 'Transferred',
               transferred_to_batch_id = $4::uuid,
               transfer_reason = $5,
               updated_at = NOW()
           WHERE institute_id = $1::uuid
             AND batch_id = $2::uuid
             AND LOWER(status) = 'active'
             AND (application_id = $3::uuid OR (student_phone = $6 AND student_name = $7))
           RETURNING id`, [instituteId, sourceBatchId, student.application_id, target_batch_id, transfer_reason, student.phone, student.name]);
                if (prevRows.rows.length > 0) {
                    await client.query(`UPDATE public.batches SET filled_seats = GREATEST(COALESCE(filled_seats, 0) - $3, 0)
             WHERE id = $1::uuid AND institute_id = $2::uuid`, [sourceBatchId, instituteId, prevRows.rows.length]);
                }
            }
            // Enroll in new batch
            await client.query(`INSERT INTO public.batch_students (
           institute_id, batch_id, student_name, student_email, student_phone,
           application_id, enrollment_date, status, roll_number, transfer_reason, created_at, updated_at
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, CURRENT_DATE, 'active', $7, $8, NOW(), NOW())`, [instituteId, target_batch_id, student.name, student.email, student.phone, student.application_id, student.roll_number || null, transfer_reason]);
            await client.query(`UPDATE public.batches SET filled_seats = COALESCE(filled_seats, 0) + 1
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [target_batch_id, instituteId]);
            // Update student, application, and enrollment
            await client.query(`UPDATE public.students
         SET batch_id = $2::uuid,
             course_id = COALESCE($3::uuid, course_id),
             branch_id = COALESCE($4::uuid, branch_id),
             updated_at = NOW()
         WHERE id = $1::uuid`, [student.id, target_batch_id, targetBatch.course_id, targetBatch.branch_id]);
            if (student.application_id) {
                await client.query(`UPDATE public.applications
           SET batch_id = $2::uuid,
               course_id = COALESCE($3::uuid, course_id),
               branch_id = COALESCE($4::uuid, branch_id)
           WHERE id = $1::uuid`, [student.application_id, target_batch_id, targetBatch.course_id, targetBatch.branch_id]);
            }
            if (enrollment_id) {
                await client.query(`UPDATE public.student_enrollments
           SET batch_id = $2::uuid, branch_id = COALESCE($3::uuid, branch_id),
               notes = $4, updated_at = NOW()
           WHERE id = $1::uuid AND student_id = $5::uuid`, [enrollment_id, target_batch_id, targetBatch.branch_id, `Transferred: ${transfer_reason}`, student.id]);
            }
            else {
                await client.query(`UPDATE public.student_enrollments
           SET batch_id = $2::uuid, branch_id = COALESCE($3::uuid, branch_id),
               notes = $4, updated_at = NOW()
           WHERE student_id = $1::uuid AND institute_id = $5::uuid AND status = 'active'
             AND ($6::uuid IS NULL OR batch_id = $6::uuid)`, [student.id, target_batch_id, targetBatch.branch_id, `Transferred: ${transfer_reason}`, instituteId, sourceBatchId]);
            }
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: `Student transferred to batch "${targetBatch.name}" successfully.`,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not transfer student batch');
            res.status(500).json({
                success: false,
                message: 'Unable to transfer student to target batch',
            });
        }
        finally {
            client.release();
        }
    },
    recordStudentAttendance: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const attendanceAccess = (0, attendanceAccess_1.getAttendanceAccess)(req);
        if (!attendanceAccess.canManageStudentAttendance) {
            res.status(403).json({ success: false, message: 'Use the role-specific attendance register to mark student attendance.' });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const parsedBody = attendanceEntrySchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid attendance input',
            });
            return;
        }
        const { attendance_date, status, course_id, batch_id, remarks } = parsedBody.data;
        try {
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(db_1.default, instituteId);
            const allowPastDays = Number(instituteConfig.attendance_settings.allow_past_edit_days ?? 7);
            if (isPastAttendanceEditBlocked(attendance_date, allowPastDays)) {
                res.status(400).json({
                    success: false,
                    message: `Attendance can only be edited up to ${allowPastDays} days in the past (configured in System Settings).`,
                });
                return;
            }
            const student = await resolveStudentRecord(db_1.default, instituteId, parsedId.data, true);
            if (!student) {
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const canAccess = await canAccessStudentRecord(db_1.default, instituteId, scope, student);
            if (!canAccess) {
                res.status(403).json({ success: false, message: 'Permission denied for this student.' });
                return;
            }
            if ((student.status || 'active').toLowerCase() !== 'active') {
                res.status(400).json({
                    success: false,
                    message: `Attendance can only be marked for Active students (current status: ${student.status}).`,
                });
                return;
            }
            const targetCourse = course_id || student.course_id || null;
            const targetBatch = batch_id || student.batch_id || null;
            if (attendanceAccess.isTeacher) {
                const scope = (0, userScope_1.getUserScope)(req);
                if (!staffId || !targetBatch || (scope.isBatchRestricted && !scope.batchIds.includes(targetBatch))) {
                    res.status(403).json({ success: false, message: 'You can only mark attendance for students in your assigned classes.' });
                    return;
                }
                const assignment = await db_1.default.query(`SELECT 1
           FROM public.batches b
           JOIN public.institute_users iu
             ON iu.id = $2::uuid AND iu.institute_id = $3::uuid
           WHERE b.id = $1::uuid
             AND b.institute_id = $3::uuid
             AND (
               b.teacher_id = $2::uuid
               OR LOWER(TRIM(COALESCE(b.teacher_name, ''))) = LOWER(TRIM(iu.name))
               OR b.id = ANY($4::uuid[])
             )
             AND (NOT $5::boolean OR b.branch_id = ANY($6::uuid[]))
             AND ($7::uuid IS NULL OR b.course_id = $7::uuid)
             AND (
               EXISTS (
                 SELECT 1 FROM public.students s
                 WHERE s.id = $8::uuid AND s.institute_id = $3::uuid
                   AND s.batch_id = b.id
               )
               OR EXISTS (
                 SELECT 1 FROM public.student_enrollments se
                 WHERE se.student_id = $8::uuid AND se.batch_id = b.id
                   AND se.status = 'active'
                   AND ($9::date BETWEEN se.enrolled_at AND COALESCE(se.completed_at, $9::date))
               )
             )
           LIMIT 1`, [targetBatch, staffId, instituteId, scope.isBatchRestricted ? scope.batchIds : [],
                    scope.isBranchRestricted, scope.branchIds, targetCourse, student.id, attendance_date]);
                if (!assignment.rows[0]) {
                    res.status(403).json({ success: false, message: 'This student is not in one of your assigned classes.' });
                    return;
                }
            }
            await db_1.default.query(`INSERT INTO public.student_attendance (
           institute_id, student_id, course_id, batch_id, attendance_date, status, remarks, marked_by
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::date, $6, NULLIF($7, ''), $8::uuid)
         ON CONFLICT (institute_id, student_id, attendance_date,
                      COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid),
                      COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid))
         DO UPDATE SET
           status = EXCLUDED.status,
           remarks = EXCLUDED.remarks,
           course_id = COALESCE(EXCLUDED.course_id, student_attendance.course_id),
           marked_by = EXCLUDED.marked_by,
           updated_at = NOW()`, [instituteId, student.id, targetCourse, targetBatch, attendance_date, status, remarks, staffId]);
            res.status(201).json({ success: true, message: 'Attendance recorded.' });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not record student attendance');
            res.status(500).json({ success: false, message: 'Unable to record attendance' });
        }
    },
    recordStudentExamResult: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedId = uuidSchema.safeParse(req.params.id);
        if (!parsedId.success) {
            res.status(400).json({ success: false, message: 'Invalid student ID' });
            return;
        }
        const parsedBody = singleExamResultSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam result input',
            });
            return;
        }
        const { exam_name, subject_name, exam_date, max_marks, obtained_marks, result_status, remarks } = parsedBody.data;
        try {
            const student = await resolveStudentRecord(db_1.default, instituteId, parsedId.data, true);
            if (!student) {
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const canAccess = await canAccessStudentRecord(db_1.default, instituteId, scope, student);
            if (!canAccess) {
                res.status(403).json({ success: false, message: 'Permission denied for this student.' });
                return;
            }
            const matchingExamsRes = await db_1.default.query(`SELECT e.id, e.branch_id, b.branch_id AS batch_branch_id, e.course_id, e.batch_id, e.subject_id,
                (
                  e.course_id IS NOT NULL
                  AND (
                    $5::uuid = e.course_id
                    OR EXISTS (
                      SELECT 1 FROM public.student_enrollments se
                      WHERE se.student_id = $4::uuid
                        AND se.institute_id = $1::uuid
                        AND se.course_id = e.course_id
                        AND LOWER(COALESCE(se.status, 'active')) = 'active'
                        AND (e.batch_id IS NULL OR se.batch_id = e.batch_id)
                    )
                  )
                  AND (
                    e.batch_id IS NULL
                    OR $6::uuid = e.batch_id
                    OR EXISTS (
                      SELECT 1 FROM public.student_enrollments se
                      WHERE se.student_id = $4::uuid
                        AND se.institute_id = $1::uuid
                        AND se.course_id = e.course_id
                        AND se.batch_id = e.batch_id
                        AND LOWER(COALESCE(se.status, 'active')) = 'active'
                    )
                  )
                  AND NOT EXISTS (
                    SELECT 1 FROM public.student_exam_enrollments rejected
                    WHERE rejected.institute_id = $1::uuid
                      AND rejected.exam_id = e.id
                      AND rejected.student_id = $4::uuid
                      AND COALESCE(rejected.status, 'enrolled') = 'rejected'
                  )
                ) AS is_enrolled
         FROM public.student_exams e
         LEFT JOIN public.batches b ON b.id = e.batch_id
         LEFT JOIN public.subjects sub ON sub.id = e.subject_id
         WHERE e.institute_id = $1::uuid
           AND LOWER(TRIM(e.title)) = LOWER(TRIM($2))
           AND e.exam_date = $3::date
           AND (
             NULLIF(TRIM($7), '') IS NULL
             OR LOWER(TRIM(COALESCE(e.subject_name, sub.name, ''))) = LOWER(TRIM($7))
           )
         ORDER BY is_enrolled DESC, e.created_at DESC`, [
                instituteId,
                exam_name,
                exam_date,
                student.id,
                student.course_id || null,
                student.batch_id || null,
                subject_name || '',
            ]);
            if (matchingExamsRes.rows.length > 0) {
                const enrolledExam = matchingExamsRes.rows.find(row => row.is_enrolled);
                if (!enrolledExam) {
                    res.status(403).json({
                        success: false,
                        message: 'Student is not enrolled in this exam course and batch.',
                    });
                    return;
                }
                const examAccess = await assertExamScopeAccess(db_1.default, instituteId, req, enrolledExam, { checkTeacherSubject: true, requireUnsharedBatch: true });
                if (!examAccess.ok) {
                    res.status(examAccess.status || 403).json({
                        success: false,
                        message: examAccess.message || 'Permission denied for this exam.',
                    });
                    return;
                }
            }
            else {
                const teacher = await getTeacherExamRestriction(db_1.default, instituteId, req);
                if (teacher.isTeacher) {
                    const studentBatchRes = await db_1.default.query(`SELECT (
               ($3::uuid IS NOT NULL AND $3::uuid = ANY($4::uuid[]))
               OR EXISTS (
                 SELECT 1 FROM public.student_enrollments se
                 WHERE se.student_id = $1::uuid
                   AND se.institute_id = $2::uuid
                   AND LOWER(COALESCE(se.status, 'active')) = 'active'
                   AND se.batch_id = ANY($4::uuid[])
               )
             ) AS ok`, [student.id, instituteId, student.batch_id || null, teacher.batchIds]);
                    if (!studentBatchRes.rows[0]?.ok) {
                        res.status(403).json({
                            success: false,
                            message: 'Permission denied: student is outside your allocated batches.',
                        });
                        return;
                    }
                    if (subject_name && subject_name.trim()) {
                        const subRes = await db_1.default.query(`SELECT id FROM public.subjects
               WHERE institute_id = $1::uuid AND LOWER(TRIM(name)) = LOWER(TRIM($2)) AND id = ANY($3::uuid[])
               LIMIT 1`, [instituteId, subject_name, teacher.subjectIds]);
                        if (!subRes.rows[0]) {
                            res.status(403).json({
                                success: false,
                                message: 'Permission denied: subject is outside your allocated subjects.',
                            });
                            return;
                        }
                    }
                    else {
                        res.status(403).json({
                            success: false,
                            message: 'Permission denied: subject is required and must be within your allocated subjects.',
                        });
                        return;
                    }
                }
            }
            const isAbsent = result_status === 'absent' || obtained_marks === null || obtained_marks === undefined;
            const gradeRules = await (0, gradeService_1.getActiveGradeRules)(instituteId);
            const computed = isAbsent
                ? { grade: 'AB', status: 'absent' }
                : computeGrade(Math.min(Number(obtained_marks), max_marks), max_marks, undefined, gradeRules);
            await db_1.default.query(`INSERT INTO public.student_exam_results (
           institute_id, student_id, course_id, batch_id, exam_name, subject_name,
           exam_date, max_marks, obtained_marks, grade, result_status, remarks, recorded_by
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, NULLIF($6, ''),
           $7::date, $8, $9, $10, $11, NULLIF($12, ''), $13::uuid
         )`, [
                instituteId,
                student.id,
                student.course_id,
                student.batch_id,
                exam_name,
                subject_name,
                exam_date,
                max_marks,
                isAbsent ? null : obtained_marks,
                computed.grade,
                result_status || computed.status,
                remarks,
                staffId,
            ]);
            res.status(201).json({ success: true, message: 'Exam result recorded.' });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not record student exam result');
            res.status(500).json({ success: false, message: 'Unable to record exam result' });
        }
    },
    listAttendance: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isInstitutionAdmin) {
            res.status(403).json({ success: false, message: 'Use the role-specific attendance register to view student attendance.' });
            return;
        }
        const batchId = typeof req.query.batch_id === 'string' && uuidSchema.safeParse(req.query.batch_id).success
            ? req.query.batch_id
            : null;
        const courseId = typeof req.query.course_id === 'string' && uuidSchema.safeParse(req.query.course_id).success
            ? req.query.course_id
            : null;
        const branchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
            ? req.query.branch_id
            : null;
        const attendanceDate = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
            ? req.query.date
            : new Date().toISOString().slice(0, 10);
        try {
            await (0, ensureBranchSchema_1.ensureBranchSchema)();
            const scope = (0, userScope_1.getUserScope)(req);
            if (scope.isBranchRestricted && branchId && !scope.branchIds.includes(branchId)) {
                res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                return;
            }
            const rosterParams = [instituteId, attendanceDate, batchId, courseId];
            let rosterScopeSql = '';
            if (scope.isBranchRestricted && scope.branchIds.length === 0) {
                rosterScopeSql += ' AND FALSE';
            }
            else if (scope.isBatchRestricted && scope.batchIds.length === 0) {
                rosterScopeSql += ' AND FALSE';
            }
            else if (scope.isBranchRestricted || scope.isBatchRestricted) {
                const includeMain = scope.isBranchRestricted
                    ? await (0, ensureBranchSchema_1.doesScopeIncludeMainBranch)(db_1.default, instituteId, scope.branchIds)
                    : true;
                let brIdx = null;
                let btIdx = null;
                if (scope.isBranchRestricted) {
                    rosterParams.push(scope.branchIds);
                    brIdx = rosterParams.length;
                }
                if (scope.isBatchRestricted) {
                    rosterParams.push(scope.batchIds);
                    btIdx = rosterParams.length;
                }
                const primaryParts = [];
                const enrParts = [];
                if (brIdx !== null) {
                    primaryParts.push(includeMain
                        ? `(s.branch_id = ANY($${brIdx}::uuid[]) OR s.branch_id IS NULL)`
                        : `s.branch_id = ANY($${brIdx}::uuid[])`);
                    const effBr = `COALESCE(se_sc.branch_id, eb_sc.branch_id, s.branch_id)`;
                    enrParts.push(includeMain
                        ? `(${effBr} = ANY($${brIdx}::uuid[]) OR ${effBr} IS NULL)`
                        : `${effBr} = ANY($${brIdx}::uuid[])`);
                }
                if (btIdx !== null) {
                    primaryParts.push(`s.batch_id = ANY($${btIdx}::uuid[])`);
                    enrParts.push(`se_sc.batch_id = ANY($${btIdx}::uuid[])`);
                }
                rosterScopeSql += ` AND (
          (${primaryParts.join(' AND ')})
          OR EXISTS (
            SELECT 1 FROM public.student_enrollments se_sc
            LEFT JOIN public.batches eb_sc ON eb_sc.id = se_sc.batch_id
            WHERE se_sc.student_id = s.id AND se_sc.institute_id = s.institute_id AND LOWER(COALESCE(se_sc.status, 'active')) = 'active'
              AND ${enrParts.join(' AND ')}
          )
        )`;
            }
            if (branchId) {
                rosterParams.push(branchId);
                rosterScopeSql += ` AND s.branch_id = $${rosterParams.length}::uuid`;
            }
            const studentsRes = await db_1.default.query(`SELECT s.id, s.student_id, s.name, s.roll_number, s.phone, s.photo_url,
                s.branch_id, br.name AS branch_name,
                s.course_id, c.name AS course_name, s.batch_id, b.name AS batch_name,
                sa.status AS attendance_status, sa.remarks AS attendance_remarks
         FROM public.students s
         LEFT JOIN public.branches br ON br.id = s.branch_id
         LEFT JOIN public.courses c ON c.id = s.course_id
         LEFT JOIN public.batches b ON b.id = s.batch_id
         LEFT JOIN public.student_attendance sa
           ON sa.student_id = s.id
          AND sa.institute_id = s.institute_id
          AND sa.attendance_date = $2::date
          AND ($3::uuid IS NULL OR sa.batch_id = $3::uuid OR sa.batch_id IS NULL)
         WHERE s.institute_id = $1::uuid
           AND LOWER(COALESCE(s.status, 'active')) = 'active'
           ${rosterScopeSql}
           AND ($3::uuid IS NULL OR s.batch_id = $3::uuid OR EXISTS (
             SELECT 1 FROM public.student_enrollments se
             WHERE se.student_id = s.id AND se.batch_id = $3::uuid AND se.status = 'active'
           ))
           AND ($4::uuid IS NULL OR s.course_id = $4::uuid OR EXISTS (
             SELECT 1 FROM public.student_enrollments se
             WHERE se.student_id = s.id AND se.course_id = $4::uuid AND se.status = 'active'
           ))
         ORDER BY COALESCE(s.roll_number, s.student_id, s.name) ASC`, rosterParams);
            const histParams = [instituteId, batchId, courseId];
            let histScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(sa.branch_id, s.branch_id)', histParams);
            histScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(sa.batch_id, s.batch_id)', histParams);
            if (branchId) {
                histParams.push(branchId);
                histScopeSql += ` AND COALESCE(sa.branch_id, s.branch_id) = $${histParams.length}::uuid`;
            }
            const historyRes = await db_1.default.query(`SELECT sa.id, sa.attendance_date, sa.status, sa.remarks,
                s.id AS student_uuid, s.student_id AS student_code, s.name AS student_name, s.roll_number,
                COALESCE(sa.branch_id, s.branch_id) AS branch_id, br.name AS branch_name,
                c.name AS course_name, b.name AS batch_name
         FROM public.student_attendance sa
         JOIN public.students s ON s.id = sa.student_id
         LEFT JOIN public.branches br ON br.id = COALESCE(sa.branch_id, s.branch_id)
         LEFT JOIN public.courses c ON c.id = sa.course_id
         LEFT JOIN public.batches b ON b.id = sa.batch_id
         WHERE sa.institute_id = $1::uuid
           AND ($2::uuid IS NULL OR sa.batch_id = $2::uuid)
           AND ($3::uuid IS NULL OR sa.course_id = $3::uuid)
           ${histScopeSql}
         ORDER BY sa.attendance_date DESC, s.name ASC
         LIMIT 200`, histParams);
            const branchSummaryRes = await db_1.default.query(`SELECT
           COALESCE(sa.branch_id, s.branch_id) AS branch_id,
           COALESCE(br.name, 'Main / Unassigned') AS branch_name,
           COUNT(*)::int AS total_marked,
           COUNT(*) FILTER (WHERE LOWER(sa.status) = 'present')::int AS present_count,
           COUNT(*) FILTER (WHERE LOWER(sa.status) = 'late')::int AS late_count,
           COUNT(*) FILTER (WHERE LOWER(sa.status) = 'absent')::int AS absent_count
         FROM public.student_attendance sa
         JOIN public.students s ON s.id = sa.student_id
         LEFT JOIN public.branches br ON br.id = COALESCE(sa.branch_id, s.branch_id)
         WHERE sa.institute_id = $1::uuid
           AND ($2::uuid IS NULL OR sa.batch_id = $2::uuid)
           AND ($3::uuid IS NULL OR sa.course_id = $3::uuid)
           ${histScopeSql}
         GROUP BY COALESCE(sa.branch_id, s.branch_id), COALESCE(br.name, 'Main / Unassigned')
         ORDER BY total_marked DESC`, histParams);
            const byBranch = branchSummaryRes.rows.map((r) => {
                const total = Number(r.total_marked) || 0;
                const attended = (Number(r.present_count) || 0) + (Number(r.late_count) || 0);
                return {
                    ...r,
                    attendance_rate: total > 0 ? Math.round((attended / total) * 100 * 10) / 10 : 0,
                };
            });
            res.status(200).json({
                success: true,
                data: {
                    date: attendanceDate,
                    roster: studentsRes.rows,
                    recent_history: historyRes.rows,
                    by_branch: byBranch,
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not list attendance');
            res.status(500).json({
                success: false,
                message: 'Unable to retrieve attendance roster',
            });
        }
    },
    markBulkAttendance: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        if (!(0, attendanceAccess_1.getAttendanceAccess)(req).isInstitutionAdmin) {
            res.status(403).json({ success: false, message: 'Use the role-specific attendance register to mark student attendance.' });
            return;
        }
        const parsedBody = bulkAttendanceSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid attendance payload',
            });
            return;
        }
        const { attendance_date, batch_id, course_id, entries } = parsedBody.data;
        const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(db_1.default, instituteId);
        const allowPastDays = Number(instituteConfig.attendance_settings.allow_past_edit_days ?? 7);
        if (isPastAttendanceEditBlocked(attendance_date, allowPastDays)) {
            res.status(400).json({
                success: false,
                message: `Attendance can only be edited up to ${allowPastDays} days in the past (configured in System Settings).`,
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await (0, ensureBranchSchema_1.ensureBranchSchema)();
            const scope = (0, userScope_1.getUserScope)(req);
            await client.query('BEGIN');
            for (const entry of entries) {
                const studentRes = await client.query(`SELECT id, branch_id, course_id, batch_id FROM public.students WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [entry.student_id, instituteId]);
                const st = studentRes.rows[0];
                if (!st)
                    continue;
                const canAccess = await (0, userScope_1.canAccessScopedRecord)(client, instituteId, scope, st.branch_id, batch_id || st.batch_id);
                if (!canAccess) {
                    await client.query('ROLLBACK');
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: cannot mark attendance for students outside your assigned branch or batch.',
                    });
                    return;
                }
                await client.query(`INSERT INTO public.student_attendance (
             institute_id, student_id, branch_id, course_id, batch_id, attendance_date, status, remarks, marked_by
           ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::date, $7, NULLIF($8, ''), $9::uuid)
           ON CONFLICT (
             institute_id, student_id, attendance_date,
             (COALESCE(batch_id, '00000000-0000-0000-0000-000000000000'::uuid)),
             (COALESCE(subject_id, '00000000-0000-0000-0000-000000000000'::uuid))
           )
           DO UPDATE SET
             branch_id = COALESCE(EXCLUDED.branch_id, student_attendance.branch_id),
             course_id = COALESCE(EXCLUDED.course_id, student_attendance.course_id),
             batch_id = COALESCE(EXCLUDED.batch_id, student_attendance.batch_id),
             status = EXCLUDED.status,
             remarks = EXCLUDED.remarks,
             marked_by = EXCLUDED.marked_by,
             updated_at = NOW()`, [
                    instituteId,
                    st.id,
                    st.branch_id,
                    course_id || st.course_id,
                    batch_id || st.batch_id,
                    attendance_date,
                    entry.status,
                    entry.remarks || '',
                    staffId,
                ]);
            }
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: `Attendance saved for ${entries.length} students.`,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not save bulk attendance');
            res.status(500).json({ success: false, message: 'Unable to save attendance' });
        }
        finally {
            client.release();
        }
    },
    createExamDraft: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedBody = examDraftSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam details',
            });
            return;
        }
        try {
            await Promise.all([ensureExamDraftTable(), (0, ensureBranchSchema_1.ensureBranchSchema)()]);
            await (0, examFormatService_1.ensureDefaultExamFormats)(instituteId);
            const { title, course_id, branch_ids: requestedBranchIds, exam_type_id, exam_format_id, settings } = parsedBody.data;
            const scope = (0, userScope_1.getUserScope)(req);
            if ((0, userScope_1.isUserScopeRestricted)(req)) {
                if (scope.isCourseRestricted && !scope.courseIds.includes(course_id)) {
                    res.status(403).json({ success: false, message: 'Permission denied for this course.' });
                    return;
                }
                const shared = await hasOutOfScopeBatchesForCourse(db_1.default, instituteId, course_id, scope);
                if (shared) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot create a course-wide exam draft shared outside your scope.' });
                    return;
                }
            }
            const resolvedBranches = resolveExamBranchIds(req, requestedBranchIds);
            if (resolvedBranches.error) {
                res.status(403).json({ success: false, message: resolvedBranches.error });
                return;
            }
            const branch_ids = resolvedBranches.branchIds;
            const [courseResult, categoryResult, formatResult] = await Promise.all([
                db_1.default.query(`SELECT name FROM public.courses
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [course_id, instituteId]),
                db_1.default.query(`SELECT name, academic_year, total_marks, pass_marks
           FROM public.institute_exam_types
           WHERE id = $1::uuid AND institute_id = $2::uuid AND status = 'active'`, [exam_type_id, instituteId]),
                db_1.default.query(`SELECT id
           FROM public.institute_exam_formats
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [exam_format_id, instituteId]),
            ]);
            const course = courseResult.rows[0];
            const category = categoryResult.rows[0];
            const format = formatResult.rows[0];
            if (!course) {
                res.status(400).json({ success: false, message: 'Selected course is unavailable' });
                return;
            }
            if (!category) {
                res.status(400).json({
                    success: false,
                    message: 'Selected examination is unavailable',
                });
                return;
            }
            if (!format) {
                res.status(400).json({
                    success: false,
                    message: 'Selected exam type is unavailable',
                });
                return;
            }
            if (!(await areActiveExamBranches(db_1.default, instituteId, branch_ids))) {
                res.status(400).json({
                    success: false,
                    message: 'One or more selected branches are unavailable',
                });
                return;
            }
            const result = await db_1.default.query(`INSERT INTO public.student_exam_drafts
           (institute_id, title, exam_type_id, exam_format_id, course_id, branch_ids, exam_status,
            calculate_percentage, enable_student_ranking, grading_system,
            allow_supplementary_exam, result_publishing, created_by)
         VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5::uuid, $6::uuid[], $7,
                 $8, $9, $10, $11, $12, $13::uuid)
         RETURNING id, title, exam_type_id, exam_format_id, course_id, branch_ids, exam_status,
                   calculate_percentage, enable_student_ranking, grading_system,
                   allow_supplementary_exam, result_publishing, created_at`, [
                instituteId,
                title,
                exam_type_id,
                exam_format_id,
                course_id,
                branch_ids,
                'inactive',
                settings.calculate_percentage,
                settings.enable_student_ranking,
                settings.grading_system,
                settings.allow_supplementary_exam,
                settings.result_publishing,
                staffId || null,
            ]);
            res.status(201).json({
                success: true,
                data: {
                    ...result.rows[0],
                    settings,
                    exam_category_name: category.name,
                    academic_year: category.academic_year,
                    course_name: course.name,
                    max_marks: Number(category.total_marks),
                    passing_marks: Number(category.pass_marks),
                    status: 'draft',
                },
                message: 'Exam created. Schedule its subjects when you are ready.',
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not create exam draft');
            res.status(500).json({ success: false, message: 'Unable to create exam' });
        }
    },
    getExamDraft: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedDraftId = uuidSchema.safeParse(req.params.draftId);
        if (!parsedDraftId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        try {
            await ensureExamDraftTable();
            const result = await db_1.default.query(`SELECT draft.id, draft.title, draft.exam_type_id, draft.exam_format_id,
                draft.course_id, draft.branch_ids, draft.exam_status, draft.created_at,
                jsonb_build_object(
                  'calculate_percentage', draft.calculate_percentage,
                  'enable_student_ranking', draft.enable_student_ranking,
                  'grading_system', draft.grading_system,
                  'allow_supplementary_exam', draft.allow_supplementary_exam,
                  'result_publishing', draft.result_publishing
                ) AS settings,
                exam_type.name AS exam_category_name, exam_type.academic_year,
                exam_type.total_marks AS max_marks, exam_type.pass_marks AS passing_marks,
                course.name AS course_name, 'draft'::text AS status
         FROM public.student_exam_drafts AS draft
         JOIN public.courses AS course
           ON course.id = draft.course_id AND course.institute_id = draft.institute_id
         JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = draft.exam_type_id AND exam_type.institute_id = draft.institute_id
         WHERE draft.id = $1::uuid AND draft.institute_id = $2::uuid`, [parsedDraftId.data, instituteId]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: 'Exam draft not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            if (scope.isCourseRestricted && !scope.courseIds.includes(result.rows[0].course_id)) {
                res.status(403).json({ success: false, message: 'Permission denied for this exam draft.' });
                return;
            }
            if (scope.isBatchRestricted || scope.isBranchRestricted) {
                const hasVisibleBatch = await db_1.default.query(`SELECT EXISTS (
             SELECT 1 FROM public.batches
             WHERE institute_id = $1::uuid AND course_id = $2::uuid
               ${scope.isBatchRestricted ? `AND id = ANY($3::uuid[])` : ''}
           ) AS ok`, scope.isBatchRestricted ? [instituteId, result.rows[0].course_id, scope.batchIds] : [instituteId, result.rows[0].course_id]);
                if (!hasVisibleBatch.rows[0]?.ok) {
                    res.status(403).json({ success: false, message: 'Permission denied for this exam draft.' });
                    return;
                }
            }
            res.json({ success: true, data: result.rows[0] });
        }
        catch (error) {
            logger.error({ error, instituteId, draftId: parsedDraftId.data }, 'Could not load exam draft');
            res.status(500).json({ success: false, message: 'Unable to load exam' });
        }
    },
    updateExamDraft: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedDraftId = uuidSchema.safeParse(req.params.draftId);
        const parsedBody = examDraftSchema.safeParse(req.body);
        if (!parsedDraftId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam details',
            });
            return;
        }
        try {
            await Promise.all([ensureExamDraftTable(), (0, ensureBranchSchema_1.ensureBranchSchema)()]);
            await (0, examFormatService_1.ensureDefaultExamFormats)(instituteId);
            const { title, course_id, branch_ids: requestedBranchIds, exam_type_id, exam_format_id, settings } = parsedBody.data;
            const scope = (0, userScope_1.getUserScope)(req);
            if ((0, userScope_1.isUserScopeRestricted)(req)) {
                if (scope.isCourseRestricted && !scope.courseIds.includes(course_id)) {
                    res.status(403).json({ success: false, message: 'Permission denied for this course.' });
                    return;
                }
                const shared = await hasOutOfScopeBatchesForCourse(db_1.default, instituteId, course_id, scope);
                if (shared) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot create a course-wide exam draft shared outside your scope.' });
                    return;
                }
            }
            const resolvedBranches = resolveExamBranchIds(req, requestedBranchIds);
            if (resolvedBranches.error) {
                res.status(403).json({ success: false, message: resolvedBranches.error });
                return;
            }
            const branch_ids = resolvedBranches.branchIds;
            const [courseResult, categoryResult, formatResult] = await Promise.all([
                db_1.default.query(`SELECT name FROM public.courses
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [course_id, instituteId]),
                db_1.default.query(`SELECT name, academic_year, total_marks, pass_marks
           FROM public.institute_exam_types
           WHERE id = $1::uuid AND institute_id = $2::uuid AND status = 'active'`, [exam_type_id, instituteId]),
                db_1.default.query(`SELECT id
           FROM public.institute_exam_formats
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [exam_format_id, instituteId]),
            ]);
            const course = courseResult.rows[0];
            const category = categoryResult.rows[0];
            const format = formatResult.rows[0];
            if (!course) {
                res.status(400).json({ success: false, message: 'Selected course is unavailable' });
                return;
            }
            if (!category) {
                res.status(400).json({
                    success: false,
                    message: 'Selected examination is unavailable',
                });
                return;
            }
            if (!format) {
                res.status(400).json({
                    success: false,
                    message: 'Selected exam type is unavailable',
                });
                return;
            }
            if (!(await areActiveExamBranches(db_1.default, instituteId, branch_ids))) {
                res.status(400).json({
                    success: false,
                    message: 'One or more selected branches are unavailable',
                });
                return;
            }
            const result = await db_1.default.query(`UPDATE public.student_exam_drafts
         SET title = $3, exam_type_id = $4::uuid, exam_format_id = $5::uuid,
             course_id = $6::uuid, branch_ids = $7::uuid[], exam_status = 'inactive',
             calculate_percentage = $8, enable_student_ranking = $9,
             grading_system = $10, allow_supplementary_exam = $11,
             result_publishing = $12, updated_at = now()
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING id, title, exam_type_id, exam_format_id, course_id, branch_ids, exam_status,
                   calculate_percentage, enable_student_ranking, grading_system,
                   allow_supplementary_exam, result_publishing, created_at`, [
                parsedDraftId.data,
                instituteId,
                title,
                exam_type_id,
                exam_format_id,
                course_id,
                branch_ids,
                settings.calculate_percentage,
                settings.enable_student_ranking,
                settings.grading_system,
                settings.allow_supplementary_exam,
                settings.result_publishing,
            ]);
            if (result.rows.length === 0) {
                res.status(404).json({ success: false, message: 'Exam draft not found' });
                return;
            }
            res.json({
                success: true,
                data: {
                    ...result.rows[0],
                    settings,
                    exam_category_name: category.name,
                    academic_year: category.academic_year,
                    course_name: course.name,
                    max_marks: Number(category.total_marks),
                    passing_marks: Number(category.pass_marks),
                    status: 'draft',
                },
                message: 'Exam updated.',
            });
        }
        catch (error) {
            logger.error({ error, instituteId, draftId: parsedDraftId.data }, 'Could not update exam draft');
            res.status(500).json({ success: false, message: 'Unable to update exam' });
        }
    },
    updateExamDetails: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = examDraftSchema.safeParse(req.body);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam details',
            });
            return;
        }
        try {
            await Promise.all([ensureExamDraftTable(), (0, ensureBranchSchema_1.ensureBranchSchema)()]);
            await (0, examFormatService_1.ensureDefaultExamFormats)(instituteId);
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not prepare scheduled exam details update');
            res.status(500).json({ success: false, message: 'Unable to update exam' });
            return;
        }
        const { title, course_id, branch_ids: requestedBranchIds, exam_type_id, exam_format_id, settings, } = parsedBody.data;
        const resolvedBranches = resolveExamBranchIds(req, requestedBranchIds);
        if (resolvedBranches.error) {
            res.status(403).json({ success: false, message: resolvedBranches.error });
            return;
        }
        const branchIds = resolvedBranches.branchIds;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const currentResult = await client.query(`SELECT title, course_id, branch_id, branch_ids, batch_id, exam_type_id, grading_system
         FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid
         FOR UPDATE`, [parsedExamId.data, instituteId]);
            const currentExam = currentResult.rows[0];
            if (!currentExam) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const currentAccess = await assertExamScopeAccess(client, instituteId, req, { id: parsedExamId.data, course_id: currentExam.course_id, batch_id: currentExam.batch_id }, { requireUnsharedBatch: true });
            if (!currentAccess.ok) {
                await client.query('ROLLBACK');
                res.status(currentAccess.status || 403).json({ success: false, message: currentAccess.message || 'Permission denied.' });
                return;
            }
            if (course_id && course_id !== currentExam.course_id) {
                const targetAccess = await assertExamScopeAccess(client, instituteId, req, { course_id, batch_id: currentExam.batch_id }, { requireUnsharedBatch: true });
                if (!targetAccess.ok) {
                    await client.query('ROLLBACK');
                    res.status(targetAccess.status || 403).json({ success: false, message: targetAccess.message || 'Permission denied.' });
                    return;
                }
            }
            const groupResult = await client.query(`SELECT id, exam_date::text AS exam_date
         FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid
           AND branch_id IS NOT DISTINCT FROM $6::uuid
           AND branch_ids IS NOT DISTINCT FROM $7::uuid[]
         FOR UPDATE`, [
                instituteId,
                currentExam.title,
                currentExam.course_id,
                currentExam.batch_id,
                currentExam.exam_type_id,
                currentExam.branch_id,
                currentExam.branch_ids || [],
            ]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data)) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            const [courseResult, categoryResult, formatResult, resultCount] = await Promise.all([
                client.query(`SELECT id FROM public.courses
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [course_id, instituteId]),
                client.query(`SELECT id
           FROM public.institute_exam_types
           WHERE id = $1::uuid AND institute_id = $2::uuid
             AND (status = 'active' OR id = $3::uuid)`, [exam_type_id, instituteId, currentExam.exam_type_id]),
                client.query(`SELECT id FROM public.institute_exam_formats
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [exam_format_id, instituteId]),
                client.query(`SELECT COUNT(*)::int AS count
           FROM public.student_exam_results
           WHERE exam_id = ANY($1::uuid[]) AND institute_id = $2::uuid`, [examIds, instituteId]),
            ]);
            if (courseResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Selected course is unavailable' });
                return;
            }
            if (categoryResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected examination is unavailable',
                });
                return;
            }
            if (formatResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected exam type is unavailable',
                });
                return;
            }
            if (!(await areActiveExamBranches(client, instituteId, branchIds))) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'One or more selected branches are unavailable',
                });
                return;
            }
            const hasResults = Number(resultCount.rows[0]?.count || 0) > 0;
            const hasChangedGradingConfiguration = currentExam.course_id !== course_id ||
                currentExam.exam_type_id !== exam_type_id ||
                JSON.stringify([...(currentExam.branch_ids?.length
                        ? currentExam.branch_ids
                        : currentExam.branch_id
                            ? [currentExam.branch_id]
                            : [])].sort()) !== JSON.stringify([...branchIds].sort());
            if (hasResults &&
                (hasChangedGradingConfiguration ||
                    settings.grading_system !== currentExam.grading_system)) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Course, examination, and grading system cannot be changed after student marks are recorded.',
                });
                return;
            }
            if (currentExam.batch_id) {
                const batchResult = await client.query(`SELECT id FROM public.batches
           WHERE id = $1::uuid AND institute_id = $2::uuid AND course_id = $3::uuid`, [currentExam.batch_id, instituteId, course_id]);
                if (batchResult.rows.length === 0) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'The current batch is not available for the selected course.',
                    });
                    return;
                }
            }
            const subjectAssignmentResult = await client.query(`SELECT
           COUNT(*) FILTER (WHERE exam.subject_id IS NOT NULL)::int AS subject_count,
           COUNT(*) FILTER (
             WHERE exam.subject_id IS NOT NULL AND EXISTS (
               SELECT 1
               FROM public.course_subjects AS course_subject
               WHERE course_subject.subject_id = exam.subject_id
                 AND course_subject.course_id = $2::uuid
                 AND course_subject.institute_id = $3::uuid
             )
           )::int AS assigned_count
         FROM public.student_exams AS exam
         WHERE exam.id = ANY($1::uuid[])`, [examIds, course_id, instituteId]);
            const subjectCounts = subjectAssignmentResult.rows[0];
            if (subjectCounts && subjectCounts.subject_count !== subjectCounts.assigned_count) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'The selected course does not contain every subject in this exam.',
                });
                return;
            }
            if (currentExam.course_id !== course_id) {
                const dates = [...new Set(groupResult.rows.map(row => row.exam_date).filter(Boolean))];
                if (dates.length > 0) {
                    const conflictingExam = await client.query(`SELECT id
             FROM public.student_exams
             WHERE institute_id = $1::uuid
               AND course_id = $2::uuid
               AND ($3::uuid IS NULL OR batch_id IS NULL OR batch_id = $3::uuid)
               AND exam_date = ANY($4::date[])
               AND id <> ALL($5::uuid[])
             LIMIT 1`, [instituteId, course_id, currentExam.batch_id, dates, examIds]);
                    if (conflictingExam.rows.length > 0) {
                        await client.query('ROLLBACK');
                        res.status(409).json({
                            success: false,
                            message: 'Another exam is already scheduled for the selected course and batch on one of these dates.',
                        });
                        return;
                    }
                }
            }
            const updated = await client.query(`UPDATE public.student_exams
         SET title = $3, course_id = $4::uuid, exam_type_id = $5::uuid,
             exam_format_id = $6::uuid,
             calculate_percentage = $7, enable_student_ranking = $8,
             grading_system = $9, allow_supplementary_exam = $10,
             result_publishing = $11, branch_ids = $12::uuid[],
             branch_id = CASE WHEN cardinality($12::uuid[]) = 1 THEN $12[1] ELSE NULL END
         WHERE id = ANY($1::uuid[]) AND institute_id = $2::uuid`, [
                examIds,
                instituteId,
                title,
                course_id,
                exam_type_id,
                exam_format_id,
                settings.calculate_percentage,
                settings.enable_student_ranking,
                settings.grading_system,
                settings.allow_supplementary_exam,
                settings.result_publishing,
                branchIds,
            ]);
            if (title !== currentExam.title) {
                await client.query(`UPDATE public.student_exam_results
           SET exam_name = $2, updated_at = NOW()
           WHERE exam_id = ANY($1::uuid[]) AND institute_id = $3::uuid`, [examIds, title, instituteId]);
            }
            await client.query('COMMIT');
            res.json({
                success: true,
                data: { id: parsedExamId.data, updated_count: updated.rowCount || examIds.length },
                message: 'Exam details updated. Subject schedules were preserved.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update scheduled exam details');
            res.status(500).json({ success: false, message: 'Unable to update exam' });
        }
        finally {
            client.release();
        }
    },
    deleteExamDraft: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedDraftId = uuidSchema.safeParse(req.params.draftId);
        if (!parsedDraftId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        try {
            await ensureExamDraftTable();
            await (0, examConfigurationService_1.ensureExamConfigurationTable)();
            const client = await db_1.default.connect();
            try {
                await client.query('BEGIN');
                const draftResult = await client.query(`SELECT draft.id, draft.title, draft.course_id, draft.exam_type_id,
                  exam_type.academic_year
           FROM public.student_exam_drafts AS draft
           JOIN public.institute_exam_types AS exam_type
             ON exam_type.id = draft.exam_type_id
            AND exam_type.institute_id = draft.institute_id
           WHERE draft.id = $1::uuid AND draft.institute_id = $2::uuid
           FOR UPDATE OF draft`, [parsedDraftId.data, instituteId]);
                const draft = draftResult.rows[0];
                if (!draft) {
                    await client.query('ROLLBACK');
                    res.status(404).json({ success: false, message: 'Exam draft not found' });
                    return;
                }
                const scope = (0, userScope_1.getUserScope)(req);
                if ((0, userScope_1.isUserScopeRestricted)(req)) {
                    if ((scope.isCourseRestricted && !scope.courseIds.includes(draft.course_id)) ||
                        (await hasOutOfScopeBatchesForCourse(client, instituteId, draft.course_id, scope))) {
                        await client.query('ROLLBACK');
                        res.status(403).json({ success: false, message: 'Permission denied: cannot delete a course-wide exam draft shared outside your scope.' });
                        return;
                    }
                }
                await client.query(`DELETE FROM public.student_exam_drafts
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedDraftId.data, instituteId]);
                await (0, examConfigurationService_1.deleteExamConfigurationsForExam)(client, {
                    institute_id: instituteId,
                    exam_title: draft.title,
                    academic_year: draft.academic_year,
                    course_id: draft.course_id,
                    exam_type_id: draft.exam_type_id,
                });
                await client.query('COMMIT');
            }
            catch (error) {
                await client.query('ROLLBACK').catch(() => undefined);
                throw error;
            }
            finally {
                client.release();
            }
            res.json({
                success: true,
                data: { id: parsedDraftId.data },
                message: 'Exam draft deleted.',
            });
        }
        catch (error) {
            logger.error({ error, instituteId, draftId: parsedDraftId.data }, 'Could not delete exam draft');
            res.status(500).json({ success: false, message: 'Unable to delete exam' });
        }
    },
    studentExaminationSchedules: async (req, res) => {
        const identity = getStudentPortalIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            await Promise.all([(0, ensureBranchSchema_1.ensureBranchSchema)(), ensureExamDraftTable(), ensureExamEnrollmentTables()]);
            const result = await db_1.default.query(`SELECT exam.id, exam.title, exam.exam_date::text AS exam_date,
                exam.start_time::text AS start_time, exam.end_time::text AS end_time,
                exam.duration_minutes, exam.room, exam.invigilator,
                exam.max_marks, exam.passing_marks, exam.status, exam.exam_status,
                exam.course_id, exam.branch_id, exam.branch_ids,
                exam.exam_type_id, course.name AS course_name,
                exam.batch_id, batch.name AS batch_name,
                COALESCE(exam.subject_name, subject.name, 'Subject') AS subject_name,
                subject.code AS subject_code,
                exam_type.name AS exam_category_name,
                exam_type.academic_year
         FROM public.student_exams exam
         LEFT JOIN public.courses course
           ON course.id = exam.course_id AND course.institute_id = exam.institute_id
         LEFT JOIN public.batches batch
           ON batch.id = exam.batch_id AND batch.institute_id = exam.institute_id
         LEFT JOIN public.subjects subject
           ON subject.id = exam.subject_id AND subject.institute_id = exam.institute_id
         LEFT JOIN public.institute_exam_types exam_type
           ON exam_type.id = exam.exam_type_id AND exam_type.institute_id = exam.institute_id
         WHERE exam.institute_id = $1::uuid
           AND LOWER(BTRIM(exam.status)) IN ('scheduled', 'published', 'completed', 'cancelled', 'canceled')
           AND (
           EXISTS (
             SELECT 1
             FROM public.students student
             JOIN public.student_enrollments enrollment
               ON enrollment.student_id = student.id
              AND enrollment.institute_id = student.institute_id
              AND enrollment.course_id = exam.course_id
               AND LOWER(COALESCE(enrollment.status, 'active')) = 'active'
             LEFT JOIN public.batches enrolled_batch
               ON enrolled_batch.id = enrollment.batch_id
              AND enrolled_batch.institute_id = student.institute_id
             LEFT JOIN public.applications student_application
               ON student_application.id = student.application_id
              AND student_application.institute_id = student.institute_id
              AND LOWER(student_application.status) IN ('approved', 'admitted')
             WHERE student.institute_id = exam.institute_id
               AND (
                 student.applicant_id = $2::uuid
                 OR ($3::uuid IS NOT NULL AND student.application_id = $3::uuid)
               )
               AND LOWER(COALESCE(student.status, 'active')) = 'active'
               AND (
                 exam.batch_id IS NULL
                 OR COALESCE(enrollment.batch_id, student.batch_id) = exam.batch_id
               )
               AND (
                 (
                   cardinality(exam.branch_ids) > 0
                   AND COALESCE(
                     enrollment.branch_id,
                     enrolled_batch.branch_id,
                     student.branch_id,
                     student_application.branch_id
                   ) = ANY(exam.branch_ids)
                 )
                 OR (
                   cardinality(exam.branch_ids) = 0
                   AND (
                     exam.branch_id IS NULL
                     OR exam.branch_id = COALESCE(
                       enrollment.branch_id,
                       enrolled_batch.branch_id,
                       student.branch_id,
                       student_application.branch_id
                     )
                   )
                 )
               )
           )
           OR EXISTS (
             SELECT 1
             FROM public.students student
             JOIN public.applications student_application
               ON student_application.institute_id = student.institute_id
              AND student_application.applicant_id = $2::uuid
              AND ($3::uuid IS NULL OR student_application.id = $3::uuid)
             LEFT JOIN LATERAL (
               SELECT enrolled_batch.batch_id
               FROM public.batch_students enrolled_batch
               WHERE enrolled_batch.application_id = student_application.id
                 AND enrolled_batch.institute_id = student_application.institute_id
                 AND LOWER(enrolled_batch.status) = 'active'
               ORDER BY enrolled_batch.updated_at DESC NULLS LAST, enrolled_batch.created_at DESC
               LIMIT 1
             ) current_batch ON true
             LEFT JOIN public.batches enrolled_batch
               ON enrolled_batch.id = COALESCE(current_batch.batch_id, student.batch_id, student_application.batch_id)
              AND enrolled_batch.institute_id = student.institute_id
             WHERE student.institute_id = exam.institute_id
               AND (
                 student.applicant_id = $2::uuid
                 OR ($3::uuid IS NOT NULL AND student.application_id = $3::uuid)
               )
               AND LOWER(COALESCE(student.status, 'active')) = 'active'
               AND LOWER(student_application.status) IN ('approved', 'admitted')
               AND COALESCE(student_application.course_id, enrolled_batch.course_id, student.course_id) = exam.course_id
               AND (
                 exam.batch_id IS NULL
                 OR COALESCE(current_batch.batch_id, student.batch_id, student_application.batch_id) = exam.batch_id
               )
               AND (
                 (
                   cardinality(exam.branch_ids) > 0
                   AND COALESCE(
                     enrolled_batch.branch_id,
                     student_application.branch_id,
                     student.branch_id
                   ) = ANY(exam.branch_ids)
                 )
                 OR (
                   cardinality(exam.branch_ids) = 0
                   AND (
                     exam.branch_id IS NULL
                     OR exam.branch_id = COALESCE(
                       enrolled_batch.branch_id,
                       student_application.branch_id,
                       student.branch_id
                     )
                   )
                 )
               )
           )
           )
         ORDER BY exam.exam_date ASC, exam.start_time ASC,
                  course.name, COALESCE(subject.name, exam.subject_name), exam.id`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student examination schedules');
            res.status(500).json({ success: false, message: 'Unable to load examination schedules' });
        }
    },
    studentAdmitCards: async (req, res) => {
        const identity = getStudentPortalIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            await Promise.all([
                (0, ensureBranchSchema_1.ensureBranchSchema)(),
                ensureExamDraftTable(),
                ensureExamEnrollmentTables(),
                ensureExamAdmitCardQrTable(),
                (0, admitCardAllocationService_1.ensureAdmitCardAvailabilityTable)(),
            ]);
            const examResult = await db_1.default.query(`SELECT exam.id::text AS exam_id, student.id::text AS student_id,
                exam.title, exam.course_id::text AS course_id,
                exam.branch_id::text AS branch_id, exam.branch_ids,
                exam.batch_id::text AS batch_id, exam.exam_type_id::text AS exam_type_id,
                COALESCE(exam_type.academic_year, '') AS academic_year,
                exam.exam_date::text AS exam_date,
                exam.start_time::text AS start_time, exam.end_time::text AS end_time,
                course.name AS course_name, batch.name AS batch_name,
                exam_type.name AS exam_category_name
         FROM public.students student
         JOIN public.student_exams exam
           ON exam.institute_id = student.institute_id
         LEFT JOIN public.courses course
           ON course.id = exam.course_id AND course.institute_id = exam.institute_id
         LEFT JOIN public.batches batch
           ON batch.id = exam.batch_id AND batch.institute_id = exam.institute_id
         LEFT JOIN public.institute_exam_types exam_type
           ON exam_type.id = exam.exam_type_id AND exam_type.institute_id = exam.institute_id
         WHERE student.institute_id = $1::uuid
           AND (
             student.applicant_id = $2::uuid
             OR ($3::uuid IS NOT NULL AND student.application_id = $3::uuid)
           )
           AND LOWER(COALESCE(student.status, 'active')) = 'active'
           AND exam.course_id IS NOT NULL
           AND exam.exam_type_id IS NOT NULL
           AND LOWER(exam.status) = 'scheduled'
           AND ${getExamStudentEligibilitySql('student', 6, 'exam.course_id', 'exam.batch_id', `CASE
                WHEN cardinality(exam.branch_ids) > 0 THEN exam.branch_ids
                WHEN exam.branch_id IS NOT NULL THEN ARRAY[exam.branch_id]::uuid[]
                ELSE NULL::uuid[]
              END`)}
           AND NOT EXISTS (
             SELECT 1
             FROM public.student_exam_enrollments AS rejected
             WHERE rejected.institute_id = student.institute_id
               AND rejected.exam_id = exam.id
               AND rejected.student_id = student.id
               AND COALESCE(rejected.status, 'enrolled') = 'rejected'
           )
         ORDER BY exam.title, exam.course_id, exam.batch_id, exam.exam_type_id,
                  exam.exam_date ASC NULLS LAST, exam.id`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            const groups = new Map();
            for (const exam of examResult.rows) {
                const key = (0, admitCardAllocationService_1.getExamGroupKey)(exam);
                if (!groups.has(key))
                    groups.set(key, exam);
            }
            const groupKeys = [...groups.keys()];
            if (groupKeys.length === 0) {
                res.status(200).json({ success: true, data: [] });
                return;
            }
            const availabilityResult = await db_1.default.query(`SELECT availability.exam_group_key, availability.allow_redownload
         FROM public.student_exam_admit_card_availability AS availability
         WHERE availability.institute_id = $1::uuid
           AND availability.exam_group_key = ANY($2::text[])
           AND ${admitCardAvailabilityPredicate}`, [identity.instituteId, groupKeys]);
            const availableSettings = new Map(availabilityResult.rows.map(settings => [settings.exam_group_key, settings]));
            const availableGroups = groupKeys.filter(key => availableSettings.has(key));
            for (const key of availableGroups) {
                const exam = groups.get(key);
                if (!exam)
                    throw new Error('Unable to find an eligible exam group.');
                const token = (0, node_crypto_1.randomBytes)(32).toString('base64url');
                await db_1.default.query(`INSERT INTO public.student_exam_admit_card_qr_tokens (
             institute_id, exam_id, exam_group_key, student_id, token, qr_payload
           )
           VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6)
           ON CONFLICT (institute_id, exam_group_key, student_id) DO NOTHING`, [
                    identity.instituteId,
                    exam.exam_id,
                    key,
                    exam.student_id,
                    token,
                    `/exam-admit-card/${token}`,
                ]);
            }
            let tokenRows = [];
            if (availableGroups.length > 0) {
                const firstGroupKey = availableGroups[0];
                const firstGroup = firstGroupKey ? groups.get(firstGroupKey) : undefined;
                if (!firstGroup)
                    throw new Error('Unable to find an eligible exam group.');
                const tokenResult = await db_1.default.query(`SELECT exam_group_key, token, downloaded_at
           FROM public.student_exam_admit_card_qr_tokens
           WHERE institute_id = $1::uuid
             AND student_id = $2::uuid
             AND exam_group_key = ANY($3::text[])`, [identity.instituteId, firstGroup.student_id, availableGroups]);
                tokenRows = tokenResult.rows;
            }
            const tokens = new Map(tokenRows.map(row => [row.exam_group_key, row]));
            const cards = [];
            for (const key of availableGroups) {
                const exam = groups.get(key);
                const settings = availableSettings.get(key);
                const token = tokens.get(key);
                if (!exam || !settings || !token) {
                    throw new Error('Unable to prepare the available admit card.');
                }
                if (!settings.allow_redownload && token.downloaded_at)
                    continue;
                cards.push({
                    exam_id: exam.exam_id,
                    exam_group_key: key,
                    token: token.token,
                    title: exam.title,
                    exam_date: exam.exam_date,
                    start_time: exam.start_time,
                    end_time: exam.end_time,
                    course_name: exam.course_name,
                    batch_name: exam.batch_name,
                    exam_category_name: exam.exam_category_name,
                    academic_year: exam.academic_year,
                });
            }
            res.status(200).json({ success: true, data: cards });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student admit cards');
            res.status(500).json({ success: false, message: 'Unable to load admit cards' });
        }
    },
    studentPublishedResults: async (req, res) => {
        const identity = getStudentPortalIdentity(req);
        if (!identity) {
            res.status(403).json({ success: false, message: 'A student session is required' });
            return;
        }
        try {
            await Promise.all([ensureExamDraftTable(), ensureExamEnrollmentTables()]);
            const result = await db_1.default.query(`SELECT calculated.exam_id, exam.title AS exam_title,
                exam.exam_date::text AS exam_date,
                course.name AS course_name, batch.name AS batch_name,
                exam_type.name AS exam_category_name, exam_type.academic_year,
                calculated.total_marks, calculated.max_marks, calculated.percentage,
                calculated.grade, calculated.result_status, calculated.rank,
                calculated.subject_count, calculated.attended_subject_count,
                calculated.absent_subject_count, calculated.calculated_at,
                calculated.published_at,
                COALESCE(subject_results.items, '[]'::jsonb) AS subject_results
         FROM public.students student
         JOIN public.student_exam_calculated_results calculated
           ON calculated.student_id = student.id
          AND calculated.institute_id = student.institute_id
          AND calculated.published_at IS NOT NULL
         JOIN public.student_exams exam
           ON exam.id = calculated.exam_id AND exam.institute_id = calculated.institute_id
         LEFT JOIN public.courses course
           ON course.id = exam.course_id AND course.institute_id = exam.institute_id
         LEFT JOIN public.batches batch
           ON batch.id = exam.batch_id AND batch.institute_id = exam.institute_id
         LEFT JOIN public.institute_exam_types exam_type
           ON exam_type.id = exam.exam_type_id AND exam_type.institute_id = exam.institute_id
         LEFT JOIN LATERAL (
           SELECT jsonb_agg(jsonb_build_object(
                    'exam_id', subject_exam.id,
                    'subject_name', COALESCE(subject_exam.subject_name, subject.name, 'Subject'),
                    'exam_date', subject_exam.exam_date::text,
                    'obtained_marks', subject_result.obtained_marks,
                    'max_marks', subject_exam.max_marks,
                    'grade', subject_result.grade,
                    'result_status', subject_result.result_status
                  ) ORDER BY subject_exam.exam_date ASC NULLS LAST,
                             COALESCE(subject.name, subject_exam.subject_name), subject_exam.id) AS items
           FROM public.student_exams subject_exam
           LEFT JOIN public.subjects subject
             ON subject.id = subject_exam.subject_id AND subject.institute_id = subject_exam.institute_id
           LEFT JOIN public.student_exam_results subject_result
             ON subject_result.exam_id = subject_exam.id
            AND subject_result.institute_id = subject_exam.institute_id
            AND subject_result.student_id = student.id
           WHERE subject_exam.institute_id = exam.institute_id
             AND subject_exam.title = exam.title
             AND subject_exam.course_id IS NOT DISTINCT FROM exam.course_id
             AND subject_exam.batch_id IS NOT DISTINCT FROM exam.batch_id
             AND subject_exam.exam_type_id IS NOT DISTINCT FROM exam.exam_type_id
             AND subject_exam.branch_id IS NOT DISTINCT FROM exam.branch_id
             AND subject_exam.branch_ids IS NOT DISTINCT FROM exam.branch_ids
         ) subject_results ON true
         WHERE student.institute_id = $1::uuid
           AND (
             student.applicant_id = $2::uuid
             OR ($3::uuid IS NOT NULL AND student.application_id = $3::uuid)
           )
         ORDER BY calculated.published_at DESC, exam.exam_date DESC, exam.title`, [identity.instituteId, identity.applicantId, identity.applicationId]);
            res.status(200).json({ success: true, data: result.rows });
        }
        catch (error) {
            logger.error({ error, applicantId: identity.applicantId }, 'Could not load student published exam results');
            res.status(500).json({ success: false, message: 'Unable to load published marks and results' });
        }
    },
    listExams: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        try {
            await (0, ensureBranchSchema_1.ensureBranchSchema)();
            const scope = (0, userScope_1.getUserScope)(req);
            const branchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            const params = [instituteId];
            let scopeSql = '';
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    scopeSql += ' AND FALSE';
                }
                else {
                    params.push(scope.branchIds);
                    const branchScopeIndex = params.length;
                    scopeSql += ` AND (
      (cardinality(e.branch_ids) > 0 AND e.branch_ids && $${branchScopeIndex}::uuid[])
      OR (
        cardinality(e.branch_ids) = 0
        AND (
          COALESCE(e.branch_id, b.branch_id) = ANY($${branchScopeIndex}::uuid[])
          OR (e.branch_id IS NULL AND b.branch_id IS NULL)
        )
      )
    )`;
                }
            }
            scopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'e.batch_id', params, { courseColumnExpr: 'e.course_id' });
            const teacher = await getTeacherExamRestriction(db_1.default, instituteId, req);
            if (teacher.isTeacher) {
                if (teacher.batchIds.length === 0 || teacher.subjectIds.length === 0) {
                    scopeSql += ' AND FALSE';
                }
                else {
                    params.push(teacher.batchIds);
                    scopeSql += ` AND e.batch_id = ANY($${params.length}::uuid[])`;
                    params.push(teacher.subjectIds);
                    scopeSql += ` AND e.subject_id = ANY($${params.length}::uuid[])`;
                }
            }
            if (branchId) {
                params.push(branchId);
                const branchFilterIndex = params.length;
                scopeSql += ` AND (
          (cardinality(e.branch_ids) > 0 AND $${branchFilterIndex}::uuid = ANY(e.branch_ids))
          OR (
            cardinality(e.branch_ids) = 0
            AND (
              COALESCE(e.branch_id, b.branch_id) = $${branchFilterIndex}::uuid
              OR (e.branch_id IS NULL AND b.branch_id IS NULL)
            )
          )
        )`;
            }
            await Promise.all([
                ensureExamDraftTable(),
                ensureExamEnrollmentTables(),
                (0, admitCardAllocationService_1.ensureAllocationTable)(),
            ]);
            const draftParams = [instituteId];
            let draftScopeSql = (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'draft.course_id', draftParams);
            if (scope.isBatchRestricted || branchId) {
                const batchSubFilters = [];
                if (scope.isBatchRestricted) {
                    if (scope.batchIds.length === 0) {
                        batchSubFilters.push('FALSE');
                    }
                    else {
                        draftParams.push(scope.batchIds);
                        batchSubFilters.push(`db.id = ANY($${draftParams.length}::uuid[])`);
                    }
                }
                if (batchSubFilters.length > 0) {
                    draftScopeSql += ` AND EXISTS (
            SELECT 1 FROM public.batches db
            WHERE db.institute_id = draft.institute_id
              AND db.course_id = draft.course_id
              AND ${batchSubFilters.join(' AND ')}
          )`;
                }
            }
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    draftScopeSql += ' AND FALSE';
                }
                else {
                    const branchScopeCond = (await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'db_any.branch_id', draftParams)).replace(/^ AND /, '');
                    draftParams.push(scope.branchIds);
                    draftScopeSql += ` AND (
            (cardinality(draft.branch_ids) > 0 AND draft.branch_ids && $${draftParams.length}::uuid[])
            OR (cardinality(draft.branch_ids) = 0 AND ${branchScopeCond})
          )`;
                }
            }
            if (branchId) {
                draftParams.push(branchId);
                draftScopeSql += ` AND (
          (cardinality(draft.branch_ids) > 0 AND $${draftParams.length}::uuid = ANY(draft.branch_ids))
          OR (
            cardinality(draft.branch_ids) = 0
            AND EXISTS (
              SELECT 1 FROM public.batches db
              WHERE db.institute_id = draft.institute_id
                AND db.course_id = draft.course_id
                AND db.branch_id = $${draftParams.length}::uuid
            )
          )
        )`;
            }
            if (teacher.isTeacher) {
                if (teacher.courseIds.length === 0) {
                    draftScopeSql += ' AND FALSE';
                }
                else {
                    draftParams.push(teacher.courseIds);
                    draftScopeSql += ` AND draft.course_id = ANY($${draftParams.length}::uuid[])`;
                }
            }
            const [scheduled, drafts] = await Promise.all([
                db_1.default.query(`SELECT e.*,
                COALESCE(e.branch_id, b.branch_id) AS resolved_branch_id,
                br.name AS branch_name,
                c.name AS course_name,
                b.name AS batch_name,
                s.name AS subject_label,
                s.code AS subject_code,
                exam_type.name AS exam_category_name,
                exam_type.academic_year AS academic_year,
                (SELECT COUNT(*)::int FROM public.student_exam_results r WHERE r.exam_id = e.id) AS graded_count
           FROM public.student_exams e
           LEFT JOIN public.batches b ON b.id = e.batch_id
           LEFT JOIN public.branches br ON br.id = COALESCE(e.branch_id, b.branch_id)
           LEFT JOIN public.courses c ON c.id = e.course_id
           LEFT JOIN public.subjects s ON s.id = e.subject_id
           LEFT JOIN public.institute_exam_types exam_type
             ON exam_type.id = e.exam_type_id AND exam_type.institute_id = e.institute_id
           WHERE e.institute_id = $1::uuid ${scopeSql}
           ORDER BY e.exam_date DESC, e.created_at DESC`, params),
                db_1.default.query(`SELECT draft.id, draft.title, draft.exam_type_id, draft.exam_format_id,
                  draft.exam_status,
                  exam_type.name AS exam_category_name,
                  exam_type.academic_year, draft.course_id, course.name AS course_name,
                  NULL::uuid AS batch_id, NULL::text AS batch_name,
                  NULL::uuid AS subject_id, NULL::text AS subject_name,
                  NULL::text AS subject_label, NULL::text AS subject_code,
                  NULL::date AS exam_date,
                  NULL::time AS start_time, NULL::integer AS duration_minutes,
                  NULL::text AS room, NULL::text AS invigilator,
                  exam_type.total_marks AS max_marks, exam_type.pass_marks AS passing_marks,
                  'draft'::text AS status, 0::int AS graded_count, draft.created_at,
                  false AS workflow_has_admit_card,
                  0::int AS workflow_eligible_count,
                  0::int AS workflow_addressed_count,
                  false AS workflow_enrollment_complete,
                  false AS workflow_results_calculated,
                  false AS workflow_results_published,
                  false AS workflow_ranking_generated
           FROM public.student_exam_drafts AS draft
           JOIN public.courses AS course
             ON course.id = draft.course_id AND course.institute_id = draft.institute_id
           JOIN public.institute_exam_types AS exam_type
             ON exam_type.id = draft.exam_type_id AND exam_type.institute_id = draft.institute_id
           LEFT JOIN LATERAL (
             SELECT db2.branch_id
             FROM public.batches db2
             WHERE db2.institute_id = draft.institute_id AND db2.course_id = draft.course_id
             ORDER BY db2.created_at ASC NULLS LAST
             LIMIT 1
           ) db_any ON TRUE
           WHERE draft.institute_id = $1::uuid ${draftScopeSql}
           ORDER BY draft.created_at DESC`, draftParams),
            ]);
            const groups = new Map();
            scheduled.rows.forEach(row => {
                if (!row.course_id || !row.exam_type_id)
                    return;
                const identity = {
                    title: row.title,
                    course_id: row.course_id,
                    branch_id: row.branch_id,
                    branch_ids: row.branch_ids || [],
                    batch_id: row.batch_id,
                    exam_type_id: row.exam_type_id,
                    academic_year: row.academic_year || '',
                };
                const groupIdentity = [
                    identity.title,
                    identity.course_id,
                    identity.batch_id || '',
                    identity.exam_type_id,
                    identity.academic_year,
                ];
                const groupKey = JSON.stringify(identity.branch_ids?.length
                    ? [...groupIdentity, [...identity.branch_ids].sort()]
                    : groupIdentity);
                const group = groups.get(groupKey) || {
                    identity,
                    examIds: [],
                    key: (0, admitCardAllocationService_1.getExamGroupKey)(identity),
                };
                group.examIds.push(row.id);
                groups.set(groupKey, group);
            });
            const groupValues = [...groups.entries()];
            const allocationResult = groupValues.length
                ? await db_1.default.query(`SELECT exam_group_key
             FROM public.student_exam_admit_card_allocations
             WHERE institute_id = $1::uuid AND exam_group_key = ANY($2::text[])`, [instituteId, groupValues.map(([, group]) => group.key)])
                : { rows: [] };
            const allocatedKeys = new Set(allocationResult.rows.map(row => row.exam_group_key));
            const workflowByGroup = new Map(await Promise.all(groupValues.map(async ([groupKey, group]) => {
                const [enrollment, calculatedResult, publishedResult, rankingGeneratedResult,] = await Promise.all([
                    getExamEnrollmentProgress(db_1.default, instituteId, group.examIds, group.identity.course_id, group.identity.batch_id, group.identity.branch_ids?.length
                        ? group.identity.branch_ids
                        : group.identity.branch_id
                            ? [group.identity.branch_id]
                            : null),
                    db_1.default.query(`SELECT EXISTS (
                   SELECT 1
                   FROM public.student_exam_calculated_results
                   WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])
                 ) AS calculated`, [instituteId, group.examIds]),
                    db_1.default.query(`SELECT EXISTS (
                    SELECT 1
                    FROM public.student_exam_calculated_results
                    WHERE institute_id = $1::uuid
                      AND exam_id = ANY($2::uuid[])
                      AND published_at IS NOT NULL
                  ) AS published`, [instituteId, group.examIds]),
                    db_1.default.query(`SELECT EXISTS (
                   SELECT 1
                   FROM public.student_exam_calculated_results
                   WHERE institute_id = $1::uuid
                     AND exam_id = ANY($2::uuid[])
                     AND ranking_generated_at IS NOT NULL
                 ) AS generated`, [instituteId, group.examIds]),
                ]);
                return [
                    groupKey,
                    {
                        workflow_has_admit_card: allocatedKeys.has(group.key),
                        workflow_eligible_count: enrollment.eligible_count,
                        workflow_addressed_count: enrollment.addressed_count,
                        workflow_enrollment_complete: enrollment.eligible_count > 0 &&
                            enrollment.addressed_count >= enrollment.eligible_count &&
                            enrollment.enrolled_count > 0,
                        workflow_results_calculated: Boolean(calculatedResult.rows[0]?.calculated),
                        workflow_results_published: Boolean(publishedResult.rows[0]?.published),
                        workflow_ranking_generated: Boolean(rankingGeneratedResult.rows[0]?.generated),
                    },
                ];
            })));
            const scheduledRows = scheduled.rows.map(row => {
                const groupIdentity = [
                    row.title,
                    row.course_id || '',
                    row.batch_id || '',
                    row.exam_type_id || '',
                    row.academic_year || '',
                ];
                const groupKey = JSON.stringify(row.branch_ids?.length
                    ? [...groupIdentity, [...row.branch_ids].sort()]
                    : groupIdentity);
                return { ...row, ...(workflowByGroup.get(groupKey) || {}) };
            });
            res.status(200).json({ success: true, data: [...drafts.rows, ...scheduledRows] });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not list exams');
            res.status(500).json({ success: false, message: 'Unable to retrieve exams' });
        }
    },
    createExam: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedBody = createExamSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam payload',
            });
            return;
        }
        const { title, branch_id, exam_type_id, course_id, batch_id, subject_id, subject_name, exam_date, start_time, end_time, duration_minutes, room, invigilator, max_marks, passing_marks } = parsedBody.data;
        if (passing_marks > max_marks) {
            res.status(400).json({
                success: false,
                message: 'Passing marks cannot exceed max marks',
            });
            return;
        }
        if (end_time && !matchesExamDuration(start_time, end_time, duration_minutes)) {
            res.status(400).json({
                success: false,
                message: 'End time must match the exam duration',
            });
            return;
        }
        const resolvedEndTime = end_time || getEndTimeFromDuration(start_time, duration_minutes);
        try {
            await (0, ensureBranchSchema_1.ensureBranchSchema)();
            const scope = (0, userScope_1.getUserScope)(req);
            let resolvedBranchId = branch_id || null;
            if (batch_id) {
                const bRes = await db_1.default.query(`SELECT branch_id FROM public.batches WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [batch_id, instituteId]);
                if (bRes.rows[0]?.branch_id && !resolvedBranchId) {
                    resolvedBranchId = bRes.rows[0].branch_id;
                }
            }
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.status(403).json({ success: false, message: 'Permission denied: no branch assigned.' });
                    return;
                }
                if (resolvedBranchId && !scope.branchIds.includes(resolvedBranchId)) {
                    res.status(403).json({ success: false, message: 'Permission denied: cannot create exam for another branch.' });
                    return;
                }
                if (!resolvedBranchId) {
                    resolvedBranchId = scope.branchIds[0] || null;
                }
            }
            const createAccess = await assertExamScopeAccess(db_1.default, instituteId, req, {
                branch_id: resolvedBranchId,
                course_id: course_id || null,
                batch_id: batch_id || null,
                subject_id: subject_id || null,
            }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!createAccess.ok) {
                res.status(createAccess.status || 403).json({
                    success: false,
                    message: createAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            if (scope.isBatchRestricted && batch_id && !scope.batchIds.includes(batch_id)) {
                res.status(403).json({ success: false, message: 'Permission denied: cannot create exam for another batch.' });
                return;
            }
            await ensureExamCategoryColumn();
            const categoryResult = await db_1.default.query(`SELECT id
         FROM public.institute_exam_types
         WHERE id = $1::uuid AND institute_id = $2::uuid AND status = 'active'`, [exam_type_id, instituteId]);
            if (categoryResult.rows.length === 0) {
                res.status(400).json({
                    success: false,
                    message: 'Selected exam category is unavailable',
                });
                return;
            }
            if (course_id) {
                const courseRes = await db_1.default.query(`SELECT id FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid`, [course_id, instituteId]);
                if (courseRes.rows.length === 0) {
                    res.status(400).json({
                        success: false,
                        message: 'Selected course is unavailable',
                    });
                    return;
                }
            }
            if (batch_id) {
                const batchRes = await db_1.default.query(`SELECT id FROM public.batches
           WHERE id = $1::uuid AND institute_id = $2::uuid
             AND ($3::uuid IS NULL OR course_id = $3::uuid)`, [batch_id, instituteId, course_id || null]);
                if (batchRes.rows.length === 0) {
                    res.status(400).json({
                        success: false,
                        message: 'Selected batch is unavailable for this course',
                    });
                    return;
                }
            }
            if (course_id) {
                const conflictingExam = await db_1.default.query(`SELECT id
           FROM public.student_exams
           WHERE institute_id = $1::uuid
             AND course_id = $2::uuid
             AND ($3::uuid IS NULL OR batch_id IS NULL OR batch_id = $3::uuid)
             AND exam_date = $4::date
           LIMIT 1`, [instituteId, course_id, batch_id || null, exam_date]);
                if (conflictingExam.rows.length > 0) {
                    res.status(409).json({
                        success: false,
                        message: 'An exam is already scheduled for this course and batch on that day.',
                    });
                    return;
                }
            }
            let resolvedSubjectName = subject_name || null;
            if (subject_id) {
                const subjectRes = await db_1.default.query(`SELECT subject.name
           FROM public.subjects AS subject
           WHERE subject.id = $1::uuid
             AND subject.institute_id = $2::uuid
             AND ($3::uuid IS NULL OR EXISTS (
               SELECT 1 FROM public.course_subjects AS course_subject
               WHERE course_subject.subject_id = subject.id
                 AND course_subject.course_id = $3::uuid
                 AND course_subject.institute_id = $2::uuid
             ))`, [subject_id, instituteId, course_id || null]);
                if (subjectRes.rows.length === 0) {
                    res.status(400).json({
                        success: false,
                        message: 'Selected subject is not assigned to this course',
                    });
                    return;
                }
                resolvedSubjectName = subjectRes.rows[0]?.name ?? resolvedSubjectName;
            }
            const inserted = await db_1.default.query(`INSERT INTO public.student_exams (
           institute_id, branch_id, title, course_id, batch_id, subject_id, subject_name,
           exam_date, max_marks, passing_marks, status, created_by
         ) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6::uuid, $7, $8::date, $9, $10, 'scheduled', $11::uuid)
           institute_id, title, exam_type_id, course_id, batch_id, subject_id, subject_name,
           exam_date, start_time, end_time, duration_minutes, room, invigilator,
           max_marks, passing_marks, status, created_by
         ) VALUES (
           $1::uuid, $2, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7,
           $8::date, $9::time, $10::time, $11, $12, $13,
           $14, $15, 'scheduled', $16::uuid
         )
         RETURNING *`, [
                instituteId,
                resolvedBranchId,
                title,
                exam_type_id,
                course_id || null,
                batch_id || null,
                subject_id || null,
                resolvedSubjectName,
                exam_date,
                start_time,
                resolvedEndTime,
                duration_minutes,
                room,
                invigilator,
                max_marks,
                passing_marks,
                staffId,
            ]);
            res.status(201).json({
                success: true,
                data: inserted.rows[0],
                message: 'Exam created successfully.',
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not create exam');
            res.status(500).json({ success: false, message: 'Unable to create exam' });
        }
    },
    updateExamStatus: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        const parsedBody = scheduleExamStatusSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam status',
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const examResult = await client.query(`SELECT title, course_id, branch_id, branch_ids, batch_id, exam_type_id
         FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
                [
                    instituteId,
                    exam.title,
                    exam.course_id || '',
                    exam.batch_id || '',
                    exam.exam_type_id || '',
                ].join(':'),
            ]);
            const groupResult = await client.query(`SELECT id, status
         FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid
         FOR UPDATE`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
            ]);
            if (!groupResult.rows.some(row => row.id === parsedExamId.data)) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Exam details changed while updating its status. Please retry.',
                });
                return;
            }
            if (groupResult.rows.some(row => ['published', 'cancelled', 'canceled'].includes(String(row.status || '').toLowerCase()))) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Published or cancelled exams cannot be changed to scheduled.',
                });
                return;
            }
            const updated = await client.query(`UPDATE public.student_exams
         SET status = 'scheduled', updated_at = now()
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid
         RETURNING id`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
            ]);
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                data: { status: parsedBody.data.status, updated_count: updated.rowCount },
                message: 'Exam status changed to scheduled.',
            });
        }
        catch (error) {
            try {
                await client.query('ROLLBACK');
            }
            catch (rollbackError) {
                logger.error({ rollbackError, instituteId, examId: parsedExamId.data }, 'Could not roll back exam status update');
            }
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update exam status');
            res.status(500).json({ success: false, message: 'Unable to update exam status' });
        }
        finally {
            client.release();
        }
    },
    createExamSchedules: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedBody = createExamSchedulesSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid subject exam schedule',
            });
            return;
        }
        const { title, exam_type_id, draft_id, course_id, branch_ids: requestedBranchIds = [], batch_id, schedules, max_marks, passing_marks, } = parsedBody.data;
        if (passing_marks > max_marks) {
            res.status(400).json({
                success: false,
                message: 'Passing marks cannot exceed max marks',
            });
            return;
        }
        const dates = schedules.map((schedule) => schedule.exam_date);
        if (new Set(dates).size !== dates.length) {
            res.status(409).json({
                success: false,
                message: 'Each subject must be scheduled on a different day.',
            });
            return;
        }
        try {
            if (draft_id) {
                await ensureExamDraftTable();
            }
            else {
                await ensureExamCategoryColumn();
            }
            await (0, ensureBranchSchema_1.ensureBranchSchema)();
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not prepare subject exam schedules');
            res.status(500).json({ success: false, message: 'Unable to schedule exams' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`exam-schedules:${instituteId}:${course_id}`]);
            const categoryResult = await client.query(`SELECT id
         FROM public.institute_exam_types
         WHERE id = $1::uuid AND institute_id = $2::uuid AND status = 'active'`, [exam_type_id, instituteId]);
            if (categoryResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected exam category is unavailable',
                });
                return;
            }
            const courseResult = await client.query(`SELECT id
         FROM public.courses
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [course_id, instituteId]);
            if (courseResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({ success: false, message: 'Selected course is unavailable' });
                return;
            }
            if (batch_id) {
                const batchResult = await client.query(`SELECT id
           FROM public.batches
           WHERE id = $1::uuid AND institute_id = $2::uuid AND course_id = $3::uuid`, [batch_id, instituteId, course_id]);
                if (batchResult.rows.length === 0) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Selected batch is unavailable for this course',
                    });
                    return;
                }
            }
            const scheduleAccess = await assertExamScopeAccess(client, instituteId, req, { course_id, batch_id: batch_id || null }, { requireUnsharedBatch: true });
            if (!scheduleAccess.ok) {
                await client.query('ROLLBACK');
                res.status(scheduleAccess.status || 403).json({
                    success: false,
                    message: scheduleAccess.message || 'Permission denied for this exam schedule.',
                });
                return;
            }
            const teacher = await getTeacherExamRestriction(client, instituteId, req);
            if (teacher.isTeacher) {
                const unauthorizedSubject = schedules.some(s => !teacher.subjectIds.includes(s.subject_id));
                if (unauthorizedSubject) {
                    await client.query('ROLLBACK');
                    res.status(403).json({
                        success: false,
                        message: 'Permission denied: cannot schedule exams for subjects outside your allocations.',
                    });
                    return;
                }
            }
            const examStatus = 'inactive';
            let branchIds = requestedBranchIds;
            let examFormatId = null;
            let examSettings = {
                calculate_percentage: true,
                enable_student_ranking: true,
                grading_system: 'Standard Grading',
                allow_supplementary_exam: true,
                result_publishing: true,
            };
            if (draft_id) {
                const draftResult = await client.query(`SELECT id, exam_format_id, branch_ids, calculate_percentage, enable_student_ranking,
                  grading_system, allow_supplementary_exam, result_publishing
           FROM public.student_exam_drafts
           WHERE id = $1::uuid AND institute_id = $2::uuid
             AND course_id = $3::uuid AND exam_type_id = $4::uuid
           FOR UPDATE`, [draft_id, instituteId, course_id, exam_type_id]);
                const draft = draftResult.rows[0];
                if (!draft) {
                    await client.query('ROLLBACK');
                    res.status(404).json({
                        success: false,
                        message: 'Exam draft no longer exists or does not match the selected exam.',
                    });
                    return;
                }
                branchIds = draft.branch_ids || [];
                examFormatId = draft.exam_format_id;
                examSettings = {
                    calculate_percentage: draft.calculate_percentage,
                    enable_student_ranking: draft.enable_student_ranking,
                    grading_system: draft.grading_system,
                    allow_supplementary_exam: draft.allow_supplementary_exam,
                    result_publishing: draft.result_publishing,
                };
            }
            const resolvedBranches = resolveExamBranchIds(req, branchIds);
            if (resolvedBranches.error) {
                await client.query('ROLLBACK');
                res.status(403).json({ success: false, message: resolvedBranches.error });
                return;
            }
            branchIds = resolvedBranches.branchIds;
            if (!(await areActiveExamBranches(client, instituteId, branchIds))) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'One or more selected branches are unavailable',
                });
                return;
            }
            const subjectIds = schedules.map((schedule) => schedule.subject_id);
            const subjectResult = await client.query(`SELECT DISTINCT subject.id, subject.name
         FROM public.subjects AS subject
         JOIN public.course_subjects AS course_subject
           ON course_subject.subject_id = subject.id
          AND course_subject.course_id = $2::uuid
          AND course_subject.institute_id = $3::uuid
         WHERE subject.id = ANY($1::uuid[]) AND subject.institute_id = $3::uuid`, [subjectIds, course_id, instituteId]);
            if (subjectResult.rows.length !== subjectIds.length) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Every scheduled subject must be assigned to the selected course',
                });
                return;
            }
            const existingExamResult = await client.query(`SELECT exam_date::text AS exam_date
         FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND course_id = $2::uuid
           AND ($3::uuid IS NULL OR batch_id IS NULL OR batch_id = $3::uuid)
           AND exam_date = ANY($4::date[])
           AND (
             cardinality($5::uuid[]) = 0
             OR COALESCE(
               NULLIF(branch_ids, ARRAY[]::uuid[]),
               CASE WHEN branch_id IS NULL THEN NULL ELSE ARRAY[branch_id] END
             ) IS NULL
             OR COALESCE(
               NULLIF(branch_ids, ARRAY[]::uuid[]),
               CASE WHEN branch_id IS NULL THEN NULL ELSE ARRAY[branch_id] END
             ) && $5::uuid[]
           )`, [instituteId, course_id, batch_id || null, dates, branchIds]);
            if (existingExamResult.rows.length > 0) {
                const conflictingDates = [...new Set(existingExamResult.rows.map((row) => row.exam_date))];
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: `An exam is already scheduled for this course and batch on: ${conflictingDates.join(', ')}.`,
                });
                return;
            }
            const subjectNames = new Map(subjectResult.rows.map((subject) => [subject.id, subject.name]));
            const insertedRows = [];
            for (const schedule of schedules) {
                const inserted = await client.query(`INSERT INTO public.student_exams (
             institute_id, branch_id, branch_ids, title, exam_type_id, exam_format_id,
             course_id, batch_id, subject_id, subject_name,
             exam_date, start_time, end_time, duration_minutes, room, invigilator,
             max_marks, passing_marks, exam_status, calculate_percentage,
             enable_student_ranking, grading_system, allow_supplementary_exam,
             result_publishing, status, created_by
           ) VALUES (
             $1::uuid, $2::uuid, $3::uuid[], $4, $5::uuid, $6::uuid,
             $7::uuid, $8::uuid, $9::uuid, $10,
             $11::date, $12::time, $13::time, $14, $15, $16,
             $17, $18, $19, $20, $21, $22, $23, $24, 'scheduled', $25::uuid
           )
           RETURNING *`, [
                    instituteId,
                    branchIds.length === 1 ? branchIds[0] : null,
                    branchIds,
                    title,
                    exam_type_id,
                    examFormatId,
                    course_id,
                    batch_id || null,
                    schedule.subject_id,
                    subjectNames.get(schedule.subject_id) || null,
                    schedule.exam_date,
                    schedule.start_time,
                    schedule.end_time,
                    schedule.duration_minutes,
                    schedule.room,
                    schedule.invigilator,
                    max_marks,
                    passing_marks,
                    examStatus,
                    examSettings.calculate_percentage,
                    examSettings.enable_student_ranking,
                    examSettings.grading_system,
                    examSettings.allow_supplementary_exam,
                    examSettings.result_publishing,
                    staffId,
                ]);
                insertedRows.push(inserted.rows[0]);
            }
            if (draft_id) {
                await client.query(`DELETE FROM public.student_exam_drafts
           WHERE id = $1::uuid AND institute_id = $2::uuid`, [draft_id, instituteId]);
            }
            await client.query('COMMIT');
            res.status(201).json({
                success: true,
                data: insertedRows,
                message: 'Subject exams scheduled successfully.',
            });
        }
        catch (error) {
            try {
                await client.query('ROLLBACK');
            }
            catch (rollbackError) {
                logger.error({ rollbackError, instituteId, courseId: course_id }, 'Could not roll back subject exam schedules');
            }
            logger.error({ error, instituteId, courseId: course_id }, 'Could not schedule subject exams');
            res.status(500).json({ success: false, message: 'Unable to schedule exams' });
        }
        finally {
            client.release();
        }
    },
    updateExam: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        const parsedBody = createExamSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam payload',
            });
            return;
        }
        const { title, exam_type_id, course_id, batch_id, subject_id, subject_name, exam_date, start_time, end_time, duration_minutes, room, invigilator, max_marks, passing_marks } = parsedBody.data;
        if (passing_marks > max_marks) {
            res.status(400).json({
                success: false,
                message: 'Passing marks cannot exceed max marks',
            });
            return;
        }
        if (end_time && !matchesExamDuration(start_time, end_time, duration_minutes)) {
            res.status(400).json({
                success: false,
                message: 'End time must match the exam duration',
            });
            return;
        }
        const resolvedEndTime = end_time || getEndTimeFromDuration(start_time, duration_minutes);
        try {
            await ensureExamCategoryColumn();
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not prepare exam update');
            res.status(500).json({ success: false, message: 'Unable to update exam' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const examResult = await client.query(`SELECT id, exam_type_id, course_id, batch_id, subject_id, subject_name,
                max_marks, passing_marks
         FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid
         FOR UPDATE`, [parsedExamId.data, instituteId]);
            if (examResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const resultCount = await client.query(`SELECT COUNT(*)::int AS count
         FROM public.student_exam_results
         WHERE exam_id = $1::uuid AND institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            const currentExam = examResult.rows[0];
            const currentExamAccess = await assertExamScopeAccess(client, instituteId, req, {
                id: parsedExamId.data,
                course_id: currentExam.course_id,
                batch_id: currentExam.batch_id,
                subject_id: currentExam.subject_id,
            }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!currentExamAccess.ok) {
                await client.query('ROLLBACK');
                res.status(currentExamAccess.status || 403).json({
                    success: false,
                    message: currentExamAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const targetExamAccess = await assertExamScopeAccess(client, instituteId, req, {
                course_id: course_id || null,
                batch_id: batch_id || null,
                subject_id: subject_id || null,
            }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!targetExamAccess.ok) {
                await client.query('ROLLBACK');
                res.status(targetExamAccess.status || 403).json({
                    success: false,
                    message: targetExamAccess.message || 'Permission denied for the target course or batch.',
                });
                return;
            }
            const hasResults = Number(resultCount.rows[0]?.count || 0) > 0;
            const hasChangedSubject = String(currentExam.subject_id || '') !== String(subject_id || '') || (!currentExam.subject_id && !subject_id && String(currentExam.subject_name || '') !== String(subject_name || ''));
            const hasChangedGradingConfiguration = String(currentExam.exam_type_id || '') !== exam_type_id ||
                String(currentExam.course_id || '') !== String(course_id || '') ||
                String(currentExam.batch_id || '') !== String(batch_id || '') ||
                hasChangedSubject ||
                Number(currentExam.max_marks) !== max_marks ||
                Number(currentExam.passing_marks) !== passing_marks;
            if (hasResults && hasChangedGradingConfiguration) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Category, course, subject, and marks settings cannot be changed after student marks are recorded. The exam title and date can still be updated.',
                });
                return;
            }
            const categoryResult = await client.query(`SELECT id
         FROM public.institute_exam_types
         WHERE id = $1::uuid AND institute_id = $2::uuid
           AND (status = 'active' OR id = (
             SELECT exam_type_id FROM public.student_exams
             WHERE id = $3::uuid AND institute_id = $2::uuid
           ))`, [exam_type_id, instituteId, parsedExamId.data]);
            if (categoryResult.rows.length === 0) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Selected exam category is unavailable',
                });
                return;
            }
            if (course_id) {
                const courseResult = await client.query(`SELECT id FROM public.courses WHERE id = $1::uuid AND institute_id = $2::uuid`, [course_id, instituteId]);
                if (courseResult.rows.length === 0) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Selected course is unavailable',
                    });
                    return;
                }
            }
            if (batch_id) {
                const batchResult = await client.query(`SELECT id FROM public.batches
           WHERE id = $1::uuid AND institute_id = $2::uuid
             AND ($3::uuid IS NULL OR course_id = $3::uuid)`, [batch_id, instituteId, course_id || null]);
                if (batchResult.rows.length === 0) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Selected batch is unavailable for this course',
                    });
                    return;
                }
            }
            if (course_id) {
                const conflictingExam = await client.query(`SELECT id
           FROM public.student_exams
           WHERE institute_id = $1::uuid
             AND course_id = $2::uuid
             AND ($3::uuid IS NULL OR batch_id IS NULL OR batch_id = $3::uuid)
             AND exam_date = $4::date
             AND id <> $5::uuid
           LIMIT 1`, [instituteId, course_id, batch_id || null, exam_date, parsedExamId.data]);
                if (conflictingExam.rows.length > 0) {
                    await client.query('ROLLBACK');
                    res.status(409).json({
                        success: false,
                        message: 'An exam is already scheduled for this course and batch on that day.',
                    });
                    return;
                }
            }
            let resolvedSubjectName = subject_name || null;
            if (subject_id) {
                const subjectResult = await client.query(`SELECT subject.name
           FROM public.subjects AS subject
           WHERE subject.id = $1::uuid
             AND subject.institute_id = $2::uuid
             AND ($3::uuid IS NULL OR EXISTS (
               SELECT 1 FROM public.course_subjects AS course_subject
               WHERE course_subject.subject_id = subject.id
                 AND course_subject.course_id = $3::uuid
                 AND course_subject.institute_id = $2::uuid
             ))`, [subject_id, instituteId, course_id || null]);
                if (subjectResult.rows.length === 0) {
                    await client.query('ROLLBACK');
                    res.status(400).json({
                        success: false,
                        message: 'Selected subject is not assigned to this course',
                    });
                    return;
                }
                resolvedSubjectName = subjectResult.rows[0]?.name ?? resolvedSubjectName;
            }
            const updated = await client.query(`UPDATE public.student_exams
         SET title = $3, exam_type_id = $4::uuid, course_id = $5::uuid, batch_id = $6::uuid,
             subject_id = $7::uuid, subject_name = $8, exam_date = $9::date,
             start_time = $10::time, end_time = $11::time, duration_minutes = $12,
             room = $13, invigilator = $14, max_marks = $15, passing_marks = $16
         WHERE id = $1::uuid AND institute_id = $2::uuid
         RETURNING *`, [
                parsedExamId.data,
                instituteId,
                title,
                exam_type_id,
                course_id || null,
                batch_id || null,
                subject_id || null,
                resolvedSubjectName,
                exam_date,
                start_time,
                resolvedEndTime,
                duration_minutes,
                room,
                invigilator,
                max_marks,
                passing_marks,
            ]);
            if (hasResults) {
                await client.query(`UPDATE public.student_exam_results
           SET exam_name = $2, exam_date = $3::date, updated_at = NOW()
           WHERE exam_id = $1::uuid AND institute_id = $4::uuid`, [parsedExamId.data, title, exam_date, instituteId]);
            }
            await client.query('COMMIT');
            res.json({
                success: true,
                data: updated.rows[0],
                message: 'Exam updated successfully.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update exam');
            res.status(500).json({ success: false, message: 'Unable to update exam' });
        }
        finally {
            client.release();
        }
    },
    deleteExam: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        let client = null;
        try {
            await (0, examConfigurationService_1.ensureExamConfigurationTable)();
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const examResult = await client.query(`SELECT exam.id, exam.title, exam.course_id, exam.batch_id, exam.exam_type_id,
                exam_type.academic_year
         FROM public.student_exams AS exam
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id
          AND exam_type.institute_id = exam.institute_id
         WHERE exam.id = $1::uuid AND exam.institute_id = $2::uuid
         FOR UPDATE OF exam`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const deleteAccess = await assertExamScopeAccess(client, instituteId, req, {
                id: parsedExamId.data,
                course_id: exam.course_id,
                batch_id: exam.batch_id,
            }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!deleteAccess.ok) {
                await client.query('ROLLBACK');
                res.status(deleteAccess.status || 403).json({
                    success: false,
                    message: deleteAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const deletedResults = await client.query(`DELETE FROM public.student_exam_results
         WHERE exam_id = $1::uuid`, [parsedExamId.data]);
            await client.query(`DELETE FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            const remainingGroupExams = await client.query(`SELECT 1
         FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid
         LIMIT 1`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
            ]);
            if (remainingGroupExams.rows.length === 0 &&
                exam.course_id &&
                exam.exam_type_id &&
                exam.academic_year) {
                await (0, examConfigurationService_1.deleteExamConfigurationsForExam)(client, {
                    institute_id: instituteId,
                    exam_title: exam.title,
                    academic_year: exam.academic_year,
                    course_id: exam.course_id,
                    batch_id: exam.batch_id,
                    exam_type_id: exam.exam_type_id,
                });
            }
            await client.query('COMMIT');
            res.json({
                success: true,
                data: {
                    id: parsedExamId.data,
                    deleted_results: deletedResults.rowCount || 0,
                },
                message: 'Exam and its student results were deleted.',
            });
        }
        catch (error) {
            if (client)
                await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not delete exam');
            res.status(500).json({ success: false, message: 'Unable to delete exam' });
        }
        finally {
            client?.release();
        }
    },
    getOrCreateStudentExamAdmitCardQr: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedStudentId = uuidSchema.safeParse(req.params.studentId);
        if (!parsedExamId.success || !parsedStudentId.success) {
            res.status(400).json({
                success: false,
                message: 'Invalid exam or student ID',
            });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            await ensureExamAdmitCardQrTable();
            const examResult = await db_1.default.query(`SELECT exam.title, exam.course_id::text AS course_id,
                exam.branch_id::text AS branch_id, exam.branch_ids,
                exam.batch_id::text AS batch_id, exam.exam_type_id::text AS exam_type_id,
                COALESCE(exam_type.academic_year, '') AS academic_year
         FROM public.student_exams AS exam
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id
          AND exam_type.institute_id = exam.institute_id
         WHERE exam.id = $1::uuid
           AND exam.institute_id = $2::uuid
           AND exam.course_id IS NOT NULL
           AND exam.exam_type_id IS NOT NULL`, [parsedExamId.data, instituteId]);
            const identity = examResult.rows[0];
            if (!identity) {
                res.status(404).json({ success: false, message: 'Scheduled exam not found' });
                return;
            }
            const qrExamAccess = await assertExamScopeAccess(db_1.default, instituteId, req, { id: parsedExamId.data, course_id: identity.course_id, batch_id: identity.batch_id });
            if (!qrExamAccess.ok) {
                res.status(qrExamAccess.status || 403).json({
                    success: false,
                    message: qrExamAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const qrStudent = await resolveStudentRecord(db_1.default, instituteId, parsedStudentId.data, true);
            if (!qrStudent) {
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            if (!(await canAccessStudentRecord(db_1.default, instituteId, (0, userScope_1.getUserScope)(req), qrStudent))) {
                res.status(403).json({ success: false, message: 'Permission denied for this student.' });
                return;
            }
            const groupResult = await db_1.default.query(`SELECT exam.id
         FROM public.student_exams AS exam
         WHERE exam.institute_id = $1::uuid
           AND exam.title = $2
           AND exam.course_id = $3::uuid
           AND exam.batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam.exam_type_id = $5::uuid
           AND exam.branch_id IS NOT DISTINCT FROM $6::uuid
           AND exam.branch_ids IS NOT DISTINCT FROM $7::uuid[]
         ORDER BY exam.exam_date ASC NULLS LAST, exam.id ASC`, [
                instituteId,
                identity.title,
                identity.course_id,
                identity.batch_id,
                identity.exam_type_id,
                identity.branch_id,
                identity.branch_ids || [],
            ]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data) || !groupResult.rows[0]) {
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            const studentAccess = await db_1.default.query(`SELECT EXISTS (
           SELECT 1
           FROM public.students AS student
           WHERE student.id = $2::uuid
             AND student.institute_id = $1::uuid
             AND LOWER(COALESCE(student.status, 'active')) = 'active'
             AND ${getExamStudentEligibilitySql('student', 6, '$4::uuid', '$5::uuid', '$6::uuid[]')}
             AND NOT EXISTS (
               SELECT 1
               FROM public.student_exam_enrollments AS rejected
               WHERE rejected.institute_id = $1::uuid
                 AND rejected.exam_id = ANY($3::uuid[])
                 AND rejected.student_id = student.id
                 AND COALESCE(rejected.status, 'enrolled') = 'rejected'
             )
             AND (
               NOT EXISTS (
                 SELECT 1
                 FROM public.student_exam_enrollment_settings AS setting
                 WHERE setting.institute_id = $1::uuid
                   AND setting.exam_id = ANY($3::uuid[])
               )
               OR EXISTS (
                 SELECT 1
                 FROM public.student_exam_enrollments AS enrolled
                 WHERE enrolled.institute_id = $1::uuid
                   AND enrolled.exam_id = ANY($3::uuid[])
                   AND enrolled.student_id = student.id
                   AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
               )
             )
         ) AS allowed`, [
                instituteId,
                parsedStudentId.data,
                examIds,
                identity.course_id,
                identity.batch_id,
                identity.branch_ids?.length
                    ? identity.branch_ids
                    : identity.branch_id
                        ? [identity.branch_id]
                        : null,
            ]);
            if (!studentAccess.rows[0]?.allowed) {
                res.status(403).json({
                    success: false,
                    message: 'Only enrolled students can access an admit-card QR code.',
                });
                return;
            }
            const examGroupKey = (0, admitCardAllocationService_1.getExamGroupKey)(identity);
            const token = (0, node_crypto_1.randomBytes)(32).toString('base64url');
            const qrPayload = `/exam-admit-card/${token}`;
            await db_1.default.query(`INSERT INTO public.student_exam_admit_card_qr_tokens (
           institute_id, exam_id, exam_group_key, student_id, token, qr_payload
         )
         VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6)
         ON CONFLICT (institute_id, exam_group_key, student_id) DO NOTHING`, [
                instituteId,
                groupResult.rows[0].id,
                examGroupKey,
                parsedStudentId.data,
                token,
                qrPayload,
            ]);
            await db_1.default.query(`UPDATE public.student_exam_admit_card_qr_tokens
         SET qr_payload = '/exam-admit-card/' || token
         WHERE institute_id = $1::uuid
           AND exam_group_key = $2
           AND student_id = $3::uuid
           AND qr_payload <> '/exam-admit-card/' || token`, [instituteId, examGroupKey, parsedStudentId.data]);
            const tokenResult = await db_1.default.query(`SELECT token, qr_payload, qr_format, qr_version, created_at
         FROM public.student_exam_admit_card_qr_tokens
         WHERE institute_id = $1::uuid
           AND exam_group_key = $2
           AND student_id = $3::uuid`, [instituteId, examGroupKey, parsedStudentId.data]);
            const qrCode = tokenResult.rows[0];
            if (!qrCode) {
                throw new Error('Unable to persist the admit-card QR token.');
            }
            res.status(200).json({ success: true, data: qrCode });
        }
        catch (error) {
            logger.error({
                error,
                instituteId,
                examId: parsedExamId.data,
                studentId: parsedStudentId.data,
            }, 'Could not load student admit-card QR token');
            res.status(500).json({
                success: false,
                message: 'Unable to load the student admit-card QR code',
            });
        }
    },
    verifyPublicExamAdmitCard: async (req, res) => {
        const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
        if (!checkAdmitCardVerifyRateLimit(clientIp)) {
            res.status(429).json({
                success: false,
                message: 'Too many admit card verification attempts. Please wait a minute and try again.',
            });
            return;
        }
        const tokenParam = req.params.token;
        const token = typeof tokenParam === 'string' ? tokenParam : '';
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
            res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
            return;
        }
        const parsedBody = examAdmitCardRollNumberSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Enter your roll number.',
            });
            return;
        }
        try {
            await ensureExamAdmitCardQrTable();
            const verificationResult = await db_1.default.query(`SELECT EXISTS (
           SELECT 1
           FROM public.student_exam_admit_card_qr_tokens AS credential
           JOIN public.students AS student
             ON student.id = credential.student_id
            AND student.institute_id = credential.institute_id
           LEFT JOIN public.applications AS student_application
             ON student_application.id = student.application_id
            AND student_application.institute_id = student.institute_id
           WHERE credential.token = $1
             AND LOWER(BTRIM(COALESCE(
               NULLIF(BTRIM(student.roll_number), ''),
               student_application.roll_number,
               ''
             ))) = LOWER(BTRIM($2))
         ) AS verified`, [token, parsedBody.data.roll_number]);
            if (!verificationResult.rows[0]?.verified) {
                res.status(403).json({
                    success: false,
                    message: 'The roll number does not match this admit card.',
                });
                return;
            }
            await studentService.getExamAdmitCardByQrToken(req, res);
        }
        catch (error) {
            logger.error({ error }, 'Could not verify roll number for admit card');
            res.status(500).json({
                success: false,
                message: 'Unable to verify your roll number. Please try again later.',
            });
        }
    },
    getExamAdmitCardByQrToken: async (req, res) => {
        const tokenParam = req.params.token;
        const token = typeof tokenParam === 'string' ? tokenParam : '';
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
            res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            await ensureExamAdmitCardQrTable();
            await (0, admitCardAllocationService_1.ensureAdmitCardAvailabilityTable)();
            await (0, admitCardAllocationService_1.ensureAdmitCardTemplatesTable)();
            await (0, admitCardAllocationService_1.ensureAllocationTable)();
            const cardResult = await db_1.default.query(`SELECT credential.institute_id::text AS institute_id,
                credential.exam_id::text AS exam_id,
                credential.exam_group_key,
                credential.student_id::text AS student_id,
                exam.title,
                exam.course_id::text AS course_id,
                exam.branch_id::text AS branch_id,
                exam.branch_ids,
                exam.batch_id::text AS batch_id,
                exam.exam_type_id::text AS exam_type_id,
                COALESCE(exam_type.academic_year, '') AS academic_year,
                exam_type.name AS exam_category_name,
                course.name AS course_name,
                batch.name AS batch_name,
                institute.name AS institute_name,
                student.name AS student_name,
                student.student_id AS student_id_number,
                COALESCE(
                  NULLIF(BTRIM(student.admission_no), ''),
                  student_application.application_no
                ) AS admission_no,
                student.roll_number,
                COALESCE(
                  NULLIF(BTRIM(student.photo_url), ''),
                  NULLIF(BTRIM(student_application.photo_url), ''),
                  NULLIF(BTRIM(student_application.answers ->> 'photo_url'), ''),
                  NULLIF(BTRIM(student_application.answers ->> 'photo_base64'), ''),
                  (
                    SELECT '/' || photo_document.storage_key
                    FROM public.application_documents AS photo_document
                    WHERE photo_document.application_id = student_application.id
                      AND photo_document.institute_id = student_application.institute_id
                      AND split_part(photo_document.storage_key, '/', 3) = 'student_photo'
                    LIMIT 1
                  )
                ) AS photo_url,
                COALESCE(template.template_key, allocation.template_key, 'classic') AS template_key,
                COALESCE(template.text_config, allocation.text_config, '{}'::jsonb) AS text_config,
                COALESCE(
                  template.custom_theme_colors,
                  allocation.custom_theme_colors,
                  '{"accent":"#334155","surface":"#f1f5f9"}'::jsonb
                ) AS custom_theme_colors,
                availability.allow_redownload,
                credential.downloaded_at
         FROM public.student_exam_admit_card_qr_tokens AS credential
         JOIN public.student_exams AS exam
           ON exam.id = credential.exam_id
          AND exam.institute_id = credential.institute_id
         JOIN public.students AS student
           ON student.id = credential.student_id
          AND student.institute_id = credential.institute_id
         LEFT JOIN public.applications AS student_application
           ON student_application.id = student.application_id
          AND student_application.institute_id = student.institute_id
         JOIN public.institutes AS institute
           ON institute.id = credential.institute_id
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id
          AND exam_type.institute_id = exam.institute_id
         LEFT JOIN public.courses AS course
           ON course.id = exam.course_id
          AND course.institute_id = exam.institute_id
         LEFT JOIN public.batches AS batch
           ON batch.id = exam.batch_id
          AND batch.institute_id = exam.institute_id
         LEFT JOIN public.student_exam_admit_card_allocations AS allocation
           ON allocation.institute_id = credential.institute_id
          AND allocation.exam_group_key = credential.exam_group_key
         LEFT JOIN public.student_exam_admit_card_templates AS template
           ON template.id = allocation.template_id
          AND template.institute_id = allocation.institute_id
         JOIN public.student_exam_admit_card_availability AS availability
          ON availability.institute_id = credential.institute_id
          AND availability.exam_group_key = credential.exam_group_key
         WHERE credential.token = $1
           AND LOWER(exam.status) = 'scheduled'
           AND ${admitCardAvailabilityPredicate}`, [token]);
            const card = cardResult.rows[0];
            if (!card) {
                res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
                return;
            }
            const scheduleResult = await db_1.default.query(`SELECT exam.id::text AS id,
                COALESCE(exam.subject_name, subject.name, 'Subject') AS subject_name,
                subject.code AS subject_code,
                exam.exam_date::text AS exam_date,
                exam.start_time::text AS start_time,
                exam.end_time::text AS end_time,
                exam.room, exam.invigilator
         FROM public.student_exams AS exam
         LEFT JOIN public.subjects AS subject
           ON subject.id = exam.subject_id
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id
          AND exam_type.institute_id = exam.institute_id
         WHERE exam.institute_id = $1::uuid
           AND LOWER(exam.status) = 'scheduled'
           AND exam.title = $2
           AND exam.course_id IS NOT DISTINCT FROM $3::uuid
           AND exam.batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam.exam_type_id IS NOT DISTINCT FROM $5::uuid
           AND COALESCE(exam_type.academic_year, '') = $6
           AND exam.branch_id IS NOT DISTINCT FROM $7::uuid
           AND exam.branch_ids IS NOT DISTINCT FROM $8::uuid[]
         ORDER BY exam.exam_date ASC NULLS LAST,
                  COALESCE(subject.name, exam.subject_name) ASC,
                  exam.id ASC`, [
                card.institute_id,
                card.title,
                card.course_id,
                card.batch_id,
                card.exam_type_id,
                card.academic_year,
                card.branch_id,
                card.branch_ids || [],
            ]);
            const examIds = scheduleResult.rows.map(subject => subject.id);
            if (examIds.length === 0) {
                res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
                return;
            }
            const accessResult = await db_1.default.query(`SELECT EXISTS (
           SELECT 1
           FROM public.students AS student
           WHERE student.id = $2::uuid
             AND student.institute_id = $1::uuid
             AND LOWER(COALESCE(student.status, 'active')) = 'active'
             AND ${getExamStudentEligibilitySql('student', 6, '$4::uuid', '$5::uuid', '$6::uuid[]')}
             AND NOT EXISTS (
               SELECT 1
               FROM public.student_exam_enrollments AS rejected
               WHERE rejected.institute_id = $1::uuid
                 AND rejected.exam_id = ANY($3::uuid[])
                 AND rejected.student_id = student.id
                 AND COALESCE(rejected.status, 'enrolled') = 'rejected'
             )
             AND (
               NOT EXISTS (
                 SELECT 1
                 FROM public.student_exam_enrollment_settings AS setting
                 WHERE setting.institute_id = $1::uuid
                   AND setting.exam_id = ANY($3::uuid[])
               )
               OR EXISTS (
                 SELECT 1
                 FROM public.student_exam_enrollments AS enrolled
                 WHERE enrolled.institute_id = $1::uuid
                   AND enrolled.exam_id = ANY($3::uuid[])
                   AND enrolled.student_id = student.id
                   AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
               )
             )
         ) AS allowed`, [
                card.institute_id,
                card.student_id,
                examIds,
                card.course_id,
                card.batch_id,
                card.branch_ids?.length
                    ? card.branch_ids
                    : card.branch_id
                        ? [card.branch_id]
                        : null,
            ]);
            if (!accessResult.rows[0]?.allowed) {
                res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
                return;
            }
            res.status(200).json({
                success: true,
                data: {
                    allow_redownload: card.allow_redownload,
                    download_allowed: card.allow_redownload || !card.downloaded_at,
                    institute_name: card.institute_name,
                    exam: {
                        title: card.title,
                        exam_category_name: card.exam_category_name,
                        academic_year: card.academic_year,
                        course_name: card.course_name,
                        batch_name: card.batch_name,
                        subjects: scheduleResult.rows,
                    },
                    student: {
                        name: card.student_name,
                        student_id: card.student_id_number,
                        admission_no: card.admission_no,
                        roll_number: card.roll_number,
                        photo_url: card.photo_url,
                        course_name: card.course_name,
                    },
                    template: {
                        template_key: card.template_key,
                        text_config: card.text_config,
                        custom_theme_colors: card.custom_theme_colors,
                    },
                },
            });
        }
        catch (error) {
            logger.error({ error }, 'Could not load admit card from QR token');
            res.status(500).json({
                success: false,
                message: 'Unable to verify this admit card. Please try again later.',
            });
        }
    },
    recordPublicExamAdmitCardDownload: async (req, res) => {
        const tokenParam = req.params.token;
        const token = typeof tokenParam === 'string' ? tokenParam : '';
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
            res.status(404).json({ success: false, message: 'Admit card not found or no longer available.' });
            return;
        }
        const parsedBody = examAdmitCardRollNumberSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Enter your roll number.',
            });
            return;
        }
        try {
            await ensureExamAdmitCardQrTable();
            await (0, admitCardAllocationService_1.ensureAdmitCardAvailabilityTable)();
            const result = await db_1.default.query(`UPDATE public.student_exam_admit_card_qr_tokens AS credential
         SET downloaded_at = now()
         FROM public.student_exams AS exam,
              public.student_exam_admit_card_availability AS availability
         WHERE credential.token = $1
           AND exam.id = credential.exam_id
           AND exam.institute_id = credential.institute_id
           AND EXISTS (
             SELECT 1
             FROM public.students AS student
             LEFT JOIN public.applications AS student_application
               ON student_application.id = student.application_id
              AND student_application.institute_id = student.institute_id
             WHERE student.id = credential.student_id
               AND student.institute_id = credential.institute_id
               AND LOWER(BTRIM(COALESCE(
                 NULLIF(BTRIM(student.roll_number), ''),
                 student_application.roll_number,
                 ''
               ))) = LOWER(BTRIM($2))
           )
           AND LOWER(exam.status) = 'scheduled'
           AND availability.institute_id = credential.institute_id
           AND availability.exam_group_key = credential.exam_group_key
           AND ${admitCardAvailabilityPredicate}
           AND (availability.allow_redownload IS TRUE OR credential.downloaded_at IS NULL)
         RETURNING credential.token`, [token, parsedBody.data.roll_number]);
            if (!result.rows[0]) {
                res.status(403).json({
                    success: false,
                    message: 'The roll number does not match this admit card, or it is no longer available.',
                });
                return;
            }
            res.status(200).json({ success: true, message: 'Admit card download allowed.' });
        }
        catch (error) {
            logger.error({ error }, 'Could not authorize admit card download');
            res.status(500).json({
                success: false,
                message: 'Unable to authorize admit card download.',
            });
        }
    },
    listExamAttendance: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        try {
            await ensureExamAttendanceTable();
            const examResult = await db_1.default.query(`SELECT id
         FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            if (!examResult.rows[0]) {
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const attendanceResult = await db_1.default.query(`SELECT attendance.student_id::text AS student_id,
                attendance.status,
                attendance.attendance_method,
                attendance.marked_at,
                attendance.marked_by::text AS marked_by
         FROM public.student_exam_attendance AS attendance
         WHERE attendance.institute_id = $1::uuid
           AND attendance.exam_id = $2::uuid
         ORDER BY attendance.marked_at ASC`, [instituteId, parsedExamId.data]);
            res.status(200).json({ success: true, data: attendanceResult.rows });
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not list exam attendance');
            res.status(500).json({ success: false, message: 'Unable to load exam attendance' });
        }
    },
    markExamAttendanceFromQr: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = examAttendanceScanSchema.safeParse(req.body);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid admit-card QR code',
            });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            await ensureExamAdmitCardQrTable();
            await ensureExamAttendanceTable();
            const examResult = await db_1.default.query(`SELECT exam.title, exam.course_id::text AS course_id,
                exam.branch_id::text AS branch_id, exam.branch_ids,
                exam.batch_id::text AS batch_id, exam.exam_type_id::text AS exam_type_id,
                COALESCE(exam_type.academic_year, '') AS academic_year
         FROM public.student_exams AS exam
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id
          AND exam_type.institute_id = exam.institute_id
         WHERE exam.id = $1::uuid
           AND exam.institute_id = $2::uuid
           AND exam.course_id IS NOT NULL
           AND exam.exam_type_id IS NOT NULL`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                res.status(404).json({ success: false, message: 'Scheduled exam not found' });
                return;
            }
            const groupResult = await db_1.default.query(`SELECT exam.id
         FROM public.student_exams AS exam
         WHERE exam.institute_id = $1::uuid
           AND exam.title = $2
           AND exam.course_id = $3::uuid
           AND exam.batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam.exam_type_id = $5::uuid
           AND exam.branch_id IS NOT DISTINCT FROM $6::uuid
           AND exam.branch_ids IS NOT DISTINCT FROM $7::uuid[]`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
                exam.branch_id,
                exam.branch_ids || [],
            ]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data)) {
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            const credentialResult = await db_1.default.query(`SELECT credential.student_id::text AS student_id
         FROM public.student_exam_admit_card_qr_tokens AS credential
         JOIN public.students AS student
           ON student.id = credential.student_id
          AND student.institute_id = credential.institute_id
         WHERE credential.institute_id = $1::uuid
           AND credential.exam_id = ANY($2::uuid[])
           AND credential.exam_group_key = $3
           AND credential.token = $4
           AND LOWER(COALESCE(student.status, 'active')) = 'active'
           AND EXISTS (
             SELECT 1
             FROM public.student_enrollments AS active_enrollment
             LEFT JOIN public.batches AS active_batch
               ON active_batch.id = active_enrollment.batch_id
              AND active_batch.institute_id = active_enrollment.institute_id
             WHERE active_enrollment.student_id = student.id
               AND active_enrollment.institute_id = student.institute_id
               AND active_enrollment.course_id = $5::uuid
               AND active_enrollment.status = 'active'
               AND ($6::uuid IS NULL OR active_enrollment.batch_id = $6::uuid)
           )
           AND NOT EXISTS (
             SELECT 1
             FROM public.student_exam_enrollments AS rejected
             WHERE rejected.institute_id = $1::uuid
               AND rejected.exam_id = ANY($2::uuid[])
               AND rejected.student_id = student.id
               AND COALESCE(rejected.status, 'enrolled') = 'rejected'
           )
           AND (
             NOT EXISTS (
               SELECT 1
               FROM public.student_exam_enrollment_settings AS setting
               WHERE setting.institute_id = $1::uuid
                 AND setting.exam_id = ANY($2::uuid[])
             )
             OR EXISTS (
               SELECT 1
               FROM public.student_exam_enrollments AS enrolled
               WHERE enrolled.institute_id = $1::uuid
                 AND enrolled.exam_id = ANY($2::uuid[])
                 AND enrolled.student_id = student.id
                 AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
             )
           )
         LIMIT 1`, [
                instituteId,
                examIds,
                (0, admitCardAllocationService_1.getExamGroupKey)(exam),
                parsedBody.data.token,
                exam.course_id,
                exam.batch_id,
            ]);
            const credential = credentialResult.rows[0];
            if (!credential) {
                res.status(403).json({
                    success: false,
                    message: 'This admit card is not valid for an enrolled student in this exam.',
                });
                return;
            }
            const markedResult = await db_1.default.query(`INSERT INTO public.student_exam_attendance (
           institute_id, exam_id, student_id, status, attendance_method, marked_by
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'present', 'qr', $4::uuid)
         ON CONFLICT (institute_id, exam_id, student_id) DO UPDATE
           SET status = 'present',
               attendance_method = 'qr',
               marked_at = now(),
               marked_by = EXCLUDED.marked_by
           WHERE student_exam_attendance.status <> 'present'
         RETURNING student_id::text AS student_id, status, attendance_method,
                   marked_at, marked_by::text AS marked_by`, [instituteId, parsedExamId.data, credential.student_id, staffId]);
            let attendance = markedResult.rows[0];
            if (!attendance) {
                const existingResult = await db_1.default.query(`SELECT student_id::text AS student_id, status, attendance_method,
                  marked_at, marked_by::text AS marked_by
           FROM public.student_exam_attendance
           WHERE institute_id = $1::uuid
             AND exam_id = $2::uuid
             AND student_id = $3::uuid`, [instituteId, parsedExamId.data, credential.student_id]);
                attendance = existingResult.rows[0];
            }
            if (!attendance) {
                throw new Error('Unable to persist exam attendance.');
            }
            const studentResult = await db_1.default.query(`SELECT name, roll_number
         FROM public.students
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [credential.student_id, instituteId]);
            res.status(200).json({
                success: true,
                data: {
                    ...attendance,
                    student_name: studentResult.rows[0]?.name || '',
                    roll_number: studentResult.rows[0]?.roll_number || null,
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not mark exam attendance from QR code');
            res.status(500).json({ success: false, message: 'Unable to mark exam attendance' });
        }
    },
    markExamStudentAttendanceManually: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedStudentId = uuidSchema.safeParse(req.params.studentId);
        const parsedBody = examAttendanceManualSchema.safeParse(req.body);
        if (!parsedExamId.success || !parsedStudentId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam or student ID' });
            return;
        }
        if (!parsedBody.success) {
            res.status(400).json({ success: false, message: 'Select present or absent attendance.' });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            await ensureExamAttendanceTable();
            const examResult = await db_1.default.query(`SELECT exam.title, exam.course_id::text AS course_id,
                exam.branch_id::text AS branch_id, exam.branch_ids,
                exam.batch_id::text AS batch_id, exam.exam_type_id::text AS exam_type_id,
                COALESCE(exam_type.academic_year, '') AS academic_year
         FROM public.student_exams AS exam
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id
          AND exam_type.institute_id = exam.institute_id
         WHERE exam.id = $1::uuid
           AND exam.institute_id = $2::uuid
           AND exam.course_id IS NOT NULL
           AND exam.exam_type_id IS NOT NULL`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                res.status(404).json({ success: false, message: 'Scheduled exam not found' });
                return;
            }
            const groupResult = await db_1.default.query(`SELECT exam.id
         FROM public.student_exams AS exam
         WHERE exam.institute_id = $1::uuid
           AND exam.title = $2
           AND exam.course_id = $3::uuid
           AND exam.batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam.exam_type_id = $5::uuid`, [instituteId, exam.title, exam.course_id, exam.batch_id, exam.exam_type_id]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data)) {
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            const eligibleResult = await db_1.default.query(`SELECT student.id::text AS student_id
         FROM public.students AS student
         WHERE student.id = $2::uuid
           AND student.institute_id = $1::uuid
           AND LOWER(COALESCE(student.status, 'active')) = 'active'
           AND ${getExamStudentEligibilitySql('student')}
           AND NOT EXISTS (
             SELECT 1
             FROM public.student_exam_enrollments AS rejected
             WHERE rejected.institute_id = $1::uuid
               AND rejected.exam_id = ANY($5::uuid[])
               AND rejected.student_id = student.id
               AND COALESCE(rejected.status, 'enrolled') = 'rejected'
           )
           AND (
             NOT EXISTS (
               SELECT 1
               FROM public.student_exam_enrollment_settings AS setting
               WHERE setting.institute_id = $1::uuid
                 AND setting.exam_id = ANY($5::uuid[])
             )
             OR EXISTS (
               SELECT 1
               FROM public.student_exam_enrollments AS enrolled
               WHERE enrolled.institute_id = $1::uuid
                 AND enrolled.exam_id = ANY($5::uuid[])
                 AND enrolled.student_id = student.id
                 AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
             )
           )
         LIMIT 1`, [
                instituteId,
                parsedStudentId.data,
                exam.course_id,
                exam.batch_id,
                examIds,
                exam.branch_ids?.length
                    ? exam.branch_ids
                    : exam.branch_id
                        ? [exam.branch_id]
                        : null,
            ]);
            if (!eligibleResult.rows[0]) {
                res.status(403).json({
                    success: false,
                    message: 'Only eligible, enrolled students can be marked present or absent.',
                });
                return;
            }
            const attendanceResult = await db_1.default.query(`INSERT INTO public.student_exam_attendance (
           institute_id, exam_id, student_id, status, attendance_method, marked_by
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $5, 'manual', $4::uuid)
         ON CONFLICT (institute_id, exam_id, student_id) DO UPDATE
           SET status = EXCLUDED.status,
               attendance_method = 'manual',
               marked_at = now(),
               marked_by = EXCLUDED.marked_by
         RETURNING student_id::text AS student_id, status, attendance_method,
                   marked_at, marked_by::text AS marked_by`, [instituteId, parsedExamId.data, parsedStudentId.data, staffId, parsedBody.data.status]);
            let attendance = attendanceResult.rows[0];
            if (!attendance) {
                const existingResult = await db_1.default.query(`SELECT student_id::text AS student_id, status, attendance_method,
                  marked_at, marked_by::text AS marked_by
           FROM public.student_exam_attendance
           WHERE institute_id = $1::uuid
             AND exam_id = $2::uuid
             AND student_id = $3::uuid`, [instituteId, parsedExamId.data, parsedStudentId.data]);
                attendance = existingResult.rows[0];
            }
            if (!attendance) {
                throw new Error('Unable to persist exam attendance.');
            }
            res.status(200).json({ success: true, data: attendance });
        }
        catch (error) {
            logger.error({
                error,
                instituteId,
                examId: parsedExamId.data,
                studentId: parsedStudentId.data,
            }, 'Could not manually mark exam student attendance');
            res.status(500).json({ success: false, message: 'Unable to update exam attendance' });
        }
    },
    listExamEnrollments: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        try {
            await Promise.all([
                (0, ensureBranchSchema_1.ensureBranchSchema)(),
                ensureExamDraftTable(),
                ensureExamEnrollmentTables(),
            ]);
            const examResult = await db_1.default.query(`SELECT exam.id, exam.title, exam.course_id, exam.branch_id, exam.branch_ids,
                exam.batch_id, exam.exam_type_id,
                exam.exam_status, exam.status, course.name AS course_name,
                batch.name AS batch_name, exam_type.name AS exam_category_name,
                exam_type.academic_year
         FROM public.student_exams AS exam
         LEFT JOIN public.courses AS course ON course.id = exam.course_id
         LEFT JOIN public.batches AS batch ON batch.id = exam.batch_id
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id AND exam_type.institute_id = exam.institute_id
         WHERE exam.id = $1::uuid AND exam.institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const listEnrollAccess = await assertExamScopeAccess(db_1.default, instituteId, req, {
                id: parsedExamId.data,
                course_id: exam.course_id,
                batch_id: exam.batch_id,
            });
            if (!listEnrollAccess.ok) {
                res.status(listEnrollAccess.status || 403).json({
                    success: false,
                    message: listEnrollAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const groupResult = await db_1.default.query(`SELECT exam.id, exam.subject_id, exam.subject_name, exam.exam_status,
                subject.code AS subject_code, exam.exam_date::text AS exam_date
         FROM public.student_exams AS exam
         LEFT JOIN public.subjects AS subject ON subject.id = exam.subject_id
         WHERE exam.institute_id = $1::uuid
           AND exam.title = $2
           AND exam.course_id IS NOT DISTINCT FROM $3::uuid
           AND exam.batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam.exam_type_id IS NOT DISTINCT FROM $5::uuid
           AND exam.branch_id IS NOT DISTINCT FROM $6::uuid
           AND exam.branch_ids IS NOT DISTINCT FROM $7::uuid[]
         ORDER BY exam.exam_date ASC, subject.name ASC`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
                exam.branch_id,
                exam.branch_ids || [],
            ]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data)) {
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            if (!exam.course_id) {
                res.status(400).json({
                    success: false,
                    message: 'This exam is not linked to a course and cannot enroll students.',
                });
                return;
            }
            const eligibleSql = getExamStudentEligibilitySql('student');
            const enrollScope = (0, userScope_1.getUserScope)(req);
            const enrollStudentParams = [
                instituteId,
                examIds,
                exam.course_id,
                exam.batch_id,
                exam.branch_ids?.length ? exam.branch_ids : exam.branch_id ? [exam.branch_id] : null,
            ];
            let enrollStudentScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, enrollScope, 'student.branch_id', enrollStudentParams);
            enrollStudentScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(enrollScope, 'student.course_id', enrollStudentParams);
            enrollStudentScopeSql += (0, userScope_1.buildBatchScopeCondition)(enrollScope, 'student.batch_id', enrollStudentParams, {
                enrollmentStudentIdExpr: 'student.id',
                courseColumnExpr: 'student.course_id',
            });
            const studentsResult = await db_1.default.query(`SELECT student.id, student.student_id, student.admission_no, student.name,
                student.roll_number, student.email, student.phone,
                COALESCE(
                  NULLIF(BTRIM(student.photo_url), ''),
                  NULLIF(BTRIM(student_application.photo_url), ''),
                  NULLIF(BTRIM(student_application.answers ->> 'photo_url'), ''),
                  NULLIF(BTRIM(student_application.answers ->> 'photo_base64'), ''),
                  (
                    SELECT '/' || photo_document.storage_key
                    FROM public.application_documents AS photo_document
                    WHERE photo_document.application_id = student_application.id
                      AND photo_document.institute_id = student_application.institute_id
                      AND split_part(photo_document.storage_key, '/', 3) = 'student_photo'
                    LIMIT 1
                  )
                ) AS photo_url,
                student.gender, student.date_of_birth,
                course.name AS course_name, batch.name AS batch_name,
                COALESCE((
                  SELECT string_agg(DISTINCT selected_branch.name, ', ' ORDER BY selected_branch.name)
                  FROM public.student_enrollments AS branch_enrollment
                  LEFT JOIN public.batches AS branch_batch
                    ON branch_batch.id = branch_enrollment.batch_id
                   AND branch_batch.institute_id = branch_enrollment.institute_id
                  LEFT JOIN public.branches AS selected_branch
                    ON selected_branch.id = COALESCE(
                      branch_enrollment.branch_id,
                      branch_batch.branch_id,
                      student.branch_id,
                      student_application.branch_id
                    )
                   AND selected_branch.institute_id = student.institute_id
                  WHERE branch_enrollment.student_id = student.id
                    AND branch_enrollment.institute_id = student.institute_id
                    AND branch_enrollment.course_id = $3::uuid
                    AND LOWER(COALESCE(branch_enrollment.status, 'active')) = 'active'
                    AND (
                      $4::uuid IS NULL
                      OR COALESCE(branch_enrollment.batch_id, student.batch_id) = $4::uuid
                    )
                    AND (
                      $5::uuid[] IS NULL
                      OR cardinality($5::uuid[]) = 0
                      OR COALESCE(
                        branch_enrollment.branch_id,
                        branch_batch.branch_id,
                        student.branch_id,
                        student_application.branch_id
                      ) = ANY($5::uuid[])
                    )
                ), student_branch.name) AS branch_name,
                (${eligibleSql}) AS is_eligible,
                (
                  (${eligibleSql})
                  AND NOT EXISTS (
                    SELECT 1 FROM public.student_exam_enrollments AS rejected
                    WHERE rejected.institute_id = $1::uuid
                      AND rejected.exam_id = ANY($2::uuid[])
                      AND rejected.student_id = student.id
                      AND COALESCE(rejected.status, 'enrolled') = 'rejected'
                  )
                  AND (
                    NOT EXISTS (
                      SELECT 1 FROM public.student_exam_enrollment_settings AS setting
                      WHERE setting.institute_id = $1::uuid
                        AND setting.exam_id = ANY($2::uuid[])
                    )
                    OR EXISTS (
                      SELECT 1 FROM public.student_exam_enrollments AS enrolled
                      WHERE enrolled.institute_id = $1::uuid
                        AND enrolled.exam_id = ANY($2::uuid[])
                        AND enrolled.student_id = student.id
                        AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
                    )
                  )
                ) AS is_enrolled,
                EXISTS (
                  SELECT 1 FROM public.student_exam_enrollments AS enrolled
                  WHERE enrolled.institute_id = $1::uuid
                    AND enrolled.exam_id = ANY($2::uuid[])
                    AND enrolled.student_id = student.id
                    AND COALESCE(enrolled.status, 'enrolled') = 'rejected'
                ) AS is_rejected,
                EXISTS (
                  SELECT 1 FROM public.student_exam_results AS result
                  WHERE result.institute_id = $1::uuid
                    AND result.exam_id = ANY($2::uuid[])
                    AND result.student_id = student.id
                ) AS has_results,
                EXISTS (
                  SELECT 1 FROM public.student_exam_calculated_results AS calculated
                  WHERE calculated.institute_id = $1::uuid
                    AND calculated.exam_id = ANY($2::uuid[])
                    AND calculated.student_id = student.id
                    AND calculated.published_at IS NOT NULL
                ) AS has_published_results
         FROM public.students AS student
         LEFT JOIN public.courses AS course ON course.id = student.course_id
         LEFT JOIN public.batches AS batch ON batch.id = student.batch_id
         LEFT JOIN public.applications AS student_application
           ON student_application.id = student.application_id
          AND student_application.institute_id = student.institute_id
          AND LOWER(student_application.status) IN ('approved', 'admitted')
         LEFT JOIN public.branches AS student_branch
           ON student_branch.id = COALESCE(batch.branch_id, student_application.branch_id, student.branch_id)
          AND student_branch.institute_id = student.institute_id
         WHERE student.institute_id = $1::uuid
           ${enrollStudentScopeSql}
           AND (
             (
               LOWER(COALESCE(student.status, 'active')) = 'active'
               AND (${eligibleSql})
             )
             OR EXISTS (
               SELECT 1 FROM public.student_exam_enrollments AS enrolled
               WHERE enrolled.institute_id = $1::uuid
                 AND enrolled.exam_id = ANY($2::uuid[])
                 AND enrolled.student_id = student.id
             )
           )
         ORDER BY COALESCE(student.roll_number, student.student_id, student.name) ASC`, enrollStudentParams);
            const managementResult = await db_1.default.query(`SELECT EXISTS (
           SELECT 1 FROM public.student_exam_enrollment_settings
           WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])
         ) AS managed`, [instituteId, examIds]);
            res.status(200).json({
                success: true,
                data: {
                    exam: {
                        ...exam,
                        subjects: groupResult.rows,
                        is_active: groupResult.rows.every(row => row.exam_status === 'active'),
                    },
                    students: studentsResult.rows,
                    eligible_count: studentsResult.rows.filter(student => student.is_eligible).length,
                    enrolled_count: studentsResult.rows.filter(student => student.is_enrolled).length,
                    enrollment_managed: Boolean(managementResult.rows[0]?.managed),
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not list exam enrollments');
            res.status(500).json({ success: false, message: 'Unable to load exam enrollments' });
        }
    },
    enrollStudentsInExam: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = examEnrollmentSchema.safeParse(req.body);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid student selection',
            });
            return;
        }
        const studentIds = [...new Set(parsedBody.data.student_ids)];
        let client;
        try {
            await Promise.all([
                (0, ensureBranchSchema_1.ensureBranchSchema)(),
                ensureExamDraftTable(),
                ensureExamEnrollmentTables(),
            ]);
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const examResult = await client.query(`SELECT title, course_id, batch_id, exam_type_id, branch_id, branch_ids
         FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid
         FOR UPDATE`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const deleteAccess = await assertExamScopeAccess(client, instituteId, req, {
                id: parsedExamId.data,
                course_id: exam.course_id,
                batch_id: exam.batch_id,
            }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!deleteAccess.ok) {
                await client.query('ROLLBACK');
                res.status(deleteAccess.status || 403).json({
                    success: false,
                    message: deleteAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            if (!exam.course_id) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'This exam is not linked to a course and cannot enroll students.',
                });
                return;
            }
            const groupResult = await client.query(`SELECT id, exam_status
         FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid
           AND branch_id IS NOT DISTINCT FROM $6::uuid
           AND branch_ids IS NOT DISTINCT FROM $7::uuid[]
         FOR UPDATE`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
                exam.branch_id,
                exam.branch_ids || [],
            ]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data)) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            const eligibleStudents = await client.query(`SELECT student.id
         FROM public.students AS student
         WHERE student.id = ANY($1::uuid[])
           AND student.institute_id = $2::uuid
           AND LOWER(COALESCE(student.status, 'active')) = 'active'
           AND ${getExamStudentEligibilitySql('student', 5)}`, [
                studentIds,
                instituteId,
                exam.course_id,
                exam.batch_id,
                exam.branch_ids?.length ? exam.branch_ids : exam.branch_id ? [exam.branch_id] : null,
            ]);
            if (eligibleStudents.rows.length !== studentIds.length) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Only active students enrolled in this exam course and batch can be added.',
                });
                return;
            }
            await client.query(`INSERT INTO public.student_exam_enrollment_settings (exam_id, institute_id)
         SELECT selected_exam.exam_id, $2::uuid
         FROM unnest($1::uuid[]) AS selected_exam(exam_id)
         ON CONFLICT (exam_id)
         DO UPDATE SET enrollment_required = true, updated_at = now()`, [examIds, instituteId]);
            const inserted = await client.query(`INSERT INTO public.student_exam_enrollments (
           exam_id, institute_id, student_id, enrolled_by
         )
         SELECT exam.id, $2::uuid, selected_student.student_id, $4::uuid
         FROM public.student_exams AS exam
         CROSS JOIN unnest($3::uuid[]) AS selected_student(student_id)
         WHERE exam.id = ANY($1::uuid[]) AND exam.institute_id = $2::uuid
         ON CONFLICT (exam_id, student_id)
         DO UPDATE SET
           status = 'enrolled',
           reason = NULL,
           rejected_by = NULL,
           rejected_at = NULL,
           enrolled_by = EXCLUDED.enrolled_by,
           enrolled_at = now()`, [examIds, instituteId, studentIds, staffId]);
            await client.query(`DELETE FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])`, [instituteId, examIds]);
            await client.query('COMMIT');
            const enrolledCount = inserted.rowCount || 0;
            res.status(200).json({
                success: true,
                data: { enrolled_count: enrolledCount },
                message: `Enrolled ${enrolledCount} student${enrolledCount === 1 ? '' : 's'} in the exam.`,
            });
        }
        catch (error) {
            if (client)
                await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not enroll students in exam');
            res.status(500).json({ success: false, message: 'Unable to enroll students' });
        }
        finally {
            client?.release();
        }
    },
    updateStudentExamEnrollment: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedStudentId = uuidSchema.safeParse(req.params.studentId);
        const parsedBody = examEnrollmentStatusSchema.safeParse(req.body);
        if (!parsedExamId.success || !parsedStudentId.success || !parsedBody.success) {
            res.status(400).json({
                success: false,
                message: 'Invalid exam enrollment request',
            });
            return;
        }
        try {
            await Promise.all([
                (0, ensureBranchSchema_1.ensureBranchSchema)(),
                ensureExamDraftTable(),
                ensureExamEnrollmentTables(),
            ]);
            const examResult = await db_1.default.query(`SELECT title, course_id, batch_id, exam_type_id, branch_id, branch_ids
         FROM public.student_exams
         WHERE id = $1::uuid AND institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            const exam = examResult.rows[0];
            if (!exam) {
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const listEnrollAccess = await assertExamScopeAccess(db_1.default, instituteId, req, { id: parsedExamId.data, course_id: exam.course_id, batch_id: exam.batch_id }, { requireUnsharedBatch: true });
            if (!listEnrollAccess.ok) {
                res.status(listEnrollAccess.status || 403).json({
                    success: false,
                    message: listEnrollAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const targetStudent = await resolveStudentRecord(db_1.default, instituteId, parsedStudentId.data, true);
            if (!targetStudent) {
                res.status(404).json({ success: false, message: 'Student not found' });
                return;
            }
            if (!(await canAccessStudentRecord(db_1.default, instituteId, (0, userScope_1.getUserScope)(req), targetStudent))) {
                res.status(403).json({ success: false, message: 'Permission denied for this student.' });
                return;
            }
            const groupResult = await db_1.default.query(`SELECT id FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid
           AND branch_id IS NOT DISTINCT FROM $6::uuid
           AND branch_ids IS NOT DISTINCT FROM $7::uuid[]`, [
                instituteId,
                exam.title,
                exam.course_id,
                exam.batch_id,
                exam.exam_type_id,
                exam.branch_id,
                exam.branch_ids || [],
            ]);
            const examIds = groupResult.rows.map(row => row.id);
            if (!examIds.includes(parsedExamId.data)) {
                res.status(404).json({ success: false, message: 'Exam group not found' });
                return;
            }
            if (parsedBody.data.status === 'rejected') {
                await db_1.default.query(`INSERT INTO public.student_exam_enrollment_settings (exam_id, institute_id)
           SELECT id, $2::uuid FROM public.student_exams
           WHERE id = ANY($1::uuid[]) AND institute_id = $2::uuid
           ON CONFLICT (exam_id) DO UPDATE SET enrollment_required = true, updated_at = now()`, [examIds, instituteId]);
                await db_1.default.query(`INSERT INTO public.student_exam_enrollments (
             exam_id, institute_id, student_id, status, reason, rejected_by, rejected_at
           )
           SELECT id, $2::uuid, $3::uuid, 'rejected', $4, $5::uuid, now()
           FROM public.student_exams
           WHERE id = ANY($1::uuid[]) AND institute_id = $2::uuid
           ON CONFLICT (exam_id, student_id)
           DO UPDATE SET status = 'rejected', reason = EXCLUDED.reason,
             rejected_by = EXCLUDED.rejected_by, rejected_at = now(),
             enrolled_by = NULL, enrolled_at = now()`, [examIds, instituteId, parsedStudentId.data, parsedBody.data.reason || null, staffId]);
                await db_1.default.query(`DELETE FROM public.student_exam_results
           WHERE institute_id = $1::uuid
             AND exam_id = ANY($2::uuid[])
             AND student_id = $3::uuid`, [instituteId, examIds, parsedStudentId.data]);
            }
            else {
                await db_1.default.query(`UPDATE public.student_exam_enrollments
           SET status = 'enrolled', reason = NULL, rejected_by = NULL, rejected_at = NULL,
               enrolled_by = $4::uuid, enrolled_at = now()
           WHERE institute_id = $1::uuid
             AND exam_id = ANY($2::uuid[])
             AND student_id = $3::uuid`, [instituteId, examIds, parsedStudentId.data, staffId]);
            }
            await db_1.default.query(`DELETE FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])`, [instituteId, examIds]);
            await db_1.default.query(`UPDATE public.student_exams
         SET status = 'scheduled', updated_at = now()
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[]) AND status = 'published'`, [instituteId, examIds]);
            res.status(200).json({
                success: true,
                data: { status: parsedBody.data.status },
                message: parsedBody.data.status === 'rejected'
                    ? 'Student is not allowed to take this exam.'
                    : 'Student enrollment restored.',
            });
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not update exam enrollment');
            res.status(500).json({ success: false, message: 'Unable to update exam enrollment' });
        }
    },
    getStudentRankings: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            await (0, ensureBranchSchema_1.ensureBranchSchema)();
            const scope = (0, userScope_1.getUserScope)(req);
            const rankParams = [instituteId];
            let rankScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 'COALESCE(exam.branch_id, batch.branch_id, student.branch_id)', rankParams);
            rankScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 'COALESCE(exam.course_id, student.course_id)', rankParams);
            rankScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 'COALESCE(exam.batch_id, student.batch_id)', rankParams, { enrollmentStudentIdExpr: 'student.id', courseColumnExpr: 'exam.course_id' });
            const teacher = await getTeacherExamRestriction(db_1.default, instituteId, req);
            if (teacher.isTeacher) {
                if (teacher.batchIds.length === 0) {
                    rankScopeSql += ' AND FALSE';
                }
                else {
                    rankParams.push(teacher.batchIds);
                    rankScopeSql += ` AND COALESCE(exam.batch_id, student.batch_id) = ANY($${rankParams.length}::uuid[])`;
                }
            }
            const rankings = await db_1.default.query(`SELECT calculated.exam_id::text AS exam_id, exam.title AS exam_title,
                course.name AS course_name, batch.name AS batch_name,
                exam_type.name AS exam_category_name, exam_type.academic_year,
                student.id::text AS student_id, student.student_id AS student_code,
                student.name AS student_name, student.roll_number,
                calculated.rank, calculated.total_marks, calculated.max_marks,
                calculated.percentage, calculated.grade, calculated.result_status,
                calculated.ranking_generated_at, calculated.published_at
         FROM public.student_exam_calculated_results AS calculated
         JOIN public.student_exams AS exam
           ON exam.id = calculated.exam_id AND exam.institute_id = calculated.institute_id
         JOIN public.students AS student
           ON student.id = calculated.student_id AND student.institute_id = calculated.institute_id
         LEFT JOIN public.courses AS course ON course.id = exam.course_id
         LEFT JOIN public.batches AS batch ON batch.id = exam.batch_id
         LEFT JOIN public.institute_exam_types AS exam_type
           ON exam_type.id = exam.exam_type_id AND exam_type.institute_id = exam.institute_id
         WHERE calculated.institute_id = $1::uuid
           AND calculated.ranking_generated_at IS NOT NULL
           AND calculated.rank > 0
           ${rankScopeSql}
         ORDER BY calculated.ranking_generated_at DESC, exam.title ASC,
                  calculated.rank ASC, student.name ASC`, rankParams);
            res.status(200).json({ success: true, data: rankings.rows });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not load generated student rankings');
            res.status(500).json({ success: false, message: 'Unable to load generated student rankings' });
        }
    },
    getExamResultVerification: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            const review = await loadExamResultReview(db_1.default, parsedExamId.data, instituteId);
            if (!review) {
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            if (!review.exam.course_id) {
                res.status(400).json({
                    success: false,
                    message: 'This exam must be linked to a course before results can be verified.',
                });
                return;
            }
            const verifyAccess = await assertExamScopeAccess(db_1.default, instituteId, req, {
                id: parsedExamId.data,
                course_id: review.exam.course_id,
                batch_id: review.exam.batch_id,
            });
            if (!verifyAccess.ok) {
                res.status(verifyAccess.status || 403).json({
                    success: false,
                    message: verifyAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const verifyScope = (0, userScope_1.getUserScope)(req);
            const calcParams = [instituteId, review.anchor_exam_id, review.student_ids];
            let calcStudentScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, verifyScope, 'student.branch_id', calcParams);
            calcStudentScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(verifyScope, 'student.course_id', calcParams);
            calcStudentScopeSql += (0, userScope_1.buildBatchScopeCondition)(verifyScope, 'student.batch_id', calcParams, {
                enrollmentStudentIdExpr: 'student.id',
                courseColumnExpr: 'student.course_id',
            });
            const calculatedResult = review.anchor_exam_id
                ? await db_1.default.query(`SELECT calculated.student_id, student.student_id AS student_code,
                    student.name, student.roll_number, calculated.total_marks,
                    calculated.max_marks, calculated.percentage, calculated.grade,
                    calculated.result_status, calculated.rank,
                    calculated.subject_count, calculated.attended_subject_count,
                    calculated.absent_subject_count, calculated.calculated_at,
                    calculated.ranking_generated_at, calculated.published_at,
                    calculated.published_by
             FROM public.student_exam_calculated_results AS calculated
             JOIN public.students AS student ON student.id = calculated.student_id
             WHERE calculated.institute_id = $1::uuid
               AND calculated.exam_id = $2::uuid
               AND calculated.student_id = ANY($3::uuid[])
               ${calcStudentScopeSql}
             ORDER BY calculated.rank ASC, COALESCE(student.roll_number, student.student_id, student.name) ASC`, calcParams)
                : { rows: [] };
            const calculatedAt = calculatedResult.rows[0]?.calculated_at || null;
            const subjectMarksByStudent = await loadExamGroupSubjectMarks(db_1.default, instituteId, review.exam_ids, calculatedResult.rows.map(row => row.student_id));
            res.status(200).json({
                success: true,
                data: {
                    exam: review.exam,
                    subjects: review.subjects,
                    student_count: review.student_ids.length,
                    is_complete: review.subjects.length > 0 &&
                        review.student_ids.length > 0 &&
                        review.subjects.every(subject => subject.pending_count === 0),
                    calculated_at: calculatedAt,
                    ranking_generated_at: calculatedResult.rows[0]?.ranking_generated_at || null,
                    is_published: Boolean(calculatedResult.rows[0]?.published_at),
                    published_at: calculatedResult.rows[0]?.published_at || null,
                    calculated_results: calculatedResult.rows.map(row => ({
                        ...row,
                        subject_results: subjectMarksByStudent.get(row.student_id) || [],
                    })),
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not load exam result verification');
            res.status(500).json({ success: false, message: 'Unable to load result verification' });
        }
    },
    saveExamSubjectVerification: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = saveExamSubjectVerificationSchema.safeParse(req.body);
        if (!parsedExamId.success || !parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.success ? 'Invalid exam ID' : 'Invalid subject verification update',
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await ensureExamEnrollmentTables();
            await client.query('BEGIN');
            let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            await client.query(`SELECT id
         FROM public.student_exams
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])
         FOR UPDATE`, [instituteId, review.exam_ids]);
            review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const subject = review.subjects.find(item => item.id === parsedBody.data.subject_exam_id);
            if (!subject) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Subject exam not found' });
                return;
            }
            const subjectVerifyAccess = await assertExamScopeAccess(client, instituteId, req, { id: subject.id, course_id: review.exam.course_id, batch_id: review.exam.batch_id }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!subjectVerifyAccess.ok) {
                await client.query('ROLLBACK');
                res.status(subjectVerifyAccess.status || 403).json({
                    success: false,
                    message: subjectVerifyAccess.message || 'Permission denied for this subject exam.',
                });
                return;
            }
            if (parsedBody.data.verified && subject.pending_count > 0) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Complete marks and attendance for this subject before verifying it.',
                });
                return;
            }
            if (subject.result_verified !== parsedBody.data.verified) {
                const publishedResult = await client.query(`SELECT EXISTS (
             SELECT 1
             FROM public.student_exam_calculated_results
             WHERE institute_id = $1::uuid
               AND exam_id = $2::uuid
               AND published_at IS NOT NULL
           ) AS published`, [instituteId, review.anchor_exam_id]);
                if (publishedResult.rows[0]?.published) {
                    await client.query('ROLLBACK');
                    res.status(409).json({
                        success: false,
                        message: 'Subject verification cannot be changed after results are published.',
                    });
                    return;
                }
                await client.query(`DELETE FROM public.student_exam_calculated_results
           WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])`, [instituteId, review.exam_ids]);
            }
            await client.query(`UPDATE public.student_exams
         SET result_verified = $1, updated_at = now()
         WHERE institute_id = $2::uuid AND id = $3::uuid`, [parsedBody.data.verified, instituteId, subject.id]);
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: parsedBody.data.verified ? 'Subject verification saved.' : 'Subject unverified.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK');
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not save subject verification');
            res.status(500).json({ success: false, message: 'Unable to save subject verification' });
        }
        finally {
            client.release();
        }
    },
    calculateExamGroupResults: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = calculateExamResultsSchema.safeParse(req.body);
        if (!parsedExamId.success || !parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.success ? 'Invalid exam ID' : 'Verify every subject before calculating results.',
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await Promise.all([
                ensureExamEnrollmentTables(),
                (0, admitCardAllocationService_1.ensureAllocationTable)(),
                (0, examConfigurationService_1.ensureExamConfigurationTable)(),
            ]);
            await client.query('BEGIN');
            let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            if (!review.exam.course_id) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'This exam must be linked to a course before results can be calculated.',
                });
                return;
            }
            const calcAccess = await assertExamScopeAccess(client, instituteId, req, { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id }, { requireUnsharedBatch: true });
            if (!calcAccess.ok) {
                await client.query('ROLLBACK');
                res.status(calcAccess.status || 403).json({
                    success: false,
                    message: calcAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const existingPublication = await client.query(`SELECT EXISTS (
           SELECT 1
           FROM public.student_exam_calculated_results
           WHERE institute_id = $1::uuid
             AND exam_id = $2::uuid
             AND published_at IS NOT NULL
         ) AS published`, [instituteId, review.anchor_exam_id]);
            if (existingPublication.rows[0]?.published) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Published exam results cannot be recalculated.',
                });
                return;
            }
            await client.query(`SELECT id FROM public.student_exams
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])
         FOR UPDATE`, [instituteId, review.exam_ids]);
            review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            if (review.exam.exam_status !== 'active') {
                const scheduleProgress = await client.query(`SELECT exam.subject_id,
                  (
                    exam.exam_date IS NOT NULL
                    AND exam.start_time IS NOT NULL
                    AND exam.end_time IS NOT NULL
                    AND exam.duration_minutes > 0
                    AND EXTRACT(EPOCH FROM (exam.end_time - exam.start_time)) / 60
                        = exam.duration_minutes
                    AND NULLIF(BTRIM(exam.room), '') IS NOT NULL
                    AND NULLIF(BTRIM(exam.invigilator), '') IS NOT NULL
                  ) AS is_complete
           FROM public.student_exams AS exam
           WHERE exam.institute_id = $1::uuid AND exam.id = ANY($2::uuid[])`, [instituteId, review.exam_ids]);
                const configurationResult = review.exam.course_id && review.exam.exam_type_id && review.exam.academic_year
                    ? await client.query(`SELECT ARRAY(
                   SELECT DISTINCT configured.subject->>'subject_id'
                   FROM jsonb_array_elements(configuration.subjects) AS configured(subject)
                   WHERE NOT COALESCE((configured.subject->>'is_cancelled')::boolean, false)
                 ) AS expected_subject_ids
                 FROM public.institute_exam_configurations AS configuration
                 WHERE configuration.institute_id = $1::uuid
                   AND configuration.exam_title = $2
                   AND configuration.academic_year = $3
                   AND configuration.course_id = $4::uuid
                   AND configuration.exam_type_id = $5::uuid
                   AND (
                     configuration.batch_id IS NOT DISTINCT FROM $6::uuid
                     OR configuration.batch_id IS NULL
                   )
                 ORDER BY (configuration.batch_id IS NOT NULL) DESC
                 LIMIT 1`, [
                        instituteId,
                        review.exam.title,
                        review.exam.academic_year,
                        review.exam.course_id,
                        review.exam.exam_type_id,
                        review.exam.batch_id,
                    ])
                    : { rows: [] };
                const expectedSubjectIds = new Set(configurationResult.rows[0]?.expected_subject_ids || []);
                const scheduledSubjectIds = new Set(scheduleProgress.rows
                    .map(row => row.subject_id)
                    .filter((subjectId) => Boolean(subjectId)));
                const scheduleComplete = scheduleProgress.rows.length === review.exam_ids.length &&
                    scheduleProgress.rows.every(row => row.is_complete) &&
                    scheduleProgress.rows.length === expectedSubjectIds.size &&
                    expectedSubjectIds.size > 0 &&
                    expectedSubjectIds.size === scheduledSubjectIds.size &&
                    [...expectedSubjectIds].every(subjectId => scheduledSubjectIds.has(subjectId));
                const allocationKey = review.exam.course_id && review.exam.exam_type_id
                    ? (0, admitCardAllocationService_1.getExamGroupKey)({
                        title: review.exam.title,
                        course_id: review.exam.course_id,
                        batch_id: review.exam.batch_id,
                        exam_type_id: review.exam.exam_type_id,
                        academic_year: review.exam.academic_year || '',
                    })
                    : null;
                const allocationResult = allocationKey
                    ? await client.query(`SELECT EXISTS (
                 SELECT 1
                 FROM public.student_exam_admit_card_allocations
                 WHERE institute_id = $1::uuid AND exam_group_key = $2
               ) AS allocated`, [instituteId, allocationKey])
                    : { rows: [] };
                const enrollmentProgress = review.exam.course_id
                    ? await getExamEnrollmentProgress(client, instituteId, review.exam_ids, review.exam.course_id, review.exam.batch_id, review.exam.branch_ids?.length
                        ? review.exam.branch_ids
                        : review.exam.branch_id
                            ? [review.exam.branch_id]
                            : null)
                    : { eligible_count: 0, addressed_count: 0, enrolled_count: 0 };
                const missingSteps = [];
                if (!scheduleComplete) {
                    missingSteps.push('complete subject scheduling');
                }
                if (!allocationResult.rows[0]?.allocated) {
                    missingSteps.push('allocate an admit-card template');
                }
                if (enrollmentProgress.eligible_count === 0 ||
                    enrollmentProgress.addressed_count < enrollmentProgress.eligible_count ||
                    enrollmentProgress.enrolled_count === 0) {
                    missingSteps.push('confirm enrollment for every eligible student');
                }
                if (missingSteps.length > 0) {
                    await client.query('ROLLBACK');
                    res.status(409).json({
                        success: false,
                        message: `Complete the exam workflow before calculating results: ${missingSteps.join(', ')}.`,
                    });
                    return;
                }
            }
            const subjectIds = review.subjects.map(subject => subject.id);
            const verifiedIds = [...new Set(parsedBody.data.verified_subject_ids)].sort();
            if (subjectIds.length !== verifiedIds.length ||
                subjectIds.some(subjectId => !verifiedIds.includes(subjectId)) ||
                review.subjects.some(subject => !subject.result_verified)) {
                await client.query('ROLLBACK');
                res.status(400).json({
                    success: false,
                    message: 'Verify every subject in this exam before calculating results.',
                });
                return;
            }
            if (review.student_ids.length === 0) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'There are no eligible or enrolled students in this exam.',
                });
                return;
            }
            const incompleteSubjects = review.subjects.filter(subject => subject.pending_count > 0);
            if (incompleteSubjects.length > 0) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: `Marks or attendance are missing for ${incompleteSubjects
                        .map(subject => subject.subject_name)
                        .join(', ')}.`,
                });
                return;
            }
            if (!review.anchor_exam_id) {
                await client.query('ROLLBACK');
                res.status(409).json({ success: false, message: 'No subject schedules are available.' });
                return;
            }
            const gradeRules = await (0, gradeService_1.getActiveGradeRules)(instituteId, client);
            const aggregateResult = await client.query(`SELECT student.id AS student_id, student.student_id AS student_code,
                student.name, student.roll_number,
                SUM(CASE WHEN result.result_status = 'absent'
                         THEN 0 ELSE COALESCE(result.obtained_marks, 0) END) AS total_marks,
                SUM(exam.max_marks) AS max_marks,
                SUM(exam.passing_marks) AS passing_marks,
                COUNT(result.student_id) FILTER (WHERE result.result_status = 'absent')::int
                  AS absent_subject_count
         FROM public.students AS student
         JOIN unnest($1::uuid[]) AS expected(student_id) ON expected.student_id = student.id
         CROSS JOIN public.student_exams AS exam
         LEFT JOIN public.student_exam_results AS result
           ON result.exam_id = exam.id
          AND result.institute_id = $2::uuid
          AND result.student_id = student.id
         WHERE exam.id = ANY($3::uuid[]) AND exam.institute_id = $2::uuid
         GROUP BY student.id, student.student_id, student.name, student.roll_number`, [review.student_ids, instituteId, review.exam_ids]);
            const calculationTime = new Date().toISOString();
            const calculations = aggregateResult.rows.map(row => {
                const totalMarks = Number(row.total_marks);
                const maxMarks = Number(row.max_marks);
                const passingMarks = Number(row.passing_marks);
                const grade = computeGrade(totalMarks, maxMarks, passingMarks, gradeRules);
                return {
                    ...row,
                    total_marks: Number(totalMarks.toFixed(2)),
                    max_marks: Number(maxMarks.toFixed(2)),
                    percentage: maxMarks > 0 ? Number(((totalMarks / maxMarks) * 100).toFixed(2)) : 0,
                    grade: grade.grade,
                    result_status: grade.status,
                    absent_subject_count: Number(row.absent_subject_count),
                    subject_count: review.subjects.length,
                    attended_subject_count: review.subjects.length - Number(row.absent_subject_count),
                    rank: 0,
                    calculated_at: calculationTime,
                    published_at: null,
                    published_by: null,
                };
            });
            const getRankingScore = (result) => review.exam.calculate_percentage ? result.percentage : result.total_marks;
            calculations.sort((left, right) => getRankingScore(right) - getRankingScore(left) ||
                String(left.roll_number || left.student_code || left.name).localeCompare(String(right.roll_number || right.student_code || right.name)));
            await client.query(`DELETE FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])`, [instituteId, review.exam_ids]);
            for (const result of calculations) {
                await client.query(`INSERT INTO public.student_exam_calculated_results (
             institute_id, exam_id, student_id, total_marks, max_marks, percentage,
             grade, result_status, rank, subject_count, attended_subject_count,
             absent_subject_count, calculated_by, calculated_at
           ) VALUES (
             $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12,
             $13::uuid, $14::timestamptz
           )`, [
                    instituteId,
                    review.anchor_exam_id,
                    result.student_id,
                    result.total_marks,
                    result.max_marks,
                    result.percentage,
                    result.grade,
                    result.result_status,
                    result.rank,
                    result.subject_count,
                    result.attended_subject_count,
                    result.absent_subject_count,
                    staffId,
                    result.calculated_at,
                ]);
            }
            await client.query(`UPDATE public.student_exams
         SET exam_status = 'active'
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])`, [instituteId, review.exam_ids]);
            const subjectMarksByStudent = await loadExamGroupSubjectMarks(client, instituteId, review.exam_ids, review.student_ids);
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                data: {
                    calculated_at: calculationTime,
                    calculated_results: calculations.map(result => ({
                        ...result,
                        subject_results: subjectMarksByStudent.get(result.student_id) || [],
                    })),
                },
                message: `Calculated results for ${calculations.length} student${calculations.length === 1 ? '' : 's'} across ${review.subjects.length} subject${review.subjects.length === 1 ? '' : 's'}.`,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not calculate exam group results');
            res.status(500).json({ success: false, message: 'Unable to calculate exam results' });
        }
        finally {
            client.release();
        }
    },
    generateExamGroupRanking: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await ensureExamEnrollmentTables();
            await client.query('BEGIN');
            let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            await client.query(`SELECT id FROM public.student_exams
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])
         FOR UPDATE`, [instituteId, review.exam_ids]);
            review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            if (!review.exam.enable_student_ranking) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Student ranking is disabled in this exam configuration.',
                });
                return;
            }
            const rankGenAccess = await assertExamScopeAccess(client, instituteId, req, { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id }, { requireUnsharedBatch: true });
            if (!rankGenAccess.ok) {
                await client.query('ROLLBACK');
                res.status(rankGenAccess.status || 403).json({
                    success: false,
                    message: rankGenAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            if (review.student_ids.length === 0 ||
                review.subjects.length === 0 ||
                review.subjects.some(subject => subject.pending_count > 0 || !subject.result_verified)) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Verify every subject and complete marks and attendance before generating rankings.',
                });
                return;
            }
            const calculationState = await client.query(`SELECT COUNT(*)::int AS result_count,
                COUNT(*) FILTER (WHERE student_id = ANY($3::uuid[]))::int AS eligible_count,
                MIN(published_at) AS published_at
         FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = $2::uuid`, [instituteId, review.anchor_exam_id, review.student_ids]);
            const state = calculationState.rows[0];
            if (!state) {
                throw new Error('Could not read the calculated result state.');
            }
            if (Number(state.result_count || 0) !== review.student_ids.length ||
                Number(state.eligible_count || 0) !== review.student_ids.length) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Verify and calculate the latest exam results before generating rankings.',
                });
                return;
            }
            if (state.published_at) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'These results are already published and cannot be re-ranked.',
                });
                return;
            }
            const generatedAt = await updateExamGroupRanks(client, instituteId, review, true);
            if (!generatedAt) {
                throw new Error('Ranking generation did not update any calculated results.');
            }
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                data: { ranking_generated_at: generatedAt },
                message: `Generated rankings for ${review.student_ids.length} students.`,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not generate exam group rankings');
            res.status(500).json({ success: false, message: 'Unable to generate exam rankings' });
        }
        finally {
            client.release();
        }
    },
    publishExamGroupResults: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        const parsedBody = publishExamResultsSchema.safeParse(req.body ?? {});
        if (!parsedExamId.success || !parsedBody.success) {
            res.status(400).json({ success: false, message: 'Invalid exam or publish request.' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await ensureExamEnrollmentTables();
            await client.query('BEGIN');
            let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            await client.query(`SELECT id FROM public.student_exams
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])
         FOR UPDATE`, [instituteId, review.exam_ids]);
            review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            if (!review.exam.course_id || !review.anchor_exam_id) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'A course and subject schedules are required before publishing results.',
                });
                return;
            }
            const publishAccess = await assertExamScopeAccess(client, instituteId, req, { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id }, { requireUnsharedBatch: true });
            if (!publishAccess.ok) {
                await client.query('ROLLBACK');
                res.status(publishAccess.status || 403).json({
                    success: false,
                    message: publishAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            if (!review.exam.result_publishing) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Result publishing is disabled in this exam configuration.',
                });
                return;
            }
            if (review.student_ids.length === 0 ||
                review.subjects.length === 0 ||
                review.subjects.some(subject => subject.pending_count > 0)) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Complete marks and attendance for every eligible student and subject first.',
                });
                return;
            }
            const calculationState = await client.query(`SELECT COUNT(*)::int AS result_count,
                COUNT(*) FILTER (WHERE student_id = ANY($3::uuid[]))::int AS eligible_count,
                MIN(published_at) AS published_at,
                BOOL_AND(ranking_generated_at IS NOT NULL) AS ranking_generated
         FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = $2::uuid`, [instituteId, review.anchor_exam_id, review.student_ids]);
            const state = calculationState.rows[0];
            if (!state) {
                throw new Error('Could not read the calculated result state.');
            }
            if (Number(state.result_count || 0) !== review.student_ids.length ||
                Number(state.eligible_count || 0) !== review.student_ids.length) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Verify and calculate the latest exam results before publishing.',
                });
                return;
            }
            if (review.exam.enable_student_ranking && !state.ranking_generated) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'Generate student rankings before publishing the exam results.',
                });
                return;
            }
            await updateExamGroupRanks(client, instituteId, review, false);
            const published = await client.query(`UPDATE public.student_exam_calculated_results
         SET published_at = COALESCE(published_at, now()),
             published_by = COALESCE(published_by, $3::uuid)
         WHERE institute_id = $1::uuid AND exam_id = $2::uuid
         RETURNING published_at`, [instituteId, review.anchor_exam_id, staffId]);
            const publishedAt = published.rows[0]?.published_at || state.published_at;
            const calculatedResults = await client.query(`SELECT calculated.student_id, student.student_id AS student_code,
                student.name, student.roll_number, calculated.total_marks,
                calculated.max_marks, calculated.percentage, calculated.grade,
                calculated.result_status, calculated.rank, calculated.subject_count,
                calculated.attended_subject_count, calculated.absent_subject_count,
                calculated.calculated_at, calculated.ranking_generated_at,
                calculated.published_at, calculated.published_by
         FROM public.student_exam_calculated_results AS calculated
         JOIN public.students AS student ON student.id = calculated.student_id
         WHERE calculated.institute_id = $1::uuid AND calculated.exam_id = $2::uuid
         ORDER BY calculated.rank ASC,
                  COALESCE(student.roll_number, student.student_id, student.name) ASC`, [instituteId, review.anchor_exam_id]);
            const subjectMarksByStudent = await loadExamGroupSubjectMarks(client, instituteId, review.exam_ids, calculatedResults.rows.map(row => row.student_id));
            await client.query(`UPDATE public.student_exams
         SET status = 'published', updated_at = now()
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])`, [instituteId, review.exam_ids]);
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                data: {
                    published_at: publishedAt,
                    calculated_results: calculatedResults.rows.map(row => ({
                        ...row,
                        subject_results: subjectMarksByStudent.get(row.student_id) || [],
                    })),
                },
                message: review.exam.enable_student_ranking
                    ? `Published results for ${review.student_ids.length} eligible students.`
                    : `Published results for ${review.student_ids.length} eligible students. Ranking is disabled in the exam configuration.`,
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not publish exam group results');
            res.status(500).json({ success: false, message: 'Unable to publish exam results' });
        }
        finally {
            client.release();
        }
    },
    unpublishExamGroupResults: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'A valid institution session is required' });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await ensureExamEnrollmentTables();
            await client.query('BEGIN');
            let review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            await client.query(`SELECT id FROM public.student_exams
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])
         FOR UPDATE`, [instituteId, review.exam_ids]);
            review = await loadExamResultReview(client, parsedExamId.data, instituteId);
            if (!review) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            if (!review.anchor_exam_id) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'There are no calculated results to unpublish.',
                });
                return;
            }
            const unpublishAccess = await assertExamScopeAccess(client, instituteId, req, { id: parsedExamId.data, course_id: review.exam.course_id, batch_id: review.exam.batch_id }, { requireUnsharedBatch: true });
            if (!unpublishAccess.ok) {
                await client.query('ROLLBACK');
                res.status(unpublishAccess.status || 403).json({
                    success: false,
                    message: unpublishAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const state = await client.query(`SELECT COUNT(*)::int AS result_count,
                BOOL_OR(published_at IS NOT NULL) AS published
         FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = $2::uuid`, [instituteId, review.anchor_exam_id]);
            if (!Number(state.rows[0]?.result_count || 0)) {
                await client.query('ROLLBACK');
                res.status(409).json({
                    success: false,
                    message: 'There are no calculated results to unpublish.',
                });
                return;
            }
            if (!state.rows[0]?.published) {
                await client.query('COMMIT');
                res.status(200).json({
                    success: true,
                    message: 'Exam results are already unpublished.',
                });
                return;
            }
            await client.query(`UPDATE public.student_exam_calculated_results
         SET published_at = NULL, published_by = NULL
         WHERE institute_id = $1::uuid AND exam_id = $2::uuid`, [instituteId, review.anchor_exam_id]);
            await client.query(`UPDATE public.student_exams
         SET status = 'scheduled', updated_at = now()
         WHERE institute_id = $1::uuid
           AND id = ANY($2::uuid[])
           AND status = 'published'`, [instituteId, review.exam_ids]);
            await client.query('COMMIT');
            res.status(200).json({
                success: true,
                message: 'Exam results are now unpublished. Calculated marks and rankings were retained.',
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId, examId: parsedExamId.data }, 'Could not unpublish exam group results');
            res.status(500).json({ success: false, message: 'Unable to unpublish exam results' });
        }
        finally {
            client.release();
        }
    },
    getExamResults: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        try {
            await ensureExamEnrollmentTables();
            await ensureExamAttendanceTable();
            const examRes = await db_1.default.query(`SELECT e.*, b.branch_id AS batch_branch_id, c.name AS course_name, b.name AS batch_name
         FROM public.student_exams e
         LEFT JOIN public.courses c ON c.id = e.course_id
         LEFT JOIN public.batches b ON b.id = e.batch_id
         WHERE e.id = $1::uuid AND e.institute_id = $2::uuid`, [parsedExamId.data, instituteId]);
            const exam = examRes.rows[0];
            if (!exam) {
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const scope = (0, userScope_1.getUserScope)(req);
            const getResultsAccess = await assertExamScopeAccess(db_1.default, instituteId, req, {
                id: parsedExamId.data,
                branch_id: exam.branch_id,
                batch_branch_id: exam.batch_branch_id,
                course_id: exam.course_id,
                batch_id: exam.batch_id,
                subject_id: exam.subject_id,
            }, { checkTeacherSubject: true });
            if (!getResultsAccess.ok) {
                res.status(getResultsAccess.status || 403).json({
                    success: false,
                    message: getResultsAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const examBranchIds = exam.branch_ids?.length
                ? exam.branch_ids
                : exam.branch_id
                    ? [exam.branch_id]
                    : null;
            const rosterParams = [
                parsedExamId.data,
                instituteId,
                exam.course_id,
                exam.batch_id,
                examBranchIds,
                examBranchIds,
            ];
            let rosterScopeSql = await (0, userScope_1.buildBranchScopeCondition)(db_1.default, instituteId, scope, 's.branch_id', rosterParams);
            rosterScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(scope, 's.course_id', rosterParams);
            rosterScopeSql += (0, userScope_1.buildBatchScopeCondition)(scope, 's.batch_id', rosterParams, {
                enrollmentStudentIdExpr: 's.id',
                courseColumnExpr: 's.course_id',
            });
            if (exam.branch_id) {
                rosterParams.push(exam.branch_id);
                rosterScopeSql += ` AND s.branch_id = $${rosterParams.length}::uuid`;
            }
            const rosterRes = await db_1.default.query(`SELECT s.id AS student_uuid, s.student_id AS student_code, s.name, s.roll_number,
                r.id AS result_id, r.obtained_marks, r.grade, r.result_status, r.remarks,
                attendance.status AS attendance_status
         FROM public.students s
         LEFT JOIN public.student_exam_results r
           ON r.exam_id = $1::uuid AND r.student_id = s.id AND r.institute_id = $2::uuid
         LEFT JOIN public.student_exam_attendance attendance
           ON attendance.exam_id = $1::uuid
          AND attendance.student_id = s.id
          AND attendance.institute_id = $2::uuid
         WHERE s.institute_id = $2::uuid
           AND LOWER(COALESCE(s.status, 'active')) = 'active'
           ${rosterScopeSql}
           AND ($3::uuid IS NULL OR s.course_id = $3::uuid OR EXISTS (
             SELECT 1 FROM public.student_enrollments se
             WHERE se.student_id = s.id AND se.course_id = $3::uuid AND se.status = 'active'
           ))
           AND ($4::uuid IS NULL OR s.batch_id = $4::uuid OR EXISTS (
             SELECT 1 FROM public.student_enrollments se
             WHERE se.student_id = s.id AND se.batch_id = $4::uuid AND se.status = 'active'
           ))
           AND (
             $5::uuid[] IS NULL
             OR cardinality($5::uuid[]) = 0
             OR EXISTS (
               SELECT 1
               FROM public.student_enrollments scoped_enrollment
               LEFT JOIN public.batches scoped_batch
                 ON scoped_batch.id = scoped_enrollment.batch_id
                AND scoped_batch.institute_id = scoped_enrollment.institute_id
               WHERE scoped_enrollment.student_id = s.id
                 AND scoped_enrollment.institute_id = s.institute_id
                 AND scoped_enrollment.course_id = $3::uuid
                 AND scoped_enrollment.status = 'active'
                 AND ($4::uuid IS NULL OR scoped_enrollment.batch_id = $4::uuid)
                 AND COALESCE(
                   scoped_enrollment.branch_id,
                   scoped_batch.branch_id,
                   s.branch_id
                 ) = ANY($5::uuid[])
             )
           )
           AND (
             LOWER(COALESCE(s.status, 'active')) = 'active'
             OR r.id IS NOT NULL
           )
           AND (
             r.id IS NOT NULL
             OR CASE
               WHEN EXISTS (
                 SELECT 1
                 FROM public.student_exam_enrollment_settings AS enrollment_setting
                 WHERE enrollment_setting.exam_id = $1::uuid
                   AND enrollment_setting.institute_id = $2::uuid
                   AND enrollment_setting.enrollment_required = true
               )
               THEN EXISTS (
                 SELECT 1
                 FROM public.student_exam_enrollments AS enrolled
                 WHERE enrolled.exam_id = $1::uuid
                   AND enrolled.institute_id = $2::uuid
                   AND enrolled.student_id = s.id
                   AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
               )
               ELSE ${getExamStudentEligibilitySql('s')}
             END
           )
         ORDER BY COALESCE(s.roll_number, s.student_id, s.name) ASC`, rosterParams);
            res.status(200).json({
                success: true,
                data: {
                    exam,
                    students: rosterRes.rows,
                },
            });
        }
        catch (error) {
            logger.error({ error, instituteId }, 'Could not load exam results');
            res.status(500).json({ success: false, message: 'Unable to load exam results' });
        }
    },
    saveExamResults: async (req, res) => {
        const { instituteId, staffId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedExamId = uuidSchema.safeParse(req.params.examId);
        if (!parsedExamId.success) {
            res.status(400).json({ success: false, message: 'Invalid exam ID' });
            return;
        }
        const parsedBody = bulkExamResultsSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid exam marks',
            });
            return;
        }
        const submittedStudentIds = parsedBody.data.results.map(item => item.student_id);
        if (new Set(submittedStudentIds).size !== submittedStudentIds.length) {
            res.status(400).json({
                success: false,
                message: 'A student can only be included once in an exam result submission.',
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await ensureExamEnrollmentTables();
            await client.query('BEGIN');
            const examRes = await client.query(`SELECT * FROM public.student_exams WHERE id = $1::uuid AND institute_id = $2::uuid FOR UPDATE`, [parsedExamId.data, instituteId]);
            const exam = examRes.rows[0];
            if (!exam) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Exam not found' });
                return;
            }
            const examBranchIds = exam.branch_ids?.length
                ? exam.branch_ids
                : exam.branch_id
                    ? [exam.branch_id]
                    : null;
            const saveResultsAccess = await assertExamScopeAccess(client, instituteId, req, {
                id: parsedExamId.data,
                branch_id: exam.branch_id,
                course_id: exam.course_id,
                batch_id: exam.batch_id,
                subject_id: exam.subject_id,
            }, { checkTeacherSubject: true, requireUnsharedBatch: true });
            if (!saveResultsAccess.ok) {
                await client.query('ROLLBACK');
                res.status(saveResultsAccess.status || 403).json({
                    success: false,
                    message: saveResultsAccess.message || 'Permission denied for this exam.',
                });
                return;
            }
            const saveScope = (0, userScope_1.getUserScope)(req);
            const allowedStudentParams = [
                submittedStudentIds,
                instituteId,
                exam.course_id,
                exam.batch_id,
                exam.id,
                examBranchIds,
            ];
            let allowedStudentScopeSql = await (0, userScope_1.buildBranchScopeCondition)(client, instituteId, saveScope, 'student.branch_id', allowedStudentParams);
            allowedStudentScopeSql += (0, userScope_1.buildCourseDirectScopeCondition)(saveScope, 'student.course_id', allowedStudentParams);
            allowedStudentScopeSql += (0, userScope_1.buildBatchScopeCondition)(saveScope, 'student.batch_id', allowedStudentParams, { enrollmentStudentIdExpr: 'student.id', courseColumnExpr: 'student.course_id' });
            const allowedStudents = await client.query(`SELECT student.id
         FROM public.students AS student
         WHERE student.id = ANY($1::uuid[])
           AND student.institute_id = $2::uuid
           ${allowedStudentScopeSql}
           AND (
             NOT EXISTS (
               SELECT 1 FROM public.student_exam_enrollments AS rejected
               WHERE rejected.exam_id = $5::uuid
                 AND rejected.institute_id = $2::uuid
                 AND rejected.student_id = student.id
                 AND COALESCE(rejected.status, 'enrolled') = 'rejected'
             )
             AND (
               EXISTS (
                 SELECT 1 FROM public.student_exam_results AS existing_result
                 WHERE existing_result.exam_id = $5::uuid
                   AND existing_result.student_id = student.id
                   AND existing_result.institute_id = $2::uuid
               )
               OR (
               LOWER(COALESCE(student.status, 'active')) = 'active'
               AND ${getExamStudentEligibilitySql('student')}
               AND (
                 NOT EXISTS (
                   SELECT 1
                   FROM public.student_exam_enrollment_settings AS enrollment_setting
                   WHERE enrollment_setting.exam_id = $5::uuid
                     AND enrollment_setting.institute_id = $2::uuid
                     AND enrollment_setting.enrollment_required = true
                 )
                 OR EXISTS (
                   SELECT 1
                   FROM public.student_exam_enrollments AS enrolled
                   WHERE enrolled.exam_id = $5::uuid
                     AND enrolled.institute_id = $2::uuid
                     AND enrolled.student_id = student.id
                     AND COALESCE(enrolled.status, 'enrolled') = 'enrolled'
                 )
               )
             )
             )
           )`, allowedStudentParams);
            if (allowedStudents.rows.length !== submittedStudentIds.length) {
                await client.query('ROLLBACK');
                res.status(403).json({
                    success: false,
                    message: 'Only active students enrolled in this exam course and batch may receive marks.',
                });
                return;
            }
            const maxMarks = Number(exam.max_marks);
            const passingMarks = Number(exam.passing_marks);
            const gradeRules = await (0, gradeService_1.getActiveGradeRules)(instituteId, client);
            for (const item of parsedBody.data.results) {
                const isAbsent = item.result_status === 'absent' || item.obtained_marks === null || item.obtained_marks === undefined;
                const marks = isAbsent ? null : Math.min(Number(item.obtained_marks), maxMarks);
                const computed = isAbsent
                    ? { grade: 'AB', status: 'absent' }
                    : computeGrade(marks, maxMarks, passingMarks, gradeRules);
                await client.query(`INSERT INTO public.student_exam_results (
             institute_id, exam_id, student_id, course_id, batch_id,
             exam_name, subject_name, exam_date, max_marks,
             obtained_marks, grade, result_status, remarks, recorded_by
           ) VALUES (
             $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
             $6, $7, $8::date, $9,
             $10, $11, $12, NULLIF($13, ''), $14::uuid
           )
           ON CONFLICT (exam_id, student_id) WHERE exam_id IS NOT NULL
           DO UPDATE SET
             obtained_marks = EXCLUDED.obtained_marks,
             grade = EXCLUDED.grade,
             result_status = EXCLUDED.result_status,
             remarks = EXCLUDED.remarks,
             recorded_by = EXCLUDED.recorded_by,
             updated_at = NOW()`, [
                    instituteId,
                    exam.id,
                    item.student_id,
                    exam.course_id,
                    exam.batch_id,
                    exam.title,
                    exam.subject_name,
                    exam.exam_date,
                    maxMarks,
                    marks,
                    computed.grade,
                    item.result_status || computed.status,
                    item.remarks || '',
                    staffId,
                ]);
            }
            const examGroup = await client.query(`SELECT id
         FROM public.student_exams
         WHERE institute_id = $1::uuid
           AND title = $2
           AND course_id IS NOT DISTINCT FROM $3::uuid
           AND batch_id IS NOT DISTINCT FROM $4::uuid
           AND exam_type_id IS NOT DISTINCT FROM $5::uuid`, [instituteId, exam.title, exam.course_id, exam.batch_id, exam.exam_type_id]);
            await client.query(`DELETE FROM public.student_exam_calculated_results
         WHERE institute_id = $1::uuid AND exam_id = ANY($2::uuid[])`, [instituteId, examGroup.rows.map(row => row.id)]);
            await client.query(`UPDATE public.student_exams
         SET status = 'scheduled', updated_at = now()
         WHERE institute_id = $1::uuid
           AND id = ANY($2::uuid[])
           AND status = 'published'`, [instituteId, examGroup.rows.map(row => row.id)]);
            await client.query('COMMIT');
            res.status(200).json({ success: true, message: 'Exam marks saved.' });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Could not save exam results');
            res.status(500).json({ success: false, message: 'Unable to save exam results' });
        }
        finally {
            client.release();
        }
    },
    bulkImport: async (req, res) => {
        const { instituteId } = getSessionAuth(req);
        if (!instituteId) {
            res.status(401).json({
                success: false,
                message: 'A valid institution session is required',
            });
            return;
        }
        const parsedBody = bulkImportSchema.safeParse(req.body);
        if (!parsedBody.success) {
            res.status(400).json({
                success: false,
                message: parsedBody.error.issues[0]?.message || 'Invalid import payload',
            });
            return;
        }
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            const [coursesRes, branchesRes, batchesRes] = await Promise.all([
                client.query(`SELECT id, name, code FROM public.courses
           WHERE institute_id = $1::uuid
             AND LOWER(COALESCE(status, 'active')) = 'active'`, [instituteId]),
                client.query(`SELECT id, name FROM public.branches WHERE institute_id = $1::uuid`, [instituteId]),
                client.query(`SELECT b.id, b.name, b.course_id
           FROM public.batches b
           JOIN public.courses c ON c.id = b.course_id AND c.institute_id = b.institute_id
           WHERE b.institute_id = $1::uuid
             AND LOWER(COALESCE(c.status, 'active')) = 'active'
             AND LOWER(COALESCE(b.status, 'upcoming')) NOT IN ('cancelled', 'canceled', 'suspended', 'inactive', 'discontinued', 'completed')`, [instituteId]),
                client.query(`SELECT id, name, code FROM public.courses WHERE institute_id = $1::uuid`, [instituteId]),
                client.query(`SELECT id, name FROM public.branches WHERE institute_id = $1::uuid`, [instituteId]),
                client.query(`SELECT id, name, course_id FROM public.batches WHERE institute_id = $1::uuid`, [instituteId]),
            ]);
            const courses = coursesRes.rows;
            const branches = branchesRes.rows;
            const batches = batchesRes.rows;
            const scope = (0, userScope_1.getUserScope)(req);
            const instituteConfig = await (0, instituteConfigHelper_1.getInstituteConfig)(client, instituteId);
            const appPrefix = (0, instituteConfigHelper_1.normalizeCodePrefix)(instituteConfig.admission_form_settings.application_no_prefix, 'ADM-');
            const defaultAcademicYear = instituteConfig.academic_year.current_year || `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
            const rollPrefix = (0, instituteConfigHelper_1.normalizeCodePrefix)(instituteConfig.academic_year.auto_roll_no_prefix, 'ROLL-');
            const receiptPrefix = (0, instituteConfigHelper_1.normalizeCodePrefix)(instituteConfig.fee_settings.receipt_prefix, 'RCPT-');
            let importedCount = 0;
            const skipped = [];
            const year = new Date().getFullYear();
            for (let i = 0; i < parsedBody.data.rows.length; i += 1) {
                const row = parsedBody.data.rows[i];
                const rowIndex = i + 1;
                const cleanCourseKey = row.course_name_or_code.trim().toLowerCase();
                const matchedCourse = (row.course_id ? courses.find((c) => c.id === row.course_id) : undefined) ||
                    (cleanCourseKey
                        ? courses.find((c) => c.name.toLowerCase() === cleanCourseKey ||
                            c.code.toLowerCase() === cleanCourseKey)
                        : undefined);
                if (cleanCourseKey && !matchedCourse) {
                    skipped.push({
                        row: rowIndex,
                        student_name: row.student_name,
                        reason: `Course "${row.course_name_or_code}" not found`,
                    });
                    continue;
                }
                const courseId = matchedCourse?.id || null;
                if (!courseId) {
                    skipped.push({
                        row: rowIndex,
                        student_name: row.student_name,
                        reason: 'Course is required and could not be matched',
                    });
                    continue;
                }
                if (scope.isCourseRestricted && !scope.courseIds.includes(courseId)) {
                    skipped.push({
                        row: rowIndex,
                        student_name: row.student_name,
                        reason: `Course "${row.course_name_or_code || courseId}" is outside your assigned course scope`,
                    });
                    continue;
                }
                const cleanBranchKey = row.branch_name.trim().toLowerCase();
                const resolvedBranch = row.branch_id ||
                    (cleanBranchKey ? branches.find((b) => b.name.toLowerCase() === cleanBranchKey)?.id : null) ||
                    (scope.isBranchRestricted ? scope.branchIds[0] || null : null);
                if (scope.isBranchRestricted && (!resolvedBranch || !scope.branchIds.includes(resolvedBranch))) {
                    skipped.push({
                        row: rowIndex,
                        student_name: row.student_name,
                        reason: `Branch "${row.branch_name || 'Unassigned'}" is outside your assigned branch scope`,
                    });
                    continue;
                }
                const branchId = resolvedBranch;
                const cleanBatchKey = row.batch_name.trim().toLowerCase();
                const batchId = row.batch_id ||
                    (cleanBatchKey
                        ? batches.find((b) => b.name.toLowerCase() === cleanBatchKey && (!courseId || b.course_id === courseId))?.id || batches.find((b) => b.name.toLowerCase() === cleanBatchKey)?.id
                        : null) ||
                    null;
                if (scope.isBatchRestricted && (!batchId || !scope.batchIds.includes(batchId))) {
                    skipped.push({
                        row: rowIndex,
                        student_name: row.student_name,
                        reason: `Batch "${row.batch_name || 'Unassigned'}" is outside your assigned batch scope`,
                    });
                    continue;
                }
                const cleanPhone = row.phone.replace(/\D/g, '').slice(-10) || row.phone;
                const cleanEmail = row.email ? row.email.toLowerCase() : `${cleanPhone}@student.local`;
                const validDob = /^\d{4}-\d{2}-\d{2}$/.test(row.date_of_birth) ? row.date_of_birth : null;
                // Avoid duplicate import if student already actively exists with same phone & course
                const existingCheck = await client.query(`SELECT 1 FROM public.students
           WHERE institute_id = $1::uuid
             AND phone = $2
             AND COALESCE(course_id::text, '') = $3::text
             AND LOWER(COALESCE(status, 'active')) = 'active'
           LIMIT 1`, [instituteId, cleanPhone, courseId]);
                if (existingCheck.rows.length > 0) {
                    skipped.push({ row: rowIndex, student_name: row.student_name, reason: 'Duplicate active student phone in this course' });
                    continue;
                }
                const paidAmt = (0, feeLedgerHelper_1.roundMoney)(row.paid_amount || 0);
                const courseFeeRes = await client.query(`SELECT COALESCE(SUM(amount * (1 + COALESCE(tax_percent, 0) / 100)), 0)::text AS course_total
           FROM public.fee_components
           WHERE institute_id = $1::uuid AND course_id = $2::uuid
             AND (branch_id IS NULL OR $3::uuid IS NULL OR branch_id = $3::uuid)`, [instituteId, courseId, branchId]);
                const courseFeeTotal = (0, feeLedgerHelper_1.roundMoney)(courseFeeRes.rows[0]?.course_total || 0);
                if (paidAmt > 0 && courseFeeTotal > 0 && paidAmt > courseFeeTotal + 0.005) {
                    skipped.push({
                        row: rowIndex,
                        student_name: row.student_name,
                        reason: `Paid amount (?${paidAmt}) exceeds course total fee (?${courseFeeTotal})`,
                    });
                    continue;
                }
                const appId = (0, node_crypto_1.randomUUID)();
                const passwordHash = await bcryptjs_1.default.hash((0, studentCredentials_1.createStudentPassword)(), 10);
                const applicantRes = await client.query(`INSERT INTO public.applicants (id, phone, email, name, password_hash)
           VALUES ($1::uuid, $2, NULLIF($3, ''), $4, $5)
           ON CONFLICT (phone) DO UPDATE SET
             email = COALESCE(EXCLUDED.email, applicants.email),
             name = COALESCE(EXCLUDED.name, applicants.name)
           RETURNING id`, [(0, node_crypto_1.randomUUID)(), cleanPhone, cleanEmail, row.student_name, passwordHash]);
                const applicantId = applicantRes.rows[0].id;
                const appNo = await (0, instituteConfigHelper_1.generateNextAdmissionNumber)(client, instituteId, appPrefix);
                const resolvedAcademicYear = (row.academic_year || '').trim() || defaultAcademicYear;
                const resolvedRollNumber = (row.roll_number || '').trim() || (await (0, instituteConfigHelper_1.generateNextRollNumber)(client, instituteId, rollPrefix));
                const derivedPaymentStatus = paidAmt <= 0
                    ? 'pending'
                    : courseFeeTotal > 0 && paidAmt + 0.005 < courseFeeTotal
                        ? 'partial'
                        : 'paid';
                const answersPayload = {
                    student_phone: cleanPhone,
                    student_email: row.email || '',
                    address: row.address || '',
                    city: row.city || '',
                    state: row.state || '',
                    pincode: row.pincode || '',
                    paid_amount: paidAmt,
                    payment_status: derivedPaymentStatus,
                    import_source: 'excel_bulk_import',
                };
                await client.query(`INSERT INTO public.applications (
             id, application_no, institute_id, applicant_id,
             course_id, branch_id, batch_id,
             student_name, date_of_birth, gender,
             guardian_name, guardian_phone, guardian_email,
             academic_year, roll_number, admission_date,
             status, answers, submitted_at
           ) VALUES (
             $1::uuid, $2, $3::uuid, $4::uuid,
             $5::uuid, $6::uuid, $7::uuid,
             $8, $9::date, $10,
             NULLIF($11, ''), NULLIF($12, ''), NULLIF($13, ''),
             COALESCE(NULLIF($14, ''), $15), NULLIF($16, ''), CURRENT_DATE,
             'admitted', $17::jsonb, NOW()
           )`, [
                    appId,
                    appNo,
                    instituteId,
                    applicantId,
                    courseId,
                    branchId,
                    batchId,
                    row.student_name,
                    validDob,
                    row.gender || null,
                    row.guardian_name || '',
                    row.guardian_phone || '',
                    row.guardian_email || '',
                    row.academic_year || '',
                    resolvedAcademicYear,
                    resolvedRollNumber,
                    JSON.stringify(answersPayload),
                ]);
                const nameParts = row.student_name.trim().split(/\s+/);
                const firstName = nameParts[0] || row.student_name;
                const lastName = nameParts.slice(1).join(' ') || '';
                const studentCode = `STU-${year}-${Math.floor(100000 + Math.random() * 900000)}`;
                const studentRow = await client.query(`INSERT INTO public.students (
             institute_id, student_id, application_id, applicant_id,
             first_name, last_name, name, date_of_birth, gender,
             phone, email, guardian_name, guardian_phone, guardian_email,
             address, city, state, pincode,
             course_id, branch_id, batch_id,
             status, admission_date, fee_status,
             academic_year, admission_no, roll_number
           ) VALUES (
             $1::uuid, $2, $3::uuid, $4::uuid,
             $5, $6, $7, $8::date, $9,
             $10, NULLIF($11, ''), NULLIF($12, ''), NULLIF($13, ''), NULLIF($14, ''),
             NULLIF($15, ''), NULLIF($16, ''), NULLIF($17, ''), NULLIF($18, ''),
             $19::uuid, $20::uuid, $21::uuid,
             'active', CURRENT_DATE, $22,
             COALESCE(NULLIF($23, ''), $24), $25, NULLIF($26, '')
           ) RETURNING id`, [
                    instituteId,
                    studentCode,
                    appId,
                    applicantId,
                    firstName,
                    lastName,
                    row.student_name,
                    validDob,
                    row.gender || null,
                    cleanPhone,
                    row.email || '',
                    row.guardian_name || '',
                    row.guardian_phone || '',
                    row.guardian_email || '',
                    row.address || '',
                    row.city || '',
                    row.state || '',
                    row.pincode || '',
                    courseId,
                    branchId,
                    batchId,
                    derivedPaymentStatus === 'paid' ? 'paid' : derivedPaymentStatus === 'partial' ? 'partial' : 'due',
                    row.academic_year || '',
                    resolvedAcademicYear,
                    appNo,
                    resolvedRollNumber,
                ]);
                const newStudentId = studentRow.rows[0].id;
                const defaultSubjectIds = await (0, instituteConfigHelper_1.getDefaultEnrollmentSubjectIds)(client, instituteId, courseId, batchId);
                await client.query(`INSERT INTO public.student_enrollments (
             institute_id, student_id, application_id, course_id, branch_id, batch_id, roll_number, subject_ids, status, notes
           ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, NULLIF($7, ''), $8::jsonb, 'active', 'Bulk Excel import')`, [instituteId, newStudentId, appId, courseId, branchId, batchId, resolvedRollNumber, JSON.stringify(defaultSubjectIds)]);
                if (batchId) {
                    await client.query(`INSERT INTO public.batch_students (
               institute_id, batch_id, student_name, student_email, student_phone,
               application_id, enrollment_date, status, roll_number, created_at, updated_at
             ) VALUES ($1::uuid, $2::uuid, $3, NULLIF($4, ''), $5, $6::uuid, CURRENT_DATE, 'active', NULLIF($7, ''), NOW(), NOW())`, [instituteId, batchId, row.student_name, row.email || '', cleanPhone, appId, resolvedRollNumber]);
                    await client.query(`UPDATE public.batches SET filled_seats = COALESCE(filled_seats, 0) + 1
             WHERE id = $1::uuid AND institute_id = $2::uuid`, [batchId, instituteId]);
                }
                if (paidAmt > 0) {
                    const receiptNo = await (0, feeLedgerHelper_1.generateNextReceiptNumber)(client, instituteId, receiptPrefix);
                    await (0, feeLedgerHelper_1.createPaymentRecord)(client, {
                        instituteId,
                        applicationId: appId,
                        studentId: newStudentId,
                        courseId,
                        receiptNo,
                        amount: paidAmt,
                        provider: 'manual',
                        method: row.payment_method || 'cash',
                        gatewayVerified: false,
                    });
                }
                if (courseFeeTotal > 0) {
                    const isPartialImport = paidAmt > 0 && paidAmt + 0.005 < courseFeeTotal;
                    await (0, feeLedgerHelper_1.upsertStudentFeePlanAndInstallments)(client, instituteId, {
                        applicationId: appId,
                        studentId: newStudentId,
                        courseId,
                        cadence: isPartialImport ? 'monthly' : 'one_time',
                        installmentCount: isPartialImport ? 2 : 1,
                        firstDueDate: null,
                    });
                    await (0, feeLedgerHelper_1.recalculateApplicationPaymentStatus)(client, instituteId, appId);
                }
                importedCount += 1;
            }
            await client.query('COMMIT');
            res.status(201).json({
                success: true,
                message: `Imported ${importedCount} student(s)${skipped.length ? `, skipped ${skipped.length}` : ''}.`,
                data: {
                    imported_count: importedCount,
                    skipped_count: skipped.length,
                    skipped,
                },
            });
        }
        catch (error) {
            await client.query('ROLLBACK').catch(() => undefined);
            logger.error({ error, instituteId }, 'Bulk student import failed');
            res.status(500).json({
                success: false,
                message: 'Unable to complete bulk student import',
            });
        }
        finally {
            client.release();
        }
    },
};
exports.default = studentService;
//# sourceMappingURL=studentService.js.map