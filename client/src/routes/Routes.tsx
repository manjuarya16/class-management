import { lazy, type ReactElement } from 'react';
import { Navigate } from 'react-router-dom';
import PermissionGuard from '@/components/PermissionGuard';
import type { PermissionAction } from '@/utils/permissions';

const guard = (moduleKey: string | string[], el: ReactElement, action: PermissionAction = 'can_view') => (
  <PermissionGuard moduleKey={moduleKey} action={action}>
    {el}
  </PermissionGuard>
);

// admin Ecommerce
const Cart = lazy(() => import('@/pages/apps/ecommerce/cart'));
const Checkout = lazy(() => import('@/pages/apps/ecommerce/checkout'));
const OrderOverview = lazy(() => import('@/pages/apps/ecommerce/order-overview'));
const Orders = lazy(() => import('@/pages/apps/ecommerce/orders'));
const ProductCreate = lazy(() => import('@/pages/apps/ecommerce/product-create'));
const ProductGrid = lazy(() => import('@/pages/apps/ecommerce/product-grid'));
const ProductList = lazy(() => import('@/pages/apps/ecommerce/product-list'));
const ProductOverview = lazy(() => import('@/pages/apps/ecommerce/product-overview'));
const Sellers = lazy(() => import('@/pages/apps/ecommerce/sellers'));

// admin Hr
const Attendances = lazy(() => import('@/pages/apps/attendance'));
const AttendanceLeave = lazy(() => import('@/pages/apps/attendance/leave'));
const AttendanceReports = lazy(() => import('@/pages/apps/attendance/reports'));
const MyAttendance = lazy(() => import('@/pages/apps/attendance/my-attendance'));
const AttemdanceMain = lazy(() => import('@/pages/apps/hr/attendance-main'));
const CreateLeave = lazy(() => import('@/pages/apps/hr/create-leave'));
const CreatePayslip = lazy(() => import('@/pages/apps/hr/create-payslip'));
const Department = lazy(() => import('@/pages/apps/hr/department'));
const Holidays = lazy(() => import('@/pages/apps/hr/holidays'));
const PayrollEmplyoeeSalary = lazy(() => import('@/pages/apps/hr/payroll-employee-salary'));
const PayRollSlip = lazy(() => import('@/pages/apps/hr/payroll-payslip'));
const SalesEstimate = lazy(() => import('@/pages/apps/hr/sales-estimates'));
const SalesExpense = lazy(() => import('@/pages/apps/hr/sales-expenses'));
const SalePayment = lazy(() => import('@/pages/apps/hr/sales-payments'));

// admin invoice
const InvoiceAddNew = lazy(() => import('@/pages/apps/invoice/add-new'));
const InvoiceList = lazy(() => import('@/pages/apps/invoice/list'));
const InvoiceOverview = lazy(() => import('@/pages/apps/invoice/overview'));

// Users
const UserGrid = lazy(() => import('@/pages/apps/users/users-grid'));
const UserList = lazy(() => import('@/pages/apps/users/users-list'));

