"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const pino_1 = __importDefault(require("pino"));
const db_1 = __importDefault(require("@src/db/db"));
const platformPaymentGatewayService_1 = require("@src/services/platformPaymentGatewayService");
const smtpSettingsService_1 = require("@src/services/smtpSettingsService");
const platformNotificationService_1 = require("@src/services/platformNotificationService");
const logger = (0, pino_1.default)();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const razorpayApiBaseUrl = 'https://api.razorpay.com/v1';
class PlatformBillingPaymentError extends Error {
    statusCode;
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
        this.name = 'PlatformBillingPaymentError';
    }
}
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const getCredentials = async () => {
    const credentials = await (0, platformPaymentGatewayService_1.getPlatformRazorpayCredentials)();
    if (!credentials) {
        throw new PlatformBillingPaymentError(503, 'Platform Razorpay credentials are not configured or the gateway is inactive.');
    }
    return credentials;
};
const getInvoiceId = (req) => {
    const invoiceId = String(req.params.id || '');
    if (!uuidPattern.test(invoiceId)) {
        throw new PlatformBillingPaymentError(400, 'A valid invoice ID is required.');
    }
    return invoiceId;
};
const getAmountInMinorUnits = (amount) => {
    const value = Number(amount);
    const minorUnits = Math.round(value * 100);
    if (!Number.isFinite(value) ||
        value <= 0 ||
        !Number.isSafeInteger(minorUnits) ||
        Math.abs(value * 100 - minorUnits) > 0.00001) {
        throw new PlatformBillingPaymentError(400, 'The invoice amount must be greater than zero and have no more than two decimal places.');
    }
    return minorUnits;
};
const loadInvoice = async (invoiceId, requirePending = true) => {
    const result = await db_1.default.query(`SELECT
       payment.id,
       payment.institute_id,
       payment.invoice_number,
       payment.amount::TEXT AS amount,
       payment.currency,
       payment.status,
       payment.payment_method,
       payment.notes,
       payment.package_plan_id,
       payment.razorpay_order_id,
       institute.name AS institution_name,
       institute.email AS institution_email,
       payment.due_date::TEXT AS due_date
     FROM public.platform_billing_payments AS payment
     JOIN public.institutes AS institute ON institute.id = payment.institute_id
     WHERE payment.id = $1::uuid`, [invoiceId]);
    const invoice = result.rows[0];
    if (!invoice) {
        throw new PlatformBillingPaymentError(404, 'Invoice not found.');
    }
    if (invoice.package_plan_id ||
        (invoice.payment_method === 'razorpay' && invoice.notes?.startsWith('{"purpose":"package_upgrade"'))) {
        throw new PlatformBillingPaymentError(409, 'Package installment payments must be completed from the institute package page.');
    }
    if (requirePending && invoice.status !== 'pending') {
        throw new PlatformBillingPaymentError(409, 'Only pending invoices can be paid online.');
    }
    if (!/^[A-Z]{3}$/.test(invoice.currency)) {
        throw new PlatformBillingPaymentError(400, 'The invoice currency is invalid.');
    }
    getAmountInMinorUnits(invoice.amount);
    return invoice;
};
const parseRazorpayOrder = (payload) => {
    if (!isRecord(payload) ||
        typeof payload.id !== 'string' ||
        typeof payload.amount !== 'number' ||
        !Number.isSafeInteger(payload.amount) ||
        typeof payload.currency !== 'string' ||
        typeof payload.status !== 'string') {
        throw new PlatformBillingPaymentError(502, 'Razorpay returned an invalid order response.');
    }
    return {
        id: payload.id,
        amount: payload.amount,
        currency: payload.currency,
        status: payload.status,
    };
};
const parseRazorpayPayment = (payload) => {
    if (!isRecord(payload) ||
        typeof payload.id !== 'string' ||
        typeof payload.order_id !== 'string' ||
        typeof payload.amount !== 'number' ||
        !Number.isSafeInteger(payload.amount) ||
        typeof payload.currency !== 'string' ||
        typeof payload.status !== 'string') {
        throw new PlatformBillingPaymentError(502, 'Razorpay returned an invalid payment response.');
    }
    return {
        id: payload.id,
        order_id: payload.order_id,
        amount: payload.amount,
        currency: payload.currency,
        status: payload.status,
    };
};
const callRazorpay = async (path, method, body) => {
    const { keyId, keySecret } = await getCredentials();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
        let response;
        try {
            response = await fetch(`${razorpayApiBaseUrl}${path}`, {
                method,
                headers: {
                    Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
                    ...(body ? { 'Content-Type': 'application/json' } : {}),
                },
                ...(body ? { body: JSON.stringify(body) } : {}),
                signal: controller.signal,
            });
        }
        catch {
            throw new PlatformBillingPaymentError(502, 'Unable to connect to Razorpay. Please try again.');
        }
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
            const error = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
            const description = typeof error?.description === 'string' ? error.description : '';
            throw new PlatformBillingPaymentError(502, description ? `Razorpay: ${description}` : 'Razorpay could not process the request.');
        }
        return payload;
    }
    finally {
        clearTimeout(timeout);
    }
};
const createRazorpayOrder = async (invoice) => {
    const amount = getAmountInMinorUnits(invoice.amount);
    const payload = await callRazorpay('/orders', 'POST', {
        amount,
        currency: invoice.currency,
        receipt: `pl-${(0, node_crypto_1.randomUUID)().replace(/-/g, '')}`,
        notes: {
            platform_payment_id: invoice.id,
            invoice_number: invoice.invoice_number,
        },
    });
    const order = parseRazorpayOrder(payload);
    if (order.amount !== amount || order.currency !== invoice.currency) {
        throw new PlatformBillingPaymentError(502, 'Razorpay returned an order with a different amount or currency.');
    }
    return order;
};
const getRazorpayOrder = async (orderId) => parseRazorpayOrder(await callRazorpay(`/orders/${encodeURIComponent(orderId)}`, 'GET'));
const getRazorpayOrderPayments = async (orderId) => {
    const payload = await callRazorpay(`/orders/${encodeURIComponent(orderId)}/payments?count=100`, 'GET');
    if (!isRecord(payload) || !Array.isArray(payload.items)) {
        throw new PlatformBillingPaymentError(502, 'Razorpay returned an invalid order payment list.');
    }
    return payload.items.map(parseRazorpayPayment);
};
const getRazorpayPayment = async (paymentId) => parseRazorpayPayment(await callRazorpay(`/payments/${encodeURIComponent(paymentId)}`, 'GET'));
const verifySignature = (orderId, paymentId, signature, keySecret) => {
    const expected = (0, node_crypto_1.createHmac)('sha256', keySecret).update(`${orderId}|${paymentId}`).digest();
    const actual = Buffer.from(signature, 'hex');
    return actual.length === expected.length && (0, node_crypto_1.timingSafeEqual)(actual, expected);
};
const recordCapturedPayment = async (invoiceId, orderId, payment) => {
    const connection = await db_1.default.connect();
    let transactionStarted = false;
    try {
        await connection.query('BEGIN');
        transactionStarted = true;
        const result = await connection.query(`SELECT invoice_number, amount::TEXT, currency, status, razorpay_order_id, razorpay_payment_id
       FROM public.platform_billing_payments
       WHERE id = $1::uuid
       FOR UPDATE`, [invoiceId]);
        const invoice = result.rows[0];
        if (!invoice) {
            throw new PlatformBillingPaymentError(404, 'Invoice not found.');
        }
        if (invoice.status === 'paid' && invoice.razorpay_payment_id === payment.id) {
            await connection.query('COMMIT');
            transactionStarted = false;
            return;
        }
        if (invoice.status !== 'pending') {
            throw new PlatformBillingPaymentError(409, 'This invoice is no longer pending.');
        }
        if (invoice.razorpay_order_id !== orderId || payment.order_id !== orderId) {
            throw new PlatformBillingPaymentError(409, 'The payment does not match the invoice checkout order.');
        }
        if (payment.status !== 'captured' ||
            payment.amount !== getAmountInMinorUnits(invoice.amount) ||
            payment.currency !== invoice.currency) {
            throw new PlatformBillingPaymentError(409, 'Razorpay has not captured the exact invoice amount and currency.');
        }
        await connection.query(`UPDATE public.platform_billing_payments
       SET status = 'paid',
           payment_method = 'Online / Razorpay',
           reference_number = $2,
           paid_at = CURRENT_DATE,
           razorpay_payment_id = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::uuid`, [invoiceId, payment.id]);
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Payment received',
            message: `Invoice ${invoice.invoice_number} was paid successfully via Razorpay.`,
            type: 'success',
        }, connection);
        if (!notificationCreated) {
            throw new PlatformBillingPaymentError(500, 'The payment notification could not be recorded. Please retry verification.');
        }
        await connection.query('COMMIT');
        transactionStarted = false;
    }
    catch (error) {
        if (transactionStarted) {
            await connection.query('ROLLBACK');
        }
        throw error;
    }
    finally {
        connection.release();
    }
};
const sendError = (res, error, action) => {
    if (error instanceof PlatformBillingPaymentError) {
        res.status(error.statusCode).json({ success: false, message: error.message });
        return;
    }
    logger.error({ err: error }, `Platform billing payment ${action} failed`);
    res.status(500).json({
        success: false,
        message: action === 'create'
            ? 'Unable to create the Razorpay checkout order.'
            : action === 'verify'
                ? 'Unable to verify the Razorpay payment.'
                : 'Unable to load payment link details.',
    });
};
const listPendingInvoices = async (req, res) => {
    const institutionId = String(req.params.id || '');
    if (!uuidPattern.test(institutionId)) {
        res.status(400).json({ success: false, message: 'A valid institution ID is required.' });
        return;
    }
    try {
        const result = await db_1.default.query(`SELECT id, invoice_number, amount::TEXT AS amount, currency, due_date::TEXT AS due_date
       FROM public.platform_billing_payments
       WHERE institute_id = $1::uuid
         AND status = 'pending'
         AND package_plan_id IS NULL
         AND COALESCE(notes, '') NOT LIKE '{"purpose":"package_upgrade"%'
       ORDER BY due_date ASC NULLS LAST, created_at DESC`, [institutionId]);
        res.json({ success: true, data: result.rows });
    }
    catch (error) {
        logger.error({ err: error, institutionId }, 'Pending platform invoices could not be loaded');
        res.status(500).json({ success: false, message: 'Unable to load pending invoices right now.' });
    }
};
const getPaymentLinkDetails = async (req, res) => {
    try {
        const invoice = await loadInvoice(getInvoiceId(req), false);
        res.json({
            success: true,
            data: {
                invoice_number: invoice.invoice_number,
                amount: invoice.amount,
                currency: invoice.currency,
                due_date: invoice.due_date,
                institution_name: invoice.institution_name,
                status: invoice.status,
            },
        });
    }
    catch (error) {
        sendError(res, error, 'details');
    }
};
const sendPaymentLink = async (req, res) => {
    const institutionId = String(req.params.id || '');
    const invoiceId = typeof req.body?.invoice_id === 'string' ? req.body.invoice_id : '';
    if (!uuidPattern.test(institutionId) || !uuidPattern.test(invoiceId)) {
        res.status(400).json({ success: false, message: 'A valid institution and invoice are required.' });
        return;
    }
    let invoice;
    let recipientEmail = '';
    let paymentLink;
    try {
        invoice = await loadInvoice(invoiceId);
        if (invoice.institute_id !== institutionId) {
            throw new PlatformBillingPaymentError(404, 'Pending invoice not found for this institution.');
        }
        if (!invoice.institution_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invoice.institution_email)) {
            throw new PlatformBillingPaymentError(400, 'Add a valid institution email before sending a payment link.');
        }
        recipientEmail = invoice.institution_email;
        await getCredentials();
        const configuredClientUrl = process.env.CLIENT_APP_URL || process.env.FRONTEND_URL || process.env.WEB_APP_URL;
        if (!configuredClientUrl && process.env.NODE_ENV === 'production') {
            throw new PlatformBillingPaymentError(503, 'Configure CLIENT_APP_URL before sending payment links in production.');
        }
        let clientUrl;
        try {
            clientUrl = new URL(configuredClientUrl || 'http://localhost:5173');
        }
        catch {
            throw new PlatformBillingPaymentError(503, 'Configure a valid client application URL before sending payment links.');
        }
        if (clientUrl.protocol !== 'http:' && clientUrl.protocol !== 'https:') {
            throw new PlatformBillingPaymentError(503, 'The client application URL must use HTTP or HTTPS.');
        }
        paymentLink = new URL(`/platform-payment/${invoice.id}`, clientUrl).toString();
    }
    catch (error) {
        if (error instanceof PlatformBillingPaymentError) {
            res.status(error.statusCode).json({ success: false, message: error.message });
            return;
        }
        logger.error({ err: error, institutionId, invoiceId }, 'Payment link email preparation failed');
        res.status(500).json({ success: false, message: 'Unable to prepare the payment link email.' });
        return;
    }
    const values = {
        recipient_name: invoice.institution_name,
        invoice_number: invoice.invoice_number,
        institution_name: invoice.institution_name,
        currency: invoice.currency,
        amount: invoice.amount,
        due_date: invoice.due_date || 'Upon receipt',
        payment_link: paymentLink,
    };
    try {
        await (0, smtpSettingsService_1.sendPlatformTemplateEmail)('payment_link', recipientEmail, values, {
            fallbackSubject: 'Payment link for invoice {{invoice_number}}',
            requiredPlaceholders: ['payment_link'],
        });
        const notificationCreated = await (0, platformNotificationService_1.createPlatformNotification)({
            title: 'Payment link sent',
            message: `Invoice ${invoice.invoice_number} payment link was sent to ${recipientEmail}.`,
            type: 'info',
        });
        res.json({
            success: true,
            message: notificationCreated
                ? `Payment link for invoice ${invoice.invoice_number} sent to ${recipientEmail}.`
                : 'Payment link sent, but its platform notification could not be recorded.',
        });
    }
    catch (error) {
        logger.error({ err: error, institutionId, invoiceId }, 'Payment link email delivery failed');
        res.status(error instanceof smtpSettingsService_1.PlatformEmailTemplateError ? 503 : 502).json({
            success: false,
            message: error instanceof Error
                ? `Payment link email could not be sent: ${error.message}`
                : 'Payment link email could not be sent. Check platform SMTP settings and try again.',
        });
    }
};
const createOrderWithEmailResponse = async (req, res, includeInstitutionEmail) => {
    try {
        const invoiceId = getInvoiceId(req);
        const invoice = await loadInvoice(invoiceId);
        const { keyId } = await getCredentials();
        let order;
        if (invoice.razorpay_order_id) {
            order = await getRazorpayOrder(invoice.razorpay_order_id);
            const expectedAmount = getAmountInMinorUnits(invoice.amount);
            if (order.amount !== expectedAmount || order.currency !== invoice.currency) {
                throw new PlatformBillingPaymentError(409, 'The stored checkout order no longer matches this invoice.');
            }
            if (order.status === 'paid') {
                const payments = await getRazorpayOrderPayments(order.id);
                const capturedPayment = payments.find(payment => payment.order_id === order.id &&
                    payment.status === 'captured' &&
                    payment.amount === expectedAmount &&
                    payment.currency === invoice.currency);
                if (!capturedPayment) {
                    throw new PlatformBillingPaymentError(409, 'Razorpay marked this order paid but did not return a matching captured payment. Contact support.');
                }
                await recordCapturedPayment(invoice.id, order.id, capturedPayment);
                res.json({
                    success: true,
                    data: { already_paid: true, invoice_number: invoice.invoice_number },
                });
                return;
            }
            if (order.status !== 'created' && order.status !== 'attempted') {
                throw new PlatformBillingPaymentError(409, 'The existing Razorpay order cannot be reused.');
            }
        }
        else {
            order = await createRazorpayOrder(invoice);
            const saveResult = await db_1.default.query(`UPDATE public.platform_billing_payments
         SET razorpay_order_id = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1::uuid
           AND status = 'pending'
           AND razorpay_order_id IS NULL
           AND institute_id = $3::uuid
           AND invoice_number = $4
           AND amount = $5::numeric
           AND currency = $6`, [
                invoice.id,
                order.id,
                invoice.institute_id,
                invoice.invoice_number,
                invoice.amount,
                invoice.currency,
            ]);
            if (saveResult.rowCount !== 1) {
                const latestInvoice = await loadInvoice(invoice.id);
                if (latestInvoice.institute_id !== invoice.institute_id ||
                    latestInvoice.invoice_number !== invoice.invoice_number ||
                    latestInvoice.amount !== invoice.amount ||
                    latestInvoice.currency !== invoice.currency) {
                    throw new PlatformBillingPaymentError(409, 'The invoice changed while checkout was starting. Refresh and try again.');
                }
                if (!latestInvoice.razorpay_order_id) {
                    throw new PlatformBillingPaymentError(409, 'The invoice changed while checkout was starting. Refresh and try again.');
                }
                order = await getRazorpayOrder(latestInvoice.razorpay_order_id);
            }
        }
        res.json({
            success: true,
            data: {
                already_paid: false,
                key_id: keyId,
                order_id: order.id,
                amount: order.amount,
                currency: order.currency,
                invoice_number: invoice.invoice_number,
                institution_name: invoice.institution_name,
                ...(includeInstitutionEmail ? { institution_email: invoice.institution_email } : {}),
            },
        });
    }
    catch (error) {
        sendError(res, error, 'create');
    }
};
const createOrder = async (req, res) => createOrderWithEmailResponse(req, res, true);
const createPublicOrder = async (req, res) => createOrderWithEmailResponse(req, res, false);
const verifyPayment = async (req, res) => {
    try {
        const invoiceId = getInvoiceId(req);
        const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature, } = req.body;
        const { keySecret } = await getCredentials();
        const invoice = await loadInvoice(invoiceId, false);
        if (invoice.razorpay_order_id !== orderId) {
            throw new PlatformBillingPaymentError(409, 'The payment order does not match this invoice.');
        }
        if (!verifySignature(orderId, paymentId, signature, keySecret)) {
            throw new PlatformBillingPaymentError(400, 'The Razorpay payment signature is invalid.');
        }
        const payment = await getRazorpayPayment(paymentId);
        if (payment.order_id !== orderId) {
            throw new PlatformBillingPaymentError(409, 'Razorpay returned a payment for a different order.');
        }
        await recordCapturedPayment(invoice.id, orderId, payment);
        res.json({
            success: true,
            data: { status: 'paid', invoice_number: invoice.invoice_number },
        });
    }
    catch (error) {
        sendError(res, error, 'verify');
    }
};
exports.default = {
    createOrder,
    createPublicOrder,
    getPaymentLinkDetails,
    listPendingInvoices,
    sendPaymentLink,
    verifyPayment,
};
//# sourceMappingURL=platformBillingPaymentService.js.map