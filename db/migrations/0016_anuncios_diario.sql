CREATE TABLE "meta_ads_anuncios_diario" (
	"client_id" uuid NOT NULL,
	"date" date NOT NULL,
	"ad_id" text NOT NULL,
	"ad_name" text NOT NULL,
	"adset_name" text NOT NULL,
	"campaign_id" text NOT NULL,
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
	CONSTRAINT "meta_ads_anuncios_diario_client_id_date_ad_id_pk" PRIMARY KEY("client_id","date","ad_id"),
	CONSTRAINT "meta_ads_anuncios_diario_no_negativo" CHECK ("meta_ads_anuncios_diario"."spend" >= 0 AND "meta_ads_anuncios_diario"."impressions" >= 0 AND "meta_ads_anuncios_diario"."reach" >= 0 AND "meta_ads_anuncios_diario"."link_clicks" >= 0 AND "meta_ads_anuncios_diario"."clicks" >= 0 AND "meta_ads_anuncios_diario"."purchases" >= 0 AND "meta_ads_anuncios_diario"."purchase_value" >= 0 AND "meta_ads_anuncios_diario"."results" >= 0),
	CONSTRAINT "meta_ads_anuncios_diario_indicador" CHECK (length("meta_ads_anuncios_diario"."result_indicator") <= 200)
);
--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios_diario" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meta_ads_anuncios_diario_cobertura" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "meta_ads_anuncios_diario_cobertura_rango" CHECK ("meta_ads_anuncios_diario_cobertura"."desde" <= "meta_ads_anuncios_diario_cobertura"."hasta")
);
--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios_diario_cobertura" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios_diario" ADD CONSTRAINT "meta_ads_anuncios_diario_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_ads_anuncios_diario_cobertura" ADD CONSTRAINT "meta_ads_anuncios_diario_cobertura_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;