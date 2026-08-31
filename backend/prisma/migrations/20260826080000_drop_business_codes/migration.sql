-- Drop the business-facing numbers. Employees and advances are identified by
-- their primary key from here on; nothing else referenced these columns, so
-- dropping them takes their unique indexes with them.
--
-- This is not reversible: the numbers are gone once this runs.
ALTER TABLE "Employee" DROP COLUMN "code";
ALTER TABLE "Advance" DROP COLUMN "code";
