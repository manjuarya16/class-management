"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.admissionStatusSchema = void 0;
const zod_1 = require("zod");
const normalizeStatusInput = (val) => {
    if (typeof val !== 'string')
        return val;
    const s = val.trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (s === 'application_submitted' || s === 'submitted' || s === 'draft')
        return 'submitted';
    if (s === 'under_review' || s === 'documents_verification' || s === 'documents_pending' || s === 'under_verification' || s === 'information_requested')
        return 'under_review';
    if (s === 'approved' || s === 'pending_approval' || s === 'shortlisted' || s === 'fee_pending' || s === 'fee_paid')
        return 'approved';
    if (s === 'rejected')
        return 'rejected';
    if (s === 'withdrawn' || s === 'cancelled' || s === 'canceled')
        return 'withdrawn';
    if (s === 'admission_confirmed' || s === 'admitted' || s === 'admission_completed')
        return 'admitted';
    return s;
};
exports.admissionStatusSchema = zod_1.z.object({
    status: zod_1.z.preprocess(normalizeStatusInput, zod_1.z.enum([
        'submitted',
        'under_review',
        'documents_pending',
        'approved',
        'rejected',
        'admitted',
        'under_verification',
        'information_requested',
        'pending_approval',
        'fee_pending',
        'registration_pending',
        'allocation_pending',
        'admission_completed',
        'shortlisted',
        'fee_paid',
        'draft',
        'withdrawn',
    ])),
    notes: zod_1.z.string().trim().max(5000).optional().default(''),
});
//# sourceMappingURL=admissionStatusSchema.js.map