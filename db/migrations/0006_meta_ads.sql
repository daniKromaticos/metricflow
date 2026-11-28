ALTER TYPE "public"."data_source_kind" ADD VALUE 'meta_ads';--> statement-breakpoint
CREATE TABLE "meta_ads_alcance" (
	"client_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"reach" integer NOT NULL,
	"time_zone" text NOT NULL,
	"currency" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meta_ads_alcance_client_id_tipo_pk" PRIMARY KEY("client_id","tipo"),
	CONSTRAINT "meta_ads_alcance_tipo" CHECK ("meta_ads_alcance"."tipo" IN ('historico', 'actual', 'anterior')),
	CONSTRAINT "meta_ads_alcance_rango" CHECK ("meta_ads_alcance"."desde" <= "meta_ads_alcance"."hasta"),
	CONSTRAINT "meta_ads_alcance_no_negativo" CHECK ("meta_ads_alcance"."reach" >= 0),
	CONSTRAINT "meta_ads_alcance_moneda" CHECK ("meta_ads_alcance"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "meta_ads_alcance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meta_ads_daily" (
	"client_id" uuid NOT NULL,
	"date" date NOT NULL,
	"campaign_id" text NOT NULL,
	"campaign_name" text NOT NULL,
	"objective" text NOT NULL,
	"spend" numeric(14, 2) NOT NULL,
	"impressions" integer NOT NULL,
	"reach" integer NOT NULL,
	"link_clicks" integer NOT NULL,
	"purchases" double precision NOT NULL,
	"purchase_value" numeric(14, 2) NOT NULL,
	"leads" double precision NOT NULL,
	"currency" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meta_ads_daily_client_id_date_campaign_id_pk" PRIMARY KEY("client_id","date","campaign_id"),
	CONSTRAINT "meta_ads_daily_no_negativos" CHECK ("meta_ads_daily"."spend" >= 0 AND "meta_ads_daily"."impressions" >= 0 AND "meta_ads_daily"."reach" >= 0 AND "meta_ads_daily"."link_clicks" >= 0 AND "meta_ads_daily"."purchases" >= 0 AND "meta_ads_daily"."purchase_value" >= 0 AND "meta_ads_daily"."leads" >= 0),
	CONSTRAINT "meta_ads_daily_moneda" CHECK ("meta_ads_daily"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meta_ads_alcance" ADD CONSTRAINT "meta_ads_alcance_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD CONSTRAINT "meta_ads_daily_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;