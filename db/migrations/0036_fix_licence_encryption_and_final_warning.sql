-- Migration 0036: fix SIA licence saving and the repeating final-warning email
--
-- 1. encrypt_value / decrypt_value: 0029 pinned search_path to pg_catalog, public,
--    but pgcrypto lives in the extensions schema, so both functions have failed
--    since then. Execute grants from 0029 are unchanged.
-- 2. sia_licences: allow the two licence types the app offers but the table rejected.
-- 3. candidate_nudges: allow 'final_warning', so the warning is recorded and sent once.
-- 4. Record the warning for candidates already sent it, so they are not sent another.

BEGIN;

ALTER FUNCTION public.encrypt_value(text, text) SET search_path = pg_catalog, public, extensions;
ALTER FUNCTION public.decrypt_value(text, text) SET search_path = pg_catalog, public, extensions;

ALTER TABLE sia_licences DROP CONSTRAINT sia_licences_licence_type_check;
ALTER TABLE sia_licences ADD CONSTRAINT sia_licences_licence_type_check
  CHECK (licence_type IN ('Door Supervisor', 'CCTV Operator', 'Close Protection', 'Security Guard',
                          'Vehicle Immobiliser', 'Cash and Valuables in Transit',
                          'Key Holding', 'Non-Front Line'));

ALTER TABLE candidate_nudges DROP CONSTRAINT candidate_nudges_nudge_type_check;
ALTER TABLE candidate_nudges ADD CONSTRAINT candidate_nudges_nudge_type_check
  CHECK (nudge_type IN ('24h', '72h', 'final_warning'));

INSERT INTO candidate_nudges (candidate_id, nudge_type)
SELECT c.id, 'final_warning'
FROM candidates c
WHERE c.created_at <= now() - interval '7 days'
  AND NOT EXISTS (SELECT 1 FROM sia_licences s WHERE s.candidate_id = c.id)
ON CONFLICT (candidate_id, nudge_type) DO NOTHING;

COMMIT;
