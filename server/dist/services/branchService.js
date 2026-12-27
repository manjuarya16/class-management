"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.branchService = void 0;
const pino_1 = __importDefault(require("pino"));
const zod_1 = require("zod");
const db_1 = __importDefault(require("@src/db/db"));
const branchSchema_1 = require("@src/schemas/branchSchema");
const userScope_1 = require("@src/utils/userScope");
const logger = (0, pino_1.default)();
const uuidSchema = zod_1.z.string().uuid();
const getInstituteId = (req) => {
    const user = req.user;
    return typeof user?.institute_id === 'string' ? user.institute_id : null;
};
const getUserId = (req) => {
    const user = req.user;
    if (typeof user?.staffId === 'string')
        return user.staffId;
    if (typeof user?.id === 'string')
        return user.id;
    return null;
};
const getUserName = (req) => {
    const user = req.user;
    return user?.name || user?.email || 'Administrator';
};
const getClientIp = (req) => {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
        return (forwarded.split(',')[0] || '').trim();
    }
    return req.socket.remoteAddress || '127.0.0.1';
};
exports.branchService = {
    getBranches: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const isForTransfer = String(req.query.for_transfer || '').toLowerCase() === 'true';
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_branches($1::uuid, $2::boolean, $3::uuid[], $4::boolean) AS fn_get_branches`, [instituteId, scope.isBranchRestricted, scope.branchIds, isForTransfer]);
            res.json({ success: true, data: result.rows[0]?.fn_get_branches ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching branches');
            res.status(500).json({ success: false, message: 'Failed to fetch branches' });
        }
        finally {
            client?.release();
        }
    },
    getMultiBranchSummary: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_multi_branch_summary($1::uuid, $2::boolean, $3::uuid[], $4::boolean, $5::uuid[], $6::boolean, $7::uuid[]) AS fn_get_multi_branch_summary`, [
                instituteId,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_multi_branch_summary ?? {} });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching multi-branch summary');
            res.status(500).json({ success: false, message: 'Failed to fetch multi-branch summary' });
        }
        finally {
            client?.release();
        }
    },
    createBranch: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted) {
            res.status(403).json({
                success: false,
                message: 'Permission denied: branch-restricted users cannot create new branches.',
            });
            return;
        }
        const parse = branchSchema_1.branchInputSchema.safeParse(req.body);
        if (!parse.success) {
            res.status(400).json({ success: false, errors: parse.error.format() });
            return;
        }
        const { name, code, contact_person, phone, email, address_line, city, state, pincode, capacity, operating_hours, status, } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const finalCode = code?.trim() || `BR-${name.trim().substring(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
            const insertRes = await client.query(`SELECT public.fn_create_branch(
          $1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
        ) AS fn_create_branch`, [
                instituteId,
                name.trim(),
                finalCode,
                contact_person?.trim() || null,
                phone?.trim() || null,
                email?.trim() || null,
                address_line?.trim() || null,
                city?.trim() || null,
                state?.trim() || null,
                pincode?.trim() || null,
                capacity,
                operating_hours?.trim() || '08:00 AM - 08:00 PM',
                status,
                getUserName(req),
                getClientIp(req),
            ]);
            await client.query('COMMIT');
            res.status(201).json({
                success: true,
                data: insertRes.rows[0]?.fn_create_branch,
                message: 'Branch created successfully',
            });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error creating branch');
            res.status(500).json({ success: false, message: 'Failed to create branch' });
        }
        finally {
            client?.release();
        }
    },
    updateBranch: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid branch ID' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted && !scope.branchIds.includes(id)) {
            res.status(403).json({ success: false, message: 'Permission denied: you can only edit your assigned branch(es).' });
            return;
        }
        const parse = branchSchema_1.branchInputSchema.safeParse(req.body);
        if (!parse.success) {
            res.status(400).json({ success: false, errors: parse.error.format() });
            return;
        }
        const { name, code, contact_person, phone, email, address_line, city, state, pincode, capacity, operating_hours, is_main, status, } = parse.data;
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const updateRes = await client.query(`SELECT public.fn_update_branch(
          $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
        ) AS fn_update_branch`, [
                instituteId,
                id,
                name.trim(),
                code?.trim() || null,
                contact_person?.trim() || null,
                phone?.trim() || null,
                email?.trim() || null,
                address_line?.trim() || null,
                city?.trim() || null,
                state?.trim() || null,
                pincode?.trim() || null,
                capacity,
                operating_hours?.trim() || '08:00 AM - 08:00 PM',
                is_main,
                status,
                scope.isBranchRestricted,
                getUserName(req),
                getClientIp(req),
            ]);
            const updated = updateRes.rows[0]?.fn_update_branch;
            if (!updated) {
                await client.query('ROLLBACK');
                res.status(404).json({ success: false, message: 'Branch not found' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, data: updated, message: 'Branch updated successfully' });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error updating branch');
            res.status(500).json({ success: false, message: 'Failed to update branch' });
        }
        finally {
            client?.release();
        }
    },
    deleteBranch: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid branch ID' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted) {
            res.status(403).json({ success: false, message: 'Permission denied: branch-restricted users cannot delete branches.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_delete_branch($1::uuid, $2::uuid, $3, $4) AS fn_delete_branch`, [instituteId, id, getUserName(req), getClientIp(req)]);
            const outcome = result.rows[0]?.fn_delete_branch;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Unable to delete branch' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error deleting branch');
            res.status(500).json({ success: false, message: 'Failed to delete branch' });
        }
        finally {
            client?.release();
        }
    },
    transferStudent: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parse = branchSchema_1.transferStudentSchema.safeParse(req.body);
        if (!parse.success) {
            res.status(400).json({ success: false, message: parse.error.issues[0]?.message || 'Validation error', errors: parse.error.format() });
            return;
        }
        const { student_id, student_name, roll_number, student_email, from_branch_id, to_branch_id, to_batch_id, from_batch_name, to_batch_name, transfer_reason, } = parse.data;
        if (from_branch_id === to_branch_id) {
            res.status(400).json({ success: false, message: 'Source and target branch cannot be the same' });
            return;
        }
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted && (!scope.branchIds.includes(from_branch_id) || !scope.branchIds.includes(to_branch_id))) {
            res.status(403).json({
                success: false,
                message: 'Permission denied: you need access to both source and target branches to transfer students.',
            });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_transfer_student_branch(
          $1::uuid, $2::uuid, $3, $4, $5, $6::uuid, $7::uuid, $8::uuid, $9, $10, $11, $12, $13,
          $14::boolean, $15::uuid[], $16::boolean, $17::uuid[], $18::boolean, $19::uuid[]
        ) AS fn_transfer_student_branch`, [
                instituteId,
                student_id || null,
                student_name,
                roll_number || null,
                student_email || null,
                from_branch_id,
                to_branch_id,
                to_batch_id || null,
                from_batch_name || null,
                to_batch_name || null,
                transfer_reason,
                getUserName(req),
                getClientIp(req),
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            const outcome = result.rows[0]?.fn_transfer_student_branch;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to process student transfer' });
                return;
            }
            await client.query('COMMIT');
            res.status(201).json({ success: true, data: outcome.data, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error transferring student');
            res.status(500).json({ success: false, message: 'Failed to process student transfer' });
        }
        finally {
            client?.release();
        }
    },
    getBranchTransfers: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const branchFilterParam = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_branch_transfers(
          $1::uuid, $2::uuid, $3::boolean, $4::uuid[], $5::boolean, $6::uuid[], $7::boolean, $8::uuid[]
        ) AS fn_get_branch_transfers`, [
                instituteId,
                branchFilterParam,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_branch_transfers ?? [] });
        }
        catch (err) {
            logger.error({ err }, 'Error fetching transfer history');
            res.status(500).json({ success: false, message: 'Failed to fetch branch transfers' });
        }
        finally {
            client?.release();
        }
    },
    listBranchTransactions: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const branchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            const typeFilter = req.query.type === 'income' || req.query.type === 'expense' ? req.query.type : null;
            const fromDate = typeof req.query.from_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from_date)
                ? req.query.from_date
                : null;
            const toDate = typeof req.query.to_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to_date)
                ? req.query.to_date
                : null;
            const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.json({
                        success: true,
                        data: {
                            rows: [],
                            summary: { fee_collected: 0, other_income: 0, total_income: 0, total_expense: 0, net_balance: 0 },
                            by_branch: [],
                        },
                    });
                    return;
                }
                if (branchId && !scope.branchIds.includes(branchId)) {
                    res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                    return;
                }
            }
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_list_branch_transactions(
          $1::uuid, $2::uuid, $3::text, $4::date, $5::date, $6::text,
          $7::boolean, $8::uuid[], $9::boolean, $10::uuid[], $11::boolean, $12::uuid[]
        ) AS fn_list_branch_transactions`, [
                instituteId,
                branchId,
                typeFilter,
                fromDate,
                toDate,
                search,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_list_branch_transactions ?? {} });
        }
        catch (err) {
            logger.error({ err }, 'Error listing branch transactions');
            res.status(500).json({ success: false, message: 'Failed to load branch income & expense records' });
        }
        finally {
            client?.release();
        }
    },
    createBranchTransaction: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        const parsed = branchSchema_1.branchTransactionSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid transaction data', errors: parsed.error.format() });
            return;
        }
        const data = parsed.data;
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted && !scope.branchIds.includes(data.branch_id)) {
            res.status(403).json({ success: false, message: 'Permission denied: cannot record transaction for another branch.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_create_branch_transaction(
          $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::date, $10, $11::uuid, $12
        ) AS fn_create_branch_transaction`, [
                instituteId,
                data.branch_id,
                data.type,
                data.category,
                data.title,
                data.amount,
                data.payment_method,
                data.reference_no || null,
                data.transaction_date || null,
                data.notes || null,
                getUserId(req),
                getUserName(req),
            ]);
            const outcome = result.rows[0]?.fn_create_branch_transaction;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to record branch transaction' });
                return;
            }
            await client.query('COMMIT');
            res.status(201).json({ success: true, data: outcome.data, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error creating branch transaction');
            res.status(500).json({ success: false, message: 'Failed to record branch transaction' });
        }
        finally {
            client?.release();
        }
    },
    updateBranchTransaction: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid transaction ID' });
            return;
        }
        const parsed = branchSchema_1.branchTransactionSchema.safeParse(req.body);
        if (!parsed.success) {
            res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || 'Invalid transaction data', errors: parsed.error.format() });
            return;
        }
        const data = parsed.data;
        const scope = (0, userScope_1.getUserScope)(req);
        if (scope.isBranchRestricted && !scope.branchIds.includes(data.branch_id)) {
            res.status(403).json({ success: false, message: 'Permission denied: cannot move transaction to another branch.' });
            return;
        }
        let client;
        try {
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_update_branch_transaction(
          $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10::date, $11, $12::boolean, $13::uuid[]
        ) AS fn_update_branch_transaction`, [
                instituteId,
                id,
                data.branch_id,
                data.type,
                data.category,
                data.title,
                data.amount,
                data.payment_method,
                data.reference_no || null,
                data.transaction_date || null,
                data.notes || null,
                scope.isBranchRestricted,
                scope.branchIds,
            ]);
            const outcome = result.rows[0]?.fn_update_branch_transaction;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to update branch transaction' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, data: outcome.data, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error updating branch transaction');
            res.status(500).json({ success: false, message: 'Failed to update branch transaction' });
        }
        finally {
            client?.release();
        }
    },
    deleteBranchTransaction: async (req, res) => {
        const instituteId = getInstituteId(req);
        const id = String(req.params.id || '');
        if (!instituteId || !uuidSchema.safeParse(id).success) {
            res.status(400).json({ success: false, message: 'Invalid transaction ID' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            client = await db_1.default.connect();
            await client.query('BEGIN');
            const result = await client.query(`SELECT public.fn_delete_branch_transaction($1::uuid, $2::uuid, $3::boolean, $4::uuid[]) AS fn_delete_branch_transaction`, [instituteId, id, scope.isBranchRestricted, scope.branchIds]);
            const outcome = result.rows[0]?.fn_delete_branch_transaction;
            if (!outcome?.ok) {
                await client.query('ROLLBACK');
                res.status(outcome?.status || 400).json({ success: false, message: outcome?.message || 'Failed to delete branch transaction' });
                return;
            }
            await client.query('COMMIT');
            res.json({ success: true, message: outcome.message });
        }
        catch (err) {
            await client?.query('ROLLBACK').catch(() => undefined);
            logger.error({ err }, 'Error deleting branch transaction');
            res.status(500).json({ success: false, message: 'Failed to delete branch transaction' });
        }
        finally {
            client?.release();
        }
    },
    getOperationalReports: async (req, res) => {
        const instituteId = getInstituteId(req);
        if (!instituteId) {
            res.status(401).json({ success: false, message: 'Unauthorized' });
            return;
        }
        let client;
        try {
            const scope = (0, userScope_1.getUserScope)(req);
            const branchId = typeof req.query.branch_id === 'string' && uuidSchema.safeParse(req.query.branch_id).success
                ? req.query.branch_id
                : null;
            const fromDate = typeof req.query.from_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from_date)
                ? req.query.from_date
                : null;
            const toDate = typeof req.query.to_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to_date)
                ? req.query.to_date
                : null;
            if (scope.isBranchRestricted) {
                if (scope.branchIds.length === 0) {
                    res.json({ success: true, data: { branches: [], totals: {} } });
                    return;
                }
                if (branchId && !scope.branchIds.includes(branchId)) {
                    res.status(403).json({ success: false, message: 'Permission denied for selected branch.' });
                    return;
                }
            }
            client = await db_1.default.connect();
            const result = await client.query(`SELECT public.fn_get_branch_operational_reports(
          $1::uuid, $2::uuid, $3::date, $4::date, $5::boolean, $6::uuid[], $7::boolean, $8::uuid[], $9::boolean, $10::uuid[]
        ) AS fn_get_branch_operational_reports`, [
                instituteId,
                branchId,
                fromDate,
                toDate,
                scope.isBranchRestricted,
                scope.branchIds,
                scope.isCourseRestricted,
                scope.courseIds,
                scope.isBatchRestricted,
                scope.batchIds,
            ]);
            res.json({ success: true, data: result.rows[0]?.fn_get_branch_operational_reports ?? { branches: [], totals: {} } });
        }
        catch (err) {
            logger.error({ err }, 'Error generating operational reports');
            res.status(500).json({ success: false, message: 'Failed to generate operational reports' });
        }
        finally {
            client?.release();
        }
    },
};
exports.default = exports.branchService;
//# sourceMappingURL=branchService.js.map