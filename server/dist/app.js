"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const index_1 = __importDefault(require("@src/routes/index"));
const passport_1 = __importDefault(require("@src/passport/passport"));
const app = (0, express_1.default)();
app.use(passport_1.default.passport.initialize());
app.use((0, cors_1.default)({
    origin: true,
    credentials: true,
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Requested-With',
        'X-Authorization',
        'x-authorization',
    ],
    exposedHeaders: ['Authorization', 'X-Authorization'],
}));
app.use(express_1.default.json({
    limit: '15mb',
    verify: (req, _res, buf) => {
        req.rawBody = buf;
    },
}));
app.use(express_1.default.urlencoded({ limit: '15mb', extended: true }));
// Serve uploaded files
const uploadsDir = path_1.default.join(__dirname, '..', 'uploads');
app.use('/uploads', express_1.default.static(uploadsDir));
app.use('/api', index_1.default);
app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'Server running',
    });
});
exports.default = app;
//# sourceMappingURL=app.js.map