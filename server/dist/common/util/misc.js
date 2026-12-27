"use strict";
/******************************************************************************
                                Functions
******************************************************************************/
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleanRedis = exports.toStringSafe = void 0;
exports.getRandomInt = getRandomInt;
/**
 * Get a random number between 1 and 1,000,000,000,000
 */
function getRandomInt() {
    return Math.floor(Math.random() * 1_000_000_000_000);
}
const toStringSafe = (v) => {
    if (v == null)
        return "";
    if (typeof v === "string")
        return v;
    if (typeof v === "number" || typeof v === "boolean")
        return String(v);
    try {
        return JSON.stringify(v);
    }
    catch {
        return "";
    }
};
exports.toStringSafe = toStringSafe;
const cleanRedis = (val) => {
    return (val ?? "").replace(/^"+|"+$/g, "");
};
exports.cleanRedis = cleanRedis;
//# sourceMappingURL=misc.js.map