"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transIsDate = void 0;
exports.isRelationalKey = isRelationalKey;
function isRelationalKey(arg) {
    return typeof arg === 'number' && arg >= -1;
}
const transIsDate = (arg) => {
    const date = new Date(String(arg));
    return !Number.isNaN(date.getTime());
};
exports.transIsDate = transIsDate;
//# sourceMappingURL=validators.js.map