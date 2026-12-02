CREATE TABLE "meta_ads_anuncios" (
	"client_id" uuid NOT NULL,
	"ad_id" text NOT NULL,
	"name" text NOT NULL,
	"campaign_id" text NOT NULL,
	"status" text NOT NULL,
	"thumbnail_url" text,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meta_ads_anuncios_client_id_ad_id_pk" PRIMARY KEY("client_id","ad_id"),
	CONSTRAINT "meta_ads_anuncios_estado" CHECK ("meta_ads_anuncios"."status" IN ('activa', 'en_pausa', 'archivada', 'con_problemas', 'otro'))
);
--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meta_ads_anuncios_periodo" (
	"client_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"ad_id" text NOT NULL,
	"ad_name" text NOT NULL,
	"adset_name" text NOT NULL,
	"campaign_id" text NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"spend" numeric(14, 2) NOT NULL,
	"impressions" integer NOT NULL,
	"reach" integer NOT NULL,
	"link_clicks" integer NOT NULL,
	"clicks" integer NOT NULL,
	"purchases" numeric(14, 2) NOT NULL,
	"purchase_value" numeric(14, 2) NOT NULL,
	"results" numeric(14, 2) NOT NULL,
	"result_indicator" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meta_ads_anuncios_periodo_client_id_tipo_ad_id_pk" PRIMARY KEY("client_id","tipo","ad_id"),
	CONSTRAINT "meta_ads_anuncios_periodo_tipo" CHECK ("meta_ads_anuncios_periodo"."tipo" ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$'),
	CONSTRAINT "meta_ads_anuncios_periodo_rango" CHECK ("meta_ads_anuncios_periodo"."desde" <= "meta_ads_anuncios_periodo"."hasta"),
	CONSTRAINT "meta_ads_anuncios_periodo_no_negativo" CHECK ("meta_ads_anuncios_periodo"."spend" >= 0 AND "meta_ads_anuncios_periodo"."impressions" >= 0 AND "meta_ads_anuncios_periodo"."reach" >= 0 AND "meta_ads_anuncios_periodo"."link_clicks" >= 0 AND "meta_ads_anuncios_periodo"."clicks" >= 0 AND "meta_ads_anuncios_periodo"."purchases" >= 0 AND "meta_ads_anuncios_periodo"."purchase_value" >= 0 AND "meta_ads_anuncios_periodo"."results" >= 0)
);
--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios_periodo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios" ADD CONSTRAINT "meta_ads_anuncios_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios_periodo" ADD CONSTRAINT "meta_ads_anuncios_periodo_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;