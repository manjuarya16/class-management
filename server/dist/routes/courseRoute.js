"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const passport_1 = require("@src/passport/passport");
const requireTenantPermission_1 = require("@src/middleware/requireTenantPermission");
const uploadMiddleware_1 = require("@src/middleware/uploadMiddleware");
const courseService_1 = __importDefault(require("@src/services/courseService"));
const courseRouter = (0, express_1.Router)();
const catalogView = (0, requireTenantPermission_1.requireAnyPermission)([
    ['courses', 'can_view'],
    ['admissions', 'can_view'],
    ['batches', 'can_view'],
    ['students', 'can_view'],
    ['fees', 'can_view'],
    ['learning', 'can_view'],
    ['reports', 'can_view'],
    ['dashboard', 'can_view'],
]);
// Categories
courseRouter.get('/categories/all', passport_1.jwtAuth, catalogView, courseService_1.default.listCategories);
courseRouter.post('/categories', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_add'), courseService_1.default.createCategory);
courseRouter.put('/categories/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), courseService_1.default.updateCategory);
courseRouter.delete('/categories/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_delete'), courseService_1.default.deleteCategory);
// Subjects
courseRouter.get('/subjects/all', passport_1.jwtAuth, catalogView, courseService_1.default.listSubjects);
courseRouter.post('/subjects', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_add'), courseService_1.default.createSubject);
courseRouter.put('/subjects/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('subject'), courseService_1.default.updateSubject);
courseRouter.put('/subjects/:id/courses', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('subject'), courseService_1.default.updateSubjectCourses);
courseRouter.delete('/subjects/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('subject'), courseService_1.default.deleteSubject);
// Academic Levels
courseRouter.get('/levels/all', passport_1.jwtAuth, catalogView, courseService_1.default.listLevels);
courseRouter.post('/levels', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_add'), courseService_1.default.createLevel);
courseRouter.put('/levels/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), courseService_1.default.updateLevel);
courseRouter.delete('/levels/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_delete'), courseService_1.default.deleteLevel);
// Fee Types
courseRouter.get('/fee-types/all', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_view'], ['fees', 'can_view'], ['admissions', 'can_view']]), courseService_1.default.listFeeTypes);
courseRouter.post('/fee-types', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_add'], ['fees', 'can_add']]), courseService_1.default.createFeeType);
courseRouter.put('/fee-types/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_edit'], ['fees', 'can_edit']]), courseService_1.default.updateFeeType);
courseRouter.delete('/fee-types/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_delete'], ['fees', 'can_delete']]), courseService_1.default.deleteFeeType);
// Reports
courseRouter.get('/reports/students', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_view'], ['reports', 'can_view']]), courseService_1.default.getCourseStudentReport);
// Courses
courseRouter.post('/upload-brochure', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_add'], ['courses', 'can_edit']]), uploadMiddleware_1.uploadCourseBrochure.single('brochure'), (req, res) => {
    if (!req.file) {
        res.status(400).json({ success: false, message: 'No PDF brochure uploaded' });
        return;
    }
    const brochureUrl = `/uploads/course_brochures/${req.file.filename}`;
    res.status(200).json({
        success: true,
        data: { brochure_url: brochureUrl, file_name: req.file.originalname },
        message: 'Course brochure PDF uploaded successfully',
    });
});
courseRouter.get('/', passport_1.jwtAuth, catalogView, courseService_1.default.list);
courseRouter.get('/:id', passport_1.jwtAuth, catalogView, (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.getById);
courseRouter.get('/:id/students', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_view'], ['students', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.getCourseStudents);
courseRouter.post('/', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_add'), courseService_1.default.create);
courseRouter.put('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.update);
courseRouter.patch('/:id/status', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.updateStatus);
courseRouter.delete('/:id', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_delete'), (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.delete);
// Course Subjects & Fees
courseRouter.post('/:id/subjects', passport_1.jwtAuth, (0, requireTenantPermission_1.requirePermission)('courses', 'can_edit'), (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.assignSubjectsToCourse);
courseRouter.get('/:id/fees', passport_1.jwtAuth, (0, requireTenantPermission_1.requireAnyPermission)([['courses', 'can_view'], ['fees', 'can_view'], ['admissions', 'can_view']]), (0, requireTenantPermission_1.requireRecordScope)('course'), courseService_1.default.getCourseFees);
exports.default = courseRouter;
//# sourceMappingURL=courseRoute.js.map