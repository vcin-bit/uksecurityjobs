-- Migration 0036: fix SIA licence saving
--
-- 1. encrypt_value / decrypt_value: 0029 pinned search_path to pg_catalog, public,
--    but pgcrypto lives in the extensions schema, so both functions have failed
--    since then. Execute grants from 0029 are unchanged.
-- 2. sia_licences: allow the two licence types the app offers but the table rejected.

BEGIN;

ALTER FUNCTION public.encrypt_value(text, text) SET search_path = pg_catalog, public, extensions;
ALTER FUNCTION public.decrypt_value(text, text) SET search_path = pg_catalog, public, extensions;

ALTER TABLE sia_licences DROP CONSTRAINT sia_licences_licence_type_check;
ALTER TABLE sia_licences ADD CONSTRAINT sia_licences_licence_type_check
  CHECK (licence_type IN ('Door Supervisor', 'CCTV Operator', 'Close Protection', 'Security Guard',
                          'Vehicle Immobiliser', 'Cash and Valuables in Transit',
                          'Key Holding', 'Non-Front Line'));

COMMIT;
