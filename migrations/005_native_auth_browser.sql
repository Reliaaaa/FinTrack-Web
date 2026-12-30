-- Short-lived state and PKCE grants for the desktop system-browser flow.
CREATE TABLE IF NOT EXISTS native_auth_flows (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  intent TEXT NOT NULL CHECK (intent IN ('sign-in', 'link')),
  redirect_uri TEXT NOT NULL,
  state TEXT NOT NULL,
  code_challenge CHAR(43) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS native_auth_flows_expiry_idx ON native_auth_flows(expires_at);

CREATE TABLE IF NOT EXISTS native_auth_codes (
  code_hash CHAR(43) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  intent TEXT NOT NULL CHECK (intent IN ('sign-in', 'link')),
  redirect_uri TEXT NOT NULL,
  code_challenge CHAR(43) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS native_auth_codes_expiry_idx ON native_auth_codes(expires_at);
