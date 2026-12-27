export const getMainDomainUrl = (pathname: string): string => {
  const url = new URL(pathname, window.location.origin);
  const hostname = window.location.hostname.toLowerCase();

  if (hostname.endsWith('.localhost')) {
    url.hostname = 'localhost';
    return url.toString();
  }

  const baseDomain = import.meta.env.VITE_TENANT_BASE_DOMAIN?.trim().toLowerCase();
  if (baseDomain && hostname.endsWith(`.${baseDomain}`)) {
    url.hostname = baseDomain;
  }

  return url.toString();
};

export const getTenantLoginUrl = (slug: string): string => {
  const url = new URL('/auth/login', window.location.origin);
  const hostname = window.location.hostname.toLowerCase();
  const isLocalHostname =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost');

  if (import.meta.env.DEV && isLocalHostname) {
    url.hostname = `${slug}.localhost`;
    return url.toString();
  }

  const baseDomain = import.meta.env.VITE_TENANT_BASE_DOMAIN?.trim().toLowerCase();
  const tenantBaseDomain = baseDomain || (hostname.startsWith('www.') ? hostname.slice(4) : hostname);
  url.hostname = `${slug}.${tenantBaseDomain}`;
  return url.toString();
};

