export type StudentAttendanceCardQrClaims = {
    instituteId: string;
    studentId: string;
};
export declare const isStudentAttendanceCardQrToken: (token: string) => boolean;
export declare const createStudentAttendanceCardQrToken: (instituteId: string, studentId: string) => Promise<string>;
export declare const verifyStudentAttendanceCardQrToken: (token: string, expectedInstituteId: string) => Promise<StudentAttendanceCardQrClaims | null>;
//# sourceMappingURL=studentAttendanceCardQr.d.ts.map