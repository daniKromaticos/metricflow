import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";
import type { TableroCliente } from "@/lib/contracts";
import { requireUser } from "@/lib/dal";
import { obtenerTableroCliente } from "@/lib/tablero";

/**
 * Tablero del cliente de la ruta. `cache` de React deduplica la llamada dentro de un mismo
 * request (el layout y la página piden el mismo tablero). Cliente inexistente → 404.
 * Llamar siempre dentro de un <Suspense>.
 */
const tableroPorSlug = cache(async (slug: string) => obtenerTableroCliente(slug));

export async function cargarTablero(params: Promise<{ slug: string }>): Promise<TableroCliente> {
  await requireUser();
  const { slug } = await params;
  const tablero = await tableroPorSlug(slug);
  if (!tablero) notFound();
  return tablero;
}
