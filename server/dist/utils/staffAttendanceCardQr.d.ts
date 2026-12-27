export type StaffAttendanceCardQrClaims = {
    instituteId: string;
    staffId: string;
};
export declare const isStaffAttendanceCardQrToken: (token: string) => boolean;
export declare const createStaffAttendanceCardQrToken: (instituteId: string, staffId: string) => Promise<string>;
export declare const verifyStaffAttendanceCardQrToken: (token: string, expectedInstituteId: string) => Promise<StaffAttendanceCardQrClaims | null>;
//# sourceMappingURL=staffAttendanceCardQr.d.ts.map