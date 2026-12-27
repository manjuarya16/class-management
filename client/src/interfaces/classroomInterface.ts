export const classroomTypes = [
  'Classroom',
  'Laboratory',
  'Computer Lab',
  'Lecture Hall',
  'Seminar Room',
  'Auditorium',
  'Smart Classroom',
  'Other',
] as const;

export type ClassroomType = (typeof classroomTypes)[number];

export const classroomAvailabilityStatuses = ['Available', 'Occupied', 'Unavailable'] as const;
export type ClassroomAvailabilityStatus = (typeof classroomAvailabilityStatuses)[number];

export const classroomMaintenanceStatuses = [
  'Good',
  'Maintenance Required',
  'Under Maintenance',
] as const;
export type ClassroomMaintenanceStatus = (typeof classroomMaintenanceStatuses)[number];

export const classroomFacilities = [
  'Projector',
  'Whiteboard',
  'Wi-Fi',
  'Audio System',
  'Microphone',
  'Smart Board',
  'AC',
  'Computer Systems',
  'CCTV',
  'Podium',
] as const;
export type ClassroomFacility = (typeof classroomFacilities)[number];

export interface Classroom {
  id: string;
  branch_id: string | null;
  branch_name?: string | null;
  branch_code?: string | null;
  name: string;
  code: string;
  building_block: string;
  floor: number | null;
  room_number: string;
  classroom_type: ClassroomType;
  seating_capacity: number;
  description: string;
  availability_status: ClassroomAvailabilityStatus | null;
  facilities: ClassroomFacility[];
  maintenance_status: ClassroomMaintenanceStatus;
  is_active: boolean;
  created_at: string;
}

export type ClassroomInput = Omit<Classroom, 'id' | 'created_at' | 'branch_name' | 'branch_code'>;

export interface ClassroomState {
  classrooms: Classroom[];
  loading: boolean;
  saving: boolean;
  error: string | null;
  fetchClassrooms: () => Promise<Classroom[]>;
  fetchClassroom: (id: string) => Promise<Classroom>;
  createClassroom: (input: ClassroomInput) => Promise<Classroom>;
  updateClassroom: (id: string, input: ClassroomInput) => Promise<Classroom>;
  deleteClassroom: (id: string) => Promise<{ id: string }>;
}
