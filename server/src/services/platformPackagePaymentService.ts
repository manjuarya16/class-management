import { createDecipheriv, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import pino from 'pino';
import type { PoolClient } from 'pg';
import pool from '@src/db/db';
import { createPlatformNotification } from '@src/services/platformNotificationService';

const logger = pino();

type GatewayRow = { key_id: string; secret_enc: string; is_active: boolean };
type PricingTier = { id: string; name: string; amount: string; currency: string; billing_interval: string; sort_order: number };
type BillingPayment = {
  id: string;
  amount: string;
  currency: string;
  status: string;
  notes: string | null;
  package_plan_id?: string | null;
  installment_number?: number | null;
};
type PackagePlan = {
  id: string;
  institute_id: string;
  pricing_tier_id: string;
  source_subscription_id: string | null;
  installment_count: number;
  total_amount: string;
  tier_price_minor: string;
  credit_minor: string;
  currency: string;
  status: string;
};
type PackageInstallment = {
  id: string;
  plan_id?: string;
  invoice_number: string;
  amount: string;
  currency: string;
  status: string;
  payment_method: string | null;
  due_date: string | null;
  installment_number: number;
  installment_count: number;
  proof_status: string | null;
  review_note: string | null;
};
type CurrentSubscription = {
  id: string;
  pricing_tier_id: string;
  status: string;
  starts_at: string | Date | null;
  ends_at: string | Date | null;
  name: string;
  amount: string;
  currency: string;
  billing_interval: string;
  sort_order: number;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const getInstituteId = (req: Request, res: Response): string | null => {
  const id = (req.user as { institute_id?: unknown } | undefined)?.institute_id;
  if (typeof id !== 'string') {
    res.status(401).json({ success: false, message: 'An institution session is required.' });
    return null;
  }
  return id;
};

const decryptPlatformSecret = (encrypted: string): string => {
  const keyHex = process.env.PLATFORM_CONFIG_ENCRYPTION_KEY;
  if (!keyHex || !/^[0-9a-f]{64}$/i.test(keyHex)) {
    throw new Error('Platform payment encryption is not configured. Set PLATFORM_CONFIG_ENCRYPTION_KEY.');
  }
  const [version, ivText, tagText, ciphertextText] = encrypted.split(':');
  if (version !== 'v1' || !ivText || !tagText || !ciphertextText) {
    throw new Error('The platform Razorpay secret has an invalid encrypted format.');
  }
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), Buffer.from(ivText, 'base64'));
  decipher.setAuthTag(Buffer.from(tagText, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, 'base64')),
    decipher.final(),
  ]).toString('utf8');
};

const getPlatformGateway = async (): Promise<{ keyId: string; secret: string }> => {
  const result = await pool.query<GatewayRow>(
    `SELECT key_id, secret_enc, is_active
     FROM public.platform_payment_gateway_accounts
     WHERE provider = 'razorpay' AND is_active = true
     LIMIT 1`
  );
  const gateway = result.rows[0];
  if (!gateway) throw new Error('Platform Razorpay payments are not configured or active.');
  return { keyId: gateway.key_id, secret: decryptPlatformSecret(gateway.secret_enc) };
};

const toMinorUnits = (amount: string, currency: string): number => {
  const exponent = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']).has(currency)
    ? 0
    : new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']).has(currency) ? 3 : 2;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(amount);
  if (!match) throw new Error('This pricing tier has an invalid amount.');
  const fraction = match[2] || '';
  if (fraction.length > exponent && /[1-9]/.test(fraction.slice(exponent))) {
    throw new Error('This pricing tier amount has unsupported precision.');
  }
  const scale = 10n ** BigInt(exponent);
  const minor = BigInt(match[1]!) * scale + BigInt((fraction.slice(0, exponent) + '0'.repeat(exponent)).slice(0, exponent) || '0');
  if (minor <= 0n || minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('This pricing tier amount is invalid.');
  return Number(minor);
};

const currencyExponent = (currency: string): number =>
  new Set(['BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']).has(currency.toUpperCase())
    ? 0
    : new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']).has(currency.toUpperCase()) ? 3 : 2;

const fromMinorUnits = (amount: number, currency: string): string => {
  const exponent = currencyExponent(currency);
  return (amount / (10 ** exponent)).toFixed(exponent);
};

const splitAmount = (amount: number, count: number): number[] => {
  const base = Math.floor(amount / count);
  const remainder = amount % count;
  return Array.from({ length: count }, (_value, index) => base + (index < remainder ? 1 : 0));
};

const getNextInstallmentNumber = async (
  connection: PoolClient,
  planId: string
): Promise<number | null> => {
  const result = await connection.query<{ installment_number: number }>(
    `SELECT installment_number
     FROM public.platform_billing_payments
     WHERE package_plan_id = $1::uuid AND status <> 'paid'
     ORDER BY installment_number
     LIMIT 1`,
    [planId]
  );
  return result.rows[0]?.installment_number ?? null;
};

const hasOpenPackagePlan = async (instituteId: string): Promise<boolean> => {
  const result = await pool.query(
    `SELECT 1
     FROM public.platform_package_payment_plans
     WHERE institute_id = $1::uuid AND status IN ('pending', 'active')
     LIMIT 1`,
    [instituteId]
  );
  return result.rows.length > 0;
};

const getRazorpayOrder = async (
  gateway: { keyId: string; secret: string },
  amount: number,
  currency: string,
  receipt: string,
  notes: Record<string, string>
): Promise<string> => {
  const auth = Buffer.from(`${gateway.keyId}:${gateway.secret}`).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, currency, receipt, notes }),
  });
  const data = await response.json() as { id?: string; error?: { description?: string } };
  if (!response.ok || !data.id) {
    throw new Error(data.error?.description || 'Razorpay could not create the payment order.');
  }
  return data.id;
};

