import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
import type { Request } from 'express';

const uploadsDir = path.resolve(__dirname, '../../uploads/student_photos');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const brochuresDir = path.resolve(__dirname, '../../uploads/course_brochures');
if (!fs.existsSync(brochuresDir)) {
  fs.mkdirSync(brochuresDir, { recursive: true });
}

const staffPhotosDir = path.resolve(__dirname, '../../uploads/staff_photos');
if (!fs.existsSync(staffPhotosDir)) {
  fs.mkdirSync(staffPhotosDir, { recursive: true });
}

const staffDocumentsDir = path.resolve(__dirname, '../../uploads/staff_documents');
if (!fs.existsSync(staffDocumentsDir)) {
  fs.mkdirSync(staffDocumentsDir, { recursive: true });
}

const admissionDocumentsDir = path.resolve(__dirname, '../../uploads/admission_documents');
if (!fs.existsSync(admissionDocumentsDir)) {
  fs.mkdirSync(admissionDocumentsDir, { recursive: true });
}

const studyMaterialsDir = path.resolve(__dirname, '../../uploads/study_materials');
if (!fs.existsSync(studyMaterialsDir)) {
  fs.mkdirSync(studyMaterialsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req: Request, _file: Express.Multer.File, cb) => {
    cb(null, uploadsDir);
  },
  filename: (_req: Request, file: Express.Multer.File, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `photo_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`);
  },
});

const fileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const allowedExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (allowedMime.includes(file.mimetype) && (!ext || allowedExt.includes(ext))) {
    cb(null, true);
  } else {
    cb(new Error('Only image files (JPG, PNG, WEBP, GIF) are allowed for profile photos'));
  }
};

export const uploadStudentPhoto = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter,
});

const brochureStorage = multer.diskStorage({
  destination: (_req: Request, _file: Express.Multer.File, cb) => {
    cb(null, brochuresDir);
  },
  filename: (_req: Request, file: Express.Multer.File, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
    cb(null, `brochure_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`);
  },
});

const brochureFileFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const isPdfMime = file.mimetype === 'application/pdf';
  const isPdfExt = path.extname(file.originalname).toLowerCase() === '.pdf';
  if (isPdfMime || isPdfExt) {
    cb(null, true);
  } else {
    cb(new Error('Only PDF files (.pdf) are allowed for course brochures'));
  }
};

export const uploadCourseBrochure = multer({
  storage: brochureStorage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB
  fileFilter: brochureFileFilter,
});

const makeDiskStorage = (dir: string, prefix: string, defaultExt = '.bin') =>
  multer.diskStorage({
    destination: (_req: Request, _file: Express.Multer.File, cb) => cb(null, dir),
    filename: (_req: Request, file: Express.Multer.File, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || defaultExt;
      cb(null, `${prefix}_${Date.now()}_${randomUUID().slice(0, 8)}${ext}`);
    },
  });

const generalDocumentFilter = (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  const allowedExts = new Set(['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.txt', '.jpg', '.jpeg', '.png', '.webp', '.zip']);
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExts.has(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Unsupported file type. Allowed: PDF, Office docs, images, TXT, ZIP.'));
  }
};

export const uploadStaffPhoto = multer({
  storage: makeDiskStorage(staffPhotosDir, 'staff_photo', '.jpg'),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter,
});

export const uploadStaffDocument = multer({
  storage: makeDiskStorage(staffDocumentsDir, 'staff_doc', '.pdf'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: generalDocumentFilter,
});

export const uploadAdmissionDocument = multer({
  storage: makeDiskStorage(admissionDocumentsDir, 'adm_doc', '.pdf'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: generalDocumentFilter,
});

export const uploadStudyMaterial = multer({
  storage: makeDiskStorage(studyMaterialsDir, 'material', '.pdf'),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: generalDocumentFilter,
});
