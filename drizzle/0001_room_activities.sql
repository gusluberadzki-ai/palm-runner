ALTER TABLE online_rooms ADD COLUMN activity TEXT;
--> statement-breakpoint
ALTER TABLE online_rooms ADD COLUMN activity_version INTEGER NOT NULL DEFAULT 0;
