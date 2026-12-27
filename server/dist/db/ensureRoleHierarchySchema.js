"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.wouldCreateRoleCycle = exports.getRoleHierarchyContext = exports.ensureRoleHierarchySchema = void 0;
const db_1 = __importDefault(require("@src/db/db"));
let roleHierarchySchemaPromise = null;
const ensureRoleHierarchySchema = async () => {
    if (!roleHierarchySchemaPromise) {
        roleHierarchySchemaPromise = (async () => {
            await db_1.default.query(`
        ALTER TABLE public.roles
          ADD COLUMN IF NOT EXISTS parent_role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL;

        CREATE INDEX IF NOT EXISTS idx_roles_parent_role_id
          ON public.roles (institute_id, parent_role_id);

        ALTER TABLE public.institute_users
          ADD COLUMN IF NOT EXISTS reporting_to_user_id UUID REFERENCES public.institute_users(id) ON DELETE SET NULL;

        ALTER TABLE public.institute_users
          ADD COLUMN IF NOT EXISTS assigned_role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL;

        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'institute_users'
              AND column_name = 'course_access_scope'
          ) THEN
            ALTER TABLE public.institute_users
              ADD COLUMN course_access_scope VARCHAR(30) NOT NULL DEFAULT 'all';
          END IF;
          ALTER TABLE public.institute_users
            ALTER COLUMN course_access_scope SET DEFAULT 'assigned_courses';
        END $$;

        CREATE INDEX IF NOT EXISTS idx_institute_users_reporting_to
          ON public.institute_users (institute_id, reporting_to_user_id);

        CREATE INDEX IF NOT EXISTS idx_institute_users_assigned_role
          ON public.institute_users (institute_id, assigned_role_id);

        WITH uniquely_named_roles AS (
          SELECT institute_id, LOWER(BTRIM(name)) AS normalized_name, MIN(id::text)::uuid AS id
          FROM public.roles
          GROUP BY institute_id, LOWER(BTRIM(name))
          HAVING COUNT(*) = 1
        )
        UPDATE public.institute_users AS iu
        SET assigned_role_id = roles.id
        FROM uniquely_named_roles AS roles
        WHERE iu.assigned_role_id IS NULL
          AND iu.institute_id = roles.institute_id
          AND LOWER(BTRIM(iu.role_name)) = roles.normalized_name;

        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'uq_institute_users_id_institute'
          ) THEN
            ALTER TABLE public.institute_users
              ADD CONSTRAINT uq_institute_users_id_institute UNIQUE (id, institute_id);
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'uq_courses_id_institute'
          ) THEN
            ALTER TABLE public.courses
              ADD CONSTRAINT uq_courses_id_institute UNIQUE (id, institute_id);
          END IF;
        END $$;

        CREATE TABLE IF NOT EXISTS public.user_courses (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          user_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE CASCADE,
          course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, course_id),
          CONSTRAINT fk_user_courses_user_institute
            FOREIGN KEY (user_id, institute_id)
            REFERENCES public.institute_users(id, institute_id) ON DELETE CASCADE,
          CONSTRAINT fk_user_courses_course_institute
            FOREIGN KEY (course_id, institute_id)
            REFERENCES public.courses(id, institute_id) ON DELETE CASCADE
        );

        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_courses_user_institute'
          ) THEN
            ALTER TABLE public.user_courses
              ADD CONSTRAINT fk_user_courses_user_institute
              FOREIGN KEY (user_id, institute_id)
              REFERENCES public.institute_users(id, institute_id) ON DELETE CASCADE;
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'fk_user_courses_course_institute'
          ) THEN
            ALTER TABLE public.user_courses
              ADD CONSTRAINT fk_user_courses_course_institute
              FOREIGN KEY (course_id, institute_id)
              REFERENCES public.courses(id, institute_id) ON DELETE CASCADE;
          END IF;
        END $$;

        CREATE INDEX IF NOT EXISTS idx_user_courses_user_id
          ON public.user_courses (institute_id, user_id);

        CREATE INDEX IF NOT EXISTS idx_user_courses_course_id
          ON public.user_courses (institute_id, course_id);

        CREATE TABLE IF NOT EXISTS public.institute_user_roles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
          user_id UUID NOT NULL REFERENCES public.institute_users(id) ON DELETE CASCADE,
          role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
          is_primary BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (institute_id, user_id, role_id)
        );

        CREATE INDEX IF NOT EXISTS idx_institute_user_roles_user
          ON public.institute_user_roles (institute_id, user_id);

        DO $$
        BEGIN
          IF to_regclass('public.user_login_history') IS NOT NULL THEN
            ALTER TABLE public.user_login_history
              ADD COLUMN IF NOT EXISTS logout_time TIMESTAMPTZ,
              ADD COLUMN IF NOT EXISTS session_id UUID;
          END IF;
        END $$;
      `);
        })().catch((err) => {
            roleHierarchySchemaPromise = null;
            throw err;
        });
    }
    await roleHierarchySchemaPromise;
};
exports.ensureRoleHierarchySchema = ensureRoleHierarchySchema;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const getRoleHierarchyContext = async (instituteId, currentUserId, currentRoleId, currentRoleName) => {
    await (0, exports.ensureRoleHierarchySchema)();
    let ownRoleId = typeof currentRoleId === 'string' && UUID_RE.test(currentRoleId) ? currentRoleId : null;
    let ownRoleName = typeof currentRoleName === 'string' && currentRoleName.trim() ? currentRoleName.trim() : null;
    if (!ownRoleId && ownRoleName) {
        const roleLookup = await db_1.default.query(`SELECT id, name
       FROM public.roles
       WHERE institute_id = $1::uuid
         AND (LOWER(BTRIM(name)) = LOWER(BTRIM($2)) OR LOWER(BTRIM(code)) = LOWER(BTRIM($2)))
       LIMIT 1`, [instituteId, ownRoleName]);
        if (roleLookup.rows[0]) {
            ownRoleId = roleLookup.rows[0].id;
            ownRoleName = roleLookup.rows[0].name;
        }
    }
    else if (ownRoleId) {
        const roleLookup = await db_1.default.query(`SELECT id, name FROM public.roles WHERE id = $1::uuid AND institute_id = $2::uuid LIMIT 1`, [ownRoleId, instituteId]);
        if (roleLookup.rows[0]) {
            ownRoleName = roleLookup.rows[0].name;
        }
        else {
            ownRoleId = null;
        }
    }
    let descendantRoleIds = [];
    let descendantRoleNames = [];
    if (ownRoleId) {
        const descRes = await db_1.default.query(`WITH RECURSIVE role_tree AS (
         SELECT id, name, ARRAY[id] AS path
         FROM public.roles
         WHERE institute_id = $1::uuid AND parent_role_id = $2::uuid
         UNION ALL
         SELECT r.id, r.name, rt.path || r.id
         FROM public.roles r
         INNER JOIN role_tree rt ON r.parent_role_id = rt.id
         WHERE r.institute_id = $1::uuid AND NOT (r.id = ANY(rt.path))
       )
       SELECT DISTINCT id, name FROM role_tree`, [instituteId, ownRoleId]);
        descendantRoleIds = descRes.rows.map((r) => r.id);
        descendantRoleNames = descRes.rows.map((r) => String(r.name || '').trim().toLowerCase()).filter(Boolean);
    }
    let reportingSubordinateIds = [];
    if (typeof currentUserId === 'string' && UUID_RE.test(currentUserId)) {
        const repRes = await db_1.default.query(`WITH RECURSIVE user_tree AS (
         SELECT id, ARRAY[id] AS path
         FROM public.institute_users
         WHERE institute_id = $1::uuid AND reporting_to_user_id = $2::uuid
         UNION ALL
         SELECT u.id, ut.path || u.id
         FROM public.institute_users u
         INNER JOIN user_tree ut ON u.reporting_to_user_id = ut.id
         WHERE u.institute_id = $1::uuid AND NOT (u.id = ANY(ut.path))
       )
       SELECT DISTINCT id FROM user_tree`, [instituteId, currentUserId]);
        reportingSubordinateIds = repRes.rows.map((r) => r.id);
    }
    const visibleRoleIds = ownRoleId ? [ownRoleId, ...descendantRoleIds] : descendantRoleIds;
    return {
        ownRoleId,
        ownRoleName,
        descendantRoleIds,
        descendantRoleNames,
        visibleRoleIds,
        reportingSubordinateIds,
    };
};
exports.getRoleHierarchyContext = getRoleHierarchyContext;
const wouldCreateRoleCycle = async (instituteId, roleId, candidateParentId) => {
    if (roleId === candidateParentId)
        return true;
    await (0, exports.ensureRoleHierarchySchema)();
    const res = await db_1.default.query(`WITH RECURSIVE descendants AS (
       SELECT id, ARRAY[id] AS path
       FROM public.roles
       WHERE institute_id = $1::uuid AND parent_role_id = $2::uuid
       UNION ALL
       SELECT r.id, d.path || r.id
       FROM public.roles r
       INNER JOIN descendants d ON r.parent_role_id = d.id
       WHERE r.institute_id = $1::uuid AND NOT (r.id = ANY(d.path))
     )
     SELECT id FROM descendants WHERE id = $3::uuid LIMIT 1`, [instituteId, roleId, candidateParentId]);
    return res.rows.length > 0;
};
exports.wouldCreateRoleCycle = wouldCreateRoleCycle;
//# sourceMappingURL=ensureRoleHierarchySchema.js.map