const createPlanAndInvoices = async (
  connection: PoolClient,
  args: {
    instituteId: string;
    tier: PricingTier;
    current: CurrentSubscription | null;
    installmentCount: number;
    totalMinor: number;
    tierPriceMinor: number;
    creditMinor: number;
    firstPaymentMethod: 'package_razorpay' | 'package_offline';
    firstOrderId?: string;
  }
): Promise<{ planId: string; firstInvoiceId: string; firstInvoiceNumber: string }> => {
  const planId = randomUUID();
  const currency = args.tier.currency.toUpperCase();
  const planAmounts = splitAmount(args.totalMinor, args.installmentCount);
  const planPayload = {
    id: planId,
    institute_id: args.instituteId,
    pricing_tier_id: args.tier.id,
    source_subscription_id: args.current?.id ?? null,
    installment_count: args.installmentCount,
    total_amount: fromMinorUnits(args.totalMinor, currency),
    tier_price_minor: args.tierPriceMinor,
    credit_minor: args.creditMinor,
    currency,
  };
  await connection.query(
    `INSERT INTO public.platform_package_payment_plans
       (id, institute_id, pricing_tier_id, source_subscription_id, installment_count,
        total_amount, tier_price_minor, credit_minor, currency, status)
     SELECT record.id::uuid, record.institute_id::uuid, record.pricing_tier_id::uuid,
            record.source_subscription_id::uuid, record.installment_count::smallint,
            record.total_amount::numeric, record.tier_price_minor::bigint,
            record.credit_minor::bigint, record.currency::varchar, 'pending'
     FROM jsonb_to_record($1::jsonb) AS record(
       id text, institute_id text, pricing_tier_id text, source_subscription_id text,
       installment_count integer, total_amount text, tier_price_minor bigint,
       credit_minor bigint, currency text
     )`,
    [JSON.stringify(planPayload)]
  );

  const invoices = planAmounts.map((amount, index) => {
    const installmentNumber = index + 1;
    const invoiceId = randomUUID();
    const invoiceNumber = `UPG-${planId.slice(0, 8).toUpperCase()}-${String(installmentNumber).padStart(2, '0')}`;
    const paymentMethod = installmentNumber === 1
      ? args.firstPaymentMethod
      : 'package_installment';
    const referenceNumber = installmentNumber === 1 ? args.firstOrderId ?? null : null;
    return {
      id: invoiceId,
      institute_id: args.instituteId,
      subscription_id: args.current?.id ?? null,
      package_plan_id: planId,
      installment_number: installmentNumber,
      invoice_number: invoiceNumber,
      amount: fromMinorUnits(amount, currency),
      currency,
      payment_method: paymentMethod,
      reference_number: referenceNumber,
      month_offset: installmentNumber - 1,
      notes: JSON.stringify({
        purpose: 'package_upgrade',
        plan_id: planId,
        pricing_tier_id: args.tier.id,
        installment_number: installmentNumber,
        installment_count: args.installmentCount,
      }),
    };
  });
  await connection.query(
    `INSERT INTO public.platform_billing_payments
       (id, institute_id, subscription_id, package_plan_id, installment_number,
        invoice_number, amount, currency, status, payment_method, reference_number,
        due_date, notes)
     SELECT record.id::uuid, record.institute_id::uuid, record.subscription_id::uuid,
            record.package_plan_id::uuid, record.installment_number::smallint,
            record.invoice_number::text, record.amount::numeric, record.currency::varchar,
            'pending', record.payment_method::varchar, record.reference_number::text,
            CURRENT_DATE + (record.month_offset * INTERVAL '1 month'), record.notes
     FROM jsonb_to_recordset($1::jsonb) AS record(
       id text, institute_id text, subscription_id text, package_plan_id text,
       installment_number integer, invoice_number text, amount text, currency text,
       payment_method text, reference_number text, month_offset integer, notes text
     )`,
    [JSON.stringify(invoices)]
  );
  const firstInvoice = invoices[0];
  if (!firstInvoice) throw new Error('The first package invoice could not be created.');
  return { planId, firstInvoiceId: firstInvoice.id, firstInvoiceNumber: firstInvoice.invoice_number };
};

const getMonthlyPrice = (tier: Pick<PricingTier, 'amount' | 'billing_interval'>): number => {
  const months = tier.billing_interval === 'yearly' ? 12 : tier.billing_interval === 'quarterly' ? 3 : 1;
  return Number(tier.amount) / months;
};

const isUpgrade = (next: PricingTier, current: Pick<CurrentSubscription, 'sort_order' | 'amount' | 'billing_interval'>): boolean =>
  next.sort_order > current.sort_order ||
  (next.sort_order === current.sort_order && getMonthlyPrice(next) > getMonthlyPrice(current));

const getCurrentSubscription = async (instituteId: string): Promise<CurrentSubscription | null> => {
  const result = await pool.query<CurrentSubscription>(
    `SELECT s.id, s.pricing_tier_id, s.status, s.starts_at, s.ends_at,
            tier.name, tier.amount::text, tier.currency, tier.billing_interval, tier.sort_order
     FROM public.platform_subscriptions AS s
     JOIN public.platform_pricing_tiers AS tier ON tier.id = s.pricing_tier_id
     WHERE s.institute_id = $1::uuid LIMIT 1`,
    [instituteId]
  );
  return result.rows[0] || null;
};

const getRemainingCreditMinor = (current: CurrentSubscription | null, targetCurrency: string, now = Date.now()): number => {
  if (!current || current.status !== 'active' || current.currency.toUpperCase() !== targetCurrency) return 0;
  const startsAt = current.starts_at ? new Date(current.starts_at).getTime() : Number.NaN;
  const endsAt = current.ends_at ? new Date(current.ends_at).getTime() : Number.NaN;
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= now || endsAt <= startsAt) return 0;
  const currentPrice = toMinorUnits(current.amount, targetCurrency);
  return Math.max(0, Math.round(currentPrice * Math.min(1, (endsAt - now) / (endsAt - startsAt))));
};

