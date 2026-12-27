"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.classroomInputSchema = exports.classroomFacilities = exports.classroomMaintenanceStatuses = exports.classroomAvailabilityStatuses = exports.classroomTypes = void 0;
const zod_1 = require("zod");
exports.classroomTypes = [
    'Classroom',
    'Laboratory',
    'Computer Lab',
    'Lecture Hall',
    'Seminar Room',
    'Auditorium',
    'Smart Classroom',
    'Other',
];
exports.classroomAvailabilityStatuses = ['Available', 'Occupied', 'Unavailable'];
exports.classroomMaintenanceStatuses = [
    'Good',
    'Maintenance Required',
    'Under Maintenance',
];
exports.classroomFacilities = [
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
];
exports.classroomInputSchema = zod_1.z.object({
    branch_id: zod_1.z.string().uuid().nullable().optional().default(null),
    name: zod_1.z.string().trim().min(1, 'Classroom name is required').max(150),
    code: zod_1.z.string().trim().min(1, 'Classroom code is required').max(30),
    building_block: zod_1.z.string().trim().max(120).optional().default(''),
    floor: zod_1.z.number().int().min(-20).max(200).nullable().optional(),
    room_number: zod_1.z.string().trim().min(1, 'Room number is required').max(50),
    classroom_type: zod_1.z.enum(exports.classroomTypes),
    seating_capacity: zod_1.z.number().int().positive().max(10000),
    description: zod_1.z.string().trim().max(2000).optional().default(''),
    availability_status: zod_1.z.enum(exports.classroomAvailabilityStatuses).nullable().optional().default(null),
    facilities: zod_1.z
        .array(zod_1.z.enum(exports.classroomFacilities))
        .max(exports.classroomFacilities.length)
        .refine(items => new Set(items).size === items.length, 'Facilities must not contain duplicates')
        .default([]),
    maintenance_status: zod_1.z.enum(exports.classroomMaintenanceStatuses).optional().default('Good'),
    is_active: zod_1.z.boolean().optional().default(true),
});
//# sourceMappingURL=classroomSchema.js.map