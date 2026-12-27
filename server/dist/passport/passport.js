"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUserFromRequest = exports.jwtAuth = void 0;
exports.getJwtSecret = getJwtSecret;
const passport_1 = __importDefault(require("passport"));
const passport_jwt_1 = require("passport-jwt");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const redis_1 = __importDefault(require("@src/config/redis"));
const db_1 = __importDefault(require("@src/db/db"));
const permissionHelper_1 = require("@src/services/permissionHelper");
const ensureRoleHierarchySchema_1 = require("@src/db/ensureRoleHierarchySchema");
const ensureStaffTeacherSchema_1 = require("@src/db/ensureStaffTeacherSchema");
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let cachedJwtSecret = null;
async function getJwtSecret() {
    if (cachedJwtSecret)
        return cachedJwtSecret;
    const jwtSecret = redis_1.default
        ? await redis_1.default.get("env_var:jwt_secret_key").catch(() => null)
        : process.env.jwt_secret_key || process.env.JWT_SECRET_KEY || process.env.JWT_SECRET;
    const secret = jwtSecret ||
        process.env.jwt_secret_key ||
        process.env.JWT_SECRET_KEY ||
        process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT secret is not configured");
    }
    cachedJwtSecret = secret;
    return secret;
}
passport_1.default.use(new passport_jwt_1.Strategy({
    jwtFromRequest: passport_jwt_1.ExtractJwt.fromAuthHeaderAsBearerToken(),
    secretOrKeyProvider: async (_request, _rawJwtToken, done) => {
        try {
            const jwtSecret = await getJwtSecret();
            return done(null, jwtSecret);
        }
        catch (err) {
            return done(err, undefined);
        }
    },
}, async (jwt_payload, done) => {
    try {
        if (typeof jwt_payload.exp === "number" &&
            Date.now() >= jwt_payload.exp * 1000) {
            return done(null, false, { message: "Token expired." });
        }
        const userId = typeof jwt_payload.id === "string" ? jwt_payload.id : "";
        const instituteId = typeof jwt_payload.institute_id === "string" ? jwt_payload.institute_id : "";
        const isTenantStaff = UUID_REGEX.test(userId) &&
            UUID_REGEX.test(instituteId) &&
            userId !== instituteId &&
            jwt_payload.role !== "student" &&
            jwt_payload.role_name !== "student" &&
            jwt_payload.user_type !== "student" &&
            !jwt_payload.is_super_admin;
        if (isTenantStaff) {
            try {
                await (0, ensureRoleHierarchySchema_1.ensureRoleHierarchySchema)();
                await (0, ensureStaffTeacherSchema_1.ensureStaffTeacherSchema)();
                const staffRes = await db_1.default.query(`SELECT iu.name, iu.email, iu.role_id, iu.assigned_role_id, iu.role_name,
                      profile.staff_type, profile.designation,
                      iu.branch_access_scope, iu.branch_ids,
                      iu.batch_access_scope, iu.batch_ids, iu.course_access_scope,
                      iu.status, iu.is_active
               FROM public.institute_users AS iu
               LEFT JOIN public.staff_profiles AS profile
                 ON profile.user_id = iu.id AND profile.institute_id = iu.institute_id
               WHERE iu.id = $1::uuid AND iu.institute_id = $2::uuid
               LIMIT 1`, [userId, instituteId]);
                const staff = staffRes.rows[0];
                if (staff) {
                    if (staff.status !== "active" || staff.is_active === false) {
                        return done(null, false, { message: "User account is inactive." });
                    }
                    const userCoursesRes = await db_1.default.query(`SELECT course_id FROM public.user_courses WHERE user_id = $1::uuid AND institute_id = $2::uuid`, [userId, instituteId]);
                    const courseIds = userCoursesRes.rows.map((r) => r.course_id);
                    const assignedRoles = await (0, permissionHelper_1.getUserAssignedRoles)(db_1.default, instituteId, userId, staff.role_name);
                    const requestedActiveRoleId = typeof jwt_payload.active_role_id === "string" ? jwt_payload.active_role_id : "";
                    const requestedJwtRole = typeof jwt_payload.role_name === "string" ? jwt_payload.role_name.trim() : "";
                    const matchedActiveRole = (requestedActiveRoleId
                        ? assignedRoles.find((r) => r.id === requestedActiveRoleId)
                        : undefined) ??
                        (requestedJwtRole
                            ? assignedRoles.find((r) => r.name.trim().toLowerCase() === requestedJwtRole.toLowerCase())
                            : undefined);
                    const activeRoleName = matchedActiveRole?.name ??
                        (requestedJwtRole || staff.role_name || "");
                    const activeRoleUuid = matchedActiveRole?.id ??
                        assignedRoles.find((r) => r.is_primary)?.id ??
                        assignedRoles[0]?.id ??
                        staff.assigned_role_id;
                    const resolvedPerms = await (0, permissionHelper_1.resolveTenantPermissions)(instituteId, userId, activeRoleName, activeRoleUuid);
                    const userHasStaffAllocations = await (0, ensureStaffTeacherSchema_1.hasStaffAllocations)(db_1.default, instituteId, userId);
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
            }
            catch (lookupErr) {
                console.error("Error refreshing user scope:", lookupErr);
            }
        }
        if (UUID_REGEX.test(instituteId) &&
            jwt_payload.role !== "student" &&
            jwt_payload.role_name !== "student" &&
            jwt_payload.user_type !== "student" &&
            !jwt_payload.is_super_admin) {
            const isRootAdmin = (0, permissionHelper_1.isFullAdminRole)(jwt_payload.role_name, jwt_payload.id, instituteId);
            return done(null, {
                ...jwt_payload,
                is_full_admin: isRootAdmin,
                permissions: isRootAdmin ? (0, permissionHelper_1.buildFullPermissionMatrix)() : (jwt_payload.permissions ?? {}),
            });
        }
        return done(null, jwt_payload);
    }
    catch (error) {
        console.error("Error in Passport JWT strategy:", error);
        return done(error);
    }
}));
exports.jwtAuth = passport_1.default.authenticate("jwt", {
    session: false,
});
const getUserFromRequest = async (token) => {
    try {
        const JWT_SECRET = await getJwtSecret();
        const decoded = jsonwebtoken_1.default.verify(token, JWT_SECRET);
        return decoded;
    }
    catch (err) {
        console.error("Invalid token:", err);
        return null;
    }
};
exports.getUserFromRequest = getUserFromRequest;
exports.default = {
    passport: passport_1.default,
    getUserFromRequest: exports.getUserFromRequest,
    jwtAuth: exports.jwtAuth,
};
//# sourceMappingURL=passport.js.map