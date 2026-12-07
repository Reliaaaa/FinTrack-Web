// Mirrors migrations/004_better_auth.sql for Vercel runtime migrations.
export const betterAuthMigration = `
ALTER TABLE users ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE users ADD COLUMN IF NOT EXISTS image TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE IF NOT EXISTS auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), token TEXT NOT NULL UNIQUE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL,
  ip_address TEXT, user_agent TEXT
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), account_id TEXT NOT NULL, provider_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_token TEXT, refresh_token TEXT, id_token TEXT, access_token_expires_at TIMESTAMPTZ,
  refresh_token_expires_at TIMESTAMPTZ, scope TEXT, password TEXT,
  created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL,
  UNIQUE (provider_id, account_id)
);
CREATE INDEX IF NOT EXISTS auth_accounts_user_idx ON auth_accounts(user_id);

CREATE TABLE IF NOT EXISTS auth_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), identifier TEXT NOT NULL, value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_verifications_identifier_idx ON auth_verifications(identifier);

DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'users'::regclass AND attname = 'email_verified' AND NOT attisdropped) THEN
    ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE;

    INSERT INTO auth_accounts(id,account_id,provider_id,user_id,password,created_at,updated_at)
      SELECT id,id::TEXT,'credential',id,password_hash,created_at,created_at
      FROM users WHERE password_hash IS NOT NULL
      ON CONFLICT (provider_id,account_id) DO NOTHING;

    INSERT INTO auth_accounts(id,account_id,provider_id,user_id,created_at,updated_at)
      SELECT gen_random_uuid(),g.subject,'google',g.user_id,u.created_at,u.created_at
      FROM google_accounts g JOIN users u ON u.id=g.user_id
      ON CONFLICT (provider_id,account_id) DO NOTHING;
    UPDATE users u SET email_verified = TRUE
      FROM google_accounts g WHERE g.user_id = u.id;
  END IF;

  CREATE TABLE IF NOT EXISTS fintrack_schema_repairs (name TEXT PRIMARY KEY);
  INSERT INTO fintrack_schema_repairs(name) VALUES ('legacy-email-verification')
    ON CONFLICT DO NOTHING;
  IF FOUND THEN
    UPDATE users u SET email_verified = FALSE
      WHERE u.email_verified AND EXISTS (
        SELECT 1 FROM auth_accounts a
        WHERE a.user_id = u.id AND a.id = u.id AND a.provider_id = 'credential'
      ) AND NOT EXISTS (SELECT 1 FROM google_accounts g WHERE g.user_id = u.id);
  END IF;
END
$migration$;
`;
