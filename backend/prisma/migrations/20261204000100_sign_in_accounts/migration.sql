-- Sign-in: Google accounts and email sign-up with a one-time code.

-- Google-only accounts have no password.
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;

ALTER TABLE "users"
  ADD COLUMN "google_sub" VARCHAR(255),
  ADD COLUMN "email_verified_at" TIMESTAMPTZ(3);

CREATE UNIQUE INDEX "users_google_sub_key" ON "users"("google_sub");

-- One-time sign-up codes. Only a hash of each code is stored.
CREATE TABLE "email_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL,
    "code_hash" VARCHAR(128) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "email_verifications_email_created_at_idx" ON "email_verifications"("email", "created_at");
