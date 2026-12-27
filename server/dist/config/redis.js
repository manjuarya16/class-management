"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectRedis = connectRedis;
const redis_1 = require("redis");
const redisUrl = process.env.REDIS_URL;
let redisClient = null;
if (redisUrl) {
    redisClient = (0, redis_1.createClient)({
        url: redisUrl,
    });
    redisClient.on('error', (err) => {
        console.error('Redis Client Error:', err.message);
    });
}
async function connectRedis() {
    try {
        if (redisClient && !redisClient.isOpen) {
            await redisClient.connect();
            console.log('Redis connected');
        }
    }
    catch (error) {
        console.log('Redis not running. Skipping Redis connection.');
    }
}
exports.default = redisClient;
//# sourceMappingURL=redis.js.map