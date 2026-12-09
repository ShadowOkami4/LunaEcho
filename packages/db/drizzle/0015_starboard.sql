CREATE TABLE "starboard_posts" (
	"guild_id" text NOT NULL,
	"source_message_id" text NOT NULL,
	"source_channel_id" text NOT NULL,
	"starboard_channel_id" text NOT NULL,
	"starboard_message_id" text NOT NULL,
	"author_id" text NOT NULL,
	"stars" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "starboard_posts_guild_id_source_message_id_pk" PRIMARY KEY("guild_id","source_message_id")
);
--> statement-breakpoint
CREATE TABLE "starboard_settings" (
	"guild_id" text PRIMARY KEY NOT NULL,
	"channel_id" text,
	"emoji" text NOT NULL,
	"threshold" integer NOT NULL,
	"self_star" boolean NOT NULL,
	"ignored_channel_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "starboard_posts_guild_stars_idx" ON "starboard_posts" USING btree ("guild_id","stars");