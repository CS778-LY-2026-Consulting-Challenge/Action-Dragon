-- Password reset uses the same emailed codes as sign-up. The purpose keeps the
-- two apart: a sign-up code cannot reset a password, and asking for one kind of
-- code does not cancel the other. Every existing row is a sign-up code.
CREATE TYPE "EmailCodePurpose" AS ENUM ('SIGN_UP', 'PASSWORD_RESET');

ALTER TABLE "email_verifications"
  ADD COLUMN "purpose" "EmailCodePurpose" NOT NULL DEFAULT 'SIGN_UP';

-- When the user confirmed they are 18 or older. Null for accounts made before
-- this check was added.
ALTER TABLE "users" ADD COLUMN "age_confirmed_at" TIMESTAMPTZ(3);
