import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { clientLogos, clients } from "@/db/schema";
import { requireAgencia } from "@/lib/dal";
import { LOGO_MAX_BYTES, type LogoMime } from "./logo-limites";

export type BaseDeDatos = PgDatabase<PgQueryResultHKT, typeof import("@/db/schema")>;

/** Error de validación del logo: su mensaje está en español y se puede mostrar tal cual. */
export class ErrorLogo extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorLogo";
  }
}

const MENSAJE_FORMATO = "El logo debe ser una imagen PNG, JPEG o WebP (no se admiten SVG ni GIF).";

/** Tipo real de la imagen según sus primeros bytes; null si no es PNG, JPEG ni WebP. */
export function detectarMime(bytes: Uint8Array): LogoMime | null {
  const empieza = (firma: number[], desde = 0) =>
    bytes.length >= desde + firma.length && firma.every((b, i) => bytes[desde + i] === b);
  if (empieza([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (empieza([0xff, 0xd8, 0xff])) return "image/jpeg";
  // "RIFF" <tamaño de 4 bytes> "WEBP"
  if (empieza([0x52, 0x49, 0x46, 0x46]) && empieza([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

export const LOGO_MAX_LADO = 2048;

const MENSAJE_CABECERA =
  "No se pudo leer el tamaño de la imagen: el archivo está dañado o incompleto.";

/** Ancho y alto leídos de la cabecera (sin decodificar la imagen); null si falta o está truncada. */
export function leerDimensiones(
  bytes: Uint8Array,
  mime: LogoMime,
): { ancho: number; alto: number } | null {
  const u16be = (i: number) => (bytes[i]! << 8) | bytes[i + 1]!;
  const u32be = (i: number) =>
    ((bytes[i]! << 24) | (bytes[i + 1]! << 16) | (bytes[i + 2]! << 8) | bytes[i + 3]!) >>> 0;
  const u16le = (i: number) => bytes[i]! | (bytes[i + 1]! << 8);
  const texto = (i: number, n: number) => String.fromCharCode(...bytes.subarray(i, i + n));

  if (mime === "image/png") {
    // 8 de firma + longitud (4) + "IHDR" (4) + ancho (4) + alto (4)
    if (bytes.length < 24 || texto(12, 4) !== "IHDR") return null;
    return { ancho: u32be(16), alto: u32be(20) };
  }

  if (mime === "image/jpeg") {
    let i = 2;
    while (i + 4 <= bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marcador = bytes[i + 1]!;
      if (marcador === 0xff) {
        i += 1; // relleno
        continue;
      }
      if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) {
        i += 2; // marcadores sin longitud
        continue;
      }
      if (marcador === 0xd9 || marcador === 0xda) return null; // fin o datos sin SOF
      const largo = u16be(i + 2);
      if (marcador >= 0xc0 && marcador <= 0xc2) {
        // largo (2) + precisión (1) + alto (2) + ancho (2)
        if (largo < 7 || i + 9 > bytes.length) return null;
        return { alto: u16be(i + 5), ancho: u16be(i + 7) };
      }
      if (largo < 2) return null;
      i += 2 + largo;
    }
    return null;
  }

  // WebP: "RIFF"+tamaño+"WEBP", luego el primer chunk.
  if (bytes.length < 25) return null;
  const chunk = texto(12, 4);
  if (chunk === "VP8 ") {
    if (bytes.length < 30) return null;
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    return { ancho: u16le(26) & 0x3fff, alto: u16le(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = u32le(bytes, 21);
    return { ancho: (bits & 0x3fff) + 1, alto: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    if (bytes.length < 30) return null;
    const ancho = (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)) + 1;
    const alto = (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)) + 1;
    return { ancho, alto };
  }
  return null;
}

function u32le(bytes: Uint8Array, i: number): number {
  return (bytes[i]! | (bytes[i + 1]! << 8) | (bytes[i + 2]! << 16) | (bytes[i + 3]! << 24)) >>> 0;
}

/**
 * Valida un logo y devuelve su tipo REAL. Se decide por los magic bytes, nunca por el nombre
 * ni por el tipo que declara el navegador. Si se declara un tipo (no vacío) distinto del real,
 * se rechaza: es un archivo disfrazado o un fallo del cliente, y no vale la pena adivinar.
 * No se decodifica la imagen: solo se mira la firma, y se sirve con cabeceras que la inutilizan
 * como documento (nosniff + CSP sandbox).
 */
export function validarLogo(bytes: Uint8Array, mimeDeclarado: string): LogoMime {
  if (bytes.byteLength === 0) throw new ErrorLogo("El archivo está vacío.");
  if (bytes.byteLength > LOGO_MAX_BYTES) {
    throw new ErrorLogo(`El logo pesa demasiado: el máximo es ${LOGO_MAX_BYTES / 1024} KB.`);
  }
  const real = detectarMime(bytes);
  if (!real) throw new ErrorLogo(MENSAJE_FORMATO);
  const dimensiones = leerDimensiones(bytes, real);
  if (!dimensiones || dimensiones.ancho < 1 || dimensiones.alto < 1) {
    throw new ErrorLogo(MENSAJE_CABECERA);
  }
  if (dimensiones.ancho > LOGO_MAX_LADO || dimensiones.alto > LOGO_MAX_LADO) {
    throw new ErrorLogo("El logo no puede superar 2048 × 2048 píxeles.");
  }
  const declarado = mimeDeclarado.trim().toLowerCase();
  if (declarado !== "" && declarado !== real) {
    throw new ErrorLogo("El tipo del archivo no coincide con su contenido.");
  }
  return real;
}

/** Crea o reemplaza el logo del cliente (updated_at = ahora). Revalida por defensa en profundidad. */
export async function guardarLogo(entrada: {
  clientId: string;
  bytes: Uint8Array;
  mime: string;
  baseDeDatos: BaseDeDatos;
}): Promise<void> {
  const mime = validarLogo(entrada.bytes, entrada.mime);
  const data = Buffer.from(entrada.bytes);
  await entrada.baseDeDatos
    .insert(clientLogos)
    .values({ clientId: entrada.clientId, data, mime })
    .onConflictDoUpdate({
      target: clientLogos.clientId,
      set: { data, mime, updatedAt: new Date() },
    });
}

/** Borra el logo del cliente; no falla si no tenía. */
export async function borrarLogo(entrada: {
  clientId: string;
  baseDeDatos: BaseDeDatos;
}): Promise<void> {
  await entrada.baseDeDatos.delete(clientLogos).where(eq(clientLogos.clientId, entrada.clientId));
}

export type LogoGuardado = { data: Uint8Array; mime: LogoMime; updatedAt: Date };

/** Logo del cliente, o null si no tiene. */
export async function leerLogo(entrada: {
  clientId: string;
  baseDeDatos: BaseDeDatos;
}): Promise<LogoGuardado | null> {
  const [fila] = await entrada.baseDeDatos
    .select()
    .from(clientLogos)
    .where(eq(clientLogos.clientId, entrada.clientId))
    .limit(1);
  if (!fila) return null;
  return {
    data: new Uint8Array(fila.data),
    mime: fila.mime as LogoMime,
    updatedAt: fila.updatedAt,
  };
}

/** Cliente no archivado por slug; null si no existe o está archivado. */
export async function buscarClienteActivoPorSlug(
  slug: string,
  baseDeDatos: BaseDeDatos,
): Promise<{ id: string; nombre: string } | null> {
  const [fila] = await baseDeDatos
    .select({ id: clients.id, nombre: clients.name })
    .from(clients)
    .where(and(eq(clients.slug, slug), isNull(clients.archivedAt)))
    .limit(1);
  return fila ?? null;
}

/** ¿Existe el cliente y está activo (no archivado)? */
export async function existeClienteActivo(
  clientId: string,
  baseDeDatos: BaseDeDatos,
): Promise<boolean> {
  const [fila] = await baseDeDatos
    .select({ id: clients.id })
    .from(clients)
    .where(and(eq(clients.id, clientId), isNull(clients.archivedAt)))
    .limit(1);
  return fila !== undefined;
}

export type EstadoLogo = { clientId: string; nombre: string; logoVersion: string | null };

/** Estado del logo para la página de conexiones (solo agencia). null si el slug no existe. */
export async function obtenerEstadoLogoPorSlug(slug: string): Promise<EstadoLogo | null> {
  await requireAgencia();
  const baseDeDatos = db();
  const cliente = await buscarClienteActivoPorSlug(slug, baseDeDatos);
  if (!cliente) return null;
  const [fila] = await baseDeDatos
    .select({ updatedAt: clientLogos.updatedAt })
    .from(clientLogos)
    .where(eq(clientLogos.clientId, cliente.id))
    .limit(1);
  return {
    clientId: cliente.id,
    nombre: cliente.nombre,
    logoVersion: fila ? fila.updatedAt.toISOString() : null,
  };
}
