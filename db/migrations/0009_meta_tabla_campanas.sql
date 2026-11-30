CREATE TABLE "meta_ads_alcance_campana" (
	"client_id" uuid NOT NULL,
	"campaign_id" text NOT NULL,
	"tipo" text NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"reach" integer NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meta_ads_alcance_campana_client_id_campaign_id_tipo_pk" PRIMARY KEY("client_id","campaign_id","tipo"),
	CONSTRAINT "meta_ads_alcance_campana_tipo" CHECK ("meta_ads_alcance_campana"."tipo" IN ('actual', 'anterior')),
	CONSTRAINT "meta_ads_alcance_campana_rango" CHECK ("meta_ads_alcance_campana"."desde" <= "meta_ads_alcance_campana"."hasta"),
	CONSTRAINT "meta_ads_alcance_campana_no_negativo" CHECK ("meta_ads_alcance_campana"."reach" >= 0)
);
--> statement-breakpoint
ALTER TABLE "meta_ads_alcance_campana" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meta_ads_campaigns" (
	"client_id" uuid NOT NULL,
	"campaign_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"budget_type" text NOT NULL,
	"budget_amount" numeric(14, 2),
	"currency" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meta_ads_campaigns_client_id_campaign_id_pk" PRIMARY KEY("client_id","campaign_id"),
	CONSTRAINT "meta_ads_campaigns_estado" CHECK ("meta_ads_campaigns"."status" IN ('activa', 'en_pausa', 'archivada', 'con_problemas', 'otro')),
	CONSTRAINT "meta_ads_campaigns_presupuesto" CHECK (("meta_ads_campaigns"."budget_type" IN ('diario', 'total') AND "meta_ads_campaigns"."budget_amount" >= 0) OR ("meta_ads_campaigns"."budget_type" = 'conjuntos' AND "meta_ads_campaigns"."budget_amount" IS NULL)),
	CONSTRAINT "meta_ads_campaigns_moneda" CHECK ("meta_ads_campaigns"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "meta_ads_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD COLUMN "clicks" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD COLUMN "landing_page_views" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD COLUMN "ig_profile_visits" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD COLUMN "results" double precision DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD COLUMN "result_indicator" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "meta_ads_alcance_campana" ADD CONSTRAINT "meta_ads_alcance_campana_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_ads_campaigns" ADD CONSTRAINT "meta_ads_campaigns_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD CONSTRAINT "meta_ads_daily_no_negativos_tabla" CHECK ("meta_ads_daily"."clicks" >= 0 AND "meta_ads_daily"."landing_page_views" >= 0 AND "meta_ads_daily"."ig_profile_visits" >= 0 AND "meta_ads_daily"."results" >= 0);--> statement-breakpoint
ALTER TABLE "meta_ads_daily" ADD CONSTRAINT "meta_ads_daily_indicador" CHECK (length("meta_ads_daily"."result_indicator") <= 200);--> statement-breakpoint
-- Las columnas nuevas de meta_ads_daily nacen a 0 en las filas ya guardadas. La sync
-- incremental solo reescribe los últimos 28 días; al borrar el alcance 'historico' la próxima
-- sync vuelve a pedir la ventana completa (13 meses) y rellena todas las filas.
DELETE FROM "meta_ads_alcance" WHERE "tipo" = 'historico';
