ALTER TABLE disruptions DROP CONSTRAINT IF EXISTS disruptions_type_check;
ALTER TABLE disruptions DROP CONSTRAINT IF EXISTS disruptions_check1;
ALTER TABLE disruptions DROP CONSTRAINT IF EXISTS disruptions_minutes_check;
ALTER TABLE disruptions ADD CONSTRAINT disruptions_type_check CHECK(type IN ('delay','cancellation','diversion'));
ALTER TABLE disruptions ADD CONSTRAINT disruptions_minutes_check CHECK(
  (type='delay' AND minutes > 0) OR
  (type='cancellation' AND minutes IS NULL) OR
  (type='diversion' AND minutes >= 0)
);
