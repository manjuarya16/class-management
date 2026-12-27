import type { Pool, PoolClient } from 'pg';

export type StaffTeacherScope = {
  staffId: string | null;
  userId: string | null;
  courseIds: string[];
  subjectIds: string[];
  batchIds: string[];
  branchIds: string[];
  isUnscopedAdmin: boolean;
};

const parseUuidArray = (val: unknown): string[] => {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let arr: unknown[] = [];
  if (Array.isArray(val)) {
    arr = val;
  } else if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }
  return Array.from(new Set(arr.map((v) => String(v).trim()).filter((v) => uuidRe.test(v))));
};

export const getTeacherEffectiveAllocations = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  userId: string | undefined,
  options?: { isFullAdmin?: boolean },
): Promise<StaffTeacherScope> => {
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

  const courseSet = new Set<string>();
  const subjectSet = new Set<string>();
  const batchSet = new Set<string>();
  const branchSet = new Set<string>();
  let staffId: string | null = null;

  if (userId) {
    const rawRes = await dbClient.query<{
      raw: {
        staff: {
          id: string;
          course_ids: unknown;
          subject_ids: unknown;
          batch_ids: unknown;
          branch_ids: unknown;
        } | null;
        userRow: {
          branch_access_scope: string | null;
          branch_ids: unknown;
          batch_access_scope: string | null;
          batch_ids: unknown;
          course_access_scope: string | null;
        } | null;
        userCourses: string[];
        batchTeacherRows: Array<{ id: string; course_id: string | null; branch_id: string | null; subject_ids: unknown }>;
        slotRows: Array<{ batch_id: string; course_id: string | null; subject_id: string | null; branch_id: string | null }>;
        assignmentRows: Array<{ batch_id: string | null; course_id: string | null; subject_id: string | null }>;
      };
    }>(
      `SELECT public.fn_staff_teacher_effective_allocations_raw($1::uuid, $2::uuid) AS raw`,
      [instituteId, userId],
    );
    const raw = rawRes.rows[0]?.raw;
    const staff = raw?.staff ?? null;
    if (staff) {
      staffId = staff.id;
      parseUuidArray(staff.course_ids).forEach((id) => courseSet.add(id));
      parseUuidArray(staff.subject_ids).forEach((id) => subjectSet.add(id));
      parseUuidArray(staff.batch_ids).forEach((id) => batchSet.add(id));
      parseUuidArray(staff.branch_ids).forEach((id) => branchSet.add(id));
    }

    const userRow = raw?.userRow ?? null;
    if (userRow) {
      parseUuidArray(userRow.batch_ids).forEach((id) => batchSet.add(id));
      parseUuidArray(userRow.branch_ids).forEach((id) => branchSet.add(id));
    }

    for (const b of raw?.batchTeacherRows ?? []) {
      batchSet.add(b.id);
      if (b.course_id) courseSet.add(b.course_id);
      if (b.branch_id) branchSet.add(b.branch_id);
      parseUuidArray(b.subject_ids).forEach((id) => subjectSet.add(id));
    }

    for (const sl of raw?.slotRows ?? []) {
      batchSet.add(sl.batch_id);
      if (sl.course_id) courseSet.add(sl.course_id);
      if (sl.subject_id) subjectSet.add(sl.subject_id);
      if (sl.branch_id) branchSet.add(sl.branch_id);
    }

    for (const assignment of raw?.assignmentRows ?? []) {
      if (assignment.batch_id) batchSet.add(assignment.batch_id);
      if (assignment.course_id) courseSet.add(assignment.course_id);
      if (assignment.subject_id) subjectSet.add(assignment.subject_id);
    }

    const batchMeta = new Map<string, { course_id: string | null; branch_id: string | null; subject_ids: string[] }>();
    if (batchSet.size > 0) {
      const bIds = Array.from(batchSet);
      const bCourses = await dbClient.query<{
        rows_json: Array<{
          id: string;
          course_id: string | null;
          branch_id: string | null;
          subject_ids: unknown;
        }>;
      }>(
        `SELECT public.fn_staff_teacher_batch_course_meta($1::uuid, $2::uuid[]) AS rows_json`,
        [instituteId, bIds],
      );
      for (const row of bCourses.rows[0]?.rows_json ?? []) {
        batchMeta.set(row.id, {
          course_id: row.course_id,
          branch_id: row.branch_id,
          subject_ids: parseUuidArray(row.subject_ids),
        });
        if (row.course_id) courseSet.add(row.course_id);
        if (row.branch_id) branchSet.add(row.branch_id);
      }
    }

    if (userRow) {
      const isCourseRestricted = (userRow.course_access_scope || 'assigned_courses').toLowerCase() !== 'all';
      const isBranchRestricted = (userRow.branch_access_scope || 'assigned_branches').toLowerCase() === 'assigned_branches';
      const isBatchRestricted = (userRow.batch_access_scope || 'assigned_batches').toLowerCase() === 'assigned_batches';

      if (isCourseRestricted) {
        const allowedCourses = new Set(Array.isArray(raw?.userCourses) ? raw.userCourses : []);
        for (const cid of Array.from(courseSet)) {
          if (!allowedCourses.has(cid)) courseSet.delete(cid);
        }
        for (const bid of Array.from(batchSet)) {
          const meta = batchMeta.get(bid);
          if (!meta?.course_id || !allowedCourses.has(meta.course_id)) {
            batchSet.delete(bid);
          }
        }
        if (allowedCourses.size === 0) {
          subjectSet.clear();
        } else if (subjectSet.size > 0) {
          const validSubjRes = await dbClient.query<{ subject_ids: string[] }>(
            `SELECT public.fn_staff_teacher_course_subject_ids($1::uuid, $2::uuid[]) AS subject_ids`,
            [instituteId, Array.from(allowedCourses)],
          );
          const validSubjects = new Set(
            Array.isArray(validSubjRes.rows[0]?.subject_ids) ? validSubjRes.rows[0].subject_ids : [],
          );
          for (const bid of batchSet) {
            (batchMeta.get(bid)?.subject_ids || []).forEach((sid) => validSubjects.add(sid));
          }
          for (const sid of Array.from(subjectSet)) {
            if (!validSubjects.has(sid)) subjectSet.delete(sid);
          }
        }
      }

      if (isBranchRestricted) {
        const allowedBranches = new Set(parseUuidArray(userRow.branch_ids));
        for (const brId of Array.from(branchSet)) {
          if (!allowedBranches.has(brId)) branchSet.delete(brId);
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
          if (!allowedBatches.has(bid)) batchSet.delete(bid);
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

export const getTeacherAssignedSubjectIds = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  userId: string,
  effectiveSubjectIds: string[],
): Promise<string[]> => {
  if (effectiveSubjectIds.length === 0) return [];

  const result = await dbClient.query<{ subject_ids: string[] }>(
    `SELECT public.fn_staff_teacher_assigned_subject_ids($1::uuid, $2::uuid, $3::text[]) AS subject_ids`,
    [instituteId, userId, effectiveSubjectIds],
  );
  return Array.isArray(result.rows[0]?.subject_ids) ? result.rows[0].subject_ids : [];
};

export const hasStaffAllocations = async (
  dbClient: Pool | PoolClient,
  instituteId: string,
  userId: string | undefined,
): Promise<boolean> => {
  if (!userId) return false;
  const alloc = await getTeacherEffectiveAllocations(dbClient, instituteId, userId, { isFullAdmin: false });
  return Boolean(
    alloc.staffId &&
      (alloc.courseIds.length > 0 || alloc.subjectIds.length > 0 || alloc.batchIds.length > 0),
  );
};
