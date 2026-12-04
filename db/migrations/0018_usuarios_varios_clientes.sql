CREATE TABLE "usuarios_clientes" (
	"usuario_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_clientes_usuario_id_client_id_pk" PRIMARY KEY("usuario_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD CONSTRAINT "usuarios_clientes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios_clientes" ADD CONSTRAINT "usuarios_clientes_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usuarios_clientes_cliente" ON "usuarios_clientes" USING btree ("client_id");