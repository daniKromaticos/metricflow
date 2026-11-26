import { clients, dataSources } from "@/db/schema";
import type { BaseDeDatos } from "./ga4-sync";

export const CLIENTE_DEMO = {
  nombre: "BECO (demo)",
  slug: "beco-demo",
  escenario: "beco",
} as const;

/**
 * Da de alta (o actualiza) el cliente demo y su fuente `demo`. Idempotente: upsert por slug
 * y por (cliente, tipo), así que se puede ejecutar cuantas veces haga falta.
 */
export async function altaClienteDemo(
  baseDeDatos: BaseDeDatos,
): Promise<{ clientId: string; dataSourceId: string }> {
  const [cliente] = await baseDeDatos
    .insert(clients)
    .values({ name: CLIENTE_DEMO.nombre, slug: CLIENTE_DEMO.slug })
    .onConflictDoUpdate({
      target: clients.slug,
      // Si se archivó, el alta lo vuelve a activar.
      set: { name: CLIENTE_DEMO.nombre, archivedAt: null },
    })
    .returning({ id: clients.id });

  const [fuente] = await baseDeDatos
    .insert(dataSources)
    .values({
      clientId: cliente!.id,
      kind: "demo",
      config: { kind: "demo", escenario: CLIENTE_DEMO.escenario },
    })
    .onConflictDoUpdate({
      target: [dataSources.clientId, dataSources.kind],
      set: { config: { kind: "demo", escenario: CLIENTE_DEMO.escenario }, enabled: true },
    })
    .returning({ id: dataSources.id });

  return { clientId: cliente!.id, dataSourceId: fuente!.id };
}
