import passport from "passport";
import type { RequestHandler } from "express";
import type { JwtPayload } from "jsonwebtoken";
export declare function getJwtSecret(): Promise<string>;
export declare const jwtAuth: RequestHandler;
export declare const getUserFromRequest: (token: string) => Promise<JwtPayload | null>;
declare const _default: {
    passport: passport.PassportStatic;
    getUserFromRequest: (token: string) => Promise<JwtPayload | null>;
    jwtAuth: RequestHandler<import("express-serve-static-core").ParamsDictionary, any, any, import("qs").ParsedQs, Record<string, any>>;
};
export default _default;
//# sourceMappingURL=passport.d.ts.map