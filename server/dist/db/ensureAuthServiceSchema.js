"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureAuthServiceSchema = void 0;
const db_1 = __importDefault(require("@src/db/db"));
let authServiceSchemaPromise = null;
const ensureAuthServiceSchema = async () => {
    if (!authServiceSchemaPromise) {
        authServiceSchemaPromise = (async () => {
            await db_1.default.query(`
        CREATE OR REPLACE FUNCTION public.fn_auth_login_user_lookup(
          p_email TEXT,
          p_institute_slug TEXT
        )
        RETURNS TABLE (
          user_id UUID,
          institute_id UUID,
          institute_slug TEXT,
          institute_name TEXT,
          email TEXT,
          name TEXT,
          password_hash TEXT,
          role_id SMALLINT,
          assigned_role_id UUID,
          role_name TEXT,
          user_status TEXT,
          institute_status TEXT,
          branch_access_scope TEXT,
          branch_ids JSONB,
          batch_access_scope TEXT,
          batch_ids JSONB,
          course_access_scope TEXT
        )
        LANGUAGE SQL
        STABLE
        AS $function$
          WITH targeted AS (
            SELECT
              iu.id AS user_id,
              i.id AS institute_id,
              i.slug::TEXT AS institute_slug,
              i.name::TEXT AS institute_name,
              iu.email::TEXT AS email,
              iu.name::TEXT AS name,
              iu.password_hash::TEXT AS password_hash,
              iu.role_id AS role_id,
              iu.assigned_role_id AS assigned_role_id,
              iu.role_name::TEXT AS role_name,
              iu.status::TEXT AS user_status,
              i.status::TEXT AS institute_status,
              iu.branch_access_scope::TEXT AS branch_access_scope,
              iu.branch_ids AS branch_ids,
              iu.batch_access_scope::TEXT AS batch_access_scope,
              iu.batch_ids AS batch_ids,
              iu.course_access_scope::TEXT AS course_access_scope
            FROM public.institute_users AS iu
            INNER JOIN public.institutes AS i ON i.id = iu.institute_id
            WHERE LOWER(iu.email) = LOWER(BTRIM(p_email))
              AND NULLIF(BTRIM(p_institute_slug), '') IS NOT NULL
              AND LOWER(i.slug) = LOWER(BTRIM(p_institute_slug))
            LIMIT 1
          ),
          fallback AS (
            SELECT
              iu.id AS user_id,
              i.id AS institute_id,
              i.slug::TEXT AS institute_slug,
              i.name::TEXT AS institute_name,
              iu.email::TEXT AS email,
              iu.name::TEXT AS name,
              iu.password_hash::TEXT AS password_hash,
              iu.role_id AS role_id,
              iu.assigned_role_id AS assigned_role_id,
              iu.role_name::TEXT AS role_name,
              iu.status::TEXT AS user_status,
              i.status::TEXT AS institute_status,
              iu.branch_access_scope::TEXT AS branch_access_scope,
              iu.branch_ids AS branch_ids,
              iu.batch_access_scope::TEXT AS batch_access_scope,
              iu.batch_ids AS batch_ids,
              iu.course_access_scope::TEXT AS course_access_scope
            FROM public.institute_users AS iu
            INNER JOIN public.institutes AS i ON i.id = iu.institute_id
            WHERE LOWER(iu.email) = LOWER(BTRIM(p_email))
              AND i.status = 'active'
            LIMIT 1
          )
          SELECT * FROM targeted
          UNION ALL
          SELECT * FROM fallback
          WHERE NOT EXISTS (SELECT 1 FROM targeted)
          LIMIT 1;
        $function$;

        CREATE OR REPLACE FUNCTION public.fn_auth_login_course_ids(
          p_user_id UUID,
          p_institute_id UUID
        )
        RETURNS TABLE (course_id UUID)
        LANGUAGE SQL
        STABLE
        AS $function$
          SELECT uc.course_id
          FROM public.user_courses AS uc
          WHERE uc.user_id = p_user_id
            AND uc.institute_id = p_institute_id;
        $function$;

        CREATE OR REPLACE FUNCTION public.fn_auth_login_staff_profile(
          p_user_id UUID,
          p_institute_id UUID
        )
        RETURNS TABLE (staff_type TEXT, designation TEXT)
        LANGUAGE SQL
        STABLE
        AS $function$
          SELECT sp.staff_type::TEXT, sp.designation::TEXT
          FROM public.staff_profiles AS sp
          WHERE sp.user_id = p_user_id
            AND sp.institute_id = p_institute_id
          LIMIT 1;
        $function$;

        CREATE OR REPLACE FUNCTION public.fn_auth_switch_role_user(
          p_user_id UUID,
          p_institute_id UUID
        )
        RETURNS TABLE (role_name TEXT, status TEXT, is_active BOOLEAN)
        LANGUAGE SQL
        STABLE
        AS $function$
          SELECT iu.role_name::TEXT, iu.status::TEXT, iu.is_active
          FROM public.institute_users AS iu
          WHERE iu.id = p_user_id
            AND iu.institute_id = p_institute_id
          LIMIT 1;
        $function$;

        CREATE OR REPLACE FUNCTION public.fn_auth_record_login(
          p_institute_id UUID,
          p_user_name TEXT,
          p_user_email TEXT,
          p_session_id UUID
        )
        RETURNS BOOLEAN
        LANGUAGE plpgsql
        VOLATILE
        AS $function$
        BEGIN
          INSERT INTO public.user_login_history (
            institute_id, user_name, user_email, status, login_time, session_id
          )
          VALUES (
            p_institute_id, p_user_name, p_user_email, 'success', NOW(), p_session_id
          );
          RETURN TRUE;
        END;
        $function$;

        CREATE OR REPLACE FUNCTION public.fn_auth_record_logout_by_session(
          p_institute_id UUID,
          p_session_id UUID
        )
        RETURNS BOOLEAN
        LANGUAGE plpgsql
        VOLATILE
        AS $function$
        BEGIN
          UPDATE public.user_login_history
          SET logout_time = NOW()
          WHERE institute_id = p_institute_id
            AND session_id = p_session_id
            AND logout_time IS NULL;
          RETURN FOUND;
        END;
        $function$;

        CREATE OR REPLACE FUNCTION public.fn_auth_record_latest_logout(
          p_institute_id UUID,
          p_user_email TEXT
        )
        RETURNS BOOLEAN
        LANGUAGE plpgsql
        VOLATILE
        AS $function$
        BEGIN
          UPDATE public.user_login_history
          SET logout_time = NOW()
          WHERE id = (
            SELECT id
            FROM public.user_login_history
            WHERE institute_id = p_institute_id
              AND LOWER(user_email) = LOWER(p_user_email)
              AND status = 'success'
              AND logout_time IS NULL
            ORDER BY login_time DESC
            LIMIT 1
          );
          RETURN FOUND;
        END;
        $function$;
      `);
        })().catch((error) => {
            authServiceSchemaPromise = null;
            throw error;
        });
    }
    await authServiceSchemaPromise;
};
exports.ensureAuthServiceSchema = ensureAuthServiceSchema;
//# sourceMappingURL=ensureAuthServiceSchema.js.map