const activateSubscriptionForPlan = async (
  connection: PoolClient,
  plan: PackagePlan
): Promise<string> => {
  const tierResult = await connection.query<PricingTier>(
    `SELECT id, name, amount::text, currency, billing_interval, sort_order
     FROM public.platform_pricing_tiers WHERE id = $1::uuid FOR UPDATE`,
    [plan.pricing_tier_id]
  );
  const tier = tierResult.rows[0];
  if (!tier || tier.currency.toUpperCase() !== plan.currency.toUpperCase()) {
    throw new Error('The selected package no longer matches this payment plan.');
  }
  const tierPriceMinor = toMinorUnits(tier.amount, tier.currency);
  const totalMinor = toMinorUnits(plan.total_amount, plan.currency);
  const creditMinor = Number(plan.credit_minor);
  if (
    tierPriceMinor !== Number(plan.tier_price_minor) ||
    tierPriceMinor - creditMinor !== totalMinor
  ) {
    throw new Error('The selected package price changed after this payment plan was created.');
  }
  const previous = await connection.query<CurrentSubscription>(
    `SELECT s.id, s.pricing_tier_id, s.status, s.starts_at, s.ends_at,
            old_tier.name, old_tier.amount::text, old_tier.currency,
            old_tier.billing_interval, old_tier.sort_order
     FROM public.platform_subscriptions AS s
     JOIN public.platform_pricing_tiers AS old_tier ON old_tier.id = s.pricing_tier_id
     WHERE s.institute_id = $1::uuid FOR UPDATE OF s`,
    [plan.institute_id]
  );
  const current = previous.rows[0] || null;
  if ((current?.id ?? null) !== plan.source_subscription_id) {
    throw new Error('Your package changed while this payment was awaiting verification. Contact platform support.');
  }
  if (current && ['active', 'trial'].includes(current.status) && !isUpgrade(tier, current)) {
    throw new Error('You can only select a package higher than your current package.');
  }
  const endDateCase = tier.billing_interval === 'monthly' ? "CURRENT_DATE + INTERVAL '1 month'"
    : tier.billing_interval === 'quarterly' ? "CURRENT_DATE + INTERVAL '3 months'"
    : tier.billing_interval === 'yearly' ? "CURRENT_DATE + INTERVAL '1 year'" : 'NULL';
  await connection.query(
    `INSERT INTO public.platform_subscriptions (institute_id, pricing_tier_id, status, starts_at, ends_at, trial_ends_at)
     VALUES ($1::uuid, $2::uuid, 'active', CURRENT_DATE, ${endDateCase}, NULL)
     ON CONFLICT (institute_id) DO UPDATE SET pricing_tier_id = EXCLUDED.pricing_tier_id,
       status = 'active', starts_at = CURRENT_DATE, ends_at = EXCLUDED.ends_at,
       trial_ends_at = NULL, updated_at = CURRENT_TIMESTAMP`,
    [plan.institute_id, tier.id]
  );
  return tier.name;
};

const getCurrent = async (req: Request, res: Response): Promise<void> => {
  const instituteId = getInstituteId(req, res);
  if (!instituteId) return;
  try {
    res.json({ success: true, data: await getCurrentSubscription(instituteId) });
  } catch {
    res.status(500).json({ success: false, message: 'Unable to load the current package.' });
  }
};

