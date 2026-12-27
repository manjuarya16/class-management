export interface AssignmentAttachmentInput {
    file_name: string;
    mime_type: string;
    content_base64: string;
}
export interface AssignmentScopeRow {
    id: string;
    course_id: string;
    branch_id: string | null;
    batch_id: string | null;
    batch_branch_id: string | null;
}
export interface AssignmentMutationResult {
    ok: boolean;
    status: number;
    message?: string;
    id?: string;
}
export interface AssignmentFileRow {
    file_name: string;
    mime_type: string;
    content: Buffer;
}
//# sourceMappingURL=assignmentInterface.d.ts.map