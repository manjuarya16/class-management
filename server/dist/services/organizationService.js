"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const institutionSchemas_1 = require("@src/schemas/institutionSchemas");
const HttpStatusCodes_1 = __importDefault(require("@src/common/constants/HttpStatusCodes"));
const logger = (0, pino_1.default)();
const getRequestInstituteId = (req) => {
    const instituteId = req.user?.institute_id;
    return typeof instituteId === 'string' ? instituteId : null;
};
const getInstitutionProfile = async (req, res) => {
    const instituteId = getRequestInstituteId(req);
    if (!instituteId) {
        res.status(403).json({ success: false, message: 'Institution access is required.' });
        return;
    }
    let connection;
    try {
        connection = await db_1.default.connect();
        const result = await connection.query(`SELECT public.fn_get_institution_profile($1::uuid) AS fn_get_institution_profile`, [instituteId]);
        const profile = result.rows[0]?.fn_get_institution_profile;
        if (!profile) {
            res.status(404).json({ success: false, message: 'Institution not found.' });
            return;
        }
        res.status(200).json({ success: true, data: profile });
    }
    catch (error) {
        logger.error({ error }, 'Tenant institution profile load failed');
        res.status(500).json({ success: false, message: 'Unable to load institution profile.' });
    }
    finally {
        connection?.release();
    }
};
const getInstitutionSubscription = async (req, res) => {
    const instituteId = getRequestInstituteId(req);
    if (!instituteId) {
        res.status(403).json({ success: false, message: 'Institution access is required.' });
        return;
    }
    let connection;
    try {
        connection = await db_1.default.connect();
        const result = await connection.query(`SELECT public.fn_get_institution_subscription($1::uuid) AS fn_get_institution_subscription`, [instituteId]);
        res.status(200).json({ success: true, data: result.rows[0]?.fn_get_institution_subscription ?? null });
    }
    catch (error) {
        logger.error({ error }, 'Tenant subscription status load failed');
        res.status(500).json({ success: false, message: 'Unable to load subscription status.' });
    }
    finally {
        connection?.release();
    }
};
const updateInstitutionProfile = async (req, res) => {
    const instituteId = getRequestInstituteId(req);
    if (!instituteId) {
        res.status(403).json({ success: false, message: 'Institution access is required.' });
        return;
    }
    const body = req.body;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2) {
        res.status(400).json({ success: false, message: 'Institution name must be at least 2 characters.' });
        return;
    }
    let connection;
    try {
        connection = await db_1.default.connect();
        const current = await connection.query('SELECT * FROM public.fn_admin_get_institution($1::uuid)', [instituteId]);
        if (!current.rows[0]) {
            res.status(404).json({ success: false, message: 'Institution not found.' });
            return;
        }
        const existing = current.rows[0];
        const slugValue = typeof body.slug === 'string' && body.slug.trim()
            ? body.slug.trim().toLowerCase()
            : String(existing.slug);
        const text = (value, fallback = null) => typeof value === 'string' && value.trim() ? value.trim() : (typeof fallback === 'string' ? fallback : null);
        const instituteType = typeof body.institute_type === 'string' && body.institute_type.trim()
            ? body.institute_type.trim()
            : String(existing.institute_type || 'other');
        const establishedYear = typeof body.established_year === 'number'
            ? body.established_year
            : existing.established_year;
        const requestedLogoUrl = text(body.logo_url, existing.logo_url);
        const isLogoDataUrl = typeof requestedLogoUrl === 'string' && /^data:image\//i.test(requestedLogoUrl);
        const logoUrlForFunction = isLogoDataUrl
            ? (typeof existing.logo_url === 'string' && !/^data:image\//i.test(existing.logo_url) ? existing.logo_url : null)
            : requestedLogoUrl;
        const result = await connection.query(`SELECT * FROM public.fn_admin_update_institution(
        $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text,
        $7::text, $8::text, $9::text, $10::text, $11::text, $12::smallint,
        $13::text, $14::text, $15::text, $16::text, $17::jsonb, $18::jsonb,
        $19::jsonb, $20::jsonb, $21::jsonb, $22::jsonb, $23::text
      )`, [
            instituteId,
            name,
            slugValue,
            instituteType,
            logoUrlForFunction,
            text(body.banner_url, existing.banner_url),
            text(body.tagline, existing.tagline),
            text(body.about, existing.about),
            text(body.vision_mission, existing.vision_mission),
            text(body.head_name, existing.head_name),
            text(body.head_message, existing.head_message),
            establishedYear ?? null,
            text(body.registration_no, existing.registration_no),
            text(body.email, existing.email),
            text(body.phone, existing.phone),
            text(body.website, existing.website),
            JSON.stringify(body.social_links ?? existing.social_links ?? {}),
            JSON.stringify(body.facilities ?? existing.facilities ?? []),
            JSON.stringify(body.gallery ?? existing.gallery ?? []),
            JSON.stringify(body.achievements ?? existing.achievements ?? []),
            JSON.stringify(body.settings ?? existing.settings ?? {}),
            JSON.stringify(body.recognitions ?? existing.recognitions ?? []),
            typeof body.status === 'string' ? body.status : String(existing.status || 'active'),
        ]);
        if (isLogoDataUrl && requestedLogoUrl) {
            await connection.query(`SELECT public.fn_update_institution_branding_setting($1::uuid, 'logo_url', $2::text)`, [instituteId, requestedLogoUrl]);
        }
        res.status(200).json({
            success: true,
            message: 'Institution profile updated successfully',
            data: result.rows[0],
        });
    }
    catch (error) {
        logger.error({ error }, 'Tenant institution profile update failed');
        res.status(500).json({
            success: false,
            message: error instanceof Error ? error.message : 'Unable to update institution profile.',
        });
    }
    finally {
        connection?.release();
    }
};
const uploadInstitutionBrandingImage = async (req, res) => {
    const instituteId = getRequestInstituteId(req);
    if (!instituteId) {
        res.status(403).json({ success: false, message: 'Institution access is required.' });
        return;
    }
    const parsed = institutionSchemas_1.uploadBrandingImageSchema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid branding image payload.' });
        return;
    }
    const { kind, mime_type: mimeType } = parsed.data;
    const contentBase64 = parsed.data.content_base64.replace(/^data:[^;]+;base64,/i, '');
    let connection;
    try {
        const bytes = Buffer.from(contentBase64, 'base64');
        if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
            res.status(400).json({ success: false, message: 'Image must be 2 MB or smaller.' });
            return;
        }
        const dataUrl = `data:${mimeType};base64,${bytes.toString('base64')}`;
        connection = await db_1.default.connect();
        await connection.query(`SELECT public.fn_update_institution_branding_setting($1::uuid, $2::text, $3::text)`, [instituteId, kind === 'logo' ? 'logo_url' : 'favicon_url', dataUrl]);
        res.status(200).json({
            success: true,
            message: 'Image uploaded successfully',
            data: { url: dataUrl },
        });
    }
    catch (error) {
        logger.error({ error }, 'Institution branding image upload failed');
        res.status(500).json({ success: false, message: 'Unable to upload the image.' });
    }
    finally {
        connection?.release();
    }
};
const getOrganizations = async (req, res) => {
    let connection;
    try {
        connection = await db_1.default.connect();
        const query = "SELECT * FROM get_all_organizations()";
        const result = await connection.query(query);
        const organizations = result.rows;
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            data: organizations,
        });
    }
    catch (error) {
        if (error instanceof Error) {
            logger.error({
                error: error.message,
                stack: error.stack,
            }, "Error fetching organizations");
        }
        else {
            logger.error({ error }, "Unknown error fetching organizations");
        }
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: "Failed to fetch organization",
        });
    }
    finally {
        if (connection) {
            connection.release();
        }
    }
};
const updateOrganization = async (req, res) => {
    let connection;
    try {
        connection = await db_1.default.connect();
        const { id } = req.params;
        const { name, institute_type, ngo_type, category_id, registration_no, date_of_establishment, institute_objective, ngo_objective, email, phone, website_url, social_media_links, address, city, district, state, registration_state, pincode, country, logo, branch_id, primary_branch_id, updated_by, } = req.body;
        const orgType = institute_type || ngo_type || "";
        const orgObjective = institute_objective || ngo_objective || "";
        const query = `
      SELECT * FROM update_organization(
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
        $11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
        $21,$22
      )
    `;
        const values = [
            id,
            name,
            orgType,
            category_id,
            registration_no,
            date_of_establishment,
            orgObjective,
            email,
            phone,
            website_url,
            social_media_links,
            address,
            city,
            district,
            state,
            registration_state,
            pincode,
            country,
            logo,
            branch_id,
            primary_branch_id,
            updated_by,
        ];
        const result = await connection.query(query, values);
        const updatedOrganization = result.rows[0];
        res.status(HttpStatusCodes_1.default.OK).json({
            success: true,
            message: "Organization updated successfully",
            data: updatedOrganization,
        });
    }
    catch (error) {
        if (error instanceof Error) {
            logger.error({
                error: error.message,
                stack: error.stack,
            }, "Error updating organization");
        }
        else {
            logger.error({ error }, "Unknown error updating organization");
        }
        res.status(HttpStatusCodes_1.default.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: error instanceof Error
                ? error.message
                : "Failed to update organization",
        });
    }
    finally {
        if (connection) {
            connection.release();
        }
    }
};
exports.default = {
    getOrganizations,
    updateOrganization,
    getInstitutionProfile,
    getInstitutionSubscription,
    updateInstitutionProfile,
    uploadInstitutionBrandingImage,
};
//# sourceMappingURL=organizationService.js.map