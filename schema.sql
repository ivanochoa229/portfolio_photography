-- Esquema D1 (SQLite)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS albums (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT    NOT NULL UNIQUE,
  title       TEXT    NOT NULL,
  description TEXT,
  position    INTEGER NOT NULL DEFAULT 0,
  published   INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  album_id   INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  -- Prefijo en R2: "<album-slug>/<uuid>" -> /sm.webp, /md.webp, /lg.webp
  base_key   TEXT    NOT NULL UNIQUE,
  title      TEXT,
  width      INTEGER NOT NULL,  -- dimensiones de la versión lg
  height     INTEGER NOT NULL,
  lqip       TEXT,              -- data URL ~24px para placeholder blur
  position   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_photos_album_pos ON photos(album_id, position);
CREATE INDEX IF NOT EXISTS idx_albums_pos ON albums(position);
