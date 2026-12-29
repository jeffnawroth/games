-- English names for all tables and columns. Only names change, every row stays.
-- 0001 and 0002 keep their German names because they have already been applied and wrangler tracks them by file name.
DROP INDEX gruppen_aktiv;
DROP INDEX spieler_geheim;
DROP INDEX offen_gruppe;

ALTER TABLE gruppen  RENAME TO groups;        -- id, code (part of the invitation link, 128 random bits), name
ALTER TABLE spieler  RENAME TO players;
ALTER TABLE werte    RENAME TO scores;        -- best scores
ALTER TABLE bremse   RENAME TO rate_limits;   -- against too many requests, the key is a salted hash
ALTER TABLE salz     RENAME TO salts;         -- changes every day
ALTER TABLE siege    RENAME TO wins;          -- multiplayer
ALTER TABLE verbucht RENAME TO booked_runs;   -- every run is in here exactly once, so no win counts twice
ALTER TABLE offen    RENAME TO open_rooms;    -- so that group members can join without a link

ALTER TABLE groups RENAME COLUMN aktiv TO last_active_day;       -- days since 1970, so that old groups disappear

ALTER TABLE players RENAME COLUMN nr         TO join_order;
ALTER TABLE players RENAME COLUMN gruppe     TO group_id;
ALTER TABLE players RENAME COLUMN geheim     TO secret_hash;     -- SHA-256 of the device key, never the key itself
ALTER TABLE players RENAME COLUMN name_klein TO name_lower;
ALTER TABLE players RENAME COLUMN figur      TO character;
ALTER TABLE players RENAME COLUMN chef       TO is_owner;

ALTER TABLE scores RENAME COLUMN spieler TO player_id;
ALTER TABLE scores RENAME COLUMN wertung TO board;
ALTER TABLE scores RENAME COLUMN wert    TO score;

ALTER TABLE rate_limits RENAME COLUMN schluessel TO key;
ALTER TABLE rate_limits RENAME COLUMN anzahl     TO count;
ALTER TABLE rate_limits RENAME COLUMN bis        TO expires_at;

ALTER TABLE salts RENAME COLUMN tag  TO day;
ALTER TABLE salts RENAME COLUMN wert TO value;

ALTER TABLE wins RENAME COLUMN spieler TO player_id;
ALTER TABLE wins RENAME COLUMN spiel   TO game;
ALTER TABLE wins RENAME COLUMN runden  TO rounds;                -- played to the end this often
ALTER TABLE wins RENAME COLUMN siege   TO wins;                  -- won this often

ALTER TABLE booked_runs RENAME COLUMN lauf TO run;
ALTER TABLE booked_runs RENAME COLUMN tag  TO day;

ALTER TABLE open_rooms RENAME COLUMN runde  TO room;             -- code of the room, 128 random bits
ALTER TABLE open_rooms RENAME COLUMN gruppe TO group_id;
ALTER TABLE open_rooms RENAME COLUMN spiel  TO game;
ALTER TABLE open_rooms RENAME COLUMN von    TO host;             -- nickname of whoever hosts the room
ALTER TABLE open_rooms RENAME COLUMN anzahl TO count;            -- this many people are there right now
ALTER TABLE open_rooms RENAME COLUMN bis    TO expires_at;
DELETE FROM open_rooms;                                          -- rooms from before cannot be continued by the new code

CREATE INDEX groups_last_active_day ON groups(last_active_day);
CREATE INDEX players_secret_hash    ON players(secret_hash);
CREATE INDEX open_rooms_group_id    ON open_rooms(group_id);
