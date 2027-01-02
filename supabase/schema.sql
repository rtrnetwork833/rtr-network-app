-- 1. Safely add the missing recovery_code column to your profiles table
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS recovery_code TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS phone_e164 TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS rtr_account_number TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS payment_pin_hash TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'English';

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS avatar_url TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS webauthn_credential_id TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS biometric_pay_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

-- Server-side 60-second cooldown for signup OTP resend requests.
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS last_otp_resend_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_e164_key
ON public.profiles (phone_e164)
WHERE phone_e164 IS NOT NULL;

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', TRUE)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

DROP POLICY IF EXISTS "Public can view RTR avatars" ON storage.objects;
CREATE POLICY "Public can view RTR avatars"
ON storage.objects FOR SELECT USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload their own RTR avatar" ON storage.objects;
CREATE POLICY "Users can upload their own RTR avatar"
ON storage.objects FOR INSERT WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
);

DROP POLICY IF EXISTS "Users can update their own RTR avatar" ON storage.objects;
CREATE POLICY "Users can update their own RTR avatar"
ON storage.objects FOR UPDATE USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
) WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_rtr_account_number_key
ON public.profiles (rtr_account_number)
WHERE rtr_account_number IS NOT NULL;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS wallet_address TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS solana_address TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS claimed_balance NUMERIC;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS mining_accrued_at TIMESTAMP WITH TIME ZONE;

-- 2. Safely create the booster_activations table if it doesn't exist yet
CREATE TABLE IF NOT EXISTS public.booster_activations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tier TEXT NOT NULL,
    activated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.booster_activations
ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid();

ALTER TABLE public.booster_activations
ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.booster_activations
ADD COLUMN IF NOT EXISTS tier TEXT;

ALTER TABLE public.booster_activations
ADD COLUMN IF NOT EXISTS activated_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.booster_activations
ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;

UPDATE public.booster_activations
SET id = gen_random_uuid()
WHERE id IS NULL;

ALTER TABLE public.booster_activations
ALTER COLUMN id SET DEFAULT gen_random_uuid();

ALTER TABLE public.booster_activations
ALTER COLUMN id SET NOT NULL;

DO $$
DECLARE
    unique_constraint_name TEXT;
    unique_index_name TEXT;
    user_id_attnum SMALLINT;
    tier_attnum SMALLINT;
BEGIN
    SELECT attnum INTO user_id_attnum
    FROM pg_attribute
    WHERE attrelid = 'public.booster_activations'::regclass AND attname = 'user_id';

    SELECT attnum INTO tier_attnum
    FROM pg_attribute
    WHERE attrelid = 'public.booster_activations'::regclass AND attname = 'tier';

    FOR unique_constraint_name IN
        SELECT constraint_definition.conname
        FROM pg_constraint AS constraint_definition
        WHERE constraint_definition.conrelid = 'public.booster_activations'::regclass
            AND constraint_definition.contype = 'u'
            AND cardinality(constraint_definition.conkey) = 2
            AND constraint_definition.conkey @> ARRAY[user_id_attnum, tier_attnum]
    LOOP
        EXECUTE format('ALTER TABLE public.booster_activations DROP CONSTRAINT %I', unique_constraint_name);
    END LOOP;

    FOR unique_index_name IN
        SELECT index_relation.relname
        FROM pg_index AS index_definition
        JOIN pg_class AS index_relation ON index_relation.oid = index_definition.indexrelid
        WHERE index_definition.indrelid = 'public.booster_activations'::regclass
            AND index_definition.indisunique
            AND index_definition.indnkeyatts = 2
            AND NOT EXISTS (
                SELECT 1
                FROM pg_constraint AS constraint_definition
                WHERE constraint_definition.conindid = index_definition.indexrelid
            )
            AND (
                (index_definition.indkey[0] = user_id_attnum AND index_definition.indkey[1] = tier_attnum)
                OR (index_definition.indkey[0] = tier_attnum AND index_definition.indkey[1] = user_id_attnum)
            )
    LOOP
        EXECUTE format('DROP INDEX public.%I', unique_index_name);
    END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS booster_activations_user_expiry_idx
ON public.booster_activations (user_id, expires_at);

