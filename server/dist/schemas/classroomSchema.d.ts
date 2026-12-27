import { z } from 'zod';
export declare const classroomTypes: readonly ["Classroom", "Laboratory", "Computer Lab", "Lecture Hall", "Seminar Room", "Auditorium", "Smart Classroom", "Other"];
export declare const classroomAvailabilityStatuses: readonly ["Available", "Occupied", "Unavailable"];
export declare const classroomMaintenanceStatuses: readonly ["Good", "Maintenance Required", "Under Maintenance"];
export declare const classroomFacilities: readonly ["Projector", "Whiteboard", "Wi-Fi", "Audio System", "Microphone", "Smart Board", "AC", "Computer Systems", "CCTV", "Podium"];
export declare const classroomInputSchema: z.ZodObject<{
    branch_id: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodString>>>;
    name: z.ZodString;
    code: z.ZodString;
    building_block: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    floor: z.ZodOptional<z.ZodNullable<z.ZodNumber>>;
    room_number: z.ZodString;
    classroom_type: z.ZodEnum<{
        Classroom: "Classroom";
        Laboratory: "Laboratory";
        "Computer Lab": "Computer Lab";
        "Lecture Hall": "Lecture Hall";
        "Seminar Room": "Seminar Room";
        Auditorium: "Auditorium";
        "Smart Classroom": "Smart Classroom";
        Other: "Other";
    }>;
    seating_capacity: z.ZodNumber;
    description: z.ZodDefault<z.ZodOptional<z.ZodString>>;
    availability_status: z.ZodDefault<z.ZodOptional<z.ZodNullable<z.ZodEnum<{
        Available: "Available";
        Occupied: "Occupied";
        Unavailable: "Unavailable";
    }>>>>;
    facilities: z.ZodDefault<z.ZodArray<z.ZodEnum<{
        Projector: "Projector";
        Whiteboard: "Whiteboard";
        "Wi-Fi": "Wi-Fi";
        "Audio System": "Audio System";
        Microphone: "Microphone";
        "Smart Board": "Smart Board";
        AC: "AC";
        "Computer Systems": "Computer Systems";
        CCTV: "CCTV";
        Podium: "Podium";
    }>>>;
    maintenance_status: z.ZodDefault<z.ZodOptional<z.ZodEnum<{
        Good: "Good";
        "Maintenance Required": "Maintenance Required";
        "Under Maintenance": "Under Maintenance";
    }>>>;
    is_active: z.ZodDefault<z.ZodOptional<z.ZodBoolean>>;
}, z.core.$strip>;
export type ClassroomInput = z.infer<typeof classroomInputSchema>;
//# sourceMappingURL=classroomSchema.d.ts.map