-- Схема базы данных свадебного приглашения.
-- Применение:
--   psql "$DATABASE_URL" -f server/db/schema.sql
--
-- Runtime-логирование операций с этими таблицами должно жить в слоях
-- repository/service в формате "[Layer.method] message {meta}". Не логируйте
-- ФИО гостей и детей, IP, user-agent и другие персональные данные в открытом
-- виде; достаточно идентификаторов, статусов, агрегированных счётчиков,
-- количества строк и durationMs.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS rsvp_responses (
  id             BIGSERIAL PRIMARY KEY,
  token          UUID NOT NULL DEFAULT gen_random_uuid(),
  attendance     TEXT NOT NULL DEFAULT 'pending',
  -- Legacy nullable fields kept for existing deployments; new RSVP flow does not collect them.
  contact_name   VARCHAR(120),
  contact_phone  VARCHAR(32),
  comment        VARCHAR(1000),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT rsvp_responses_attendance_check
    CHECK (attendance IN ('pending', 'attending', 'declined')),
  CONSTRAINT rsvp_responses_contact_name_not_blank
    CHECK (contact_name IS NULL OR BTRIM(contact_name) <> ''),
  CONSTRAINT rsvp_responses_contact_phone_not_blank
    CHECK (contact_phone IS NULL OR BTRIM(contact_phone) <> ''),
  CONSTRAINT rsvp_responses_comment_not_blank
    CHECK (comment IS NULL OR BTRIM(comment) <> '')
);

CREATE TABLE IF NOT EXISTS rsvp_guests (
  id            BIGSERIAL PRIMARY KEY,
  rsvp_id       BIGINT NOT NULL REFERENCES rsvp_responses(id) ON DELETE CASCADE,
  display_order INTEGER NOT NULL,
  full_name     VARCHAR(120) NOT NULL,
  is_child      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT rsvp_guests_display_order_positive CHECK (display_order >= 1),
  CONSTRAINT rsvp_guests_full_name_not_blank CHECK (BTRIM(full_name) <> ''),
  CONSTRAINT rsvp_guests_order_unique UNIQUE (rsvp_id, display_order)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rsvp_responses_token ON rsvp_responses (token);
CREATE INDEX IF NOT EXISTS idx_rsvp_guests_rsvp_id ON rsvp_guests (rsvp_id);

CREATE TABLE IF NOT EXISTS site_visit_stats (
  id          SMALLINT PRIMARY KEY DEFAULT 1,
  total_count BIGINT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT site_visit_stats_singleton CHECK (id = 1),
  CONSTRAINT site_visit_stats_total_count_non_negative CHECK (total_count >= 0)
);

INSERT INTO site_visit_stats (id, total_count)
VALUES (1, 0)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_rsvp_responses_updated_at ON rsvp_responses;
CREATE TRIGGER trg_rsvp_responses_updated_at
BEFORE UPDATE ON rsvp_responses
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_rsvp_guests_updated_at ON rsvp_guests;
CREATE TRIGGER trg_rsvp_guests_updated_at
BEFORE UPDATE ON rsvp_guests
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_site_visit_stats_updated_at ON site_visit_stats;
CREATE TRIGGER trg_site_visit_stats_updated_at
BEFORE UPDATE ON site_visit_stats
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
