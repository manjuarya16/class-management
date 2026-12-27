import pool from '@src/db/db';

export type RoleHierarchyContext = {
  ownRoleId: string | null;
  ownRoleName: string | null;
  descendantRoleIds: string[];
  descendantRoleNames: string[];
  visibleRoleIds: string[];
  reportingSubordinateIds: string[];
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const getRoleHierarchyContext = async (
  instituteId: string,
  currentUserId: string | undefined,
  currentRoleId: unknown,
  currentRoleName: unknown,
): Promise<RoleHierarchyContext> => {
  const safeUserId =
    typeof currentUserId === 'string' && UUID_RE.test(currentUserId) ? currentUserId : null;
  const safeRoleId =
    typeof currentRoleId === 'string' && UUID_RE.test(currentRoleId) ? currentRoleId : null;
  const safeRoleName =
    typeof currentRoleName === 'string' && currentRoleName.trim() ? currentRoleName.trim() : null;

  const res = await pool.query<{ ctx: RoleHierarchyContext }>(
    `SELECT public.fn_role_get_hierarchy_context($1::uuid, $2::uuid, $3::uuid, $4::text) AS ctx`,
    [instituteId, safeUserId, safeRoleId, safeRoleName],
  );

  const ctx = res.rows[0]?.ctx;
  return {
    ownRoleId: ctx?.ownRoleId ?? null,
    ownRoleName: ctx?.ownRoleName ?? null,
    descendantRoleIds: Array.isArray(ctx?.descendantRoleIds) ? ctx.descendantRoleIds : [],
    descendantRoleNames: Array.isArray(ctx?.descendantRoleNames) ? ctx.descendantRoleNames : [],
    visibleRoleIds: Array.isArray(ctx?.visibleRoleIds) ? ctx.visibleRoleIds : [],
    reportingSubordinateIds: Array.isArray(ctx?.reportingSubordinateIds) ? ctx.reportingSubordinateIds : [],
  };
};

export const wouldCreateRoleCycle = async (
  instituteId: string,
  roleId: string,
  candidateParentId: string,
): Promise<boolean> => {
  if (roleId === candidateParentId) return true;
  const res = await pool.query<{ has_cycle: boolean }>(
    `SELECT public.fn_role_would_create_cycle($1::uuid, $2::uuid, $3::uuid) AS has_cycle`,
    [instituteId, roleId, candidateParentId],
  );
  return Boolean(res.rows[0]?.has_cycle);
};
