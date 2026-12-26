-- One server-side sign-in session per account: a fingerprint of the session id carried in the JWT,
-- and the time it was last used (signed out after a day without activity).
ALTER TABLE "users" ADD COLUMN "user_session_id" VARCHAR(64),
ADD COLUMN "user_session_last_seen_at" TIMESTAMPTZ(3);