const Calender = lazy(() => import('@/pages/apps/calendar'));
const Chat = lazy(() => import('@/pages/apps/chat'));
const MailBox = lazy(() => import('@/pages/apps/mailbox'));
const Notes = lazy(() => import('@/pages/apps/notes'));
const AllStudents = lazy(() => import('@/pages/apps/students/all-students'));
const StudentDetails = lazy(() => import('@/pages/apps/students/student-details'));
const StudentAttendance = lazy(() => import('@/pages/apps/students/attendance'));
const StudentExams = lazy(() => import('@/pages/apps/students/exams'));
const StudentExamCreate = lazy(() => import('@/pages/apps/students/exam-create'));
const StudentExamSchedule = lazy(() => import('@/pages/apps/students/exam-schedule'));
const StudentExamResults = lazy(() => import('@/pages/apps/students/exam-results'));
const StudentExamAttendance = lazy(() => import('@/pages/apps/students/exam-attendance'));
const ExamSubjectActions = lazy(() => import('@/pages/apps/students/exam-subject-actions'));
const StudentExamResultVerification = lazy(
  () => import('@/pages/apps/students/exam-result-verification')
);
const StudentExamResultPublication = lazy(
  () => import('@/pages/apps/students/exam-result-publication')
);
const StudentExamResultPublish = lazy(
  () => import('@/pages/apps/students/exam-result-publish')
);
const StudentExamReport = lazy(() => import('@/pages/apps/students/exam-student-report'));
const StudentExamPerformanceAnalysis = lazy(
  () => import('@/pages/apps/students/exam-student-performance-analysis')
);
const SubjectWisePerformanceReports = lazy(
  () => import('@/pages/apps/students/subject-wise-performance-reports')
);
const BranchWiseExamReports = lazy(
  () => import('@/pages/apps/students/branch-wise-exam-reports')
);
const ResultProcessingPublication = lazy(
  () => import('@/pages/apps/students/result-processing-publication')
);
const ResultProcessingDetail = lazy(
  () => import('@/pages/apps/students/result-processing-detail')
);
const StudentExamEnrollment = lazy(() => import('@/pages/apps/students/exam-enrollment'));
const StudentExamCardScan = lazy(() => import('@/pages/apps/students/exam-card-scan'));
const StudentExamAdmitCardAllocation = lazy(
  () => import('@/pages/apps/students/exam-admit-card-allocation')
);
const ExamAdmitCardConfiguration = lazy(
  () => import('@/pages/apps/students/exam-admit-card-configuration')
);
const AdmitCardConfiguration = lazy(
  () => import('@/pages/apps/academics/admit-card-configuration')
);
const AdmitCardTemplates = lazy(() => import('@/pages/apps/academics/admit-card-templates'));
const ResultReportTemplates = lazy(() => import('@/pages/apps/academics/result-report-templates'));
const ResultReportTemplateEditor = lazy(
  () => import('@/pages/apps/academics/result-report-template-editor')
);
const ExamResultReportTemplateAllocation = lazy(
  () => import('@/pages/apps/students/exam-result-report-template-allocation')
);
const ExamConfiguration = lazy(() => import('@/pages/apps/academics/exam-configuration'));
const ExamTypes = lazy(() => import('@/pages/apps/academics/exam-types'));
const ExamTypeCreate = lazy(() => import('@/pages/apps/academics/exam-types/create'));
const ExamFormats = lazy(() => import('@/pages/apps/academics/exam-formats'));
const GradeConfiguration = lazy(() => import('@/pages/apps/academics/grade-configuration'));
const StudentRankingSystems = lazy(() => import('@/pages/apps/academics/student-ranking'));
const StudentRankingSystemCreate = lazy(
  () => import('@/pages/apps/academics/student-ranking/create')
);
const InstituteAnnouncements = lazy(() => import('@/pages/apps/students/announcements'));
const InstituteAnnouncementCreate = lazy(
  () => import('@/pages/apps/students/announcements-create')
);
const Enquiry = lazy(() => import('@/pages/apps/students/enquiry'));
const EnquiryCreate = lazy(() => import('@/pages/apps/students/enquiry-create'));
const EnquiryDetails = lazy(() => import('@/pages/apps/students/enquiry-details'));
const EnquiryReports = lazy(() => import('@/pages/apps/students/enquiry-reports'));
const Admission = lazy(() => import('@/pages/apps/students/admission'));
const AdmissionCreate = lazy(() => import('@/pages/apps/students/admission/create'));
const AdmissionApplicant = lazy(() => import('@/pages/apps/students/admission/details'));
const CourseManagement = lazy(() => import('@/pages/apps/academics/courses'));
const CourseCreate = lazy(() => import('@/pages/apps/academics/courses/create'));
const CourseView = lazy(() => import('@/pages/apps/academics/courses/view'));
const CourseCategoryCreate = lazy(() => import('@/pages/apps/academics/courses/categories/create'));
const SubjectManagement = lazy(() => import('@/pages/apps/academics/subjects'));
const SubjectCreate = lazy(() => import('@/pages/apps/academics/subjects/create'));
const BatchManagement = lazy(() => import('@/pages/apps/academics/batches'));
const BatchCreate = lazy(() => import('@/pages/apps/academics/batches/create'));
const BatchView = lazy(() => import('@/pages/apps/academics/batches/view'));
const TimetableManagement = lazy(() => import('@/pages/apps/academics/timetable'));
const ClassroomManagement = lazy(() => import('@/pages/apps/academics/classrooms'));
const ClassroomForm = lazy(() => import('@/pages/apps/academics/classrooms/form'));
const AssignmentManagement = lazy(() => import('@/pages/apps/academics/assignments'));
const AssignmentSubmissionList = lazy(() => import('@/pages/apps/academics/assignments/submissions'));
const FeesAndPayments = lazy(() => import('@/pages/apps/fees'));
const FeeDuesAndReminders = lazy(() => import('@/pages/apps/fees/dues'));
const FeeReports = lazy(() => import('@/pages/apps/fees/reports'));
const AssignmentSubmissionReview = lazy(() => import('@/pages/apps/academics/assignments/submissions/detail'));
const BranchManagement = lazy(() => import('@/pages/apps/administration/branches'));
const BranchCreate = lazy(() => import('@/pages/apps/administration/branches/create'));
const BranchTransferPage = lazy(() => import('@/pages/apps/administration/branches/transfer'));
const BranchFinancePage = lazy(() => import('@/pages/apps/administration/branches/finance'));
const UserRoleManagement = lazy(() => import('@/pages/apps/administration/users-roles'));
const UserCreatePage = lazy(() => import('@/pages/apps/administration/users-roles/create-user'));
const UserRoleViewPage = lazy(() => import('@/pages/apps/administration/users-roles/view-user'));
const RoleCreatePage = lazy(() => import('@/pages/apps/administration/users-roles/create-role'));
const DepartmentCreatePage = lazy(() => import('@/pages/apps/administration/users-roles/create-department'));
const StaffManagement = lazy(() => import('@/pages/apps/administration/staff'));
const StaffDetailsPage = lazy(() => import('@/pages/apps/administration/staff/details'));
const StaffAssignmentsHistoryPage = lazy(() => import('@/pages/apps/administration/staff/assignments'));
const TeacherWorkloadPage = lazy(() => import('@/pages/apps/administration/staff/workload'));
const ReportsAnalyticsPage = lazy(() => import('@/pages/apps/reports'));
const HistoryPage = lazy(() => import('@/pages/apps/history'));
const TeacherDashboardPage = lazy(() => import('@/pages/apps/teacher/dashboard'));
const TeacherCoursesBatchesPage = lazy(() => import('@/pages/apps/teacher/courses-batches'));
const TeacherTimetablePage = lazy(() => import('@/pages/apps/teacher/timetable'));
const TeacherStudentsPage = lazy(() => import('@/pages/apps/teacher/students'));
const TeacherStudyMaterialsPage = lazy(() => import('@/pages/apps/teacher/study-materials'));
const TeacherPerformancePage = lazy(() => import('@/pages/apps/teacher/performance'));
const SMTPSettings = lazy(() => import('@/pages/apps/settings/smtp'));
const EmailTemplates = lazy(() => import('@/pages/apps/settings/email-templates'));
const PaymentGatewaySettings = lazy(() => import('@/pages/apps/settings/payment-gateway'));
const SettingsProfile = lazy(() => import('@/pages/apps/settings/profile'));
const SystemSettings = lazy(() => import('@/pages/apps/settings/system-settings'));

// dashboard
const Analytics = lazy(() => import('@/pages/dashboard/analytics'));
const Email = lazy(() => import('@/pages/dashboard/email'));
const Hr = lazy(() => import('@/pages/dashboard/hr'));
const Ecommerce = lazy(() => import('@/pages/dashboard/index'));

// layouts
const DarkMode = lazy(() => import('@/pages/extra/layouts/dark-mode'));
const RTL = lazy(() => import('@/pages/extra/layouts/rtl-mode'));
const SideNavCompact = lazy(() => import('@/pages/extra/layouts/sidenav-compact'));
const SideNavDark = lazy(() => import('@/pages/extra/layouts/sidenav-dark'));
const SideNavHidden = lazy(() => import('@/pages/extra/layouts/sidenav-hidden'));
const SideNavHover = lazy(() => import('@/pages/extra/layouts/sidenav-hover'));
const SideNavHoverActive = lazy(() => import('@/pages/extra/layouts/sidenav-hover-active'));
const SideOffcanvas = lazy(() => import('@/pages/extra/layouts/sidenav-offcanvas'));
const SideNavSmall = lazy(() => import('@/pages/extra/layouts/sidenav-small'));

// Pages
const Faq = lazy(() => import('@/pages/extra/faqs'));
const Pricing = lazy(() => import('@/pages/extra/pricing'));
const Starter = lazy(() => import('@/pages/extra/starter'));
const Timeline = lazy(() => import('@/pages/extra/timeline'));