const createInstallmentOrder = async (req: Request, res: Response, instituteId: string): Promise<void> => {
  const { pricing_tier_id: pricingTierId, installment_count: installmentCount, payment_id: paymentId } = req.body as {
    pricing_tier_id?: string;
    installment_count: number;
    payment_id?: string;
  };
  const gateway = await getPlatformGateway();

  if (paymentId) {
    const invoiceResult = await pool.query<PackageInstallment & {
      plan_id: string | null;
      plan_status: string | null;
      package_name: string;
      reference_number: string | null;
      notes: string | null;
    }>(
      `SELECT payment.id, payment.invoice_number, payment.amount::text, payment.currency,
              payment.status, payment.payment_method, payment.due_date::text,
              payment.installment_number, COALESCE(plan.installment_count, 1) AS installment_count,
              proof.status AS proof_status, proof.review_note, plan.id AS plan_id,
              plan.status AS plan_status, tier.name AS package_name, payment.reference_number,
              payment.notes
       FROM public.platform_billing_payments AS payment
       LEFT JOIN public.platform_package_payment_plans AS plan ON plan.id = payment.package_plan_id
       LEFT JOIN public.platform_pricing_tiers AS tier
         ON tier.id = CASE
           WHEN payment.notes LIKE '{"purpose":"package_upgrade"%' THEN
             (payment.notes::jsonb->>'pricing_tier_id')::uuid
           ELSE plan.pricing_tier_id
         END
       LEFT JOIN public.platform_billing_payment_proofs AS proof ON proof.payment_id = payment.id
       WHERE payment.id = $1::uuid AND payment.institute_id = $2::uuid`,
      [paymentId, instituteId]
    );
    const invoice = invoiceResult.rows[0];
    if (!invoice) {
      res.status(404).json({ success: false, message: 'The package installment was not found.' });
      return;
    }
    if (invoice.status !== 'pending') {
      res.status(409).json({ success: false, message: 'This package installment is no longer payable.' });
      return;
    }
    if (invoice.plan_id && !['active', 'pending'].includes(invoice.plan_status || '')) {
      res.status(409).json({ success: false, message: 'This package installment is no longer payable.' });
      return;
    }
    if (!invoice.plan_id) {
      if (invoice.payment_method !== 'razorpay' || !invoice.reference_number || !invoice.package_name) {
        res.status(409).json({ success: false, message: 'This legacy package payment cannot be resumed. Contact platform support.' });
        return;
      }
      res.json({
        success: true,
        data: {
          key_id: gateway.keyId,
          order_id: invoice.reference_number,
          amount: toMinorUnits(invoice.amount, invoice.currency),
          currency: invoice.currency,
          invoice_number: invoice.invoice_number,
          package_name: invoice.package_name,
        },
      });
      return;
    }
    if (invoice.proof_status === 'pending') {
      res.status(409).json({ success: false, message: 'Your offline payment proof is awaiting platform admin verification.' });
      return;
    }
    const connection = await pool.connect();
    let nextInstallment: number | null;
    try {
      nextInstallment = await getNextInstallmentNumber(connection, invoice.plan_id);
    } finally {
      connection.release();
    }
    if (nextInstallment !== invoice.installment_number) {
      res.status(409).json({ success: false, message: 'Pay or verify the previous installment before paying this one.' });
      return;
    }
    if (invoice.payment_method === 'package_razorpay' && invoice.reference_number) {
      res.json({
        success: true,
        data: {
          key_id: gateway.keyId,
          order_id: invoice.reference_number,
          amount: toMinorUnits(invoice.amount, invoice.currency),
          currency: invoice.currency,
          invoice_number: invoice.invoice_number,
          package_name: invoice.package_name,
        },
      });
      return;
    }

    const amount = toMinorUnits(invoice.amount, invoice.currency);
    const orderId = await getRazorpayOrder(gateway, amount, invoice.currency, invoice.invoice_number, {
      institute_id: instituteId,
      package_plan_id: invoice.plan_id,
      installment_number: String(invoice.installment_number),
    });
    const updated = await pool.query(
      `UPDATE public.platform_billing_payments
       SET payment_method = 'package_razorpay', reference_number = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::uuid AND institute_id = $3::uuid AND status = 'pending'
         AND payment_method <> 'package_razorpay'
         AND NOT EXISTS (
           SELECT 1 FROM public.platform_billing_payment_proofs
           WHERE payment_id = $1::uuid AND status = 'pending'
         )`,
      [paymentId, orderId, instituteId]
    );
    if (updated.rowCount !== 1) {
      res.status(409).json({ success: false, message: 'This installment changed while payment was being prepared. Refresh and try again.' });
      return;
    }
    res.status(201).json({
      success: true,
      data: {
        key_id: gateway.keyId,
        order_id: orderId,
        amount,
        currency: invoice.currency,
        invoice_number: invoice.invoice_number,
        package_name: invoice.package_name,
      },
    });
    return;
  }

  if (!pricingTierId) {
    res.status(400).json({ success: false, message: 'A pricing package is required.' });
    return;
  }
  if (await hasOpenPackagePlan(instituteId)) {
    res.status(409).json({ success: false, message: 'Finish or settle your current package payment plan before starting another package purchase.' });
    return;
  }
  const [tierResult, current] = await Promise.all([
    pool.query<PricingTier>(
      `SELECT id, name, amount::text, currency, billing_interval, sort_order
       FROM public.platform_pricing_tiers WHERE id = $1::uuid AND is_active = true LIMIT 1`,
      [pricingTierId]
    ),
    getCurrentSubscription(instituteId),
  ]);
  const tier = tierResult.rows[0];
  if (!tier) {
    res.status(404).json({ success: false, message: 'This pricing package is unavailable.' });
    return;
  }
  const currency = tier.currency.toUpperCase();
  if (current && ['active', 'trial'].includes(current.status) && !isUpgrade(tier, current)) {
    res.status(400).json({ success: false, message: 'You can only select a package higher than your current package.' });
    return;
  }
  const tierPriceMinor = toMinorUnits(tier.amount, currency);
  const creditMinor = getRemainingCreditMinor(current, currency);
  const totalMinor = Math.max(0, tierPriceMinor - creditMinor);
  if (totalMinor === 0) {
    res.status(400).json({ success: false, message: 'The remaining package credit covers the full upgrade price. Contact support to apply this upgrade.' });
    return;
  }
  if (totalMinor < installmentCount) {
    res.status(400).json({ success: false, message: 'This package amount is too small for the selected number of installments.' });
    return;
  }
  const firstAmount = splitAmount(totalMinor, installmentCount)[0]!;
  const invoiceNumber = `UPG-${randomUUID().slice(0, 8).toUpperCase()}-01`;
  const orderId = await getRazorpayOrder(gateway, firstAmount, currency, invoiceNumber, {
    institute_id: instituteId,
    pricing_tier_id: tier.id,
    installment_count: String(installmentCount),
  });
  const connection = await pool.connect();
  try {
    await connection.query('BEGIN');
    const plan = await createPlanAndInvoices(connection, {
      instituteId,
      tier,
      current,
      installmentCount,
      totalMinor,
      tierPriceMinor,
      creditMinor,
      firstPaymentMethod: 'package_razorpay',
      firstOrderId: orderId,
    });
    await connection.query(
      'UPDATE public.platform_billing_payments SET invoice_number = $2 WHERE id = $1::uuid',
      [plan.firstInvoiceId, invoiceNumber]
    );
    await connection.query('COMMIT');
  } catch (error: unknown) {
    await connection.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
  const notificationCreated = await createPlatformNotification({
    title: 'Package payment started',
    message: `An institution started checkout for the ${tier.name} package.`,
    type: 'info',
  });
  res.status(201).json({
    success: true,
    ...(notificationCreated
      ? {}
      : { warning: 'The payment started, but its platform notification could not be recorded.' }),
    data: {
      key_id: gateway.keyId,
      order_id: orderId,
      amount: firstAmount,
      currency,
      invoice_number: invoiceNumber,
      package_name: tier.name,
      credit_amount: creditMinor / (10 ** currencyExponent(currency)),
    },
  });
};

const createOrder = async (req: Request, res: Response): Promise<void> => {
  const instituteId = getInstituteId(req, res);
  if (!instituteId) return;
  try {
    await createInstallmentOrder(req, res, instituteId);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to start package payment.';
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (code && code !== '23505') logger.error({ code, message }, 'Package payment order creation failed');
    const status = code === '23505' ? 409 : code ? 500 : /not configured|not active|encryption is not configured/i.test(message) ? 503 : 502;
    res.status(status).json({
      success: false,
      message: code === '23505'
        ? 'A package payment plan is already open for this institute.'
        : code
          ? 'Unable to start package payment.'
          : message,
    });
  }
};

const parsePaymentProof = (dataUrl: string): { contentType: string; base64: string } => {
  const match = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(dataUrl);
  if (!match) throw new Error('Upload a JPG, PNG, WEBP, or PDF payment proof.');
  const contentType = match[1]!.toLowerCase();
  const base64 = match[2]!;
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024 || bytes.toString('base64') !== base64) {
    throw new Error('Payment proof must be a valid file no larger than 5 MB.');
  }
  const validSignature = contentType === 'application/pdf'
    ? bytes.subarray(0, 5).toString('ascii') === '%PDF-'
    : contentType === 'image/png'
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : contentType === 'image/jpeg'
        ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
          bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  if (!validSignature) throw new Error('The uploaded file does not match its declared file type.');
  return { contentType, base64 };
};

const savePaymentProof = async (
  connection: PoolClient,
  paymentId: string,
  fileName: string,
  contentType: string,
  base64: string
): Promise<void> => {
  const safeFileName = fileName.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 255) || 'payment-proof';
  await connection.query(
    `INSERT INTO public.platform_billing_payment_proofs
       (id, payment_id, file_name, content_type, data_base64, status)
     SELECT record.id::uuid, record.payment_id::uuid, record.file_name::varchar,
            record.content_type::varchar, record.data_base64::text, 'pending'
     FROM jsonb_to_record($1::jsonb) AS record(
       id text, payment_id text, file_name text, content_type text, data_base64 text
     )
     WHERE true
     ON CONFLICT (payment_id) DO UPDATE
       SET file_name = EXCLUDED.file_name,
           content_type = EXCLUDED.content_type,
           data_base64 = EXCLUDED.data_base64,
           status = 'pending',
           review_note = NULL,
           submitted_at = CURRENT_TIMESTAMP,
           reviewed_at = NULL,
           reviewed_by = NULL
     WHERE public.platform_billing_payment_proofs.status = 'rejected'`,
    [JSON.stringify({ id: randomUUID(), payment_id: paymentId, file_name: safeFileName, content_type: contentType, data_base64: base64 })]
  );
};

