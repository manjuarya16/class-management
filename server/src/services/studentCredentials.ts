import { randomInt } from 'node:crypto';
import type { Request } from 'express';

export const createStudentPassword = (): string => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const characters = [
    letters[randomInt(letters.length)]!,
    digits[randomInt(digits.length)]!,
    ...Array.from({ length: 4 }, () => {
      const alphabet = letters + digits;
      return alphabet[randomInt(alphabet.length)]!;
    }),
  ];
  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(index + 1);
    [characters[index], characters[swapIndex]] = [characters[swapIndex]!, characters[index]!];
  }
  return characters.join('');
};

const readOriginHeader = (req: Request): string | undefined => {
  if (typeof req.get === 'function') {
    return req.get('origin');
  }
  const rawOrigin = req.headers?.origin;
  return Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
};

const resolveTenantLoginUrl = (req: Request, institutionSlug: string, loginPath: string): string => {
  const slug = institutionSlug.trim().toLowerCase();
  const origin = readOriginHeader(req);
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      const hostname = parsedOrigin.hostname.toLowerCase();
      const isTenantSubdomain = hostname === `${slug}.localhost` || hostname.startsWith(`${slug}.`);
      if (
        (parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') &&
        isTenantSubdomain
      ) {
        return new URL(loginPath, parsedOrigin.origin).toString();
      }
    } catch {
      // Use the configured tenant URL when the request Origin is invalid.
    }
  }

  const configuredUrl = process.env.CLIENT_APP_URL || process.env.FRONTEND_URL || process.env.WEB_APP_URL;
  if (configuredUrl) {
    try {
      const frontend = new URL(configuredUrl);
      const hostname = frontend.hostname.toLowerCase();
      if (hostname === 'localhost' || hostname === '127.0.0.1') {
        frontend.hostname = `${slug}.localhost`;
      } else if (!hostname.startsWith(`${slug}.`)) {
        frontend.hostname = `${slug}.${hostname}`;
      }
      frontend.pathname = loginPath;
      frontend.search = '';
      frontend.hash = '';
      return frontend.toString();
    } catch {
      // Fall back to the standard local tenant URL.
    }
  }

  return `http://${slug}.localhost:5173${loginPath}`;
};

export const getStudentLoginUrl = (req: Request, institutionSlug: string): string =>
  resolveTenantLoginUrl(req, institutionSlug, '/student/login');

export const getStaffLoginUrl = (req: Request, institutionSlug: string, roleName?: string): string => {
  const roleSlug = roleName
    ? roleName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    : 'role';
  const loginPath = roleSlug && roleSlug !== 'role' ? `/${roleSlug}/login` : '/role/login';
  return resolveTenantLoginUrl(req, institutionSlug, loginPath);
};
