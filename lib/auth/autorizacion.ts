/**
 * Lógica pura de autorización (sin Next ni Supabase): la usan lib/dal.ts y las acciones de auth.
 */

import {
  SECCIONES_CLIENTE,
  SECCIONES_TABLERO,
  type SeccionTablero,
  UsuarioAcceso,
} from "@/lib/contracts/acceso";

/** Claims del JWT de Supabase que nos importan. Solo `app_metadata` (no editable por el usuario). */
export type ClaimsSesion = {
  sub?: string;
  email?: string;
  app_metadata?: { provider?: string; providers?: string[] };
  /** Métodos de autenticación de ESTA sesión, con su momento (segundos Unix). */
  amr?: ({ method?: string; timestamp?: number } | string)[];
};

/** Usuario autorizado: rol, workspace y secciones (lib/contracts/acceso.ts). */
export type Usuario = UsuarioAcceso;

export type ResultadoSesion =
  { estado: "ok"; usuario: Usuario } | { estado: "sin-sesion" } | { estado: "no-autorizado" };

/** Identidad verificada del JWT, antes de mirar permisos. */
export type Identidad = { id: string; email: string };

export type ResultadoIdentidad =
  { estado: "ok"; identidad: Identidad } | { estado: "sin-sesion" } | { estado: "no-autorizado" };

/**
 * Primera barrera: ¿es una sesión válida de una cuenta SOLO de email?
 * 1. JWT con `sub` y `email`.
 * 2. Cuenta SOLO de email (Supabase Auth con contraseña). Si algún día alguien activara un
 *    proveedor OAuth en Supabase, una identidad vinculada no basta para entrar.
 */
export function evaluarIdentidad(claims: ClaimsSesion | null | undefined): ResultadoIdentidad {
  if (!claims?.sub) return { estado: "sin-sesion" };

  const email = claims.email?.trim().toLowerCase();
  const proveedores = claims.app_metadata?.providers ?? [];
  const soloEmail =
    claims.app_metadata?.provider === "email" &&
    proveedores.length > 0 &&
    proveedores.every((p) => p === "email");

  if (!email || !soloEmail) return { estado: "no-autorizado" };
  return { estado: "ok", identidad: { id: claims.sub, email } };
}

/** Fila de la tabla `usuarios` que necesita la autorización. */
export type FilaUsuario = {
  id: string;
  email: string;
  rol: "admin" | "equipo" | "cliente";
  clientId: string | null;
  /** Workspaces adicionales (tabla usuarios_clientes). Ausente = ninguno. */
  clientesAdicionales?: string[];
  secciones: string[];
  activo: boolean;
};

/**
 * Segunda barrera: ¿qué puede hacer esta identidad?
 * - Email en ALLOWED_EMAILS → admin de arranque, tenga o no fila (evita quedarse fuera).
 * - Si no: fila de `usuarios` con el MISMO id y email, activa y coherente con su rol.
 *   Cualquier incoherencia (cliente sin workspace) → sin acceso. Un cliente recibe siempre
 *   SECCIONES_CLIENTE: lo guardado en usuarios.secciones se ignora (sin permisos por sección).
 * Las cuentas solo se crean por invitación (registro público desactivado).
 */
export function resolverAcceso(
  identidad: Identidad,
  fila: FilaUsuario | null,
  allowlist: readonly string[],
): Usuario | null {
  if (allowlist.includes(identidad.email)) {
    return {
      id: identidad.id,
      email: identidad.email,
      rol: "admin",
      clienteId: null,
      secciones: [...SECCIONES_TABLERO],
    };
  }
  if (!fila || !fila.activo || fila.id !== identidad.id || fila.email !== identidad.email) {
    return null;
  }
  const candidato =
    fila.rol === "cliente"
      ? {
          id: fila.id,
          email: fila.email,
          rol: fila.rol,
          clienteId: fila.clientId,
          // Principal primero; los adicionales sin repetir (y sin el principal).
          clienteIds:
            fila.clientId === null
              ? []
              : [...new Set([fila.clientId, ...(fila.clientesAdicionales ?? [])])],
          secciones: [...SECCIONES_CLIENTE],
        }
      : {
          id: fila.id,
          email: fila.email,
          rol: fila.rol,
          clienteId: null,
          secciones: [...SECCIONES_TABLERO],
        };
  const validado = UsuarioAcceso.safeParse(candidato);
  return validado.success ? validado.data : null;
}

/**
 * Identidad + acceso en un paso (lo usa lib/dal.ts y las acciones de login).
 * `emailConfirmado` sale de auth.users.email_confirmed_at (NO del JWT: su user_metadata lo
 * edita el propio usuario). Defensa en profundidad: aunque alguien reabriera el registro
 * público en Supabase, una cuenta sin email confirmado no entra, ni siquiera con un email
 * de ALLOWED_EMAILS que no controla.
 */
export function evaluarSesion(
  claims: ClaimsSesion | null | undefined,
  fila: FilaUsuario | null,
  allowlist: readonly string[],
  emailConfirmado = false,
): ResultadoSesion {
  const resultado = evaluarIdentidad(claims);
  if (resultado.estado !== "ok") return resultado;
  if (!emailConfirmado) return { estado: "no-autorizado" };
  const usuario = resolverAcceso(resultado.identidad, fila, allowlist);
  return usuario ? { estado: "ok", usuario } : { estado: "no-autorizado" };
}

/** ¿Es del equipo de la agencia (admin o equipo)? */
export function esAgencia(usuario: Usuario): boolean {
  return usuario.rol === "admin" || usuario.rol === "equipo";
}

/** Workspaces de un usuario cliente (principal primero). [] para la agencia. */
export function clientesDeUsuario(usuario: Usuario): string[] {
  if (esAgencia(usuario) || usuario.clienteId === null) return [];
  return usuario.clienteIds ?? [usuario.clienteId];
}

/**
 * ¿Puede ver el workspace de este cliente? La agencia ve todos; un cliente, solo los suyos
 * (el principal y los adicionales, DECISIONES 2026-12-04 c).
 */
export function puedeVerCliente(usuario: Usuario, clientId: string): boolean {
  return esAgencia(usuario) || clientesDeUsuario(usuario).includes(clientId);
}

/** ¿Puede ver esta sección del tablero? */
export function puedeVerSeccion(usuario: Usuario, seccion: SeccionTablero): boolean {
  // Cliente: solo SECCIONES_CLIENTE, aunque un Usuario construido a mano traiga otras.
  return (
    esAgencia(usuario) ||
    (SECCIONES_CLIENTE.includes(seccion) && usuario.secciones.includes(seccion))
  );
}

/**
 * ¿Se le muestra esta sección (pestaña y ruta)? Como `puedeVerSeccion` y, para un cliente,
 * las secciones distintas del Resumen solo si su fuente está conectada (`conectada`).
 */
export function puedeVerSeccionConectada(
  usuario: Usuario,
  seccion: SeccionTablero,
  conectada: boolean,
): boolean {
  if (!puedeVerSeccion(usuario, seccion)) return false;
  return esAgencia(usuario) || seccion === "resumen" || conectada;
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
