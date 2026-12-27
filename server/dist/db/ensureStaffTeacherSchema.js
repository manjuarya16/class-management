"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasStaffAllocations = exports.getTeacherAssignedSubjectIds = exports.getTeacherEffectiveAllocations = exports.ensureStaffTeacherSchema = void 0;
const db_1 = __importDefault(require("@src/db/db"));
let staffTeacherSchemaPromise = null;
const ensureStaffTeacherSchema = async () => {
    if (!staffTeacherSchemaPromise) {
        staffTeacherSchemaPromise = (async () => {
            await db_1.default.query(`
        CREATE TABLE IF NOT EXISTS public.staff_profiles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          user_id UUID UNIQUE REFERENCES public.institute_users(id) ON DELETE SET NULL,
          employee_id VARCHAR(60) NOT NULL,
          staff_type VARCHAR(30) NOT NULL DEFAULT 'teaching',
          full_name VARCHAR(150) NOT NULL,
          email VARCHAR(160),
          phone VARCHAR(40),
          alternate_phone VARCHAR(40),
          gender VARCHAR(20),
          date_of_birth DATE,
          blood_group VARCHAR(15),
          photo_url TEXT,
          current_address TEXT,
          permanent_address TEXT,
          emergency_contact_name VARCHAR(150),
          emergency_contact_phone VARCHAR(40),
          department VARCHAR(100),
          designation VARCHAR(120),
          employment_type VARCHAR(30) NOT NULL DEFAULT 'full_time',
          employment_status VARCHAR(30) NOT NULL DEFAULT 'active',
          joining_date DATE,
          leaving_date DATE,
          total_experience_years NUMERIC(5, 2) NOT NULL DEFAULT 0,
          qualifications JSONB NOT NULL DEFAULT '[]'::jsonb,
          experiences JSONB NOT NULL DEFAULT '[]'::jsonb,
          course_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          subject_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          batch_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          branch_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          max_weekly_hours NUMERIC(5, 2) NOT NULL DEFAULT 24,
          salary_type VARCHAR(30) NOT NULL DEFAULT 'monthly',
          basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
          allowances NUMERIC(12, 2) NOT NULL DEFAULT 0,
          deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
          net_salary NUMERIC(12, 2) NOT NULL DEFAULT 0,
          bank_name VARCHAR(120),
          account_number VARCHAR(60),
          ifsc_code VARCHAR(30),
          upi_id VARCHAR(100),
          pan_number VARCHAR(30),
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_profiles_inst_empid
          ON public.staff_profiles (institute_id, LOWER(employee_id));
        CREATE INDEX IF NOT EXISTS idx_staff_profiles_inst_type_status
          ON public.staff_profiles (institute_id, staff_type, employment_status);

        CREATE TABLE IF NOT EXISTS public.staff_documents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          document_type VARCHAR(60) NOT NULL DEFAULT 'other',
          title VARCHAR(180) NOT NULL,
          file_name VARCHAR(255) NOT NULL,
          file_url TEXT NOT NULL,
          mime_type VARCHAR(120),
          file_size INTEGER,
          uploaded_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_staff_documents_staff
          ON public.staff_documents (institute_id, staff_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS public.staff_history (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          event_type VARCHAR(60) NOT NULL,
          title VARCHAR(200) NOT NULL,
          details JSONB NOT NULL DEFAULT '{}'::jsonb,
          performed_by UUID,
          performed_by_name VARCHAR(150),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_staff_history_staff
          ON public.staff_history (institute_id, staff_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS public.timetable_slots (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
          course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
          batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
          subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
          staff_id UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
          teacher_user_id UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
          class_date DATE,
          day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
          start_time VARCHAR(10) NOT NULL,
          end_time VARCHAR(10) NOT NULL,
          room_no VARCHAR(80),
          slot_type VARCHAR(40) NOT NULL DEFAULT 'lecture',
          notes TEXT,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE public.timetable_slots
          ADD COLUMN IF NOT EXISTS class_date DATE;
        ALTER TABLE public.timetable_slots
          ADD COLUMN IF NOT EXISTS effective_from DATE,
          ADD COLUMN IF NOT EXISTS effective_to DATE;

        CREATE INDEX IF NOT EXISTS idx_timetable_slots_inst_teacher
          ON public.timetable_slots (institute_id, teacher_user_id, day_of_week);
        CREATE INDEX IF NOT EXISTS idx_timetable_slots_inst_batch
          ON public.timetable_slots (institute_id, batch_id, day_of_week);
        CREATE INDEX IF NOT EXISTS idx_timetable_slots_effective_range
          ON public.timetable_slots (institute_id, effective_from, effective_to)
          WHERE is_active = TRUE AND class_date IS NULL;

        DROP FUNCTION IF EXISTS public.staff_timetable_slot_conflict(
          UUID, UUID, UUID, UUID, SMALLINT, VARCHAR, VARCHAR
        );
        DROP FUNCTION IF EXISTS public.staff_timetable_slot_conflict(
          UUID, UUID, UUID, UUID, UUID, UUID, SMALLINT, VARCHAR, VARCHAR
        );
        DROP FUNCTION IF EXISTS public.staff_timetable_slot_conflict(
          UUID, UUID, UUID, UUID, UUID, UUID, SMALLINT, DATE, VARCHAR, VARCHAR
        );

        CREATE OR REPLACE FUNCTION public.staff_timetable_slot_conflict(
          p_institute_id UUID,
          p_course_id UUID,
          p_batch_id UUID,
          p_subject_id UUID,
          p_staff_id UUID,
          p_teacher_user_id UUID,
          p_day_of_week SMALLINT,
          p_class_date DATE,
          p_effective_from DATE,
          p_effective_to DATE,
          p_start_time VARCHAR(10),
          p_end_time VARCHAR(10)
        )
        RETURNS TABLE (
          conflict_type TEXT,
          batch_id UUID,
          start_time VARCHAR(10),
          end_time VARCHAR(10)
        )
        LANGUAGE SQL
        STABLE
        AS $function$
          WITH candidate_dates AS (
            SELECT
              slot.batch_id,
              slot.start_time,
              slot.end_time,
              slot.batch_id = p_batch_id AS same_batch,
              (
                (
                  p_class_date IS NULL
                  AND slot.class_date IS NULL
                  AND slot.day_of_week = p_day_of_week
                )
                OR (
                  p_class_date IS NULL
                  AND slot.class_date IS NOT NULL
                  AND slot.day_of_week = p_day_of_week
                  AND slot.class_date BETWEEN COALESCE(p_effective_from, '-infinity'::DATE)
                    AND COALESCE(p_effective_to, 'infinity'::DATE)
                )
                OR (
                  p_class_date IS NOT NULL
                  AND slot.class_date IS NULL
                  AND slot.day_of_week = p_day_of_week
                  AND p_class_date BETWEEN COALESCE(slot.effective_from, '-infinity'::DATE)
                    AND COALESCE(slot.effective_to, 'infinity'::DATE)
                )
                OR (
                  p_class_date IS NOT NULL
                  AND slot.class_date = p_class_date
                )
              ) AS same_schedule_date,
              (
                COALESCE(p_class_date, p_effective_from, '-infinity'::DATE)
                  <= COALESCE(slot.class_date, slot.effective_to, 'infinity'::DATE)
                AND COALESCE(p_class_date, p_effective_to, 'infinity'::DATE)
                  >= COALESCE(slot.class_date, slot.effective_from, '-infinity'::DATE)
              ) AS overlapping_date_range,
              COALESCE(slot.course_id, batch.course_id) AS slot_course_id,
              slot.subject_id,
              slot.staff_id,
              slot.teacher_user_id
            FROM public.timetable_slots AS slot
            LEFT JOIN public.batches AS batch
              ON batch.id = slot.batch_id AND batch.institute_id = slot.institute_id
            WHERE slot.institute_id = p_institute_id
              AND slot.is_active = TRUE
          ),
          candidates AS (
            SELECT
              candidate_dates.*,
              (
                candidate_dates.batch_id = p_batch_id
                AND slot_course_id IS NOT DISTINCT FROM p_course_id
                AND subject_id IS NOT DISTINCT FROM p_subject_id
                AND same_schedule_date
                AND overlapping_date_range
              ) AS duplicate_assignment,
              (
                p_start_time::TIME < candidate_dates.end_time::TIME
                AND p_end_time::TIME > candidate_dates.start_time::TIME
                AND same_schedule_date
                AND overlapping_date_range
              ) AS overlapping_time
            FROM candidate_dates
            WHERE same_schedule_date
              AND overlapping_date_range
              AND (
                batch_id = p_batch_id
                OR (p_staff_id IS NOT NULL AND staff_id = p_staff_id)
                OR (p_teacher_user_id IS NOT NULL AND teacher_user_id = p_teacher_user_id)
              )
          )
          SELECT
            CASE
              WHEN duplicate_assignment THEN 'duplicate_assignment'
              WHEN same_batch THEN 'batch_overlap'
              ELSE 'teacher_overlap'
            END,
            candidates.batch_id,
            candidates.start_time,
            candidates.end_time
          FROM candidates
          WHERE duplicate_assignment OR overlapping_time
          ORDER BY
            CASE
              WHEN duplicate_assignment THEN 1
              WHEN same_batch THEN 2
              ELSE 3
            END
          LIMIT 1
        $function$;

        CREATE OR REPLACE FUNCTION public.staff_teacher_allocation_conflict(
          p_institute_id UUID,
          p_staff_id UUID,
          p_course_ids UUID[],
          p_subject_ids UUID[],
          p_batch_ids UUID[]
        )
        RETURNS TABLE (
          assigned_teacher_name TEXT,
          conflict_course_id UUID,
          conflict_subject_id UUID,
          conflict_batch_id UUID
        )
        LANGUAGE plpgsql
        VOLATILE
        AS $function$
        DECLARE
          v_lock_key TEXT;
        BEGIN
          FOR v_lock_key IN
            SELECT
              p_institute_id::TEXT || ':' || course_id::TEXT || ':' ||
              subject_id::TEXT || ':' || batch_id::TEXT
            FROM unnest(COALESCE(p_course_ids, '{}'::UUID[])) AS courses(course_id)
            CROSS JOIN unnest(COALESCE(p_subject_ids, '{}'::UUID[])) AS subjects(subject_id)
            CROSS JOIN unnest(COALESCE(p_batch_ids, '{}'::UUID[])) AS batches(batch_id)
            WHERE EXISTS (
              SELECT 1
              FROM public.course_subjects AS course_subject
              WHERE course_subject.institute_id = p_institute_id
                AND course_subject.course_id = courses.course_id
                AND course_subject.subject_id = subjects.subject_id
            )
              AND EXISTS (
                SELECT 1
                FROM public.batches AS candidate_batch
                WHERE candidate_batch.id = batches.batch_id
                  AND candidate_batch.institute_id = p_institute_id
                  AND candidate_batch.course_id = courses.course_id
                  AND (
                    candidate_batch.subject_ids IS NULL
                    OR cardinality(candidate_batch.subject_ids) = 0
                    OR subjects.subject_id = ANY(candidate_batch.subject_ids)
                  )
              )
            ORDER BY 1
          LOOP
            PERFORM pg_advisory_xact_lock(hashtext('teacher-allocation'), hashtext(v_lock_key));
          END LOOP;

          RETURN QUERY
          SELECT
            existing.full_name::TEXT,
            selected_course.course_id,
            selected_subject.subject_id,
            selected_batch.batch_id
          FROM public.staff_profiles AS existing
          LEFT JOIN public.institute_users AS linked_user
            ON linked_user.id = existing.user_id
            AND linked_user.institute_id = existing.institute_id
          CROSS JOIN unnest(COALESCE(p_course_ids, '{}'::UUID[])) AS selected_course(course_id)
          CROSS JOIN unnest(COALESCE(p_subject_ids, '{}'::UUID[])) AS selected_subject(subject_id)
          CROSS JOIN unnest(COALESCE(p_batch_ids, '{}'::UUID[])) AS selected_batch(batch_id)
          WHERE existing.institute_id = p_institute_id
            AND existing.staff_type = 'teaching'
            AND existing.id IS DISTINCT FROM p_staff_id
            AND existing.course_ids ? selected_course.course_id::TEXT
            AND existing.subject_ids ? selected_subject.subject_id::TEXT
            AND EXISTS (
              SELECT 1
              FROM public.course_subjects AS course_subject
              WHERE course_subject.institute_id = p_institute_id
                AND course_subject.course_id = selected_course.course_id
                AND course_subject.subject_id = selected_subject.subject_id
            )
            AND EXISTS (
              SELECT 1
              FROM public.batches AS assigned_batch
              WHERE assigned_batch.id = selected_batch.batch_id
                AND assigned_batch.institute_id = p_institute_id
                AND assigned_batch.course_id = selected_course.course_id
                AND (
                  assigned_batch.subject_ids IS NULL
                  OR cardinality(assigned_batch.subject_ids) = 0
                  OR selected_subject.subject_id = ANY(assigned_batch.subject_ids)
                )
                AND (
                  existing.batch_ids ? selected_batch.batch_id::TEXT
                  OR COALESCE(linked_user.batch_ids, '[]'::JSONB) ? selected_batch.batch_id::TEXT
                  OR assigned_batch.teacher_id = existing.user_id
                )
              )
          ORDER BY existing.full_name, selected_course.course_id, selected_subject.subject_id, selected_batch.batch_id
          LIMIT 1;
        END;
        $function$;

        CREATE TABLE IF NOT EXISTS public.staff_teaching_sessions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          timetable_slot_id UUID NOT NULL,
          session_date DATE NOT NULL,
          branch_id UUID,
          course_name VARCHAR(150),
          batch_name VARCHAR(150),
          subject_name VARCHAR(150),
          slot_type VARCHAR(40) NOT NULL DEFAULT 'lecture',
          start_time VARCHAR(10) NOT NULL,
          end_time VARCHAR(10) NOT NULL,
          duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
          status VARCHAR(20) NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'approved', 'rejected')),
          notes TEXT,
          review_remarks TEXT,
          submitted_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
          reviewed_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
          reviewed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (institute_id, timetable_slot_id, session_date)
        );

        ALTER TABLE public.staff_teaching_sessions
          ADD COLUMN IF NOT EXISTS review_remarks TEXT;

        CREATE INDEX IF NOT EXISTS idx_staff_teaching_sessions_payroll
          ON public.staff_teaching_sessions (institute_id, session_date, status, staff_id);

        CREATE TABLE IF NOT EXISTS public.staff_payroll_adjustments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          payroll_month DATE NOT NULL,
          paid_leave_days NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (paid_leave_days >= 0),
          updated_by UUID REFERENCES public.institute_users(id) ON DELETE SET NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (institute_id, staff_id, payroll_month)
        );

        CREATE INDEX IF NOT EXISTS idx_staff_payroll_adjustments_month
          ON public.staff_payroll_adjustments (institute_id, payroll_month);

        CREATE TABLE IF NOT EXISTS public.study_materials (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
          course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
          batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
          subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
          title VARCHAR(200) NOT NULL,
          description TEXT,
          material_type VARCHAR(40) NOT NULL DEFAULT 'notes',
          file_url TEXT,
          file_name VARCHAR(255),
          external_url TEXT,
          mime_type VARCHAR(120),
          file_size INTEGER,
          uploaded_by UUID,
          uploaded_by_name VARCHAR(150),
          is_published BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_study_materials_inst_course
          ON public.study_materials (institute_id, course_id, batch_id, created_at DESC);

        CREATE TABLE IF NOT EXISTS public.staff_departments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          name VARCHAR(100) NOT NULL,
          department_type VARCHAR(30) NOT NULL DEFAULT 'all',
          description TEXT,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_departments_inst_name
          ON public.staff_departments (institute_id, LOWER(name));

        ALTER TABLE public.staff_profiles
          ADD COLUMN IF NOT EXISTS max_weekly_periods INTEGER NOT NULL DEFAULT 24,
          ADD COLUMN IF NOT EXISTS min_weekly_periods INTEGER NOT NULL DEFAULT 12,
          ADD COLUMN IF NOT EXISTS academic_year VARCHAR(50);

        ALTER TABLE public.timetable_slots
          ADD COLUMN IF NOT EXISTS academic_year VARCHAR(50),
          ADD COLUMN IF NOT EXISTS period_number INTEGER,
          ADD COLUMN IF NOT EXISTS periods_count INTEGER NOT NULL DEFAULT 1;

        CREATE TABLE IF NOT EXISTS public.staff_assignments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          academic_year VARCHAR(50) NOT NULL,
          branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
          section_label VARCHAR(80),
          course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
          batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
          subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
          role_type VARCHAR(40) NOT NULL DEFAULT 'subject_teacher',
          periods_per_week INTEGER NOT NULL DEFAULT 0,
          start_date DATE NOT NULL DEFAULT CURRENT_DATE,
          end_date DATE,
          status VARCHAR(30) NOT NULL DEFAULT 'active',
          transfer_reason TEXT,
          reassigned_to_staff_id UUID REFERENCES public.staff_profiles(id) ON DELETE SET NULL,
          previous_assignment_id UUID REFERENCES public.staff_assignments(id) ON DELETE SET NULL,
          notes TEXT,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_staff_assignments_inst_staff_year
          ON public.staff_assignments (institute_id, staff_id, academic_year, status);
        CREATE INDEX IF NOT EXISTS idx_staff_assignments_inst_year_status
          ON public.staff_assignments (institute_id, academic_year, status);

        CREATE TABLE IF NOT EXISTS public.teacher_substitutions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          timetable_slot_id UUID REFERENCES public.timetable_slots(id) ON DELETE SET NULL,
          original_staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          substitute_staff_id UUID NOT NULL REFERENCES public.staff_profiles(id) ON DELETE CASCADE,
          substitution_date DATE NOT NULL,
          start_time VARCHAR(10),
          end_time VARCHAR(10),
          period_number INTEGER,
          batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
          subject_id UUID REFERENCES public.subjects(id) ON DELETE SET NULL,
          room_no VARCHAR(80),
          reason TEXT,
          status VARCHAR(30) NOT NULL DEFAULT 'assigned',
          assigned_by UUID,
          assigned_by_name VARCHAR(150),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_teacher_substitutions_inst_date
          ON public.teacher_substitutions (institute_id, substitution_date DESC, status);
        CREATE INDEX IF NOT EXISTS idx_teacher_substitutions_staff
          ON public.teacher_substitutions (institute_id, substitute_staff_id, original_staff_id);
      `);
        })().catch((err) => {
            staffTeacherSchemaPromise = null;
            throw err;
        });
    }
    await staffTeacherSchemaPromise;
};
exports.ensureStaffTeacherSchema = ensureStaffTeacherSchema;
const parseUuidArray = (val) => {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let arr = [];
    if (Array.isArray(val)) {
        arr = val;
    }
    else if (typeof val === 'string') {
        try {
            const parsed = JSON.parse(val);
            if (Array.isArray(parsed))
                arr = parsed;
        }
        catch {
            arr = [];
        }
    }
    return Array.from(new Set(arr.map((v) => String(v).trim()).filter((v) => uuidRe.test(v))));
};
const getTeacherEffectiveAllocations = async (dbClient, instituteId, userId, options) => {
    await (0, exports.ensureStaffTeacherSchema)();
    if (options?.isFullAdmin) {
        return {
            staffId: null,
            userId: userId || null,
            courseIds: [],
            subjectIds: [],
            batchIds: [],
            branchIds: [],
            isUnscopedAdmin: true,
        };
    }
    const courseSet = new Set();
    const subjectSet = new Set();
    const batchSet = new Set();
    const branchSet = new Set();
    let staffId = null;
    if (userId) {
        const [staffRes, userRes, userCoursesRes, batchTeacherRes, slotRes, assignmentRes] = await Promise.all([
            dbClient.query(`SELECT id, course_ids, subject_ids, batch_ids, branch_ids
         FROM public.staff_profiles
         WHERE institute_id = $1::uuid AND user_id = $2::uuid
         LIMIT 1`, [instituteId, userId]),
            dbClient.query(`SELECT branch_access_scope, branch_ids, batch_access_scope, batch_ids, course_access_scope
         FROM public.institute_users
         WHERE institute_id = $1::uuid AND id = $2::uuid
         LIMIT 1`, [instituteId, userId]),
            dbClient.query(`SELECT course_id
         FROM public.user_courses
         WHERE institute_id = $1::uuid AND user_id = $2::uuid`, [instituteId, userId]),
            dbClient.query(`SELECT id, course_id, branch_id, subject_ids
         FROM public.batches
         WHERE institute_id = $1::uuid AND teacher_id = $2::uuid`, [instituteId, userId]),
            dbClient.query(`SELECT DISTINCT slot.batch_id, slot.course_id, slot.subject_id, slot.branch_id
         FROM public.timetable_slots AS slot
         LEFT JOIN public.staff_profiles AS profile
           ON profile.id = slot.staff_id AND profile.institute_id = slot.institute_id
         WHERE slot.institute_id = $1::uuid AND slot.is_active = TRUE
           AND (slot.teacher_user_id = $2::uuid OR profile.user_id = $2::uuid)`, [instituteId, userId]),
            dbClient.query(`SELECT DISTINCT assignment.batch_id, assignment.course_id, assignment.subject_id
         FROM public.staff_assignments AS assignment
         JOIN public.staff_profiles AS profile
           ON profile.id = assignment.staff_id AND profile.institute_id = assignment.institute_id
         WHERE assignment.institute_id = $1::uuid
           AND profile.user_id = $2::uuid
           AND LOWER(COALESCE(assignment.status, 'active')) = 'active'`, [instituteId, userId]),
        ]);
        const staff = staffRes.rows[0];
        if (staff) {
            staffId = staff.id;
            parseUuidArray(staff.course_ids).forEach((id) => courseSet.add(id));
            parseUuidArray(staff.subject_ids).forEach((id) => subjectSet.add(id));
            parseUuidArray(staff.batch_ids).forEach((id) => batchSet.add(id));
            parseUuidArray(staff.branch_ids).forEach((id) => branchSet.add(id));
        }
        const userRow = userRes.rows[0];
        if (userRow) {
            parseUuidArray(userRow.batch_ids).forEach((id) => batchSet.add(id));
            parseUuidArray(userRow.branch_ids).forEach((id) => branchSet.add(id));
        }
        for (const b of batchTeacherRes.rows) {
            batchSet.add(b.id);
            if (b.course_id)
                courseSet.add(b.course_id);
            if (b.branch_id)
                branchSet.add(b.branch_id);
            parseUuidArray(b.subject_ids).forEach((id) => subjectSet.add(id));
        }
        for (const sl of slotRes.rows) {
            batchSet.add(sl.batch_id);
            if (sl.course_id)
                courseSet.add(sl.course_id);
            if (sl.subject_id)
                subjectSet.add(sl.subject_id);
            if (sl.branch_id)
                branchSet.add(sl.branch_id);
        }
        for (const assignment of assignmentRes.rows) {
            if (assignment.batch_id)
                batchSet.add(assignment.batch_id);
            if (assignment.course_id)
                courseSet.add(assignment.course_id);
            if (assignment.subject_id)
                subjectSet.add(assignment.subject_id);
        }
        // Derive courses from assigned batches if any batches exist
        const batchMeta = new Map();
        if (batchSet.size > 0) {
            const bIds = Array.from(batchSet);
            const bCourses = await dbClient.query(`SELECT id, course_id, branch_id, subject_ids
         FROM public.batches
         WHERE institute_id = $1::uuid AND id = ANY($2::uuid[])`, [instituteId, bIds]);
            for (const row of bCourses.rows) {
                batchMeta.set(row.id, {
                    course_id: row.course_id,
                    branch_id: row.branch_id,
                    subject_ids: parseUuidArray(row.subject_ids),
                });
                if (row.course_id)
                    courseSet.add(row.course_id);
                if (row.branch_id)
                    branchSet.add(row.branch_id);
            }
        }
        // Enforce institute_users / user_courses scope so removed courses, branches, or batches
        // never linger in Teacher Portal via legacy batches.teacher_id or timetable_slots.
        if (userRow) {
            const isCourseRestricted = (userRow.course_access_scope || 'assigned_courses').toLowerCase() !== 'all';
            const isBranchRestricted = (userRow.branch_access_scope || 'assigned_branches').toLowerCase() === 'assigned_branches';
            const isBatchRestricted = (userRow.batch_access_scope || 'assigned_batches').toLowerCase() === 'assigned_batches';
            if (isCourseRestricted) {
                const allowedCourses = new Set(userCoursesRes.rows.map((r) => r.course_id));
                for (const cid of Array.from(courseSet)) {
                    if (!allowedCourses.has(cid))
                        courseSet.delete(cid);
                }
                for (const bid of Array.from(batchSet)) {
                    const meta = batchMeta.get(bid);
                    if (!meta?.course_id || !allowedCourses.has(meta.course_id)) {
                        batchSet.delete(bid);
                    }
                }
                if (allowedCourses.size === 0) {
                    subjectSet.clear();
                }
                else if (subjectSet.size > 0) {
                    const validSubjRes = await dbClient.query(`SELECT DISTINCT subject_id
             FROM public.course_subjects
             WHERE institute_id = $1::uuid AND course_id = ANY($2::uuid[])`, [instituteId, Array.from(allowedCourses)]);
                    const validSubjects = new Set(validSubjRes.rows.map((r) => r.subject_id));
                    for (const bid of batchSet) {
                        (batchMeta.get(bid)?.subject_ids || []).forEach((sid) => validSubjects.add(sid));
                    }
                    for (const sid of Array.from(subjectSet)) {
                        if (!validSubjects.has(sid))
                            subjectSet.delete(sid);
                    }
                }
            }
            if (isBranchRestricted) {
                const allowedBranches = new Set(parseUuidArray(userRow.branch_ids));
                for (const brId of Array.from(branchSet)) {
                    if (!allowedBranches.has(brId))
                        branchSet.delete(brId);
                }
                for (const bid of Array.from(batchSet)) {
                    const meta = batchMeta.get(bid);
                    if (meta?.branch_id && !allowedBranches.has(meta.branch_id)) {
                        batchSet.delete(bid);
                    }
                }
            }
            if (isBatchRestricted) {
                const allowedBatches = new Set(parseUuidArray(userRow.batch_ids));
                for (const bid of Array.from(batchSet)) {
                    if (!allowedBatches.has(bid))
                        batchSet.delete(bid);
                }
            }
        }
    }
    return {
        staffId,
        userId: userId || null,
        courseIds: Array.from(courseSet),
        subjectIds: Array.from(subjectSet),
        batchIds: Array.from(batchSet),
        branchIds: Array.from(branchSet),
        isUnscopedAdmin: false,
    };
};
exports.getTeacherEffectiveAllocations = getTeacherEffectiveAllocations;
const getTeacherAssignedSubjectIds = async (dbClient, instituteId, userId, effectiveSubjectIds) => {
    await (0, exports.ensureStaffTeacherSchema)();
    if (effectiveSubjectIds.length === 0)
        return [];
    const result = await dbClient.query(`SELECT DISTINCT assigned.subject_id
     FROM (
       SELECT profile_subject.subject_id
       FROM public.staff_profiles profile
       CROSS JOIN LATERAL jsonb_array_elements_text(
         CASE
           WHEN jsonb_typeof(COALESCE(profile.subject_ids, '[]'::jsonb)) = 'array'
             THEN COALESCE(profile.subject_ids, '[]'::jsonb)
           ELSE '[]'::jsonb
         END
       ) AS profile_subject(subject_id)
       WHERE profile.institute_id = $1::uuid
         AND profile.user_id = $2::uuid
       UNION
       SELECT assignment.subject_id::text
       FROM public.staff_assignments assignment
       JOIN public.staff_profiles profile
         ON profile.id = assignment.staff_id AND profile.institute_id = assignment.institute_id
       WHERE assignment.institute_id = $1::uuid
         AND profile.user_id = $2::uuid
         AND LOWER(COALESCE(assignment.status, 'active')) = 'active'
         AND assignment.subject_id IS NOT NULL
       UNION
       SELECT slot.subject_id::text
       FROM public.timetable_slots slot
       LEFT JOIN public.staff_profiles profile
         ON profile.id = slot.staff_id AND profile.institute_id = slot.institute_id
       WHERE slot.institute_id = $1::uuid
         AND slot.is_active = TRUE
         AND slot.subject_id IS NOT NULL
         AND (slot.teacher_user_id = $2::uuid OR profile.user_id = $2::uuid)
     ) assigned
     WHERE assigned.subject_id = ANY($3::text[])`, [instituteId, userId, effectiveSubjectIds]);
    return result.rows.map((row) => row.subject_id);
};
exports.getTeacherAssignedSubjectIds = getTeacherAssignedSubjectIds;
const hasStaffAllocations = async (dbClient, instituteId, userId) => {
    if (!userId)
        return false;
    const alloc = await (0, exports.getTeacherEffectiveAllocations)(dbClient, instituteId, userId, { isFullAdmin: false });
    return Boolean(alloc.staffId &&
        (alloc.courseIds.length > 0 || alloc.subjectIds.length > 0 || alloc.batchIds.length > 0));
};
exports.hasStaffAllocations = hasStaffAllocations;
//# sourceMappingURL=ensureStaffTeacherSchema.js.map