CREATE TABLE "ga4_daily" (
	"client_id" uuid NOT NULL,
	"date" date NOT NULL,
	"channel" text NOT NULL,
	"campaign" text NOT NULL,
	"sessions" integer NOT NULL,
	"active_users" integer NOT NULL,
	"new_users" integer NOT NULL,
	"engaged_sessions" integer NOT NULL,
	"key_events" double precision NOT NULL,
	"transactions" integer NOT NULL,
	"revenue" numeric(14, 2) NOT NULL,
	"currency" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ga4_daily_client_id_date_channel_campaign_pk" PRIMARY KEY("client_id","date","channel","campaign"),
	CONSTRAINT "ga4_daily_no_negativos" CHECK ("ga4_daily"."sessions" >= 0 AND "ga4_daily"."active_users" >= 0 AND "ga4_daily"."new_users" >= 0 AND "ga4_daily"."engaged_sessions" >= 0 AND "ga4_daily"."key_events" >= 0 AND "ga4_daily"."transactions" >= 0 AND "ga4_daily"."revenue" >= 0),
	CONSTRAINT "ga4_daily_moneda" CHECK ("ga4_daily"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "ga4_daily" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "data_sources" ADD COLUMN "last_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "data_sources" ADD COLUMN "last_sync_error" text;--> statement-breakpoint
ALTER TABLE "ga4_daily" ADD CONSTRAINT "ga4_daily_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;