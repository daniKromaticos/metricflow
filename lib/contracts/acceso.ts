import { z } from "zod";

/**
 * Contrato de acceso: roles y permisos por sección. ÚNICA fuente de verdad entre db
 * (tabla usuarios), lib/dal.ts (decide en el servidor), lib/tablero.ts (recorta el tablero)
 * y la UI (panel de administración, navegación). Solo el orquestador lo modifica.
 *
 * - admin: equipo de la agencia que además gestiona usuarios.
 * - equipo: equipo de la agencia; ve y opera todos los clientes (conexiones, sincronizar).
 * - cliente: persona de UN cliente; solo ve SECCIONES_CLIENTE de su workspace: el Resumen y,
 *   si su fuente está conectada, Tráfico web (GA4) y Anuncios (Meta Ads), en versión
 *   simplificada (DECISIONES 2026-12-02).
 *   Ya no hay permisos por sección (DECISIONES 2026-11-30): la columna usuarios.secciones se
 *   conserva pero se ignora. Nunca ve Conexiones ni la administración.
 */
export const Rol = z.enum(["admin", "equipo", "cliente"]);
export type Rol = z.infer<typeof Rol>;

/** Secciones del tablero que se pueden permitir a un usuario cliente. */
export const SeccionTablero = z.enum([
  "resumen",
  "seo",
  "trafico",
  "anuncios",
  "tendencias",
  "geo",
  "reportes",
]);
export type SeccionTablero = z.infer<typeof SeccionTablero>;

/** Todas las secciones, en el orden de la navegación. */
export const SECCIONES_TABLERO: readonly SeccionTablero[] = SeccionTablero.options;

/**
 * Lo que puede ver un usuario cliente, sea cual sea lo guardado en usuarios.secciones.
 * Las que no son el Resumen se le muestran SOLO si su fuente está conectada (si no, ni la
 * pestaña ni la ruta: 404). Lo decide el servidor (layout de /clientes/[slug] y cargarSeccion).
 */
export const SECCIONES_CLIENTE: readonly SeccionTablero[] = ["resumen", "trafico", "anuncios"];

/** Secciones permitidas a un cliente: al menos una y sin repetir. */
export const SeccionesPermitidas = z
  .array(SeccionTablero)
  .min(1, "Elige al menos una sección")
  .refine((s) => new Set(s).size === s.length, "Hay secciones repetidas");
export type SeccionesPermitidas = z.infer<typeof SeccionesPermitidas>;

/**
 * Usuario autenticado y autorizado, tal como lo devuelve requireUser().
 * - Agencia (admin/equipo): clienteId null y acceso a todas las secciones de todos los clientes.
 * - Cliente: clienteId de su workspace y `secciones` permitidas.
 */
export const UsuarioAcceso = z.discriminatedUnion("rol", [
  z.object({
    id: z.uuid(),
    email: z.email(),
    rol: z.enum(["admin", "equipo"]),
    clienteId: z.null(),
    secciones: z.array(SeccionTablero),
  }),
  z.object({
    id: z.uuid(),
    email: z.email(),
    rol: z.literal("cliente"),
    clienteId: z.uuid(),
    secciones: SeccionesPermitidas,
  }),
]);
export type UsuarioAcceso = z.infer<typeof UsuarioAcceso>;

/** Email recortado y en minúsculas ANTES de validarlo ("  Ana@X.com " es válido). */
const emailNormalizado = z.string().trim().toLowerCase().pipe(z.email("Email inválido"));

/** Alta o edición de un usuario desde el panel de administración. */
export const DatosUsuario = z.discriminatedUnion("rol", [
  z.object({
    email: emailNormalizado,
    rol: z.enum(["admin", "equipo"]),
  }),
  z.object({
    email: emailNormalizado,
    rol: z.literal("cliente"),
    clienteId: z.uuid("Elige un cliente"),
  }),
]);
export type DatosUsuario = z.infer<typeof DatosUsuario>;
