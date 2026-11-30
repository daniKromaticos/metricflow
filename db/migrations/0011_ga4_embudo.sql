ALTER TABLE "ga4_daily" ADD COLUMN "item_views" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ga4_daily" ADD COLUMN "add_to_carts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ga4_daily" ADD COLUMN "add_to_wishlists" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ga4_daily" ADD COLUMN "begin_checkouts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ga4_daily" ADD CONSTRAINT "ga4_daily_embudo_no_negativos" CHECK ("ga4_daily"."item_views" >= 0 AND "ga4_daily"."add_to_carts" >= 0 AND "ga4_daily"."add_to_wishlists" >= 0 AND "ga4_daily"."begin_checkouts" >= 0);--> statement-breakpoint
-- Las filas ya guardadas tienen el embudo en 0. Al borrar el total 'historico', la próxima
-- sync de GA4 vuelve a pedir la ventana completa y rellena el embudo de todas las filas
-- (mismo patrón que la 0009 con Meta). Hasta esa sync, GA4 sale "sin sincronizar".
DELETE FROM "ga4_totales" WHERE "tipo" = 'historico';