// auth
const BasicCreatePassword = lazy(() => import('@/pages/auth/basic-create-password'));
const SuperAdminLogin = lazy(() => import('@/pages/auth/super-admin-login'));
const TenantLogin = lazy(() => import('@/pages/auth/tenant-login'));
const TeacherLogin = lazy(() => import('@/pages/auth/teacher-login'));
const StudentLogin = lazy(() => import('@/pages/auth/student-login'));
const StudentDashboard = lazy(() => import('@/pages/auth/student-dashboard'));
const StudentPortalAttendance = lazy(() => import('@/pages/auth/student-attendance'));
const StudentTimetable = lazy(() => import('@/pages/auth/student-timetable'));
const StudentLeaveHolidayCalendar = lazy(() => import('@/pages/auth/student-calendar'));
const StudentProfile = lazy(() => import('@/pages/auth/student-profile'));
const StudentEnrolledCourses = lazy(() => import('@/pages/auth/student-enrolled-courses'));
const StudentStudyMaterials = lazy(() => import('@/pages/auth/student-study-materials'));
const StudentAssignments = lazy(() => import('@/pages/auth/student-assignments'));
const StudentExaminationSchedules = lazy(() => import('@/pages/auth/student-examination-schedules'));
const StudentAdmitCards = lazy(() => import('@/pages/auth/student-admit-cards'));
const StudentMarksResults = lazy(() => import('@/pages/auth/student-marks-results'));
const StudentMarksResultDetail = lazy(
  () => import('@/pages/auth/student-marks-results/detail')
);
const StudentAnnouncements = lazy(() => import('@/pages/auth/student-announcements'));
const StudentExamAdmitCard = lazy(() => import('@/pages/public/student-exam-admit-card'));
const BasicRegister = lazy(() => import('@/pages/auth/basic-register'));
const BasicResetPassword = lazy(() => import('@/pages/auth/basic-reset-password'));
const BasicVerifyEmail = lazy(() => import('@/pages/auth/basic-verify-email'));
const BasicLogout = lazy(() => import('@/pages/auth/basic-logout'));
const BasicTwoStep = lazy(() => import('@/pages/auth/basic-two-steps'));

const BoxedCreatePassword = lazy(() => import('@/pages/auth/boxed-create-password'));
const BoxedLogin = lazy(() => import('@/pages/auth/boxed-login'));
const BoxedRegister = lazy(() => import('@/pages/auth/boxed-register'));
const BoxedResetPassword = lazy(() => import('@/pages/auth/boxed-reset-password'));
const BoxedLogout = lazy(() => import('@/pages/auth/boxed-logout'));
const BoxedTwoStep = lazy(() => import('@/pages/auth/boxed-two-steps'));

const CoverCreatePassword = lazy(() => import('@/pages/auth/cover-create-password'));
const CoverLogin = lazy(() => import('@/pages/auth/cover-login'));
const CoverRegister = lazy(() => import('@/pages/auth/cover-register'));
const CoverResetPassword = lazy(() => import('@/pages/auth/cover-reset-password'));
const CoverLogout = lazy(() => import('@/pages/auth/cover-logout'));
const CoverTwoStep = lazy(() => import('@/pages/auth/cover-two-steps'));
const CoverVerifyEmail = lazy(() => import('@/pages/auth/cover-verify-email'));

const ModernCreatePassword = lazy(() => import('@/pages/auth/modern-create-password'));
const ModernLogin = lazy(() => import('@/pages/auth/modern-login'));
const ModernRegister = lazy(() => import('@/pages/auth/modern-register'));
const ModernResetPassword = lazy(() => import('@/pages/auth/modern-reset-password'));
const ModernLogout = lazy(() => import('@/pages/auth/modern-logout'));
const ModernTwoStep = lazy(() => import('@/pages/auth/modern-two-steps'));
const ModernVerifyEmail = lazy(() => import('@/pages/auth/modern-verify-email'));

// Landing
const OnePageLanding = lazy(() => import('@/pages/landing/onepage-landing'));
const ProductLanding = lazy(() => import('@/pages/landing/product-landing'));

// Other
const Error404 = lazy(() => import('@/pages/error/404'));
const CommingSoon = lazy(() => import('@/pages/error/coming-soon'));
const Maintenance = lazy(() => import('@/pages/error/maintenance'));
const Offline = lazy(() => import('@/pages/error/offline'));

