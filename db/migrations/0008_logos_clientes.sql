CREATE TABLE "client_logos" (
	"client_id" uuid PRIMARY KEY NOT NULL,
	"data" "bytea" NOT NULL,
	"mime" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_logos_mime" CHECK ("client_logos"."mime" IN ('image/png', 'image/jpeg', 'image/webp')),
	CONSTRAINT "client_logos_tamano" CHECK (octet_length("client_logos"."data") > 0 AND octet_length("client_logos"."data") <= 262144)
);
--> statement-breakpoint
ALTER TABLE "client_logos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "client_logos" ADD CONSTRAINT "client_logos_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;