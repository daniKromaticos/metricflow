CREATE TABLE "ga4_paginas" (
	"client_id" uuid NOT NULL,
	"path" text NOT NULL,
	"title" text NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"views" integer NOT NULL,
	"active_users" integer NOT NULL,
	"engagement_seconds" double precision NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ga4_paginas_client_id_path_pk" PRIMARY KEY("client_id","path"),
	CONSTRAINT "ga4_paginas_rango" CHECK ("ga4_paginas"."desde" <= "ga4_paginas"."hasta"),
	CONSTRAINT "ga4_paginas_no_negativos" CHECK ("ga4_paginas"."views" >= 0 AND "ga4_paginas"."active_users" >= 0 AND "ga4_paginas"."engagement_seconds" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ga4_paginas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "ga4_totales" (
	"client_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"active_users" integer NOT NULL,
	"organic_active_users" integer NOT NULL,
	"time_zone" text NOT NULL,
	"currency" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ga4_totales_client_id_tipo_pk" PRIMARY KEY("client_id","tipo"),
	CONSTRAINT "ga4_totales_moneda" CHECK ("ga4_totales"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "ga4_totales_tipo" CHECK ("ga4_totales"."tipo" IN ('historico', 'actual', 'anterior')),
	CONSTRAINT "ga4_totales_rango" CHECK ("ga4_totales"."desde" <= "ga4_totales"."hasta"),
	CONSTRAINT "ga4_totales_no_negativos" CHECK ("ga4_totales"."active_users" >= 0 AND "ga4_totales"."organic_active_users" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ga4_totales" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ga4_paginas" ADD CONSTRAINT "ga4_paginas_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ga4_totales" ADD CONSTRAINT "ga4_totales_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;