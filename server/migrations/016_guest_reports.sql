-- Remarks about the material may come from learners without an account.
ALTER TABLE material_reports ALTER COLUMN user_id DROP NOT NULL;
CREATE INDEX material_reports_guest ON material_reports(created_at) WHERE user_id IS NULL;