const submitOfflinePayment = async (req: Request, res: Response): Promise<void> => {
  const instituteId = getInstituteId(req, res);
  if (!instituteId) return;
  const body = req.body as {
    pricing_tier_id?: string;
    payment_id?: string;
    installment_count: number;
    file_name: string;
    proof_data_url: string;
  };
  let connection: PoolClient | undefined;
  let proof: { contentType: string; base64: string };
  try {
    proof = parsePaymentProof(body.proof_data_url);
  } catch (error: unknown) {
    res.status(400).json({
      success: false,
      message: error instanceof Error ? error.message : 'Upload a valid payment proof file.',
    });
    return;
  }
  try {
    connection = await pool.connect();
    await connection.query('BEGIN');

    if (body.payment_id) {
      const invoiceResult = await connection.query<PackageInstallment & {
        plan_id: string;
        plan_status: string;
        reference_number: string | null;
      }>(
        `SELECT payment.id, payment.invoice_number, payment.amount::text, payment.currency,
                payment.status, payment.payment_method, payment.due_date::text,
                payment.installment_number, plan.installment_count, proof.status AS proof_status,
                proof.review_note, plan.id AS plan_id, plan.status AS plan_status,
                payment.reference_number
         FROM public.platform_billing_payments AS payment
         JOIN public.platform_package_payment_plans AS plan ON plan.id = payment.package_plan_id
         LEFT JOIN public.platform_billing_payment_proofs AS proof ON proof.payment_id = payment.id
         WHERE payment.id = $1::uuid AND payment.institute_id = $2::uuid
         FOR UPDATE OF payment`,
        [body.payment_id, instituteId]
      );
      const invoice = invoiceResult.rows[0];
      if (!invoice) throw new Error('The package installment was not found.');
      if (invoice.status !== 'pending' || !['active', 'pending'].includes(invoice.plan_status)) {
        res.status(409).json({ success: false, message: 'This package installment is no longer payable.' });
        await connection.query('ROLLBACK');
        return;
      }
      if (invoice.payment_method === 'package_razorpay' && invoice.reference_number) {
        res.status(409).json({ success: false, message: 'A Razorpay checkout is already open for this installment. Complete it or contact support before switching methods.' });
        await connection.query('ROLLBACK');
        return;
      }
      if (invoice.proof_status === 'pending') {
        res.status(409).json({ success: false, message: 'Your payment proof is already awaiting platform admin verification.' });
        await connection.query('ROLLBACK');
        return;
      }
      const nextInstallment = await getNextInstallmentNumber(connection, invoice.plan_id);
      if (nextInstallment !== invoice.installment_number) {
        res.status(409).json({ success: false, message: 'Pay or verify the previous installment before submitting this one.' });
        await connection.query('ROLLBACK');
        return;
      }
      await savePaymentProof(connection, invoice.id, body.file_name, proof.contentType, proof.base64);
      await connection.query(
        `UPDATE public.platform_billing_payments
         SET payment_method = 'package_offline', updated_at = CURRENT_TIMESTAMP
         WHERE id = $1::uuid`,
        [invoice.id]
      );
      await connection.query('COMMIT');
      res.status(201).json({ success: true, message: 'Payment proof submitted and is awaiting platform admin verification.' });
      return;
    }

    if (!body.pricing_tier_id) throw new Error('A pricing package is required.');
    const openPlan = await connection.query(
      `SELECT 1 FROM public.platform_package_payment_plans
       WHERE institute_id = $1::uuid AND status IN ('pending', 'active') LIMIT 1`,
      [instituteId]
    );
    if (openPlan.rows.length > 0) {
      res.status(409).json({ success: false, message: 'Finish or settle your current package payment plan before starting another package purchase.' });
      await connection.query('ROLLBACK');
      return;
    }
    const [tierResult, current] = await Promise.all([
      connection.query<PricingTier>(
        `SELECT id, name, amount::text, currency, billing_interval, sort_order
         FROM public.platform_pricing_tiers WHERE id = $1::uuid AND is_active = true LIMIT 1`,
        [body.pricing_tier_id]
      ),
      getCurrentSubscription(instituteId),
    ]);
    const tier = tierResult.rows[0];
    if (!tier) {
      res.status(404).json({ success: false, message: 'This pricing package is unavailable.' });
      await connection.query('ROLLBACK');
      return;
    }
    if (current && ['active', 'trial'].includes(current.status) && !isUpgrade(tier, current)) {
      res.status(400).json({ success: false, message: 'You can only select a package higher than your current package.' });
      await connection.query('ROLLBACK');
      return;
    }
    const currency = tier.currency.toUpperCase();
    const tierPriceMinor = toMinorUnits(tier.amount, currency);
    const creditMinor = getRemainingCreditMinor(current, currency);
    const totalMinor = Math.max(0, tierPriceMinor - creditMinor);
    if (totalMinor === 0) {
      res.status(400).json({ success: false, message: 'The remaining package credit covers the full upgrade price. Contact support to apply this upgrade.' });
      await connection.query('ROLLBACK');
      return;
    }
    if (totalMinor < body.installment_count) {
      res.status(400).json({ success: false, message: 'This package amount is too small for the selected number of installments.' });
      await connection.query('ROLLBACK');
      return;
    }
    const plan = await createPlanAndInvoices(connection, {
      instituteId,
      tier,
      current,
      installmentCount: body.installment_count,
      totalMinor,
      tierPriceMinor,
      creditMinor,
      firstPaymentMethod: 'package_offline',
    });
    await savePaymentProof(connection, plan.firstInvoiceId, body.file_name, proof.contentType, proof.base64);
    await connection.query('COMMIT');
    res.status(201).json({
      success: true,
      message: body.installment_count === 1
        ? 'Payment proof submitted and is awaiting platform admin verification.'
        : `The ${body.installment_count}-installment plan was created. Your first payment proof is awaiting platform admin verification.`,
    });
  } catch (error: unknown) {
    await connection?.query('ROLLBACK').catch(() => undefined);
    const message = error instanceof Error ? error.message : 'Unable to submit offline payment proof.';
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (code && code !== '23505') logger.error({ code, message }, 'Package offline payment submission failed');
    const status = code === '23505' ? 409 : 500;
    res.status(status).json({
      success: false,
      message: code === '23505'
        ? 'A package payment plan is already open for this institute.'
        : 'Unable to submit offline payment proof.',
    });
  } finally {
    connection?.release();
  }
};

