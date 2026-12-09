CREATE TABLE "voice_room_refusals" (
	"guild_id" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"missing_permissions" text[] DEFAULT '{}'::text[] NOT NULL,
	"refused_at" timestamp with time zone NOT NULL
);
