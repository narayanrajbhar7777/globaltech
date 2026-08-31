-- Track where each attendance punch came from: DEVICE (biometric/kiosk) or
-- MOBILE. Both columns are nullable — rows recorded before this existed have
-- no source, and a half-finished day may have an in punch but no out punch.
ALTER TABLE "Attendance" ADD COLUMN "inSource" VARCHAR(6);
ALTER TABLE "Attendance" ADD COLUMN "outSource" VARCHAR(6);
