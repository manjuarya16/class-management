import passport from "passport";
import { Strategy as JwtStrategy, ExtractJwt } from "passport-jwt";
import jwt from "jsonwebtoken";
import type { RequestHandler } from "express";
import type { JwtPayload } from "jsonwebtoken";
import redisClient from "@src/config/redis";
import pool from "@src/db/db";
import {
  buildFullPermissionMatrix,
  getUserAssignedRoles,
  isFullAdminRole,
  resolveTenantPermissions,
} from "@src/services/permissionHelper";
import { hasStaffAllocations } from "@src/utils/staffTeacherScopeHelper";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface JwtPayloadInterface extends Express.User {
  id?: string | number;
  user_id?: string | number;
}

let cachedJwtSecret: string | null = null;

export async function getJwtSecret(): Promise<string> {
  if (cachedJwtSecret) return cachedJwtSecret;

  const jwtSecret = redisClient
    ? await redisClient.get("env_var:jwt_secret_key").catch(() => null)
    : process.env.jwt_secret_key || process.env.JWT_SECRET_KEY || process.env.JWT_SECRET;

  const secret =
    jwtSecret ||
    process.env.jwt_secret_key ||
    process.env.JWT_SECRET_KEY ||
    process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT secret is not configured");
  }
  cachedJwtSecret = secret;
  return secret;
}

passport.use(
  new JwtStrategy(
    {
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider: async (_request, _rawJwtToken, done) => {
        try {
          const jwtSecret = await getJwtSecret();
          return done(null, jwtSecret);
        } catch (err) {
          return done(err as Error, undefined);
        }
      },
    },
    async (jwt_payload: JwtPayload, done) => {
      try {
        if (
          typeof jwt_payload.exp === "number" &&
          Date.now() >= jwt_payload.exp * 1000
        ) {
          return done(null, false, { message: "Token expired." });
        }

        const userId = typeof jwt_payload.id === "string" ? jwt_payload.id : "";
        const instituteId = typeof jwt_payload.institute_id === "string" ? jwt_payload.institute_id : "";
        const isTenantStaff =
          UUID_REGEX.test(userId) &&
          UUID_REGEX.test(instituteId) &&
          userId !== instituteId &&
          jwt_payload.role !== "student" &&
          jwt_payload.role_name !== "student" &&
          jwt_payload.user_type !== "student" &&
          !jwt_payload.is_super_admin;

        if (isTenantStaff) {
          try {
            const staffRes = await pool.query<{
              name: string | null;
              email: string | null;
              role_id: string | number | null;
              assigned_role_id: string | null;
              role_name: string | null;
              staff_type: string | null;
              designation: string | null;
              branch_access_scope: string | null;
              branch_ids: unknown;
              batch_access_scope: string | null;
              batch_ids: unknown;
              course_access_scope: string | null;
              status: string | null;
              is_active: boolean | null;
            }>(
              `SELECT iu.name, iu.email, iu.role_id, iu.assigned_role_id, iu.role_name,
                      profile.staff_type, profile.designation,
                      iu.branch_access_scope, iu.branch_ids,
                      iu.batch_access_scope, iu.batch_ids, iu.course_access_scope,
                      iu.status, iu.is_active
               FROM public.institute_users AS iu
               LEFT JOIN public.staff_profiles AS profile
                 ON profile.user_id = iu.id AND profile.institute_id = iu.institute_id
               WHERE iu.id = $1::uuid AND iu.institute_id = $2::uuid
               LIMIT 1`,
              [userId, instituteId],
            );
            const staff = staffRes.rows[0];
            if (staff) {
              if (staff.status !== "active" || staff.is_active === false) {
                return done(null, false, { message: "User account is inactive." });
              }
              const userCoursesRes = await pool.query<{ course_id: string }>(
                `SELECT course_id FROM public.user_courses WHERE user_id = $1::uuid AND institute_id = $2::uuid`,
                [userId, instituteId],
              );
              const courseIds = userCoursesRes.rows.map((r) => r.course_id);
              const assignedRoles = await getUserAssignedRoles(
                pool,
                instituteId,
                userId,
                staff.role_name,
              );
              const requestedActiveRoleId =
                typeof jwt_payload.active_role_id === "string" ? jwt_payload.active_role_id : "";
              const requestedJwtRole =
                typeof jwt_payload.role_name === "string" ? jwt_payload.role_name.trim() : "";
              const matchedActiveRole =
                (requestedActiveRoleId
                  ? assignedRoles.find((r) => r.id === requestedActiveRoleId)
                  : undefined) ??
                (requestedJwtRole
                  ? assignedRoles.find(
                      (r) => r.name.trim().toLowerCase() === requestedJwtRole.toLowerCase(),
                    )
                  : undefined);
              const activeRoleName =
                matchedActiveRole?.name ??
                (requestedJwtRole || staff.role_name || "");
              const activeRoleUuid =
                matchedActiveRole?.id ??
                assignedRoles.find((r) => r.is_primary)?.id ??
                assignedRoles[0]?.id ??
                staff.assigned_role_id;
              const resolvedPerms = await resolveTenantPermissions(
                instituteId,
                userId,
                activeRoleName,
                activeRoleUuid,
              );
              const userHasStaffAllocations = await hasStaffAllocations(pool, instituteId, userId);
              return done(null, {
                ...jwt_payload,
                name: staff.name ?? jwt_payload.name,
                email: staff.email ?? jwt_payload.email,
                role_id: staff.role_id ?? jwt_payload.role_id,
                active_role_id: activeRoleUuid ?? jwt_payload.active_role_id,
                assigned_role_id: staff.assigned_role_id ?? jwt_payload.assigned_role_id,
                role_name: activeRoleName,
                assigned_roles: assignedRoles,
                staff_type: staff.staff_type ?? jwt_payload.staff_type,
                designation: staff.designation ?? jwt_payload.designation,
                branch_access_scope: staff.branch_access_scope || "all",
                branch_ids: staff.branch_ids ?? [],
                batch_access_scope: staff.batch_access_scope || "all",
                batch_ids: staff.batch_ids ?? [],
                course_access_scope: staff.course_access_scope || "all",
                course_ids: courseIds,
                is_full_admin: resolvedPerms.isFullAdmin,
                has_staff_allocations: userHasStaffAllocations,
                permissions: resolvedPerms.permissions,
              });
            }
          } catch (lookupErr) {
            console.error("Error refreshing user scope:", lookupErr);
          }
        }

        if (
          UUID_REGEX.test(instituteId) &&
          jwt_payload.role !== "student" &&
          jwt_payload.role_name !== "student" &&
          jwt_payload.user_type !== "student" &&
          !jwt_payload.is_super_admin
        ) {
          const isRootAdmin = isFullAdminRole(jwt_payload.role_name, jwt_payload.id, instituteId);
          return done(null, {
            ...jwt_payload,
            is_full_admin: isRootAdmin,
            permissions: isRootAdmin ? buildFullPermissionMatrix() : (jwt_payload.permissions ?? {}),
          });
        }

        return done(null, jwt_payload);
      } catch (error) {
        console.error("Error in Passport JWT strategy:", error);
        return done(error as Error);
      }
    },
  ),
);

export const jwtAuth = passport.authenticate("jwt", {
  session: false,
}) as RequestHandler;

export const getUserFromRequest = async (
  token: string,
): Promise<JwtPayload | null> => {
  try {
    const JWT_SECRET = await getJwtSecret();
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
    return decoded;
  } catch (err) {
    console.error("Invalid token:", err);
    return null;
  }
};

export default {
  passport,
  getUserFromRequest,
  jwtAuth,
};