-- Retained as a migration source for installs using the earlier balance table.
CREATE TABLE IF NOT EXISTS public.user_mining_balances (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    claimed_balance NUMERIC NOT NULL DEFAULT 0,
    last_accrued_at TIMESTAMP WITH TIME ZONE,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.user_mining_balances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own mining balance" ON public.user_mining_balances;
CREATE POLICY "Users can read their own mining balance"
ON public.user_mining_balances FOR SELECT USING (auth.uid() = user_id);

UPDATE public.profiles AS profile
SET claimed_balance = COALESCE(profile.claimed_balance, legacy_balance.claimed_balance),
    mining_accrued_at = COALESCE(profile.mining_accrued_at, legacy_balance.last_accrued_at)
FROM public.user_mining_balances AS legacy_balance
WHERE profile.id = legacy_balance.user_id
    AND (profile.claimed_balance IS NULL OR profile.mining_accrued_at IS NULL);

UPDATE public.profiles AS profile
SET claimed_balance = COALESCE(NULLIF(profile.balance::TEXT, '')::NUMERIC, 0)
WHERE profile.claimed_balance IS NULL;

ALTER TABLE public.profiles
ALTER COLUMN claimed_balance SET DEFAULT 0;

ALTER TABLE public.profiles
ALTER COLUMN claimed_balance SET NOT NULL;

CREATE OR REPLACE FUNCTION public.claim_mining_accrual()
RETURNS TABLE (claimed_balance NUMERIC, accrued_at TIMESTAMP WITH TIME ZONE)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_now TIMESTAMP WITH TIME ZONE;
    v_balance NUMERIC;
    v_last_accrued_at TIMESTAMP WITH TIME ZONE;
    v_earned NUMERIC := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    SELECT profile.claimed_balance, profile.mining_accrued_at
    INTO v_balance, v_last_accrued_at
    FROM public.profiles AS profile
    WHERE profile.id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found for authenticated user';
    END IF;

    v_now := clock_timestamp();

    IF v_last_accrued_at IS NULL THEN
        SELECT COALESCE(MIN(activation.activated_at), v_now)
        INTO v_last_accrued_at
        FROM public.booster_activations AS activation
        WHERE activation.user_id = v_user_id
            AND activation.activated_at < v_now
            AND activation.expires_at > activation.activated_at;
    END IF;

    SELECT COALESCE(SUM(
        EXTRACT(EPOCH FROM (
            LEAST(activation.expires_at, v_now)
            - GREATEST(activation.activated_at, v_last_accrued_at)
        )) * CASE activation.tier
            WHEN 'Free Node Booster' THEN 0.16::NUMERIC
            WHEN 'Starter Utility Boost' THEN 0.66::NUMERIC
            WHEN 'Silver Protocol License' THEN 1.66::NUMERIC
            WHEN 'Gold Protocol License' THEN 3.33::NUMERIC
            WHEN 'Premium Platform Booster' THEN 6.66::NUMERIC
            WHEN 'Advanced Network Tier' THEN 16.66::NUMERIC
            WHEN 'Master Infrastructure Pass' THEN 25.00::NUMERIC
            WHEN 'Regional Allocation Access' THEN 50.00::NUMERIC
            WHEN 'Continental System License' THEN 116.66::NUMERIC
            WHEN 'Global System Core' THEN 166.66::NUMERIC
            WHEN 'Sovereign Genesis License' THEN 333.33::NUMERIC
            ELSE 0::NUMERIC
        END / 86400
    ), 0)
    INTO v_earned
    FROM public.booster_activations AS activation
    WHERE activation.user_id = v_user_id
        AND activation.activated_at < v_now
        AND activation.expires_at > v_last_accrued_at;

    UPDATE public.profiles AS profile
    SET claimed_balance = v_balance + v_earned,
        mining_accrued_at = v_now
    WHERE profile.id = v_user_id;

    RETURN QUERY SELECT v_balance + v_earned, v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_mining_accrual() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_mining_accrual() TO authenticated;

-- 3. Enable security on the booster activations table
ALTER TABLE public.booster_activations ENABLE ROW LEVEL SECURITY;

-- 4. Clean up and apply the booster activation security rules safely
DROP POLICY IF EXISTS "Users can read their own booster activations" ON public.booster_activations;
CREATE POLICY "Users can read their own booster activations"
ON public.booster_activations FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own booster activations" ON public.booster_activations;
CREATE POLICY "Users can create their own booster activations"
ON public.booster_activations FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own booster activations" ON public.booster_activations;
CREATE POLICY "Users can update their own booster activations"
ON public.booster_activations FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.transactions (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    wallet_address TEXT NOT NULL,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('deposit', 'swap', 'withdrawal')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
    platform TEXT NOT NULL CHECK (platform IN ('Meld', 'Native'))
);

ALTER TABLE public.transactions
ADD COLUMN IF NOT EXISTS id UUID DEFAULT gen_random_uuid();

UPDATE public.transactions
SET id = gen_random_uuid()
WHERE id IS NULL;

ALTER TABLE public.transactions
ALTER COLUMN id SET DEFAULT gen_random_uuid();

ALTER TABLE public.transactions
ALTER COLUMN id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS transactions_id_key
ON public.transactions (id);

ALTER TABLE public.transactions
ADD COLUMN IF NOT EXISTS recipient_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.transactions
ADD COLUMN IF NOT EXISTS amount NUMERIC;

ALTER TABLE public.transactions
ALTER COLUMN wallet_address DROP NOT NULL;

ALTER TABLE public.transactions
DROP CONSTRAINT IF EXISTS transactions_transaction_type_check;

ALTER TABLE public.transactions
ADD CONSTRAINT transactions_transaction_type_check
CHECK (transaction_type IN ('deposit', 'swap', 'withdrawal', 'transfer'));

ALTER TABLE public.transactions
DROP CONSTRAINT IF EXISTS transactions_amount_positive_check;

ALTER TABLE public.transactions
ADD CONSTRAINT transactions_amount_positive_check
CHECK (amount IS NULL OR amount > 0);

ALTER TABLE public.transactions
DROP CONSTRAINT IF EXISTS transactions_transfer_details_check;

ALTER TABLE public.transactions
ADD CONSTRAINT transactions_transfer_details_check
CHECK (transaction_type <> 'transfer' OR (recipient_id IS NOT NULL AND amount IS NOT NULL));

CREATE OR REPLACE FUNCTION public.request_rtr_wallet_withdrawal(
    p_sender_id UUID,
    p_wallet_address TEXT,
    p_amount NUMERIC
)
RETURNS TABLE (updated_balance NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_balance NUMERIC;
BEGIN
    IF p_sender_id IS NULL OR p_wallet_address IS NULL OR p_wallet_address !~ '^0x[0-9A-Fa-f]{40}$' THEN
        RAISE EXCEPTION 'A valid sender and wallet address are required';
    END IF;
    IF p_amount IS NULL OR p_amount < 1 THEN
        RAISE EXCEPTION 'Minimum withdrawal amount is 1 RTR';
    END IF;

    UPDATE public.profiles
    SET total_accrued_balance = total_accrued_balance - p_amount
    WHERE id = p_sender_id
      AND total_accrued_balance >= p_amount
    RETURNING total_accrued_balance INTO v_balance;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Insufficient RTR balance';
    END IF;

    INSERT INTO public.transactions (
        user_id,
        wallet_address,
        transaction_type,
        status,
        platform,
        amount
    )
    VALUES (
        p_sender_id,
        lower(p_wallet_address),
        'withdrawal',
        'pending',
        'Native',
        p_amount
    );

    RETURN QUERY SELECT v_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.request_rtr_wallet_withdrawal(UUID, TEXT, NUMERIC) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.request_rtr_wallet_withdrawal(UUID, TEXT, NUMERIC) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_rtr_wallet_withdrawal(UUID, TEXT, NUMERIC) TO service_role;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own transactions" ON public.transactions;
CREATE POLICY "Users can read their own transactions"
ON public.transactions FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own transactions" ON public.transactions;
CREATE POLICY "Users can insert their own transactions"
ON public.transactions FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS transactions_user_id_idx
ON public.transactions (user_id);

-- 5. Referral program: inviter lookup code, referrer link, and commission ledger
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS referral_code TEXT;

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_key
ON public.profiles (referral_code)
WHERE referral_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS profiles_referred_by_idx
ON public.profiles (referred_by)
WHERE referred_by IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.referral_rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    referred_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    amount NUMERIC NOT NULL DEFAULT 0,
    source TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read their own referral rewards" ON public.referral_rewards;
CREATE POLICY "Users can read their own referral rewards"
ON public.referral_rewards FOR SELECT USING (auth.uid() = referrer_id);

DROP POLICY IF EXISTS "Users can read profiles referenced by referral" ON public.profiles;
CREATE POLICY "Users can read profiles referenced by referral"
ON public.profiles FOR SELECT USING (auth.uid() = referred_by);

NOTIFY pgrst, 'reload schema';