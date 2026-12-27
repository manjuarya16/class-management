export type EnquiryStatus = string;

export type EnquiryApplication = {
  id: string;
  applicationNo: string;
  studentName: string;
  dateOfBirth: string | null;
  gender: string | null;
  applicantId: string | null;
  applicantName: string | null;
  applicantPhone: string | null;
  applicantEmail: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  status: string;
  batchId: string | null;
  batchCode: string | null;
  batchName: string | null;
  courseId: string | null;
  courseName: string | null;
  branchId: string | null;
  branchName: string | null;
  answers: unknown;
  declarationAccepted: boolean;
  reviewerId: string | null;
  reviewerName: string | null;
  submittedAt: string | null;
  decidedAt: string | null;
  adminRemarks: string | null;
  createdAt: string;
};

export type Enquiry = {
  id: string;
  inquiryId?: string;
  studentName: string;
  dateOfBirth: string;
  dateOfBirthInput?: string;
  gender: string;
  previousSchool: string;
  previousClass: string;
  parentName: string;
  relationship: string;
  mobile: string;
  email: string;
  address: string;
  interestedClass: string;
  academicYear: string;
  source: string;
  priority: string;
  remarks: string;
  enquiryDate: string;
  assignedTo: string;
  nextFollowUp: string;
  nextFollowUpInput?: string;
  status: EnquiryStatus;
  lostReason?: string;
  hasBeenContacted?: boolean;
  hasShownInterest?: boolean;
  branchName?: string;
  branchId?: string;
  batchName?: string;
  batchId?: string;
  courseName?: string;
  courseId?: string;
  assignedToId?: string;
  guardianPhone?: string;
  guardianEmail?: string;
  preferredContactTime?: string;
  consentGiven?: boolean;
  applications?: EnquiryApplication[];
};

export const initialEnquiries: Enquiry[] = [
  {
    id: 'ENQ-00124',
    studentName: 'Neha Sharma',
    dateOfBirth: '15/05/2014',
    gender: 'Female',
    previousSchool: 'Green Valley School',
    previousClass: '7th',
    parentName: 'Rohit Sharma',
    relationship: 'Father',
    mobile: '9876543210',
    email: 'rohit@mail.com',
    address: '123 Main Street, Pune',
    interestedClass: '8th',
    academicYear: '2026-27',
    source: 'Website',
    priority: 'High',
    remarks: 'Interested in science stream. Looking for fee structure and school facilities.',
    enquiryDate: '26 Nov 2025',
    assignedTo: 'Sneha Patil',
    nextFollowUp: '28 Nov 2025',
    status: 'New',
  },
  {
    id: 'ENQ-00123',
    studentName: 'Aarav Mehta',
    dateOfBirth: '20/08/2015',
    gender: 'Male',
    previousSchool: 'Sunrise Public School',
    previousClass: '8th',
    parentName: 'Suresh Mehta',
    relationship: 'Father',
    mobile: '8765432109',
    email: 'suresh.mehta@example.com',
    address: 'Pune, India',
    interestedClass: '9th',
    academicYear: '2026-27',
    source: 'Referral',
    priority: 'Medium',
    remarks: '',
    enquiryDate: '25 Nov 2025',
    assignedTo: 'Rahul Desai',
    nextFollowUp: '27 Nov 2025',
    status: 'Follow-up',
  },
  {
    id: 'ENQ-00122',
    studentName: 'Diya Patel',
    dateOfBirth: '11/03/2014',
    gender: 'Female',
    previousSchool: 'Hilltop Academy',
    previousClass: '9th',
    parentName: 'Pooja Patel',
    relationship: 'Mother',
    mobile: '7654321098',
    email: 'pooja.patel@example.com',
    address: 'Pune, India',
    interestedClass: '10th',
    academicYear: '2026-27',
    source: 'Walk-in',
    priority: 'High',
    remarks: '',
    enquiryDate: '24 Nov 2025',
    assignedTo: 'Rahul Desai',
    nextFollowUp: '26 Nov 2025',
    status: 'Interested',
  },
  {
    id: 'ENQ-00121',
    studentName: 'Vivaan Singh',
    dateOfBirth: '04/12/2015',
    gender: 'Male',
    previousSchool: 'Springfield School',
    previousClass: '7th',
    parentName: 'Rakesh Singh',
    relationship: 'Father',
    mobile: '6543210987',
    email: 'rakesh.singh@example.com',
    address: 'Pune, India',
    interestedClass: '8th',
    academicYear: '2026-27',
    source: 'Phone',
    priority: 'Medium',
    remarks: '',
    enquiryDate: '23 Nov 2025',
    assignedTo: 'Rahul Desai',
    nextFollowUp: '25 Nov 2025',
    status: 'Converted',
  },
];
