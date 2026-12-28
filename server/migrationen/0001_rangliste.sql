-- Rangliste mit Freunden. Gespeichert wird nur, was man für den Vergleich braucht: Spitzname, Figur und Bestwerte.
CREATE TABLE gruppen (
  id    TEXT PRIMARY KEY,
  code  TEXT NOT NULL UNIQUE,      -- steckt im Einladungslink, 128 Bit Zufall
  name  TEXT NOT NULL,             -- würfelt der Server
  aktiv INTEGER NOT NULL           -- letzter Tag mit Besuch (Tage seit 1970), damit alte Gruppen verschwinden
);
CREATE INDEX gruppen_aktiv ON gruppen(aktiv);

CREATE TABLE spieler (
  nr         INTEGER PRIMARY KEY,  -- Reihenfolge des Beitritts
  id         TEXT NOT NULL UNIQUE,
  gruppe     TEXT NOT NULL REFERENCES gruppen(id) ON DELETE CASCADE,
  geheim     TEXT NOT NULL,        -- SHA-256 des Geräte-Schlüssels, nie der Schlüssel selbst
  name       TEXT NOT NULL,
  name_klein TEXT NOT NULL,
  figur      TEXT NOT NULL,
  chef       INTEGER NOT NULL DEFAULT 0,
  UNIQUE (gruppe, geheim),
  UNIQUE (gruppe, name_klein)
);
CREATE INDEX spieler_geheim ON spieler(geheim);

CREATE TABLE werte (
  spieler TEXT NOT NULL REFERENCES spieler(id) ON DELETE CASCADE,
  wertung TEXT NOT NULL,
  wert    INTEGER NOT NULL,
  PRIMARY KEY (spieler, wertung)
) WITHOUT ROWID;

-- Bremse gegen zu viele Anfragen. Der Schlüssel ist ein gesalzener Hash, das Salz wechselt jeden Tag.
CREATE TABLE bremse (
  schluessel TEXT PRIMARY KEY,
  anzahl     INTEGER NOT NULL,
  bis        INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE salz (
  tag  INTEGER PRIMARY KEY,
  wert TEXT NOT NULL
);
