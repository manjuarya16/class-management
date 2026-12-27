import type { PoolClient } from 'pg';
export type PlatformNotificationType = 'info' | 'success' | 'warning' | 'critical';
interface PlatformNotificationInput {
    title: string;
    message: string;
    type: PlatformNotificationType;
}
export declare const createPlatformNotification: (notification: PlatformNotificationInput, client?: PoolClient) => Promise<boolean>;
export {};
//# sourceMappingURL=platformNotificationService.d.ts.map