export interface TeacherActor {
    instituteId: string;
    userId: string;
    name: string;
    roleName: string;
    isFullAdmin: boolean;
}
export interface TeacherPortalMutationResult {
    ok: boolean;
    status: number;
    message?: string;
    data?: unknown;
}
//# sourceMappingURL=teacherPortalInterface.d.ts.map