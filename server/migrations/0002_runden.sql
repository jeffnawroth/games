-- Gemeinsame Runden. Die Bestwerte in "werte" bleiben davon unberührt.
CREATE TABLE siege (
  spieler TEXT NOT NULL REFERENCES spieler(id) ON DELETE CASCADE,
  spiel   TEXT NOT NULL,
  runden  INTEGER NOT NULL,        -- so oft zu Ende gespielt
  siege   INTEGER NOT NULL,        -- so oft gewonnen
  PRIMARY KEY (spieler, spiel)
) WITHOUT ROWID;

-- Jeder Durchgang steht hier genau einmal. Kommt er doppelt an, scheitert die ganze Buchung, also zählt kein Sieg zweimal.
CREATE TABLE verbucht (
  lauf TEXT PRIMARY KEY,
  tag  INTEGER NOT NULL
) WITHOUT ROWID;

-- Offene Runden einer Gruppe, damit ihre Mitglieder ohne Link dazukommen können
CREATE TABLE offen (
  runde  TEXT PRIMARY KEY,         -- Code der Runde, 128 Bit Zufall
  gruppe TEXT NOT NULL REFERENCES gruppen(id) ON DELETE CASCADE,
  spiel  TEXT NOT NULL,
  von    TEXT NOT NULL,            -- Spitzname dessen, der die Runde leitet
  anzahl INTEGER NOT NULL,         -- so viele sind gerade da
  bis    INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX offen_gruppe ON offen(gruppe);
