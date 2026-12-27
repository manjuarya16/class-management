export interface IParseObjectError {
    key: string;
    message: string;
}
import HttpStatusCodes from '../constants/HttpStatusCodes.ts';
/******************************************************************************
                                 Classes
******************************************************************************/
/**
 * Error with status code and message.
 */
export declare class RouteError extends Error {
    status: HttpStatusCodes;
    constructor(status: HttpStatusCodes, message: string);
}
/**
 * Handle "parseObj" errors.
 */
export declare class ValidationError extends RouteError {
    static MESSAGE: string;
    constructor(errors: IParseObjectError[]);
}
//# sourceMappingURL=route-errors.d.ts.map