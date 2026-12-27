"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadStudyMaterial = exports.uploadAdmissionDocument = exports.uploadStaffDocument = exports.uploadStaffPhoto = exports.uploadCourseBrochure = exports.uploadStudentPhoto = void 0;
const multer_1 = __importDefault(require("multer"));
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
const crypto_1 = require("crypto");
const uploadsDir = path_1.default.resolve(__dirname, '../../uploads/student_photos');
if (!fs_1.default.existsSync(uploadsDir)) {
    fs_1.default.mkdirSync(uploadsDir, { recursive: true });
}
const brochuresDir = path_1.default.resolve(__dirname, '../../uploads/course_brochures');
if (!fs_1.default.existsSync(brochuresDir)) {
    fs_1.default.mkdirSync(brochuresDir, { recursive: true });
}
const staffPhotosDir = path_1.default.resolve(__dirname, '../../uploads/staff_photos');
if (!fs_1.default.existsSync(staffPhotosDir)) {
    fs_1.default.mkdirSync(staffPhotosDir, { recursive: true });
}
const staffDocumentsDir = path_1.default.resolve(__dirname, '../../uploads/staff_documents');
if (!fs_1.default.existsSync(staffDocumentsDir)) {
    fs_1.default.mkdirSync(staffDocumentsDir, { recursive: true });
}
const admissionDocumentsDir = path_1.default.resolve(__dirname, '../../uploads/admission_documents');
if (!fs_1.default.existsSync(admissionDocumentsDir)) {
    fs_1.default.mkdirSync(admissionDocumentsDir, { recursive: true });
}
const studyMaterialsDir = path_1.default.resolve(__dirname, '../../uploads/study_materials');
if (!fs_1.default.existsSync(studyMaterialsDir)) {
    fs_1.default.mkdirSync(studyMaterialsDir, { recursive: true });
}
const storage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, uploadsDir);
    },
    filename: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname).toLowerCase() || '.jpg';
        cb(null, `photo_${Date.now()}_${(0, crypto_1.randomUUID)().slice(0, 8)}${ext}`);
    },
});
const fileFilter = (_req, file, cb) => {
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const allowedExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    const ext = path_1.default.extname(file.originalname || '').toLowerCase();
    if (allowedMime.includes(file.mimetype) && (!ext || allowedExt.includes(ext))) {
        cb(null, true);
    }
    else {
        cb(new Error('Only image files (JPG, PNG, WEBP, GIF) are allowed for profile photos'));
    }
};
exports.uploadStudentPhoto = (0, multer_1.default)({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    fileFilter,
});
const brochureStorage = multer_1.default.diskStorage({
    destination: (_req, _file, cb) => {
        cb(null, brochuresDir);
    },
    filename: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname).toLowerCase() || '.pdf';
        cb(null, `brochure_${Date.now()}_${(0, crypto_1.randomUUID)().slice(0, 8)}${ext}`);
    },
});
const brochureFileFilter = (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = path_1.default.extname(file.originalname).toLowerCase() === '.pdf';
    if (isPdfMime || isPdfExt) {
        cb(null, true);
    }
    else {
        cb(new Error('Only PDF files (.pdf) are allowed for course brochures'));
    }
};
exports.uploadCourseBrochure = (0, multer_1.default)({
    storage: brochureStorage,
    limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB
    fileFilter: brochureFileFilter,
});
const makeDiskStorage = (dir, prefix, defaultExt = '.bin') => multer_1.default.diskStorage({
    destination: (_req, _file, cb) => cb(null, dir),
    filename: (_req, file, cb) => {
        const ext = path_1.default.extname(file.originalname).toLowerCase() || defaultExt;
        cb(null, `${prefix}_${Date.now()}_${(0, crypto_1.randomUUID)().slice(0, 8)}${ext}`);
    },
});
const generalDocumentFilter = (_req, file, cb) => {
    const allowedExts = new Set(['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.jpg', '.jpeg', '.png', '.webp', '.zip']);
    const ext = path_1.default.extname(file.originalname).toLowerCase();
    if (allowedExts.has(ext)) {
        cb(null, true);
    }
    else {
        cb(new Error('Unsupported file type. Allowed: PDF, Office docs, images, TXT, ZIP.'));
    }
};
exports.uploadStaffPhoto = (0, multer_1.default)({
    storage: makeDiskStorage(staffPhotosDir, 'staff_photo', '.jpg'),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter,
});
exports.uploadStaffDocument = (0, multer_1.default)({
    storage: makeDiskStorage(staffDocumentsDir, 'staff_doc', '.pdf'),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: generalDocumentFilter,
});
exports.uploadAdmissionDocument = (0, multer_1.default)({
    storage: makeDiskStorage(admissionDocumentsDir, 'adm_doc', '.pdf'),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: generalDocumentFilter,
});
exports.uploadStudyMaterial = (0, multer_1.default)({
    storage: makeDiskStorage(studyMaterialsDir, 'material', '.pdf'),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: generalDocumentFilter,
});
//# sourceMappingURL=uploadMiddleware.js.map