const getInstallments = async (req: Request, res: Response): Promise<void> => {
  const instituteId = getInstituteId(req, res);
  if (!instituteId) return;
  try {
    const result = await pool.query<PackageInstallment & { package_name: string }>(
      `SELECT payment.id, payment.invoice_number, payment.amount::text, payment.currency,
              payment.status, payment.payment_method, payment.due_date::text,
              payment.installment_number, plan.id AS plan_id, plan.installment_count,
              proof.status AS proof_status, proof.review_note, tier.name AS package_name
       FROM public.platform_billing_payments AS payment
       JOIN public.platform_package_payment_plans AS plan ON plan.id = payment.package_plan_id
       JOIN public.platform_pricing_tiers AS tier ON tier.id = plan.pricing_tier_id
       LEFT JOIN public.platform_billing_payment_proofs AS proof ON proof.payment_id = payment.id
       WHERE payment.institute_id = $1::uuid AND plan.status <> 'cancelled'
       ORDER BY plan.created_at DESC, payment.installment_number
       LIMIT 60`,
      [instituteId]
    );
    const legacyResult = await pool.query<PackageInstallment & { package_name: string }>(
      `SELECT payment.id, 'legacy-' || payment.id::text AS plan_id,
              payment.invoice_number, payment.amount::text, payment.currency,
              payment.status, payment.payment_method, payment.due_date::text,
              1 AS installment_number, 1 AS installment_count,
              NULL::text AS proof_status, NULL::text AS review_note,
              tier.name AS package_name
       FROM public.platform_billing_payments AS payment
       JOIN public.platform_pricing_tiers AS tier
         ON tier.id = CASE
           WHEN payment.notes LIKE '{"purpose":"package_upgrade"%' THEN
             (payment.notes::jsonb->>'pricing_tier_id')::uuid
           ELSE NULL
         END
       WHERE payment.institute_id = $1::uuid
         AND payment.package_plan_id IS NULL
         AND payment.payment_method = 'razorpay'
         AND payment.notes LIKE '{"purpose":"package_upgrade"%'
       ORDER BY payment.created_at DESC
       LIMIT 60`,
      [instituteId]
    );
    res.json({ success: true, data: [...result.rows, ...legacyResult.rows] });
  } catch {
    res.status(500).json({ success: false, message: 'Unable to load package payment history.' });
  }
};

