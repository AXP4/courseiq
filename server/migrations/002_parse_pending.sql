-- A paid parse is logged before Claude is called, with an estimated cost, so uploads
-- sent at the same moment can't slip past the limits.
ALTER TABLE parse_requests DROP CONSTRAINT parse_requests_outcome_check;
ALTER TABLE parse_requests ADD CONSTRAINT parse_requests_outcome_check
  CHECK (outcome IN ('pending', 'cache_hit', 'parsed', 'rejected_file', 'rejected_quota', 'rejected_spend_cap', 'failed'));
