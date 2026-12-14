CREATE TABLE IF NOT EXISTS wohi_users (
  username TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  library TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS wohi_sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES wohi_users(username) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wohi_sessions_expiry ON wohi_sessions(expires);

CREATE TABLE IF NOT EXISTS wohi_login_limits (
  username TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  window INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wohi_login_limits_window ON wohi_login_limits(window);

CREATE TABLE IF NOT EXISTS wohi_dictionary_parts (
  language TEXT NOT NULL,
  part INTEGER NOT NULL,
  revision TEXT NOT NULL,
  contents TEXT NOT NULL,
  PRIMARY KEY (language, part)
);
