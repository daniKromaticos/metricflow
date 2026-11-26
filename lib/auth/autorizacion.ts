/**
 * Lógica pura de autorización (sin Next ni Supabase): la usan lib/dal.ts y las acciones de auth.
 */

/** Claims del JWT de Supabase que nos importan. Solo `app_metadata` (no editable por el usuario). */
export type ClaimsSesion = {
  sub?: string;
  email?: string;
  app_metadata?: { provider?: string; providers?: string[] };
  /** Métodos de autenticación de ESTA sesión, con su momento (segundos Unix). */
  amr?: ({ method?: string; timestamp?: number } | string)[];
};

export type Usuario = { id: string; email: string };

export type ResultadoSesion =
  { estado: "ok"; usuario: Usuario } | { estado: "sin-sesion" } | { estado: "no-autorizado" };

/**
 * Decide si una sesión entra. Exige:
 * 1. JWT con `sub` y `email`.
 * 2. Cuenta SOLO de email (Supabase Auth con contraseña). Si algún día alguien activara un
 *    proveedor OAuth en Supabase, una identidad vinculada no basta para entrar.
 * 3. Email en la allowlist (comparación en minúsculas; ALLOWED_EMAILS ya viene normalizada).
 *    Las cuentas solo se crean por invitación (registro público desactivado): la allowlist
 *    es la segunda barrera.
 */
export function evaluarSesion(
  claims: ClaimsSesion | null | undefined,
  allowlist: readonly string[],
): ResultadoSesion {
  if (!claims?.sub) return { estado: "sin-sesion" };

  const email = claims.email?.trim().toLowerCase();
  const proveedores = claims.app_metadata?.providers ?? [];
  const soloEmail =
    claims.app_metadata?.provider === "email" &&
    proveedores.length > 0 &&
    proveedores.every((p) => p === "email");

  if (!email || !soloEmail || !allowlist.includes(email)) return { estado: "no-autorizado" };
  return { estado: "ok", usuario: { id: claims.sub, email } };
}

/** Ventana en la que una sesión creada desde un enlace de correo puede fijar la contraseña. */
export const VENTANA_ENLACE_MS = 10 * 60 * 1000;

/**
 * Métodos de `amr` que prueban acceso al correo. LISTA BLANCA a propósito: GoTrue añade
 * `token_refresh` con la hora actual en cada refresco, y una lista negra ("todo menos
 * password") dejaría que una cookie robada, refrescada, pasara por "enlace reciente".
 * Se incluyen los nombres posibles para invitación y recuperación.
 */
const METODOS_DE_ENLACE = new Set(["otp", "recovery", "invite", "magiclink"]);

/**
 * ¿La sesión se creó hace poco desde un enlace de correo (invitación o recuperación)?
 * Es la reautenticación para cambiar la contraseña: una sesión de login con contraseña
 * (o una cookie robada) no puede cambiarla; hay que probar acceso al correo. El claim
 * `amr` va firmado en el JWT, así que no se puede falsificar.
 */
export function vieneDeEnlaceReciente(
  claims: ClaimsSesion | null | undefined,
  ahora = Date.now(),
): boolean {
  return (claims?.amr ?? []).some((entrada) => {
    if (typeof entrada === "string" || !METODOS_DE_ENLACE.has(entrada.method ?? "")) {
      return false;
    }
    const momento = (entrada.timestamp ?? 0) * 1000;
    return momento <= ahora + 60_000 && ahora - momento <= VENTANA_ENLACE_MS;
  });
}

/**
 * Ruta interna segura para redirigir (evita open redirects).
 * Solo acepta rutas relativas de la app: "/x", nunca "//x", "/\x" ni URLs absolutas.
 */
export function rutaSegura(destino: unknown, porDefecto = "/"): string {
  if (typeof destino !== "string") return porDefecto;
  if (!destino.startsWith("/") || destino.startsWith("//") || destino.includes("\\")) {
    return porDefecto;
  }
  try {
    // Resolver contra un origen ficticio detecta trucos como "/%2F%2Fevil.com" o tabs.
    const url = new URL(destino, "http://interno");
    if (url.origin !== "http://interno") return porDefecto;
    // La normalización puede producir "//evil.com" (p. ej. desde "/.//evil.com").
    if (url.pathname.startsWith("//")) return porDefecto;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return porDefecto;
  }
}

/** Rutas accesibles sin sesión (las usa proxy.ts). */
export function esRutaPublica(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/recuperar-contrasena" ||
    pathname === "/confirmar" ||
    pathname.startsWith("/auth/")
  );
}

/** Cabeceras para respuestas que fijan o borran cookies de sesión: nunca cachearlas. */
export const SIN_CACHE: Readonly<Record<string, string>> = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Expires: "0",
  Pragma: "no-cache",
};
