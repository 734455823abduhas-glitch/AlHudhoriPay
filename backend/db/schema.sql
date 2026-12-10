-- Al-Hudhori Pay (تطبيق الحذوري) - PostgreSQL Production Schema
-- Double-Entry Financial Ledger, Telecom Connectors, Deposits, Pricing, RBAC & Audit Logs
-- All monetary values stored in integer minor units (fils: 1 YER = 100 fils) to guarantee zero rounding drift.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone VARCHAR(20) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160),
    firebase_uid VARCHAR(128) UNIQUE,
    password_hash TEXT NOT NULL,
    pin_hash TEXT,
    price_region VARCHAR(16) NOT NULL DEFAULT 'SANAA' CHECK (price_region IN ('SANAA', 'ADEN')),
    custom_price_tier VARCHAR(64),
    is_phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BLOCKED', 'SUSPENDED')),
    block_reason TEXT,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_name VARCHAR(120) NOT NULL,
    device_id VARCHAR(128) NOT NULL,
    ip_address VARCHAR(64),
    token_hash TEXT NOT NULL,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE otp_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone VARCHAR(20) NOT NULL,
    purpose VARCHAR(32) NOT NULL CHECK (purpose IN ('REGISTER', 'RESET_PASSWORD', 'VERIFY_PHONE')),
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    is_used BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_staff (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(64) UNIQUE NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    role VARCHAR(32) NOT NULL CHECK (role IN ('SYSTEM_ADMIN', 'FINANCE_MANAGER', 'DEPOSIT_OFFICER', 'SUPPORT_AGENT', 'AUDITOR')),
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE ledger_accounts (
    id VARCHAR(128) PRIMARY KEY,
    account_type VARCHAR(24) NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE', 'EQUITY')),
    owner_user_id UUID REFERENCES users(id),
    label_ar VARCHAR(160) NOT NULL,
    currency VARCHAR(8) NOT NULL DEFAULT 'YER',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE wallets (
    user_id UUID PRIMARY KEY REFERENCES users(id),
    currency VARCHAR(8) NOT NULL DEFAULT 'YER',
    available_fils BIGINT NOT NULL DEFAULT 0 CHECK (available_fils >= 0),
    held_fils BIGINT NOT NULL DEFAULT 0 CHECK (held_fils >= 0),
    total_deposited_fils BIGINT NOT NULL DEFAULT 0 CHECK (total_deposited_fils >= 0),
    total_spent_fils BIGINT NOT NULL DEFAULT 0 CHECK (total_spent_fils >= 0),
    total_refunded_fils BIGINT NOT NULL DEFAULT 0 CHECK (total_refunded_fils >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable Double-Entry Journal Header
CREATE TABLE ledger_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_no VARCHAR(64) UNIQUE NOT NULL,
    tx_type VARCHAR(32) NOT NULL CHECK (tx_type IN ('DEPOSIT_CREDIT', 'RECHARGE_HOLD', 'RECHARGE_COMMIT', 'RECHARGE_REFUND', 'MANUAL_ADJUSTMENT', 'COMMISSION')),
    user_id UUID REFERENCES users(id),
    description_ar TEXT NOT NULL,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable Double-Entry Lines (Debits MUST equal Credits per transaction_id)
CREATE TABLE ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES ledger_transactions(id),
    account_id VARCHAR(128) NOT NULL REFERENCES ledger_accounts(id),
    entry_side VARCHAR(8) NOT NULL CHECK (entry_side IN ('DEBIT', 'CREDIT')),
    amount_fils BIGINT NOT NULL CHECK (amount_fils > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE idempotency_keys (
    idempotency_key VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    endpoint VARCHAR(64) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
    response_code INTEGER,
    response_body TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (idempotency_key, user_id, endpoint)
);

CREATE TABLE telecom_operators (
    code VARCHAR(24) PRIMARY KEY,
    name_ar VARCHAR(64) NOT NULL,
    name_en VARCHAR(64) NOT NULL,
    prefixes VARCHAR(64) NOT NULL,
    connector_mode VARCHAR(24) NOT NULL DEFAULT 'SANDBOX' CHECK (connector_mode IN ('SANDBOX', 'MANUAL_DISPATCH', 'OFFICIAL_API')),
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    min_amount_fils BIGINT NOT NULL DEFAULT 10000,
    max_amount_fils BIGINT NOT NULL DEFAULT 10000000,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE service_packages (
    id VARCHAR(64) PRIMARY KEY,
    operator_code VARCHAR(24) NOT NULL REFERENCES telecom_operators(code),
    category VARCHAR(24) NOT NULL CHECK (category IN ('BALANCE', 'INTERNET', 'CALLS')),
    period VARCHAR(24) NOT NULL CHECK (period IN ('INSTANT', 'DAILY', 'WEEKLY', 'MONTHLY', 'FEATURED')),
    name_ar VARCHAR(160) NOT NULL,
    description_ar TEXT NOT NULL,
    quota_label VARCHAR(64) NOT NULL,
    validity_label VARCHAR(64) NOT NULL,
    price_sanaa_fils BIGINT NOT NULL CHECK (price_sanaa_fils > 0),
    price_aden_fils BIGINT NOT NULL CHECK (price_aden_fils > 0),
    wholesale_cost_fils BIGINT NOT NULL CHECK (wholesale_cost_fils >= 0),
    commission_fils BIGINT NOT NULL DEFAULT 0 CHECK (commission_fils >= 0),
    discount_fils BIGINT NOT NULL DEFAULT 0 CHECK (discount_fils >= 0),
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE providers (
    id VARCHAR(64) PRIMARY KEY,
    name_ar VARCHAR(120) NOT NULL,
    provider_type VARCHAR(24) NOT NULL CHECK (provider_type IN ('WHOLESALER', 'AGGREGATOR_API', 'DIRECT_CARRIER')),
    adapter_key VARCHAR(48) NOT NULL,
    supported_operators VARCHAR(128) NOT NULL,
    priority INTEGER NOT NULL DEFAULT 100,
    balance_fils BIGINT NOT NULL DEFAULT 0,
    min_order_fils BIGINT NOT NULL DEFAULT 10000,
    max_order_fils BIGINT NOT NULL DEFAULT 10000000,
    cost_rate_bps INTEGER NOT NULL DEFAULT 9700,
    success_count INTEGER NOT NULL DEFAULT 0,
    failure_count INTEGER NOT NULL DEFAULT 0,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    api_endpoint TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE payment_methods (
    code VARCHAR(24) PRIMARY KEY,
    name_ar VARCHAR(64) NOT NULL,
    account_holder_name VARCHAR(120) NOT NULL,
    account_number VARCHAR(64) NOT NULL,
    instructions_ar TEXT NOT NULL,
    supports_webhook BOOLEAN NOT NULL DEFAULT FALSE,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE deposit_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_no VARCHAR(64) UNIQUE NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    method_code VARCHAR(24) NOT NULL REFERENCES payment_methods(code),
    amount_fils BIGINT NOT NULL CHECK (amount_fils > 0),
    provider_txn_ref VARCHAR(128) NOT NULL,
    receipt_image_uri TEXT,
    sender_note TEXT,
    status VARCHAR(24) NOT NULL DEFAULT 'UNDER_REVIEW' CHECK (status IN ('UNDER_REVIEW', 'APPROVED', 'REJECTED')),
    reviewed_by UUID REFERENCES admin_staff(id),
    verified_bank_ref VARCHAR(128),
    rejection_reason TEXT,
    ledger_tx_id UUID REFERENCES ledger_transactions(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ,
    UNIQUE (method_code, provider_txn_ref)
);

CREATE TABLE recharge_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_no VARCHAR(64) UNIQUE NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    operator_code VARCHAR(24) NOT NULL REFERENCES telecom_operators(code),
    package_id VARCHAR(64) REFERENCES service_packages(id),
    service_category VARCHAR(24) NOT NULL,
    target_phone VARCHAR(20) NOT NULL,
    price_region VARCHAR(16) NOT NULL,
    sell_price_fils BIGINT NOT NULL CHECK (sell_price_fils > 0),
    commission_fils BIGINT NOT NULL DEFAULT 0,
    discount_fils BIGINT NOT NULL DEFAULT 0,
    total_charged_fils BIGINT NOT NULL CHECK (total_charged_fils > 0),
    wholesale_cost_fils BIGINT NOT NULL CHECK (wholesale_cost_fils >= 0),
    net_profit_fils BIGINT NOT NULL,
    provider_id VARCHAR(64) REFERENCES providers(id),
    provider_dispatch_id VARCHAR(128),
    status VARCHAR(24) NOT NULL CHECK (status IN ('NEW', 'PROCESSING', 'SUCCESS', 'FAILED', 'PENDING', 'SETTLING', 'REFUNDED')),
    failure_reason TEXT,
    hold_ledger_tx_id UUID REFERENCES ledger_transactions(id),
    settle_ledger_tx_id UUID REFERENCES ledger_transactions(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, idempotency_key)
);

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id VARCHAR(64) NOT NULL,
    actor_role VARCHAR(32) NOT NULL,
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(48) NOT NULL,
    target_id VARCHAR(128) NOT NULL,
    before_json JSONB,
    after_json JSONB,
    reason TEXT,
    ip_address VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Prevent modification or deletion of financial ledger entries and audit logs
CREATE OR REPLACE FUNCTION forbid_immutable_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Immutable financial/audit record cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ledger_entries_immutable
BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION forbid_immutable_mutation();

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION forbid_immutable_mutation();
