-- Byte size of each kv value (its JSON text, measured by the server at write time).
-- Lets /api/sync cut response pages by size and check the per-user storage quota without reading values.
-- Idempotent: safe on a database where the column already exists.
ALTER TABLE kv ADD COLUMN IF NOT EXISTS size integer NOT NULL DEFAULT 0;
UPDATE kv SET size = octet_length(value::text) WHERE value IS NOT NULL AND size = 0;