const verifyPayment = async (req: Request, res: Response): Promise<void> => {
  const instituteId = getInstituteId(req, res);
  if (!instituteId) return;
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body as {
    razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
  };
  let client: PoolClient | undefined;
  try {
    const gateway = await getPlatformGateway();
    const expectedSignature = createHmac('sha256', gateway.secret).update(`${orderId}|${paymentId}`).digest();
    const receivedSignature = Buffer.from(signature, 'hex');
    if (receivedSignature.length !== expectedSignature.length || !timingSafeEqual(receivedSignature, expectedSignature)) {
      res.status(400).json({ success: false, message: 'Razorpay payment signature verification failed.' });
      return;
    }

    const pendingResult = await pool.query<BillingPayment>(
      `SELECT id, amount::text, currency, status, notes, package_plan_id, installment_number
       FROM public.platform_billing_payments
       WHERE institute_id = $1::uuid AND reference_number = $2 LIMIT 1`,
      [instituteId, orderId]
    );
    const pending = pendingResult.rows[0];
    if (!pending) {
      res.status(404).json({ success: false, message: 'The package payment order was not found.' });
      return;
    }
    if (pending.status === 'paid') {
      res.json({ success: true, message: 'This package payment has already been verified.' });
      return;
    }
    if (pending.status !== 'pending') {
      res.status(409).json({ success: false, message: 'This package payment is no longer pending.' });
      return;
    }
    const providerResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${gateway.keyId}:${gateway.secret}`).toString('base64')}` },
    });
    const providerPayment = await providerResponse.json() as { id?: string; order_id?: string; status?: string; amount?: number; currency?: string; error?: { description?: string } };
    const expectedAmount = toMinorUnits(pending.amount, pending.currency);
    if (!providerResponse.ok || providerPayment.id !== paymentId || providerPayment.order_id !== orderId ||
      providerPayment.status !== 'captured' || providerPayment.amount !== expectedAmount || providerPayment.currency !== pending.currency) {
      res.status(400).json({ success: false, message: providerPayment.error?.description || 'Razorpay has not confirmed this payment as captured.' });
      return;
    }
    const paymentNotes = JSON.parse(pending.notes || '{}') as { purpose?: string; pricing_tier_id?: string; source_subscription_id?: string | null; tier_price_minor?: number; credit_minor?: number };
    if (paymentNotes.purpose !== 'package_upgrade' || !paymentNotes.pricing_tier_id) {
      res.status(400).json({ success: false, message: 'The package payment details are incomplete.' });
      return;
    }

    client = await pool.connect();
    await client.query('BEGIN');
    const lockedPayment = await client.query<BillingPayment>(
      `SELECT id, amount::text, currency, status, notes, package_plan_id, installment_number
       FROM public.platform_billing_payments
       WHERE institute_id = $1::uuid AND reference_number = $2 FOR UPDATE`,
      [instituteId, orderId]
    );
    const currentPayment = lockedPayment.rows[0];
    if (!currentPayment) throw new Error('The package payment order was not found.');
    if (currentPayment.status === 'paid') {
      await client.query('COMMIT');
      res.json({ success: true, message: 'This package payment has already been verified.' });
      return;
    }
    if (currentPayment.status !== 'pending') throw new Error('This package payment is no longer pending.');

    if (currentPayment.package_plan_id) {
      const planResult = await client.query<PackagePlan>(
        `SELECT id, institute_id, pricing_tier_id, source_subscription_id, installment_count,
                total_amount::text, tier_price_minor::text, credit_minor::text, currency, status
         FROM public.platform_package_payment_plans
         WHERE id = $1::uuid AND institute_id = $2::uuid
         FOR UPDATE`,
        [currentPayment.package_plan_id, instituteId]
      );
      const plan = planResult.rows[0];
      const installmentNumber = currentPayment.installment_number;
      if (!plan || !installmentNumber) throw new Error('The package payment plan details are incomplete.');
      if (!['pending', 'active'].includes(plan.status)) throw new Error('This package payment plan is no longer active.');
      if (await getNextInstallmentNumber(client, plan.id) !== installmentNumber) {
        throw new Error('Pay or verify the previous installment before paying this one.');
      }

      let packageName = '';
      if (installmentNumber === 1) {
        if (plan.status !== 'pending') throw new Error('The package payment plan is already active.');
        packageName = await activateSubscriptionForPlan(client, plan);
      } else if (plan.status !== 'active') {
        throw new Error('The first installment must be verified before later installments can be paid.');
      }

      await client.query(
        `UPDATE public.platform_billing_payments
         SET status = 'paid', payment_method = 'package_razorpay', paid_at = CURRENT_DATE,
             notes = $2, updated_at = CURRENT_TIMESTAMP
         WHERE id = $1::uuid`,
        [currentPayment.id, JSON.stringify({ ...paymentNotes, razorpay_payment_id: paymentId })]
      );
      const remaining = await client.query(
        `SELECT 1 FROM public.platform_billing_payments
         WHERE package_plan_id = $1::uuid AND status <> 'paid' LIMIT 1`,
        [plan.id]
      );
      const planStatus = remaining.rows.length === 0 ? 'completed' : 'active';
      await client.query(
        `UPDATE public.platform_package_payment_plans
         SET status = $2, activated_at = COALESCE(activated_at, CURRENT_TIMESTAMP)
         WHERE id = $1::uuid`,
        [plan.id, planStatus]
      );
      await client.query('COMMIT');
      res.json({
        success: true,
        message: installmentNumber === 1
          ? `${packageName} package activated successfully.`
          : 'Installment payment verified successfully.',
      });
      return;
    }

    const tierResult = await client.query<PricingTier>(
      `SELECT id, name, amount::text, currency, billing_interval, sort_order FROM public.platform_pricing_tiers WHERE id = $1::uuid`,
      [paymentNotes.pricing_tier_id]
    );
    const tier = tierResult.rows[0];
    if (!tier || tier.currency.toUpperCase() !== currentPayment.currency ||
      toMinorUnits(tier.amount, tier.currency) - (paymentNotes.credit_minor ?? 0) !== expectedAmount ||
      toMinorUnits(tier.amount, tier.currency) !== paymentNotes.tier_price_minor) {
      throw new Error('The selected package no longer matches this payment.');
    }
    const previous = await client.query<CurrentSubscription>(
      `SELECT s.id, s.pricing_tier_id, s.status, s.starts_at, s.ends_at,
              old_tier.name, old_tier.amount::text, old_tier.currency,
              old_tier.billing_interval, old_tier.sort_order
       FROM public.platform_subscriptions AS s
       JOIN public.platform_pricing_tiers AS old_tier ON old_tier.id = s.pricing_tier_id
       WHERE s.institute_id = $1::uuid FOR UPDATE OF s`,
      [instituteId]
    );
    const current = previous.rows[0] || null;
    if ((current?.id ?? null) !== (paymentNotes.source_subscription_id ?? null)) {
      throw new Error('Your package changed while this payment was open. Please start the upgrade again.');
    }
    if (current && ['active', 'trial'].includes(current.status) && !isUpgrade(tier, current)) {
      throw new Error('You can only select a higher package than your current package.');
    }
    const endDateCase = tier.billing_interval === 'monthly' ? "CURRENT_DATE + INTERVAL '1 month'"
      : tier.billing_interval === 'quarterly' ? "CURRENT_DATE + INTERVAL '3 months'"
      : tier.billing_interval === 'yearly' ? "CURRENT_DATE + INTERVAL '1 year'" : 'NULL';
    await client.query(
      `INSERT INTO public.platform_subscriptions (institute_id, pricing_tier_id, status, starts_at, ends_at, trial_ends_at)
       VALUES ($1::uuid, $2::uuid, 'active', CURRENT_DATE, ${endDateCase}, NULL)
       ON CONFLICT (institute_id) DO UPDATE SET pricing_tier_id = EXCLUDED.pricing_tier_id,
         status = 'active', starts_at = CURRENT_DATE, ends_at = EXCLUDED.ends_at,
         trial_ends_at = NULL, updated_at = CURRENT_TIMESTAMP`,
      [instituteId, tier.id]
    );
    await client.query(
      `UPDATE public.platform_billing_payments
       SET status = 'paid', payment_method = 'razorpay', paid_at = CURRENT_DATE,
           notes = $2, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::uuid`,
      [currentPayment.id, JSON.stringify({ ...paymentNotes, razorpay_payment_id: paymentId })]
    );
    const notificationCreated = await createPlatformNotification({
      title: 'Package payment received',
      message: `${tier.name} package payment of ${currentPayment.currency} ${currentPayment.amount} was received.`,
      type: 'success',
    }, client);
    if (!notificationCreated) throw new Error('The package payment notification could not be recorded.');
    await client.query('COMMIT');
    res.json({ success: true, message: `${tier.name} package activated successfully.` });
  } catch (error: unknown) {
    await client?.query('ROLLBACK').catch(() => undefined);
    const message = error instanceof Error ? error.message : 'Unable to verify package payment.';
    res.status(502).json({ success: false, message });
  } finally {
    client?.release();
  }
};

type OfflineProofRecord = {
  invoice_number: string;
  amount: string;
  currency: string;
  installment_number: number;
  installment_count: number;
  package_name: string;
  file_name: string;
  content_type: string;
  data_base64: string;
  status: string;
  review_note: string | null;
};

const loadPackageOfflineProof = async (
  paymentId: string,
  instituteId: string | null
): Promise<OfflineProofRecord | null> => {
  const result = await pool.query<OfflineProofRecord>(
    `SELECT payment.invoice_number, payment.amount::text, payment.currency,
            payment.installment_number, plan.installment_count, tier.name AS package_name,
            proof.file_name, proof.content_type, proof.data_base64, proof.status, proof.review_note
     FROM public.platform_billing_payments AS payment
     JOIN public.platform_package_payment_plans AS plan ON plan.id = payment.package_plan_id
     JOIN public.platform_pricing_tiers AS tier ON tier.id = plan.pricing_tier_id
     JOIN public.platform_billing_payment_proofs AS proof ON proof.payment_id = payment.id
     WHERE payment.id = $1::uuid AND payment.payment_method = 'package_offline'
       AND ($2::uuid IS NULL OR payment.institute_id = $2::uuid)`,
    [paymentId, instituteId]
  );
  return result.rows[0] || null;
};

const sendPackageOfflineProof = (res: Response, proof: OfflineProofRecord): void => {
  const { data_base64: dataBase64, ...proofDetails } = proof;
  res.json({
    success: true,
    data: {
      ...proofDetails,
      proof_data_url: `data:${proof.content_type};base64,${dataBase64}`,
    },
  });
};

