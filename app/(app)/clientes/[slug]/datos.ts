import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";
import { leerSeleccion } from "@/components/tablero/periodo";
import type { SeccionTablero, SeleccionPeriodo, TableroCliente } from "@/lib/contracts";
import { PresetPeriodo } from "@/lib/contracts";
import { esAgencia, puedeVerSeccion, puedeVerSeccionConectada } from "@/lib/auth/autorizacion";
import { requireUser } from "@/lib/dal";
import { obtenerTableroCliente } from "@/lib/tablero";

/** `searchParams` de una página, tal como lo entrega Next (Promise). */
export type ParametrosBusqueda = Promise<{ [clave: string]: string | string[] | undefined }>;

/**
 * Tablero del cliente de la ruta para una selección de periodo. `cache` de React compara los
 * argumentos por identidad, así que recibe primitivos (tipo + a + b) y reconstruye la selección:
 * la cabecera y la página piden el mismo (slug, selección) y el tablero se calcula una sola vez.
 * Cliente inexistente: null. Llamar siempre dentro de un <Suspense>.
 */
const tableroPorSlug = cache(
  async (slug: string, tipo: "preset" | "personalizado", a: string, b: string) => {
    const seleccion: SeleccionPeriodo =
      tipo === "personalizado"
        ? { tipo: "personalizado", desde: a, hasta: b }
        : { tipo: "preset", preset: PresetPeriodo.parse(a) };
    return obtenerTableroCliente(slug, seleccion);
  },
);

function tableroDe(slug: string, s: SeleccionPeriodo) {
  return s.tipo === "personalizado"
    ? tableroPorSlug(slug, "personalizado", s.desde, s.hasta)
    : tableroPorSlug(slug, "preset", s.preset, "");
}

/** Selección de `?desde=&hasta=` o `?periodo=`; lo inválido cae en el preset por defecto. */
export async function cargarSeleccion(searchParams: ParametrosBusqueda): Promise<SeleccionPeriodo> {
  return leerSeleccion(await searchParams);
}

/**
 * Datos de una página de sección. Distingue:
 * - sin permiso: 404 (no se revela ni que existe; no se invita a conectar nada). Un cliente
 *   que entra a una sección fuera de SECCIONES_CLIENTE recibe 404;
 * - cliente en una sección permitida pero con su fuente sin conectar: también 404 (al
 *   cliente solo se le muestran secciones con datos);
 * - agencia con la fuente sin conectar: el tablero llega con esa sección en null.
 */
export async function cargarSeccion(
  params: Promise<{ slug: string }>,
  seccion: SeccionTablero,
  seleccion: SeleccionPeriodo,
): Promise<{ tablero: TableroCliente; puedeConectar: boolean }> {
  const usuario = await requireUser();
  const { slug } = await params;
  if (!puedeVerSeccion(usuario, seccion)) notFound();
  const tablero = await tableroDe(slug, seleccion);
  if (!tablero) notFound();
  if (!puedeVerSeccionConectada(usuario, seccion, seccionConectada(tablero, seccion))) notFound();
  return { tablero, puedeConectar: esAgencia(usuario) };
}

/** ¿La sección tiene datos en el tablero (fuente conectada)? El Resumen siempre. */
function seccionConectada(tablero: TableroCliente, seccion: SeccionTablero): boolean {
  if (seccion === "resumen" || seccion === "reportes") return true;
  return tablero[seccion] != null;
}
