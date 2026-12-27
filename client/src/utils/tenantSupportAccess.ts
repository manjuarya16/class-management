import axios from 'axios';
import type { TenantLoginResponse } from '@/interfaces/tenantLoginResponse';
import superAdminApi from '@/services/superAdminApi';
import { getTenantLoginUrl } from '@/utils/tenantUrl';

interface ApiErrorResponse {
  message?: string;
}

export const openTenantSupportSession = async (
  institutionId: string,
  slug: string
): Promise<void> => {
  const tenantWindow = window.open('about:blank', '_blank');
  if (!tenantWindow) {
    throw new Error('Allow pop-ups to open the tenant workspace.');
  }

  try {
    const { data } = await superAdminApi.post<TenantLoginResponse>(
      `/admin/institutions/${institutionId}/tenant-access`
    );
    if (!data.success || !data.token || !data.user) {
      throw new Error(data.message || 'Unable to open the tenant workspace.');
    }

    const tenantUrl = new URL(getTenantLoginUrl(slug));
    const nonce = window.crypto.randomUUID();
    tenantUrl.searchParams.set('support_origin', window.location.origin);
    tenantUrl.searchParams.set('support_nonce', nonce);

    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        window.removeEventListener('message', handleTenantReady);
        window.clearTimeout(timeoutId);
      };
      const timeoutId = window.setTimeout(() => {
        cleanup();
        tenantWindow.close();
        reject(new Error('The tenant workspace did not complete sign-in. Please try again.'));
      }, 15000);
      const handleTenantReady = (event: MessageEvent<unknown>) => {
        if (event.origin !== tenantUrl.origin || event.source !== tenantWindow) return;
        if (typeof event.data !== 'object' || event.data === null) return;
        const message = event.data as { type?: unknown; nonce?: unknown };
        if (message.type !== 'tenant-support-ready' || message.nonce !== nonce) return;

        cleanup();
        tenantWindow.postMessage(
          { type: 'tenant-support-session', nonce, token: data.token, user: data.user },
          tenantUrl.origin
        );
        resolve();
      };

      window.addEventListener('message', handleTenantReady);
      try {
        tenantWindow.location.replace(tenantUrl.toString());
      } catch (navigationError: unknown) {
        cleanup();
        reject(navigationError);
      }
    });
  } catch (error: unknown) {
    tenantWindow.close();
    if (axios.isAxiosError<ApiErrorResponse>(error)) {
      throw new Error(
        error.response?.data?.message ||
          (!error.response && error.request
            ? 'Unable to connect to the server. Please try again.'
            : 'Unable to open the tenant workspace.')
      );
    }
    throw error instanceof Error ? error : new Error('Unable to open the tenant workspace.');
  }
};
