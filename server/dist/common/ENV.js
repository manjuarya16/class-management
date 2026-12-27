"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const index_ts_1 = require("./index.js");
const ENV = {
    NodeEnv: process.env.NODE_ENV || index_ts_1.NodeEnvs.Dev,
    Port: process.env.PORT ? Number(process.env.PORT) : undefined,
};
exports.default = ENV;
//# sourceMappingURL=ENV.js.map