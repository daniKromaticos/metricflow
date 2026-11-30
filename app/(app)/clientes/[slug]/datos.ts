import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";
import { leerPreset } from "@/components/tablero/periodo";
import type { PresetPeriodo, SeccionTablero, TableroCliente } from "@/lib/contracts";
import { SECCIONES_TABLERO } from "@/lib/contracts";
import { esAgencia, puedeVerSeccion } from "@/lib/auth/autorizacion";
import { requireUser } from "@/lib/dal";
import { obtenerTableroCliente } from "@/lib/tablero";

/** `searchParams` de una página, tal como lo entrega Next (Promise). */
export type ParametrosBusqueda = Promise<{ [clave: string]: string | string[] | undefined }>;

/**
 * Tablero del cliente de la ruta para un preset. `cache` de React deduplica la llamada dentro
 * de un mismo request: la cabecera y la página piden el mismo (slug, preset) y el tablero se
 * calcula una sola vez. Cliente inexistente: null. Llamar siempre dentro de un <Suspense>.
 */
const tableroPorSlug = cache(async (slug: string, preset: PresetPeriodo) =>
  obtenerTableroCliente(slug, preset),
);

/** Preset de `?periodo=`; un valor inválido cae en el por defecto. */
export async function cargarPreset(searchParams: ParametrosBusqueda): Promise<PresetPeriodo> {
  return leerPreset((await searchParams).periodo);
}

/**
 * Cabecera del tablero: tablero + qué puede ver y hacer el usuario. Falla con 404 igual que la
 * página de la sección (puedeVerSeccion) y, en Conexiones, para quien no es agencia, antes de
 * calcular el tablero.
 */
export async function cargarCabecera(
  params: Promise<{ slug: string }>,
  preset: PresetPeriodo,
  seccion: SeccionTablero | "conexiones",
) {
  const usuario = await requireUser();
  const { slug } = await params;
  if (seccion === "conexiones" ? !esAgencia(usuario) : !puedeVerSeccion(usuario, seccion)) {
    notFound();
  }
  const tablero = await tableroPorSlug(slug, preset);
  if (!tablero) notFound();
  return {
    tablero,
    secciones: SECCIONES_TABLERO.filter((s) => puedeVerSeccion(usuario, s)),
    esAgencia: esAgencia(usuario),
  };
}

/**
 * Datos de una página de sección. Distingue:
 * - sin permiso: 404 (no se revela ni que existe; no se invita a conectar nada). Un cliente
 *   que entra a una sección distinta del Resumen recibe 404;
 * - con permiso pero fuente sin conectar: el tablero llega con esa sección en null.
 */
export async function cargarSeccion(
  params: Promise<{ slug: string }>,
  seccion: SeccionTablero,
  preset: PresetPeriodo,
): Promise<{ tablero: TableroCliente; puedeConectar: boolean; preset: PresetPeriodo }> {
  const usuario = await requireUser();
  const { slug } = await params;
  if (!puedeVerSeccion(usuario, seccion)) notFound();
  const tablero = await tableroPorSlug(slug, preset);
  if (!tablero) notFound();
  return { tablero, puedeConectar: esAgencia(usuario), preset };
}
