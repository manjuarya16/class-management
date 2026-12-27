"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rankingSystemInputSchema = exports.rankingSystemStatuses = void 0;
const zod_1 = require("zod");
exports.rankingSystemStatuses = [
    "active",
    "pending",
    "completed",
    "inactive",
    "scheduled",
];
exports.rankingSystemInputSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1, "Ranking system name is required").max(100),
    status: zod_1.z.enum(exports.rankingSystemStatuses),
    description: zod_1.z.string().trim().max(2_000).optional().default(""),
});
//# sourceMappingURL=rankingSystemSchema.js.map