ALTER TABLE public.platform_billing_payments
    ADD COLUMN IF NOT EXISTS razorpay_order_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS razorpay_payment_id VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_billing_payments_razorpay_order
    ON public.platform_billing_payments (razorpay_order_id)
    WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_billing_payments_razorpay_payment
    ON public.platform_billing_payments (razorpay_payment_id)
    WHERE razorpay_payment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_platform_billing_payment_guard_razorpay_order()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'pending' AND OLD.razorpay_order_id IS NOT NULL THEN
            RAISE EXCEPTION 'A pending invoice with an active Razorpay order cannot be deleted.'
                USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
    END IF;

    IF OLD.razorpay_order_id IS NOT NULL AND OLD.status = 'pending' AND (
        NEW.institute_id IS DISTINCT FROM OLD.institute_id
        OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
        OR NEW.amount IS DISTINCT FROM OLD.amount
        OR NEW.currency IS DISTINCT FROM OLD.currency
        OR NEW.status IS DISTINCT FROM OLD.status
    ) THEN
        IF NOT (
            NEW.status = 'paid'
            AND NEW.razorpay_payment_id IS NOT NULL
            AND NEW.razorpay_payment_id IS DISTINCT FROM OLD.razorpay_payment_id
            AND NEW.institute_id IS NOT DISTINCT FROM OLD.institute_id
            AND NEW.invoice_number IS NOT DISTINCT FROM OLD.invoice_number
            AND NEW.amount IS NOT DISTINCT FROM OLD.amount
            AND NEW.currency IS NOT DISTINCT FROM OLD.currency
        ) THEN
            RAISE EXCEPTION 'Invoice details cannot be changed while its Razorpay order is pending.'
                USING ERRCODE = '23514';
        END IF;
    END IF;

    IF OLD.razorpay_payment_id IS NOT NULL AND (
        NEW.institute_id IS DISTINCT FROM OLD.institute_id
        OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number
        OR NEW.amount IS DISTINCT FROM OLD.amount
        OR NEW.currency IS DISTINCT FROM OLD.currency
    ) THEN
        RAISE EXCEPTION 'Invoice details cannot be changed after an online payment is recorded.'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_platform_billing_payment_guard_razorpay_order
    ON public.platform_billing_payments;

CREATE TRIGGER trg_platform_billing_payment_guard_razorpay_order
    BEFORE UPDATE OR DELETE ON public.platform_billing_payments
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_platform_billing_payment_guard_razorpay_order();