const getOfflineProof = async (req: Request, res: Response): Promise<void> => {
  const paymentId = String(req.params.id || '');
  if (!uuidPattern.test(paymentId)) {
    res.status(400).json({ success: false, message: 'A valid payment ID is required.' });
    return;
  }
  try {
    const proof = await loadPackageOfflineProof(paymentId, null);
    if (!proof) {
      res.status(404).json({ success: false, message: 'Offline package payment proof not found.' });
      return;
    }
    sendPackageOfflineProof(res, proof);
  } catch {
    res.status(500).json({ success: false, message: 'Unable to load payment proof.' });
  }
};

const getInstituteOfflineProof = async (req: Request, res: Response): Promise<void> => {
  const instituteId = getInstituteId(req, res);
  if (!instituteId) return;
  const paymentId = String(req.params.id || '');
  if (!uuidPattern.test(paymentId)) {
    res.status(400).json({ success: false, message: 'A valid payment ID is required.' });
    return;
  }
  try {
    const proof = await loadPackageOfflineProof(paymentId, instituteId);
    if (!proof) {
      res.status(404).json({ success: false, message: 'Offline package payment proof not found.' });
      return;
    }
    sendPackageOfflineProof(res, proof);
  } catch {
    res.status(500).json({ success: false, message: 'Unable to load payment proof.' });
  }
};

const reviewOfflinePayment = async (req: Request, res: Response): Promise<void> => {
  const paymentId = String(req.params.id || '');
  if (!uuidPattern.test(paymentId)) {
    res.status(400).json({ success: false, message: 'A valid payment ID is required.' });
    return;
  }
  const { decision, review_note: reviewNote } = req.body as { decision: 'approved' | 'rejected'; review_note?: string };
  const actorId = (req.user as { id?: unknown } | undefined)?.id;
  const reviewedBy = typeof actorId === 'string' && uuidPattern.test(actorId) ? actorId : null;
  let connection: PoolClient | undefined;
  try {
    connection = await pool.connect();
    await connection.query('BEGIN');
    const result = await connection.query<{
      id: string;
      institute_id: string;
      package_plan_id: string;
      installment_number: number;
      status: string;
      proof_status: string;
      plan_status: string;
    }>(
      `SELECT payment.id, payment.institute_id, payment.package_plan_id,
              payment.installment_number, payment.status, proof.status AS proof_status,
              plan.status AS plan_status
       FROM public.platform_billing_payments AS payment
       JOIN public.platform_package_payment_plans AS plan ON plan.id = payment.package_plan_id
       JOIN public.platform_billing_payment_proofs AS proof ON proof.payment_id = payment.id
       WHERE payment.id = $1::uuid AND payment.payment_method = 'package_offline'
       FOR UPDATE OF payment, plan, proof`,
      [paymentId]
    );
    const payment = result.rows[0];
    if (!payment) {
      await connection.query('ROLLBACK');
      res.status(404).json({ success: false, message: 'Offline package payment proof not found.' });
      return;
    }
    if (payment.status !== 'pending' || payment.proof_status !== 'pending') {
      await connection.query('ROLLBACK');
      res.status(409).json({ success: false, message: 'This payment proof has already been reviewed.' });
      return;
    }
    if (decision === 'rejected') {
      await connection.query(
        `UPDATE public.platform_billing_payment_proofs
         SET status = 'rejected', review_note = $2, reviewed_at = CURRENT_TIMESTAMP, reviewed_by = $3::uuid
         WHERE payment_id = $1::uuid`,
        [paymentId, reviewNote || null, reviewedBy]
      );
      await connection.query('COMMIT');
      res.json({ success: true, message: 'Payment proof rejected. The institute can upload a corrected proof.' });
      return;
    }

    const planResult = await connection.query<PackagePlan>(
      `SELECT id, institute_id, pricing_tier_id, source_subscription_id, installment_count,
              total_amount::text, tier_price_minor::text, credit_minor::text, currency, status
       FROM public.platform_package_payment_plans
       WHERE id = $1::uuid
       FOR UPDATE`,
      [payment.package_plan_id]
    );
    const plan = planResult.rows[0];
    if (!plan || !['pending', 'active'].includes(plan.status)) {
      throw new Error('This package payment plan is no longer active.');
    }
    if (await getNextInstallmentNumber(connection, plan.id) !== payment.installment_number) {
      throw new Error('Verify the previous installment before approving this payment.');
    }
    let packageName = '';
    if (payment.installment_number === 1) {
      if (plan.status !== 'pending') throw new Error('The package payment plan is already active.');
      packageName = await activateSubscriptionForPlan(connection, plan);
    } else if (plan.status !== 'active') {
      throw new Error('The first installment must be approved before later installments can be approved.');
    }

    await connection.query(
      `UPDATE public.platform_billing_payments
       SET status = 'paid', payment_method = 'package_offline', paid_at = CURRENT_DATE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1::uuid`,
      [paymentId]
    );
    await connection.query(
      `UPDATE public.platform_billing_payment_proofs
       SET status = 'approved', review_note = $2, reviewed_at = CURRENT_TIMESTAMP, reviewed_by = $3::uuid
       WHERE payment_id = $1::uuid`,
      [paymentId, reviewNote || null, reviewedBy]
    );
    const remaining = await connection.query(
      `SELECT 1 FROM public.platform_billing_payments
       WHERE package_plan_id = $1::uuid AND status <> 'paid' LIMIT 1`,
      [plan.id]
    );
    const planStatus = remaining.rows.length === 0 ? 'completed' : 'active';
    await connection.query(
      `UPDATE public.platform_package_payment_plans
       SET status = $2, activated_at = COALESCE(activated_at, CURRENT_TIMESTAMP)
       WHERE id = $1::uuid`,
      [plan.id, planStatus]
    );
    await connection.query('COMMIT');
    res.json({
      success: true,
      message: payment.installment_number === 1
        ? `${packageName} package activated successfully.`
        : 'Offline installment verified successfully.',
    });
  } catch (error: unknown) {
    await connection?.query('ROLLBACK').catch(() => undefined);
    const message = error instanceof Error ? error.message : 'Unable to review offline payment proof.';
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (code) logger.error({ code, message }, 'Package offline payment review failed');
    res.status(code ? 500 : 409).json({
      success: false,
      message: code ? 'Unable to review offline payment proof.' : message,
    });
  } finally {
    connection?.release();
  }
};

export default {
  createOrder,
  verifyPayment,
  getCurrent,
  getInstallments,
  getInstituteOfflineProof,
  submitOfflinePayment,
  getOfflineProof,
  reviewOfflinePayment,
};
