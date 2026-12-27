"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureFeeSchema = void 0;
const db_1 = __importDefault(require("@src/db/db"));
let feeSchemaReadyPromise = null;
const ensureFeeSchema = async () => {
    if (!feeSchemaReadyPromise) {
        feeSchemaReadyPromise = (async () => {
            await db_1.default.query(`
        ALTER TABLE public.payments
          ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128);

        CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_institute_idempotency_key
          ON public.payments (institute_id, idempotency_key)
          WHERE idempotency_key IS NOT NULL;
      `);
        })().catch((err) => {
            feeSchemaReadyPromise = null;
            throw err;
        });
    }
    return feeSchemaReadyPromise;
};
exports.ensureFeeSchema = ensureFeeSchema;
//# sourceMappingURL=ensureFeeSchema.js.map