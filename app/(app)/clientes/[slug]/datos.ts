import "server-only";

import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { primeraRutaPermitida } from "@/components/tablero/secciones-ruta";
import type { SeccionTablero, TableroCliente } from "@/lib/contracts";
import { SECCIONES_TABLERO } from "@/lib/contracts";
import { esAgencia, puedeVerSeccion } from "@/lib/auth/autorizacion";
import { requireUser } from "@/lib/dal";
import { obtenerTableroCliente } from "@/lib/tablero";

/**
 * Tablero del cliente de la ruta. `cache` de React deduplica la llamada dentro de un mismo
 * request (el layout y la página piden el mismo tablero). Cliente inexistente → 404.
 * Llamar siempre dentro de un <Suspense>.
 */
const tableroPorSlug = cache(async (slug: string) => obtenerTableroCliente(slug));

/** Cabecera del tablero: tablero + qué puede ver y hacer el usuario. */
export async function cargarCabecera(params: Promise<{ slug: string }>) {
  const usuario = await requireUser();
  const { slug } = await params;
  const tablero = await tableroPorSlug(slug);
  if (!tablero) notFound();
  return {
    tablero,
    secciones: SECCIONES_TABLERO.filter((s) => puedeVerSeccion(usuario, s)),
    esAgencia: esAgencia(usuario),
  };
}

/**
 * Datos de una página de sección. Distingue:
 * - sin permiso → 404 (no se revela ni que existe; no se invita a conectar nada);
 * - con permiso pero fuente sin conectar → el tablero llega con esa sección en null.
 * Un cliente sin "resumen" que entra a la raíz del workspace va a su primera sección permitida.
 */
export async function cargarSeccion(
  params: Promise<{ slug: string }>,
  seccion: SeccionTablero,
): Promise<{ tablero: TableroCliente; puedeConectar: boolean }> {
  const usuario = await requireUser();
  const { slug } = await params;
  if (!puedeVerSeccion(usuario, seccion)) {
    if (seccion === "resumen") {
      const ruta = primeraRutaPermitida(usuario.secciones);
      if (ruta !== null) redirect(`/clientes/${slug}${ruta}`);
    }
    notFound();
  }
  const tablero = await tableroPorSlug(slug);
  if (!tablero) notFound();
  return { tablero, puedeConectar: esAgencia(usuario) };
}
