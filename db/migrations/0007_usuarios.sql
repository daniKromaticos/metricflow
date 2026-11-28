CREATE TYPE "public"."rol_usuario" AS ENUM('admin', 'equipo', 'cliente');--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"rol" "rol_usuario" NOT NULL,
	"client_id" uuid,
	"secciones" text[] DEFAULT '{}'::text[] NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"invitado_por" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_email_unique" UNIQUE("email"),
	CONSTRAINT "usuarios_email_minusculas" CHECK ("usuarios"."email" = lower("usuarios"."email")),
	CONSTRAINT "usuarios_cliente_si_rol_cliente" CHECK (("usuarios"."rol" = 'cliente') = ("usuarios"."client_id" IS NOT NULL)),
	CONSTRAINT "usuarios_secciones_validas" CHECK ("usuarios"."secciones" <@ ARRAY['resumen','seo','trafico','anuncios','tendencias','geo','reportes']::text[]),
	CONSTRAINT "usuarios_secciones_segun_rol" CHECK (CASE WHEN "usuarios"."rol" = 'cliente' THEN cardinality("usuarios"."secciones") >= 1 ELSE cardinality("usuarios"."secciones") = 0 END)
);
--> statement-breakpoint
ALTER TABLE "usuarios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usuarios_cliente" ON "usuarios" USING btree ("client_id");