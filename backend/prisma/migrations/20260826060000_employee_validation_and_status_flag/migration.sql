-- Employee field validation, plus the Y/N status flag.
--
-- Order matters: existing values have to be converted BEFORE the columns are
-- narrowed, or 'ACTIVE' (6 chars) would not fit VARCHAR(1) and the migration
-- would abort halfway.

-- 1. Convert the status wording to the Y/N flag.
UPDATE "Employee" SET "status" = CASE WHEN "status" = 'ACTIVE' THEN 'Y' ELSE 'N' END;

-- 2. Trim any legacy value that would no longer fit its column. Nothing is
--    expected to match; this keeps the migration safe on older data.
UPDATE "Employee" SET "name" = LEFT("name", 30) WHERE LENGTH("name") > 30;
UPDATE "Employee" SET "role" = LEFT("role", 12) WHERE LENGTH("role") > 12;
UPDATE "Employee" SET "contactNo" = LEFT(REGEXP_REPLACE("contactNo", '\D', '', 'g'), 10);
UPDATE "Employee" SET "accountNumber" = LEFT("accountNumber", 20) WHERE LENGTH("accountNumber") > 20;
UPDATE "Employee" SET "ifscCode" = LEFT("ifscCode", 20) WHERE LENGTH("ifscCode") > 20;
UPDATE "Employee" SET "bankName" = LEFT("bankName", 30) WHERE LENGTH("bankName") > 30;

-- 3. Narrow the columns to the sizes the API validates against.
ALTER TABLE "Employee" ALTER COLUMN "name" SET DATA TYPE VARCHAR(30);
ALTER TABLE "Employee" ALTER COLUMN "role" SET DATA TYPE VARCHAR(12);
ALTER TABLE "Employee" ALTER COLUMN "contactNo" SET DATA TYPE VARCHAR(10);
ALTER TABLE "Employee" ALTER COLUMN "accountNumber" SET DATA TYPE VARCHAR(20);
ALTER TABLE "Employee" ALTER COLUMN "ifscCode" SET DATA TYPE VARCHAR(20);
ALTER TABLE "Employee" ALTER COLUMN "bankName" SET DATA TYPE VARCHAR(30);
ALTER TABLE "Employee" ALTER COLUMN "status" SET DATA TYPE VARCHAR(1);
ALTER TABLE "Employee" ALTER COLUMN "status" SET DEFAULT 'Y';

-- 4. Date of birth — nullable, since existing staff have none on record.
ALTER TABLE "Employee" ADD COLUMN "dateOfBirth" TIMESTAMP(3);