export const layoutsRoutes = [
  { path: '/', name: 'Ecommerce', element: <Ecommerce /> },
  { path: '/index', name: 'Ecommerce', element: <Ecommerce /> },
  { path: '/cart', name: 'Cart', element: <Cart /> },
  { path: '/checkout', name: 'Checkout', element: <Checkout /> },
  { path: '/order-overview', name: 'OrderOverview', element: <OrderOverview /> },
  { path: '/orders', name: 'Orders', element: <Orders /> },
  { path: '/product-create', name: 'ProductCreate', element: <ProductCreate /> },
  { path: '/product-grid', name: 'ProductGrid', element: <ProductGrid /> },
  { path: '/product-list', name: 'ProductList', element: <ProductList /> },
  { path: '/product-overview', name: 'ProductOverview', element: <ProductOverview /> },
  { path: '/sellers', name: 'Sellers', element: <Sellers /> },

  { path: '/attendance', name: 'Attendances', element: <Attendances /> },
  { path: '/attendance/me', name: 'MyAttendance', element: <MyAttendance /> },
  { path: '/attendance/calendar', name: 'MyLeaveHolidayCalendar', element: <Navigate to="/attendance/leaves" replace /> },
  { path: '/attendance-main', name: 'AttemdanceMain', element: <AttemdanceMain /> },
  { path: '/attendance/leaves', name: 'AttendanceLeave', element: <AttendanceLeave /> },
  { path: '/attendance/reports', name: 'AttendanceReports', element: <AttendanceReports /> },
  { path: '/create-leave', name: 'CreateLeave', element: <CreateLeave /> },
  { path: '/create-leave-employee', name: 'CreateLeaveEmployee', element: <Navigate to="/attendance/leaves?applicant=staff" replace /> },
  { path: '/create-payslip', name: 'CreatePayslip', element: <CreatePayslip /> },
  { path: '/department', name: 'Department', element: <Department /> },
  { path: '/employee', name: 'Employee', element: <Navigate to="/administration/staff" replace /> },
  { path: '/holidays', name: 'Holidays', element: <Holidays /> },
  { path: '/leave', name: 'Leave', element: <Navigate to="/attendance/leaves" replace /> },
  { path: '/leave-employee', name: 'LeaveEmployee', element: <Navigate to="/attendance/leaves?applicant=staff" replace /> },
  {
    path: '/payroll-employee-salary',
    name: 'PayrollEmplyoeeSalary',
    element: <PayrollEmplyoeeSalary />,
  },
  { path: '/payroll-payslip', name: 'PayRollSlip', element: <PayRollSlip /> },
  { path: '/sales-estimates', name: 'SalesEstimate', element: <SalesEstimate /> },
  { path: '/sales-expenses', name: 'SalesExpense', element: <SalesExpense /> },
  { path: '/sales-payments', name: 'SalePayment', element: <SalePayment /> },

  { path: '/add-new', name: 'InvoiceAddNew', element: <InvoiceAddNew /> },
  { path: '/list', name: 'InvoiceList', element: <InvoiceList /> },
  { path: '/overview', name: 'InvoiceOverview', element: <InvoiceOverview /> },

  { path: '/users-grid', name: 'UserGrid', element: <UserGrid /> },
  { path: '/users-list', name: 'UserList', element: <UserList /> },

  { path: '/calendar', name: 'Calender', element: <Calender /> },
  { path: '/chat', name: 'Chat', element: <Chat /> },
  { path: '/mailbox', name: 'MailBox', element: <MailBox /> },
  { path: '/notes', name: 'Notes', element: <Notes /> },
  { path: '/settings/smtp', name: 'SMTPSettings', element: guard('settings', <SMTPSettings />) },
  { path: '/settings/email-templates', name: 'EmailTemplates', element: guard('settings', <EmailTemplates />) },
  { path: '/settings/payment-gateway', name: 'PaymentGatewaySettings', element: guard('settings', <PaymentGatewaySettings />) },
  { path: '/settings/profile', name: 'SettingsProfile', element: <SettingsProfile /> },
  { path: '/settings/system', name: 'SystemSettings', element: guard('settings', <SystemSettings />) },
  { path: '/settings/razorpay', name: 'RazorpaySettings', element: guard('settings', <PaymentGatewaySettings />) },
  { path: '/students/all', name: 'AllStudents', element: guard('students', <AllStudents />) },
   { path: '/students/announcements', name: 'InstituteAnnouncements', element: <InstituteAnnouncements /> },
  { path: '/students/attendance', name: 'StudentAttendance', element: <StudentAttendance /> },
  { path: '/students/announcements/create', name: 'InstituteAnnouncementCreate', element: <InstituteAnnouncementCreate /> },
  { path: '/students/announcements/edit/:announcementId', name: 'InstituteAnnouncementEdit', element: <InstituteAnnouncementCreate /> },
  {
    path: '/students/exams/:examId/attendance',
    name: 'StudentExamAttendance',
    element: <StudentExamAttendance />,
  },
  {
    path: '/students/exams/:examId/subject-actions',
    name: 'ExamSubjectActions',
    element: <ExamSubjectActions />,
  },
  {
    path: '/students/exams/scan-card',
    name: 'StudentExamCardScan',
    element: <StudentExamCardScan />,
  },
  {
    path: '/students/exams/:examId/enrollments',
    name: 'StudentExamEnrollment',
    element: <StudentExamEnrollment />,
  },
  {
    path: '/students/exams/:examId/enrollments/:studentId',
    name: 'StudentExamEnrollmentDetails',
    element: <StudentExamEnrollment />,
  },
  {
    path: '/students/exams/:examId/marks',
    name: 'StudentExamResults',
    element: <StudentExamResults />,
  },
  {
    path: '/students/exams/:examId/verify-results',
    name: 'StudentExamResultVerification',
    element: <StudentExamResultVerification />,
  },
  {
    path: '/students/exams/:examId/results-publish',
    name: 'StudentExamRankingGeneration',
    element: <StudentExamResultPublication />,
  },
  {
    path: '/students/exams/:examId/publish-results',
    name: 'StudentExamResultPublish',
    element: <StudentExamResultPublish />,
  },
  {
    path: '/students/exams/:examId/students/:studentId/report',
    name: 'StudentExamReport',
    element: <StudentExamReport />,
  },
  {
    path: '/students/exams/:examId/students/:studentId/performance',
    name: 'StudentExamPerformanceAnalysis',
    element: <StudentExamPerformanceAnalysis />,
  },
  {
    path: '/students/exams/subject-wise-performance',
    name: 'SubjectWisePerformanceReports',
    element: <SubjectWisePerformanceReports />,
  },
  {
    path: '/students/exams/branch-wise-reports',
    name: 'BranchWiseExamReports',
    element: <BranchWiseExamReports />,
  },
  {
    path: '/students/exams/result-processing',
    name: 'PublishResultStatus',
    element: <ResultProcessingPublication />,
  },
  {
    path: '/students/exams/result-processing/:examId',
    name: 'ExamResultDetails',
    element: <ResultProcessingDetail />,
  },
  {
    path: '/students/exams/:examId/admit-card-allocation',
    name: 'StudentExamAdmitCardAllocation',
    element: <StudentExamAdmitCardAllocation />,
  },
  {
    path: '/students/exams/:examId/admit-card-configuration',
    name: 'ExamAdmitCardConfiguration',
    element: <ExamAdmitCardConfiguration />,
  },
  {
    path: '/students/exams/:examId/result-report-template',
    name: 'ExamResultReportTemplateAllocation',
    element: <ExamResultReportTemplateAllocation />,
  },
  {
    path: '/academics/admit-card-configuration',
    name: 'AdmitCardTemplates',
    element: <AdmitCardTemplates />,
  },
  {
    path: '/academics/result-report-templates',
    name: 'ResultReportTemplates',
    element: <ResultReportTemplates />,
  },
  {
    path: '/academics/result-report-templates/create',
    name: 'ResultReportTemplateCreate',
    element: <ResultReportTemplateEditor />,
  },
  {
    path: '/academics/result-report-templates/:templateId/edit',
    name: 'ResultReportTemplateEdit',
    element: <ResultReportTemplateEditor />,
  },
  {
    path: '/academics/admit-card-configuration/create',
    name: 'AdmitCardConfigurationCreate',
    element: <AdmitCardConfiguration />,
  },
  {
    path: '/academics/admit-card-configuration/:templateId/edit',
    name: 'AdmitCardConfigurationEdit',
    element: <AdmitCardConfiguration />,
  },
  {
    path: '/students/exams/drafts/:draftId/edit',
    name: 'StudentExamDraftEdit',
    element: <StudentExamCreate />,
  },
  {
    path: '/students/exams/:examId/edit',
    name: 'StudentExamEdit',
    element: <StudentExamCreate />,
  },
  {
    path: '/students/exams/schedule',
    name: 'StudentExamScheduleCreate',
    element: <StudentExamSchedule />,
  },
  { path: '/students/exams/create', name: 'StudentExamCreate', element: <StudentExamCreate /> },
  { path: '/students/exams', name: 'StudentExams', element: <StudentExams /> },
  {
    path: '/academics/exam-configuration',
    name: 'ExamConfiguration',
    element: <ExamConfiguration />,
  },
  { path: '/academics/exam-types', name: 'ExamTypes', element: <ExamTypes /> },
  { path: '/academics/exam-formats', name: 'ExamFormats', element: <ExamFormats /> },
  {
    path: '/academics/grade-configuration',
    name: 'GradeConfiguration',
    element: <GradeConfiguration />,
  },
  {
    path: '/academics/student-ranking',
    name: 'StudentRankingSystems',
    element: <StudentRankingSystems />,
  },
  {
    path: '/academics/student-ranking/create',
    name: 'StudentRankingSystemCreate',
    element: <StudentRankingSystemCreate />,
  },
  {
    path: '/academics/student-ranking/:rankingSystemId/edit',
    name: 'StudentRankingSystemEdit',
    element: <StudentRankingSystemCreate />,
  },
  {
    path: '/academics/exam-types/:examCategoryId/edit',
    name: 'ExamCategoryEdit',
    element: <ExamTypeCreate />,
  },
  { path: '/academics/exam-types/create', name: 'ExamTypeCreate', element: <ExamTypeCreate /> },
  {
    path: '/students/announcements',
    name: 'InstituteAnnouncements',
    element: <InstituteAnnouncements />,
  },
  {
    path: '/students/announcements/create',
    name: 'InstituteAnnouncementCreate',
    element: <InstituteAnnouncementCreate />,
  },
  {
    path: '/students/announcements/edit/:announcementId',
    name: 'InstituteAnnouncementEdit',
    element: <InstituteAnnouncementCreate />,
  },
  { path: '/students/enquiry', name: 'Enquiry', element: guard('admissions', <Enquiry />) },
  { path: '/students/enquiry/reports', name: 'EnquiryReports', element: guard(['admissions', 'reports'], <EnquiryReports />) },
  { path: '/students/enquiry/create', name: 'EnquiryCreate', element: guard('admissions', <EnquiryCreate />, 'can_add') },
  { path: '/students/enquiry/:enquiryId/edit', name: 'EnquiryEdit', element: guard('admissions', <EnquiryCreate />, 'can_edit') },
  { path: '/students/enquiry/:enquiryId', name: 'EnquiryDetails', element: guard('admissions', <EnquiryDetails />) },
  { path: '/students/admission', name: 'Admission', element: guard('admissions', <Admission />) },
  { path: '/students/admission/create', name: 'AdmissionCreate', element: guard('admissions', <AdmissionCreate />, 'can_add') },
  { path: '/students/admission/:applicationId/edit', name: 'AdmissionEdit', element: guard('admissions', <AdmissionCreate />, 'can_edit') },
  {
    path: '/students/admission/:applicationId/edit',
    name: 'AdmissionEdit',
    element: <AdmissionCreate />,
  },
  {
    path: '/students/admission/:applicationId',
    name: 'AdmissionApplicant',
    element: guard('admissions', <AdmissionApplicant />),
  },
  { path: '/students/:studentId', name: 'StudentDetails', element: guard(['students', 'fees'], <StudentDetails />) },
  { path: '/fees', name: 'FeesAndPayments', element: guard('fees', <FeesAndPayments />) },
  { path: '/fees/dues', name: 'FeeDuesAndReminders', element: guard('fees', <FeeDuesAndReminders />) },
  { path: '/fees/reports', name: 'FeeReports', element: guard(['fees', 'reports'], <FeeReports />) },
  { path: '/academics/courses', name: 'CourseManagement', element: guard('courses', <CourseManagement initialTab="courses" />) },
  { path: '/academics/courses/categories', name: 'CourseCategories', element: guard('courses', <CourseManagement initialTab="categories" />) },
  { path: '/academics/courses/levels', name: 'CourseLevels', element: guard('courses', <CourseManagement initialTab="levels" />) },
  { path: '/academics/courses/fee-types', name: 'CourseFeeTypes', element: guard('courses', <CourseManagement initialTab="fee_types" />) },
  { path: '/academics/courses/reports', name: 'CourseReports', element: guard('courses', <CourseManagement initialTab="reports" />) },
  { path: '/academics/courses/view/:courseId', name: 'CourseView', element: guard('courses', <CourseView />) },
  { path: '/academics/courses/create', name: 'CourseCreate', element: guard('courses', <CourseCreate />, 'can_add') },
  { path: '/academics/courses/edit/:courseId', name: 'CourseEdit', element: guard('courses', <CourseCreate />, 'can_edit') },
  { path: '/academics/courses/categories/create', name: 'CourseCategoryCreate', element: guard('courses', <CourseCategoryCreate />, 'can_add') },
  { path: '/academics/courses/categories/edit/:id', name: 'CourseCategoryEdit', element: guard('courses', <CourseCategoryCreate />, 'can_edit') },
  { path: '/academics/subjects', name: 'SubjectManagement', element: guard('courses', <SubjectManagement />) },
  { path: '/academics/subjects/create', name: 'SubjectCreate', element: guard('courses', <SubjectCreate />, 'can_add') },
  { path: '/academics/subjects/edit/:id', name: 'SubjectEdit', element: guard('courses', <SubjectCreate />, 'can_edit') },
  { path: '/academics/batches', name: 'BatchManagement', element: guard('batches', <BatchManagement />) },
  { path: '/academics/batches/view/:batchId', name: 'BatchView', element: guard('batches', <BatchView />) },
  { path: '/academics/batches/create', name: 'BatchCreate', element: guard('batches', <BatchCreate />, 'can_add') },
  { path: '/academics/batches/edit/:batchId', name: 'BatchEdit', element: guard('batches', <BatchCreate />, 'can_edit') },
  { path: '/academics/timetable', name: 'TimetableManagement', element: guard(['timetable', 'menu.timetable_management', 'users_roles', 'batches', 'courses'], <TimetableManagement />) },
  { path: '/academics/assignments', name: 'AssignmentManagement', element: guard('learning', <AssignmentManagement />) },
  { path: '/academics/assignments/create', name: 'AssignmentCreate', element: guard('learning', <AssignmentManagement />, 'can_add') },
  { path: '/academics/assignments/edit/:id', name: 'AssignmentEdit', element: guard('learning', <AssignmentManagement />, 'can_edit') },
  { path: '/academics/assignments/:assignmentId/submissions', name: 'AssignmentSubmissionList', element: guard('learning', <AssignmentSubmissionList />) },
  { path: '/academics/assignments/:assignmentId/submissions/:submissionId', name: 'AssignmentSubmissionReview', element: guard('learning', <AssignmentSubmissionReview />) },
  { path: '/administration/branches', name: 'BranchManagement', element: guard('branches', <BranchManagement />) },
  { path: '/administration/branches/create', name: 'BranchCreate', element: guard('branches', <BranchCreate />, 'can_add') },
  { path: '/administration/branches/edit/:branchId', name: 'BranchEdit', element: guard('branches', <BranchCreate />, 'can_edit') },
  { path: '/administration/branches/transfer', name: 'BranchTransfer', element: guard(['branches', 'students'], <BranchTransferPage />) },
  { path: '/administration/branches/finance', name: 'BranchFinance', element: guard(['finance', 'fees', 'branches'], <BranchFinancePage />) },
  { path: '/administration/users', name: 'UserManagement', element: guard(['administration.users', 'users_roles'], <UserRoleManagement moduleTab="users" />) },
  { path: '/administration/roles', name: 'RoleManagement', element: guard(['administration.roles', 'users_roles'], <UserRoleManagement moduleTab="roles" />) },
  { path: '/administration/permissions', name: 'PermissionsManagement', element: guard(['administration.permissions', 'users_roles'], <RoleCreatePage permissionsOnly />) },
  { path: '/administration/users-roles', name: 'UserRoleManagement', element: guard('users_roles', <UserRoleManagement />) },
  { path: '/administration/users-roles/roles', name: 'UserRoleRoles', element: guard('users_roles', <UserRoleManagement moduleTab="roles" />) },
  { path: '/administration/users-roles/permissions', name: 'UserRolePermissions', element: guard('users_roles', <UserRoleManagement moduleTab="permissions" />) },
  { path: '/administration/users-roles/audit', name: 'UserRoleAudit', element: guard('users_roles', <UserRoleManagement moduleTab="audit" />) },
  { path: '/administration/users-roles/departments', name: 'UserRoleDepartments', element: guard('users_roles', <UserRoleManagement moduleTab="departments" />) },
  { path: '/administration/users-roles/login-history', name: 'UserRoleLoginHistory', element: guard('users_roles', <UserRoleManagement moduleTab="login_history" />) },
  { path: '/administration/users/create', name: 'UserCreate', element: guard('users_roles', <UserCreatePage />, 'can_add') },
  { path: '/administration/users/edit/:userId', name: 'UserEdit', element: guard('users_roles', <UserCreatePage />, 'can_edit') },
  { path: '/administration/users/view/:userId', name: 'UserView', element: guard('users_roles', <UserRoleViewPage />) },
  { path: '/administration/roles/create', name: 'RoleCreate', element: guard('users_roles', <RoleCreatePage />, 'can_add') },
  { path: '/administration/roles/edit/:roleId', name: 'RoleEdit', element: guard('users_roles', <RoleCreatePage />, 'can_edit') },
  { path: '/administration/departments/create', name: 'DepartmentCreate', element: guard('users_roles', <DepartmentCreatePage />, 'can_add') },
  { path: '/administration/departments/edit/:deptId', name: 'DepartmentEdit', element: guard('users_roles', <DepartmentCreatePage />, 'can_edit') },
  { path: '/administration/staff', name: 'StaffManagement', element: guard(['users_roles', 'batches', 'courses'], <StaffManagement />) },
  { path: '/administration/staff/assignments', name: 'StaffAssignmentsHistory', element: guard(['users_roles', 'batches', 'courses'], <StaffAssignmentsHistoryPage />) },
  { path: '/administration/staff/workload', name: 'TeacherWorkload', element: guard(['users_roles', 'batches', 'courses'], <TeacherWorkloadPage />) },
  { path: '/reports', name: 'ReportsAnalytics', element: guard('reports', <ReportsAnalyticsPage />) },
  { path: '/reports/:category', name: 'ReportsByCategory', element: guard('reports', <ReportsAnalyticsPage />) },
  { path: '/reports/:category/:reportType', name: 'ReportsByType', element: guard('reports', <ReportsAnalyticsPage />) },
  { path: '/history', name: 'History', element: guard('history', <HistoryPage />) },
  { path: '/administration/staff/:staffId', name: 'StaffDetails', element: guard(['users_roles', 'batches'], <StaffDetailsPage />) },
  { path: '/students/:studentId', name: 'StudentDetails', element: <StudentDetails /> },
  { path: '/academics/courses', name: 'CourseManagement', element: <CourseManagement initialTab="courses" /> },
  { path: '/academics/courses/categories', name: 'CourseCategories', element: <CourseManagement initialTab="categories" /> },
  { path: '/academics/courses/levels', name: 'CourseLevels', element: <CourseManagement initialTab="levels" /> },
  { path: '/academics/courses/fee-types', name: 'CourseFeeTypes', element: <CourseManagement initialTab="fee_types" /> },
  { path: '/academics/courses/reports', name: 'CourseReports', element: <CourseManagement initialTab="reports" /> },
  { path: '/academics/courses/view/:courseId', name: 'CourseView', element: <CourseView /> },
  { path: '/academics/courses/create', name: 'CourseCreate', element: <CourseCreate /> },
  { path: '/academics/courses/edit/:courseId', name: 'CourseEdit', element: <CourseCreate /> },
  {
    path: '/academics/courses/categories/create',
    name: 'CourseCategoryCreate',
    element: <CourseCategoryCreate />,
  },
  {
    path: '/academics/courses/categories/edit/:id',
    name: 'CourseCategoryEdit',
    element: <CourseCategoryCreate />,
  },
  { path: '/academics/subjects', name: 'SubjectManagement', element: <SubjectManagement /> },
  { path: '/academics/subjects/create', name: 'SubjectCreate', element: <SubjectCreate /> },
  { path: '/academics/subjects/edit/:id', name: 'SubjectEdit', element: <SubjectCreate /> },
  { path: '/academics/batches', name: 'BatchManagement', element: <BatchManagement /> },
  { path: '/academics/batches/view/:batchId', name: 'BatchView', element: <BatchView /> },
  { path: '/academics/batches/create', name: 'BatchCreate', element: <BatchCreate /> },
  { path: '/academics/batches/edit/:batchId', name: 'BatchEdit', element: <BatchCreate /> },
  { path: '/academics/classrooms', name: 'ClassroomManagement', element: <ClassroomManagement /> },
  { path: '/academics/classrooms/create', name: 'ClassroomCreate', element: <ClassroomForm /> },
  {
    path: '/academics/classrooms/edit/:classroomId',
    name: 'ClassroomEdit',
    element: <ClassroomForm />,
  },
  {
    path: '/academics/assignments',
    name: 'AssignmentManagement',
    element: <AssignmentManagement />,
  },
  {
    path: '/academics/assignments/create',
    name: 'AssignmentCreate',
    element: <AssignmentManagement />,
  },
  {
    path: '/academics/assignments/edit/:id',
    name: 'AssignmentEdit',
    element: <AssignmentManagement />,
  },
  {
    path: '/academics/assignments/:assignmentId/submissions',
    name: 'AssignmentSubmissionList',
    element: <AssignmentSubmissionList />,
  },
  {
    path: '/academics/assignments/:assignmentId/submissions/:submissionId',
    name: 'AssignmentSubmissionReview',
    element: <AssignmentSubmissionReview />,
  },
  { path: '/administration/branches', name: 'BranchManagement', element: <BranchManagement /> },
  { path: '/administration/branches/create', name: 'BranchCreate', element: <BranchCreate /> },
  {
    path: '/administration/branches/edit/:branchId',
    name: 'BranchEdit',
    element: <BranchCreate />,
  },
  {
    path: '/administration/branches/transfer',
    name: 'BranchTransfer',
    element: <BranchTransferPage />,
  },
  {
    path: '/administration/users',
    name: 'UserManagement',
    element: guard(['administration.users', 'users_roles'], <UserRoleManagement moduleTab="users" />),
  },
  {
    path: '/administration/roles',
    name: 'RoleManagement',
    element: guard(['administration.roles', 'users_roles'], <UserRoleManagement moduleTab="roles" />),
  },
  {
    path: '/administration/permissions',
    name: 'PermissionsManagement',
    element: guard(['administration.permissions', 'users_roles'], <RoleCreatePage permissionsOnly />),
  },
  {
    path: '/administration/users-roles',
    name: 'UserRoleManagement',
    element: <UserRoleManagement />,
  },
  {
    path: '/administration/users-roles/roles',
    name: 'UserRoleRoles',
    element: <UserRoleManagement moduleTab="roles" />,
  },
  {
    path: '/administration/users-roles/permissions',
    name: 'UserRolePermissions',
    element: <UserRoleManagement moduleTab="permissions" />,
  },
  {
    path: '/administration/users-roles/audit',
    name: 'UserRoleAudit',
    element: <UserRoleManagement moduleTab="audit" />,
  },
  {
    path: '/administration/users-roles/departments',
    name: 'UserRoleDepartments',
    element: <UserRoleManagement moduleTab="departments" />,
  },
  {
    path: '/administration/users-roles/login-history',
    name: 'UserRoleLoginHistory',
    element: <UserRoleManagement moduleTab="login_history" />,
  },
  { path: '/administration/users/create', name: 'UserCreate', element: <UserCreatePage /> },
  { path: '/administration/users/edit/:userId', name: 'UserEdit', element: <UserCreatePage /> },
  { path: '/administration/users/view/:userId', name: 'UserView', element: <UserRoleViewPage /> },
  { path: '/administration/roles/create', name: 'RoleCreate', element: <RoleCreatePage /> },
  { path: '/administration/roles/edit/:roleId', name: 'RoleEdit', element: <RoleCreatePage /> },

  { path: '/teacher/dashboard', name: 'TeacherDashboard', element: guard('teacher_portal', <TeacherDashboardPage />) },
  { path: '/teacher/courses', name: 'TeacherCourses', element: guard(['courses', 'teacher_portal'], <TeacherCoursesBatchesPage view="courses" />) },
  { path: '/teacher/batches', name: 'TeacherBatches', element: guard(['batches', 'teacher_portal'], <TeacherCoursesBatchesPage view="batches" />) },
  { path: '/teacher/courses-batches', name: 'TeacherCoursesBatches', element: guard(['courses', 'teacher_portal'], <Navigate to="/teacher/courses" replace />) },
  { path: '/teacher/timetable', name: 'TeacherTimetable', element: guard(['teacher_portal', 'timetable'], <TeacherTimetablePage />) },
  { path: '/teacher/students', name: 'TeacherStudents', element: guard('teacher_portal', guard('students', <TeacherStudentsPage />)) },
  { path: '/teacher/attendance', name: 'TeacherAttendance', element: guard('teacher_portal', guard('attendance', <StudentAttendance />)) },
  { path: '/teacher/exams', name: 'TeacherExams', element: guard('teacher_portal', guard('examinations', <StudentExams />)) },
  { path: '/teacher/assignments', name: 'TeacherAssignments', element: guard('teacher_portal', guard('learning', <AssignmentManagement />)) },
  { path: '/teacher/assignments/create', name: 'TeacherAssignmentCreate', element: guard('teacher_portal', guard('learning', <AssignmentManagement />, 'can_add')) },
  { path: '/teacher/assignments/edit/:id', name: 'TeacherAssignmentEdit', element: guard('teacher_portal', guard('learning', <AssignmentManagement />, 'can_edit')) },
  { path: '/teacher/assignments/:assignmentId/submissions', name: 'TeacherAssignmentSubmissions', element: guard('teacher_portal', guard('learning', <AssignmentSubmissionList />)) },
  { path: '/teacher/assignments/:assignmentId/submissions/:submissionId', name: 'TeacherAssignmentSubmissionReview', element: guard('teacher_portal', guard('learning', <AssignmentSubmissionReview />)) },
  { path: '/teacher/study-materials', name: 'TeacherStudyMaterials', element: guard('teacher_portal', <TeacherStudyMaterialsPage />) },
  { path: '/teacher/performance', name: 'TeacherPerformance', element: guard('teacher_portal', guard('examinations', <TeacherPerformancePage />)) },
  { path: '/teacher/announcements', name: 'TeacherAnnouncements', element: guard('teacher_portal', guard('communication', <InstituteAnnouncements />)) },
  { path: '/teacher/announcements/create', name: 'TeacherAnnouncementCreate', element: guard('teacher_portal', guard('communication', <InstituteAnnouncementCreate />, 'can_add')) },
  { path: '/teacher/announcements/edit/:announcementId', name: 'TeacherAnnouncementEdit', element: guard('teacher_portal', guard('communication', <InstituteAnnouncementCreate />, 'can_edit')) },

  { path: '/analytics', name: 'Analytics', element: <Analytics /> },
  { path: '/email', name: 'Email', element: <Email /> },
  { path: '/hr', name: 'Hr', element: <Hr /> },

  { path: '/dark-mode', name: 'DarkMode', element: <DarkMode /> },
  { path: '/rtl-mode', name: 'RtlMode', element: <RTL /> },
  { path: '/sidenav-compact', name: 'SideNavCompact', element: <SideNavCompact /> },
  { path: '/sidenav-dark', name: 'SideNavDark', element: <SideNavDark /> },
  { path: '/sidenav-hidden', name: 'SideNavHidden', element: <SideNavHidden /> },
  { path: '/sidenav-hover', name: 'SideNavHover', element: <SideNavHover /> },
  { path: '/sidenav-offcanvas', name: 'SideOffcanvas', element: <SideOffcanvas /> },
  { path: '/sidenav-small', name: 'SideNavSmall', element: <SideNavSmall /> },
  { path: '/sidenav-hover-active', name: 'SideNavHoverActive', element: <SideNavHoverActive /> },

  { path: '/faqs', name: 'Faqs', element: <Faq /> },
  { path: '/pricing', name: 'Pricing', element: guard('settings', <Pricing />) },
  { path: '/starter', name: 'Starter', element: <Starter /> },
  { path: '/timeline', name: 'Timeline', element: <Timeline /> },
];

