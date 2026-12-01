CREATE TABLE online_rooms (
  code TEXT PRIMARY KEY,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE online_players (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  room TEXT NOT NULL,
  name TEXT NOT NULL,
  updated INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  pose TEXT,
  FOREIGN KEY (room) REFERENCES online_rooms(code) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX online_players_room_updated ON online_players(room,updated);
--> statement-breakpoint
CREATE INDEX online_players_updated ON online_players(updated);
--> statement-breakpoint
CREATE INDEX online_rooms_expires ON online_rooms(expires);
