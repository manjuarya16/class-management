import User1 from '@/assets/images/user/user-1.jpg';
import User2 from '@/assets/images/user/user-2.jpg';
import User3 from '@/assets/images/user/user-3.jpg';
import User4 from '@/assets/images/user/user-4.jpg';

export type AdmissionStatus =
  | 'Application Submitted'
  | 'Pending'
  | 'Under Review'
  | 'Documents Verification'
  | 'Under Verification'
  | 'Information Requested'
  | 'Pending Approval'
  | 'Registration Pending'
  | 'Allocation Pending'
  | 'Admission Completed'
  | 'Admission Confirmed'
  | 'Approved'
  | 'Waitlisted'
  | 'Rejected'
  | 'Fee Pending'
  | 'Interview'
  | 'Draft'
  | 'Documents Pending'
  | 'Shortlisted'
  | 'Fee Paid'
  | 'Admitted'
  | 'Withdrawn';

export type Applicant = {
  id: string;
  name: string;
  image: string;
  gender: string;
  status: AdmissionStatus;
  classApplied: string;
  parent: string;
  parentImage: string;
  parentPhone: string;
  appliedDate: string;
  appliedAt: string;
};

export const applicants: Applicant[] = [
  {
    id: 'ADM202501',
    name: 'Aaralyn Maria',
    image: User1,
    gender: 'Female',
    status: 'Pending',
    classApplied: 'Class I',
    parent: 'Antony Maria',
    parentImage: User3,
    parentPhone: '+1 65465 21345',
    appliedDate: '02 Jul 2026',
    appliedAt: '2026-07-02',
  },
  {
    id: 'ADM202502',
    name: 'Ethan Cole',
    image: User2,
    gender: 'Male',
    status: 'Under Review',
    classApplied: 'Class II',
    parent: 'Robert Cole',
    parentImage: User4,
    parentPhone: '+1 65465 87456',
    appliedDate: '28 Jun 2026',
    appliedAt: '2026-06-28',
  },
  {
    id: 'ADM202503',
    name: 'Sophia Reyes',
    image: User3,
    gender: 'Female',
    status: 'Approved',
    classApplied: 'Class III',
    parent: 'Marcus Reyes',
    parentImage: User1,
    parentPhone: '+1 65465 99001',
    appliedDate: '20 Jun 2026',
    appliedAt: '2026-06-20',
  },
  {
    id: 'ADM202504',
    name: 'Liam Walker',
    image: User4,
    gender: 'Male',
    status: 'Rejected',
    classApplied: 'Class IV',
    parent: 'George Walker',
    parentImage: User2,
    parentPhone: '+1 65465 80234',
    appliedDate: '15 Jun 2026',
    appliedAt: '2026-06-15',
  },
  {
    id: 'ADM202505',
    name: 'Olivia Bennett',
    image: User1,
    gender: 'Female',
    status: 'Waitlisted',
    classApplied: 'Class I',
    parent: 'Sarah Bennett',
    parentImage: User4,
    parentPhone: '+1 65465 77654',
    appliedDate: '12 Jun 2026',
    appliedAt: '2026-06-12',
  },
  {
    id: 'ADM202506',
    name: 'Noah Thompson',
    image: User2,
    gender: 'Male',
    status: 'Fee Pending',
    classApplied: 'Class V',
    parent: 'Emma Thompson',
    parentImage: User3,
    parentPhone: '+1 65465 44321',
    appliedDate: '08 Jun 2026',
    appliedAt: '2026-06-08',
  },
  {
    id: 'ADM202507',
    name: 'Mia Parker',
    image: User3,
    gender: 'Female',
    status: 'Interview',
    classApplied: 'Class II',
    parent: 'Daniel Parker',
    parentImage: User1,
    parentPhone: '+1 65465 99812',
    appliedDate: '04 Jun 2026',
    appliedAt: '2026-06-04',
  },
];
