import { z } from 'zod';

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

export const classroomAvailabilityStatuses = ['Available', 'Occupied', 'Unavailable'] as const;
export const classroomMaintenanceStatuses = [
  'Good',
  'Maintenance Required',
  'Under Maintenance',
] as const;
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

export const classroomInputSchema = z.object({
  branch_id: z.string().uuid().nullable().optional().default(null),
  name: z.string().trim().min(1, 'Classroom name is required').max(150),
  code: z.string().trim().min(1, 'Classroom code is required').max(30),
  building_block: z.string().trim().max(120).optional().default(''),
  floor: z.number().int().min(-20).max(200).nullable().optional(),
  room_number: z.string().trim().min(1, 'Room number is required').max(50),
  classroom_type: z.enum(classroomTypes),
  seating_capacity: z.number().int().positive().max(10000),
  description: z.string().trim().max(2000).optional().default(''),
  availability_status: z.enum(classroomAvailabilityStatuses).nullable().optional().default(null),
  facilities: z
    .array(z.enum(classroomFacilities))
    .max(classroomFacilities.length)
    .refine(items => new Set(items).size === items.length, 'Facilities must not contain duplicates')
    .default([]),
  maintenance_status: z.enum(classroomMaintenanceStatuses).optional().default('Good'),
  is_active: z.boolean().optional().default(true),
});

export type ClassroomInput = z.infer<typeof classroomInputSchema>;
