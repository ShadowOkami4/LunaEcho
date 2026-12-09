CREATE TABLE "birthday_settings" (
	"guild_id" text PRIMARY KEY NOT NULL,
	"channel_id" text,
	"role_id" text,
	"message" text,
	"time_zone" text NOT NULL,
	"panel_channel_id" text,
	"panel_message_id" text,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "birthdays" (
	"guild_id" text NOT NULL,
	"user_id" text NOT NULL,
	"month" smallint NOT NULL,
	"day" smallint NOT NULL,
	"last_celebrated_year" integer,
	"granted_role_id" text,
	"role_remove_at" timestamp with time zone,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "birthdays_guild_id_user_id_pk" PRIMARY KEY("guild_id","user_id")
);
--> statement-breakpoint
CREATE INDEX "birthdays_guild_date_idx" ON "birthdays" USING btree ("guild_id","month","day");--> statement-breakpoint
CREATE INDEX "birthdays_role_remove_idx" ON "birthdays" USING btree ("role_remove_at");