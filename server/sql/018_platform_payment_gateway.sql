CREATE TABLE IF NOT EXISTS public.platform_payment_gateway_accounts (
    provider VARCHAR(30) PRIMARY KEY CHECK (provider = 'razorpay'),
    key_id VARCHAR(255) NOT NULL,
    secret_enc TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