export const singlePageRoutes = [
  { path: '/teacher/login', name: 'TeacherLogin', element: <TeacherLogin /> },
  {
    path: '/exam-admit-card/:token',
    name: 'StudentExamAdmitCard',
    element: <StudentExamAdmitCard />,
  },
  { path: '/student/login', name: 'StudentLogin', element: <StudentLogin /> },
  { path: '/student/dashboard', name: 'StudentDashboard', element: <StudentDashboard /> },
  { path: '/student/attendance', name: 'StudentAttendancePortal', element: <StudentPortalAttendance /> },
  { path: '/student/timetable', name: 'StudentTimetable', element: <StudentTimetable /> },
  { path: '/student/calendar', name: 'StudentLeaveHolidayCalendar', element: <StudentLeaveHolidayCalendar /> },
  { path: '/student/announcements', name: 'StudentAnnouncements', element: <StudentAnnouncements /> },
  { path: '/student/announcements/:announcementId', name: 'StudentAnnouncementDetails', element: <StudentAnnouncements /> },
  { path: '/student/profile', name: 'StudentProfile', element: <StudentProfile /> },
  { path: '/student/profile/update', name: 'StudentProfileUpdate', element: <StudentProfile /> },
  { path: '/student/profile/fees', name: 'StudentFees', element: <StudentProfile /> },
  {
    path: '/student/profile/transactions',
    name: 'StudentTransactions',
    element: <StudentProfile />,
  },
  {
    path: '/student/enrolled-courses',
    name: 'StudentEnrolledCourses',
    element: <StudentEnrolledCourses />,
  },
  {
    path: '/student/study-materials',
    name: 'StudentStudyMaterials',
    element: <StudentStudyMaterials />,
  },
  { path: '/student/assignments', name: 'StudentAssignments', element: <StudentAssignments /> },
  {
    path: '/student/assignments/:assignmentId',
    name: 'StudentAssignmentDetails',
    element: <StudentAssignments />,
  },
  {
    path: '/student/examination-schedules',
    name: 'StudentExaminationSchedules',
    element: <StudentExaminationSchedules />,
  },
  {
    path: '/student/examination-schedules/:examId',
    name: 'StudentExaminationDetails',
    element: <StudentExaminationSchedules />,
  },
  { path: '/student/admit-cards', name: 'StudentAdmitCards', element: <StudentAdmitCards /> },
  {
    path: '/student/marks-results',
    name: 'StudentMarksResults',
    element: <StudentMarksResults />,
  },
  {
    path: '/student/marks-results/:examId',
    name: 'StudentMarksResultDetail',
    element: <StudentMarksResultDetail />,
  },
  { path: '/super-admin-login', name: 'SuperAdminLogin', element: <SuperAdminLogin /> },
  { path: '/auth/login', name: 'TenantLogin', element: <TenantLogin /> },
  { path: '/role/login', name: 'RoleLogin', element: <TenantLogin /> },
  { path: '/staff/login', name: 'StaffLogin', element: <TenantLogin /> },
  { path: '/:roleParam/login', name: 'CustomRoleLogin', element: <TenantLogin /> },
  {
    path: '/basic-login',
    name: 'LegacyBasicLogin',
    element: <Navigate to="/super-admin-login" replace />,
  },
  { path: '/basic-register', name: 'BasicRegister', element: <BasicRegister /> },
  { path: '/basic-create-password', name: 'BasicCreatePassword', element: <BasicCreatePassword /> },
  { path: '/basic-reset-password', name: 'BasicResetPassword', element: <BasicResetPassword /> },
  { path: '/basic-verify-email', name: 'BasicVerifyEmail', element: <BasicVerifyEmail /> },
  { path: '/basic-logout', name: 'BasicLogout', element: <BasicLogout /> },
  { path: '/basic-two-steps', name: 'BasicTwoStep', element: <BasicTwoStep /> },

  { path: '/boxed-login', name: 'BoxedLogin', element: <BoxedLogin /> },
  { path: '/boxed-register', name: 'BoxedRegister', element: <BoxedRegister /> },
  { path: '/boxed-create-password', name: 'BoxedCreatePassword', element: <BoxedCreatePassword /> },
  { path: '/boxed-reset-password', name: 'BoxedResetPassword', element: <BoxedResetPassword /> },
  { path: '/boxed-logout', name: 'BoxedLogout', element: <BoxedLogout /> },
  { path: '/boxed-two-steps', name: 'BoxedTwoStep', element: <BoxedTwoStep /> },

  { path: '/cover-login', name: 'CoverLogin', element: <CoverLogin /> },
  { path: '/cover-register', name: 'CoverRegister', element: <CoverRegister /> },
  { path: '/cover-create-password', name: 'CoverCreatePassword', element: <CoverCreatePassword /> },
  { path: '/cover-reset-password', name: 'CoverResetPassword', element: <CoverResetPassword /> },
  { path: '/cover-logout', name: 'CoverLogout', element: <CoverLogout /> },
  { path: '/cover-two-steps', name: 'CoverTwoStep', element: <CoverTwoStep /> },
  { path: '/cover-verify-email', name: 'CoverVerifyEmail', element: <CoverVerifyEmail /> },

  {
    path: '/modern-create-password',
    name: 'ModernCreatePassword',
    element: <ModernCreatePassword />,
  },
  { path: '/modern-login', name: 'ModernLogin', element: <ModernLogin /> },
  { path: '/modern-register', name: 'ModernRegister', element: <ModernRegister /> },
  { path: '/modern-reset-password', name: 'ModernResetPassword', element: <ModernResetPassword /> },
  { path: '/modern-logout', name: 'ModernLogout', element: <ModernLogout /> },
  { path: '/modern-verify-email', name: 'ModernVerifyEmail', element: <ModernVerifyEmail /> },
  { path: '/modern-two-steps', name: 'ModernTwoStep', element: <ModernTwoStep /> },

  { path: '/onepage-landing', name: 'OnePageLanding', element: <OnePageLanding /> },
  { path: '/product-landing', name: 'ProductLanding', element: <ProductLanding /> },

  { path: '/404', name: '404', element: <Error404 /> },
  { path: '/coming-soon', name: 'ComingSoon', element: <CommingSoon /> },
  { path: '/maintenance', name: 'Maintenance', element: <Maintenance /> },
  { path: '/offline', name: 'Offline', element: <Offline /> },
];
