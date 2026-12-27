import { Router } from 'express';
import { jwtAuth } from '@src/passport/passport';
import { requireAnyPermission, requirePermission, requireRecordScope } from '@src/middleware/requireTenantPermission';
import { uploadCourseBrochure } from '@src/middleware/uploadMiddleware';
import courseService from '@src/services/courseService';

const courseRouter = Router();

const catalogView = requireAnyPermission([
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
courseRouter.get('/categories/all', jwtAuth, catalogView, courseService.listCategories);
courseRouter.post('/categories', jwtAuth, requirePermission('courses', 'can_add'), courseService.createCategory);
courseRouter.put('/categories/:id', jwtAuth, requirePermission('courses', 'can_edit'), courseService.updateCategory);
courseRouter.delete('/categories/:id', jwtAuth, requirePermission('courses', 'can_delete'), courseService.deleteCategory);

// Subjects
courseRouter.get('/subjects/all', jwtAuth, catalogView, courseService.listSubjects);
courseRouter.post('/subjects', jwtAuth, requirePermission('courses', 'can_add'), courseService.createSubject);
courseRouter.put('/subjects/:id', jwtAuth, requirePermission('courses', 'can_edit'), requireRecordScope('subject'), courseService.updateSubject);
courseRouter.put('/subjects/:id/courses', jwtAuth, requirePermission('courses', 'can_edit'), requireRecordScope('subject'), courseService.updateSubjectCourses);
courseRouter.delete('/subjects/:id', jwtAuth, requirePermission('courses', 'can_delete'), requireRecordScope('subject'), courseService.deleteSubject);

// Academic Levels
courseRouter.get('/levels/all', jwtAuth, catalogView, courseService.listLevels);
courseRouter.post('/levels', jwtAuth, requirePermission('courses', 'can_add'), courseService.createLevel);
courseRouter.put('/levels/:id', jwtAuth, requirePermission('courses', 'can_edit'), courseService.updateLevel);
courseRouter.delete('/levels/:id', jwtAuth, requirePermission('courses', 'can_delete'), courseService.deleteLevel);

// Fee Types
courseRouter.get('/fee-types/all', jwtAuth, requireAnyPermission([['courses', 'can_view'], ['fees', 'can_view'], ['admissions', 'can_view']]), courseService.listFeeTypes);
courseRouter.post('/fee-types', jwtAuth, requireAnyPermission([['courses', 'can_add'], ['fees', 'can_add']]), courseService.createFeeType);
courseRouter.put('/fee-types/:id', jwtAuth, requireAnyPermission([['courses', 'can_edit'], ['fees', 'can_edit']]), courseService.updateFeeType);
courseRouter.delete('/fee-types/:id', jwtAuth, requireAnyPermission([['courses', 'can_delete'], ['fees', 'can_delete']]), courseService.deleteFeeType);

// Reports
courseRouter.get('/reports/students', jwtAuth, requireAnyPermission([['courses', 'can_view'], ['reports', 'can_view']]), courseService.getCourseStudentReport);

// Courses
courseRouter.post(
  '/upload-brochure',
  jwtAuth,
  requireAnyPermission([['courses', 'can_add'], ['courses', 'can_edit']]),
  uploadCourseBrochure.single('brochure'),
  (req, res) => {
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
  },
);
courseRouter.get('/', jwtAuth, catalogView, courseService.list);
courseRouter.get('/:id', jwtAuth, catalogView, requireRecordScope('course'), courseService.getById);
courseRouter.get('/:id/students', jwtAuth, requireAnyPermission([['courses', 'can_view'], ['students', 'can_view']]), requireRecordScope('course'), courseService.getCourseStudents);
courseRouter.post('/', jwtAuth, requirePermission('courses', 'can_add'), courseService.create);
courseRouter.put('/:id', jwtAuth, requirePermission('courses', 'can_edit'), requireRecordScope('course'), courseService.update);
courseRouter.patch('/:id/status', jwtAuth, requirePermission('courses', 'can_edit'), requireRecordScope('course'), courseService.updateStatus);
courseRouter.delete('/:id', jwtAuth, requirePermission('courses', 'can_delete'), requireRecordScope('course'), courseService.delete);

// Course Subjects & Fees
courseRouter.post('/:id/subjects', jwtAuth, requirePermission('courses', 'can_edit'), requireRecordScope('course'), courseService.assignSubjectsToCourse);
courseRouter.get('/:id/fees', jwtAuth, requireAnyPermission([['courses', 'can_view'], ['fees', 'can_view'], ['admissions', 'can_view']]), requireRecordScope('course'), courseService.getCourseFees);

export default courseRouter;
