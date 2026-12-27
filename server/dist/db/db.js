"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyInitialConnection = void 0;
const pg_1 = require("pg");
const dotenv_1 = __importDefault(require("dotenv"));
const pino_1 = __importDefault(require("pino"));
const logger = (0, pino_1.default)();
dotenv_1.default.config({ path: [".env", ".env.local"] });
const connectionTimeoutMillis = process.env.PG_CONNECTION_TIMEOUT
    ? parseInt(process.env.PG_CONNECTION_TIMEOUT, 10)
    : 20000;
const pool = new pg_1.Pool({
    user: process.env.DB_USER || process.env.PGUSER,
    host: process.env.DB_HOST || process.env.PGHOST,
    database: process.env.DB_NAME || process.env.PGDATABASE,
    password: process.env.DB_PASSWORD || process.env.PGPASSWORD,
    port: process.env.DB_PORT
        ? parseInt(process.env.DB_PORT, 10)
        : process.env.PGPORT
            ? parseInt(process.env.PGPORT, 10)
            : undefined,
    max: 10, // Limit concurrent connections from this app
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis,
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : false,
});
pool.on('error', (err) => {
    logger.error({ err }, 'Unexpected PostgreSQL pool error');
});
const verifyInitialConnection = async (retriesRemaining = 2) => {
    try {
        const client = await pool.connect();
        logger.info('PostgreSQL connected successfully');
        client.release();
    }
    catch (err) {
        if (retriesRemaining > 0) {
            logger.warn({ err, retriesRemaining }, 'PostgreSQL connection attempt failed, retrying...');
            await new Promise((resolve) => setTimeout(resolve, 2000));
            return (0, exports.verifyInitialConnection)(retriesRemaining - 1);
        }
        throw err;
    }
};
exports.verifyInitialConnection = verifyInitialConnection;
exports.default = pool;
//# sourceMappingURL=db.js.map