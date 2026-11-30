ALTER TABLE "ga4_totales" DROP CONSTRAINT "ga4_totales_tipo";--> statement-breakpoint
ALTER TABLE "meta_ads_alcance" DROP CONSTRAINT "meta_ads_alcance_tipo";--> statement-breakpoint
ALTER TABLE "meta_ads_alcance_campana" DROP CONSTRAINT "meta_ads_alcance_campana_tipo";--> statement-breakpoint
-- Las filas actual/anterior existentes eran del periodo de 28 días: pasan a "28d:*" y siguen
-- valiendo hasta la próxima sincronización, que pide todos los presets.
UPDATE "ga4_totales" SET "tipo" = '28d:' || "tipo" WHERE "tipo" IN ('actual', 'anterior');--> statement-breakpoint
UPDATE "meta_ads_alcance" SET "tipo" = '28d:' || "tipo" WHERE "tipo" IN ('actual', 'anterior');--> statement-breakpoint
UPDATE "meta_ads_alcance_campana" SET "tipo" = '28d:' || "tipo" WHERE "tipo" IN ('actual', 'anterior');--> statement-breakpoint
ALTER TABLE "ga4_totales" ADD CONSTRAINT "ga4_totales_tipo" CHECK ("ga4_totales"."tipo" = 'historico' OR "ga4_totales"."tipo" ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$');--> statement-breakpoint
ALTER TABLE "meta_ads_alcance" ADD CONSTRAINT "meta_ads_alcance_tipo" CHECK ("meta_ads_alcance"."tipo" = 'historico' OR "meta_ads_alcance"."tipo" ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$');--> statement-breakpoint
ALTER TABLE "meta_ads_alcance_campana" ADD CONSTRAINT "meta_ads_alcance_campana_tipo" CHECK ("meta_ads_alcance_campana"."tipo" ~ '^(7d|28d|90d|este_mes|mes_pasado):(actual|anterior)$');