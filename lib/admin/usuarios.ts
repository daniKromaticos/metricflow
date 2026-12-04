import "server-only";

import { and, asc, eq, isNull, notInArray, sql } from "drizzle-orm";
import { clients, usuarios, usuariosClientes } from "@/db/schema";
import { DatosUsuario, SECCIONES_CLIENTE, type SeccionTablero } from "@/lib/contracts";
import type { BaseDeDatos } from "@/lib/sources/ga4-sync";
import type { ClienteAsignable, UsuarioListado } from "./tipos";

/** Error con mensaje seguro para mostrar al admin (escrito por nosotros, en español). */
export class ErrorAdmin extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorAdmin";
  }
}

/** Parte de la API de administración de Supabase Auth que usamos (permite un doble en tests). */
export type ErrorAuth = { message?: string; code?: string; status?: number } | null;
export type ClienteAdminAuth = {
  auth: {
    admin: {
      inviteUserByEmail(
        email: string,
      ): Promise<{ data: { user: { id: string } | null } | null; error: ErrorAuth }>;
      generateLink(params: { type: "invite" | "recovery"; email: string }): Promise<{
        data: { properties: { hashed_token: string } | null } | null;
        error: ErrorAuth;
      }>;
      deleteUser(id: string): Promise<{ error: ErrorAuth }>;
      updateUserById(
        id: string,
        atributos: { ban_duration: string },
      ): Promise<{ error: ErrorAuth }>;
    };
  };
};

/** Quién ejecuta la operación y qué emails son admins de arranque (ALLOWED_EMAILS). */
export type Contexto = {
  actor: { id: string; email: string };
  emailsArranque: readonly string[];
};

const DESAJUSTE =
  "La cuenta de Supabase de este usuario no coincide con su ficha. Bórrala en Supabase y vuelve a invitarlo.";
const BAN_INDEFINIDO = "876000h"; // ~100 años
const GENERICO = "No se pudo completar la operación con Supabase. Inténtalo de nuevo.";

/** Registra solo código y estado: nunca emails, claves ni el cuerpo del error. */
function registrar(operacion: string, error: unknown) {
  const e = (error ?? {}) as { code?: string; status?: number };
  console.error(`[admin-usuarios] ${operacion} falló`, { codigo: e.code, estado: e.status });
}

const esEmailExistente = (e: ErrorAuth) =>
  e?.code === "email_exists" || /already (been )?registered|already exists/i.test(e?.message ?? "");

/** Traduce un error de Supabase Auth a un mensaje en español sin detalles internos. */
function traducir(operacion: string, error: NonNullable<ErrorAuth>): ErrorAdmin {
  registrar(operacion, error);
  if (error.status === 429 || /rate_limit/.test(error.code ?? "")) {
    return new ErrorAdmin("Se alcanzó el límite de correos de Supabase. Espera unos minutos.");
  }
  if (error.code === "user_not_found") {
    return new ErrorAdmin("La cuenta no existe en Supabase Auth.");
  }
  return new ErrorAdmin(GENERICO);
}

/** postgres-js devuelve un array; PGlite, { rows }. */
function filasDe<T>(resultado: unknown): T[] {
  return (Array.isArray(resultado) ? resultado : ((resultado as { rows?: T[] }).rows ?? [])) as T[];
}

const SECCIONES_CONOCIDAS = new Set<string>([
  "resumen",
  "seo",
  "trafico",
  "anuncios",
  "tendencias",
  "geo",
  "reportes",
]);
const comoSecciones = (s: string[]) =>
  s.filter((x) => SECCIONES_CONOCIDAS.has(x)) as SeccionTablero[];

type InfoAuth = { id: string; pendiente: boolean; ultimaConexion: string | null };

/**
 * Datos de auth.users por email (en minúsculas): si la invitación sigue sin aceptar y cuándo
 * inició sesión por última vez. null si no se puede consultar (el panel no los muestra).
 */
async function infoAuth(
  baseDeDatos: BaseDeDatos,
  emails: string[],
): Promise<Map<string, InfoAuth> | null> {
  if (emails.length === 0) return new Map();
  try {
    const lista = sql.join(
      emails.map((e) => sql`${e.toLowerCase()}`),
      sql`, `,
    );
    const res = await baseDeDatos.execute(
      sql`select id::text as id, lower(email) as email, email_confirmed_at is null as pendiente,
            last_sign_in_at as ultima
          from auth.users where lower(email) in (${lista})`,
    );
    const filas = filasDe<{
      id: string;
      email: string;
      pendiente: boolean;
      ultima: string | Date | null;
    }>(res);
    return new Map(
      filas.map((f) => [
        f.email,
        {
          id: f.id,
          pendiente: f.pendiente,
          ultimaConexion: f.ultima ? new Date(f.ultima).toISOString() : null,
        },
      ]),
    );
  } catch {
    return null; // no se puede saber: el panel no marca pendientes ni última conexión
  }
}

/** Usuarios de la tabla + admins de arranque (ALLOWED_EMAILS) aunque no tengan fila. */
export async function listarUsuarios(
  baseDeDatos: BaseDeDatos,
  emailsArranque: readonly string[],
): Promise<UsuarioListado[]> {
  const filas = await baseDeDatos
    .select({
      id: usuarios.id,
      email: usuarios.email,
      rol: usuarios.rol,
      clienteId: usuarios.clientId,
      clienteNombre: clients.name,
      secciones: usuarios.secciones,
      activo: usuarios.activo,
      invitadoPor: usuarios.invitadoPor,
    })
    .from(usuarios)
    .leftJoin(clients, eq(clients.id, usuarios.clientId))
    .orderBy(asc(usuarios.email));

  // UNA consulta para los workspaces adicionales de todos (solo no archivados, por nombre).
  const adicionales = await baseDeDatos
    .select({ usuarioId: usuariosClientes.usuarioId, id: clients.id, nombre: clients.name })
    .from(usuariosClientes)
    .innerJoin(clients, eq(clients.id, usuariosClientes.clientId))
    .where(isNull(clients.archivedAt))
    .orderBy(asc(clients.name));
  const adicionalesPorUsuario = new Map<string, { id: string; nombre: string }[]>();
  for (const a of adicionales) {
    const lista = adicionalesPorUsuario.get(a.usuarioId) ?? [];
    lista.push({ id: a.id, nombre: a.nombre });
    adicionalesPorUsuario.set(a.usuarioId, lista);
  }

  const arranque = new Set(emailsArranque.map((e) => e.toLowerCase()));
  const auth = await infoAuth(baseDeDatos, [...filas.map((f) => f.email), ...arranque]);
  // Solo vale la cuenta de Auth cuyo id coincide con la ficha (no mezclar cuentas).
  const deFila = (f: { id: string; email: string }) => {
    const a = auth?.get(f.email.toLowerCase());
    return a && a.id === f.id ? a : undefined;
  };

  const lista: UsuarioListado[] = filas.map((f) => ({
    id: f.id,
    email: f.email,
    rol: f.rol,
    clienteId: f.clienteId,
    clienteNombre: f.clienteNombre,
    clientesAdicionales: f.rol === "cliente" ? (adicionalesPorUsuario.get(f.id) ?? []) : [],
    secciones: comoSecciones(f.secciones),
    estado: !f.activo ? "desactivado" : deFila(f)?.pendiente ? "pendiente" : "activo",
    invitadoPor: f.invitadoPor,
    esArranque: arranque.has(f.email),
    ultimaConexion: deFila(f)?.ultimaConexion ?? null,
  }));

  const conFila = new Set(filas.map((f) => f.email));
  for (const email of [...arranque].sort()) {
    if (conFila.has(email)) continue;
    lista.push({
      id: null,
      email,
      rol: "admin",
      clienteId: null,
      clienteNombre: null,
      clientesAdicionales: [],
      secciones: [],
      estado: "activo",
      invitadoPor: null,
      esArranque: true,
      ultimaConexion: auth?.get(email)?.ultimaConexion ?? null,
    });
  }
  // Admins de arranque primero (sort estable: el resto conserva el orden por email).
  return lista.sort((a, b) => Number(b.esArranque) - Number(a.esArranque));
}

/** Clientes no archivados, para el selector del formulario. */
export async function listarClientesAsignables(
  baseDeDatos: BaseDeDatos,
): Promise<ClienteAsignable[]> {
  return baseDeDatos
    .select({ id: clients.id, nombre: clients.name })
    .from(clients)
    .where(isNull(clients.archivedAt))
    .orderBy(asc(clients.name));
}

async function exigirClienteActivo(baseDeDatos: BaseDeDatos, clienteId: string) {
  const [c] = await baseDeDatos
    .select({ archivedAt: clients.archivedAt })
    .from(clients)
    .where(eq(clients.id, clienteId))
    .limit(1);
  if (!c) throw new ErrorAdmin("El cliente elegido no existe.");
  if (c.archivedAt) throw new ErrorAdmin("El cliente elegido está archivado.");
}

/** Cada cliente adicional debe existir y no estar archivado. */
async function exigirAdicionalesActivos(baseDeDatos: BaseDeDatos, ids: readonly string[]) {
  for (const id of ids) await exigirClienteActivo(baseDeDatos, id);
}

/**
 * Deja el conjunto de workspaces adicionales EXACTAMENTE en `ids`: borra los que sobran e
 * inserta los nuevos. Con [] (o al dejar de ser cliente) los vacía. Va dentro de la misma
 * transacción que la escritura de `usuarios`.
 */
async function reemplazarAdicionales(tx: BaseDeDatos, usuarioId: string, ids: readonly string[]) {
  await tx
    .delete(usuariosClientes)
    .where(
      ids.length === 0
        ? eq(usuariosClientes.usuarioId, usuarioId)
        : and(
            eq(usuariosClientes.usuarioId, usuarioId),
            notInArray(usuariosClientes.clientId, [...ids]),
          ),
    );
  if (ids.length > 0) {
    await tx
      .insert(usuariosClientes)
      .values(ids.map((clientId) => ({ usuarioId, clientId })))
      .onConflictDoNothing();
  }
}

const adicionalesDe = (datos: DatosUsuario): string[] =>
  datos.rol === "cliente" ? datos.clientesAdicionales : [];

async function buscarFila(baseDeDatos: BaseDeDatos, id: string) {
  const [fila] = await baseDeDatos.select().from(usuarios).where(eq(usuarios.id, id)).limit(1);
  if (!fila) throw new ErrorAdmin("El usuario no existe.");
  return fila;
}

const esDeArranque = (email: string, ctx: Contexto) =>
  ctx.emailsArranque.some((e) => e.toLowerCase() === email.toLowerCase());

function exigirEditable(fila: { email: string }, ctx: Contexto) {
  if (esDeArranque(fila.email, ctx)) {
    throw new ErrorAdmin(
      "Es un admin de arranque (ALLOWED_EMAILS): se gestiona desde la variable de entorno, no desde el panel.",
    );
  }
}

export type ResultadoInvitacion = {
  id: string;
  /** false si el email ya tenía cuenta en Auth: se vinculó y NO se envió correo. */
  correoEnviado: boolean;
  /** true si se vinculó a una cuenta de Auth que ya existía. */
  vinculada: boolean;
};

/** `bloqueada`: tiene un ban vigente (p. ej. la desactivó el panel antes de borrar su fila). */
type CuentaAuth = { id: string; confirmada: boolean; proveedores: string[]; bloqueada: boolean };

/** Cuenta de auth.users con ese email (null si no existe). */
async function buscarCuentaAuth(
  baseDeDatos: BaseDeDatos,
  email: string,
): Promise<CuentaAuth | null> {
  const res = await baseDeDatos.execute(
    sql`select id::text as id, email_confirmed_at is not null as confirmada,
          raw_app_meta_data->'providers' as proveedores, raw_app_meta_data->>'provider' as proveedor,
          coalesce(banned_until > now(), false) as bloqueada
        from auth.users where lower(email) = ${email}`,
  );
  const f = filasDe<{
    id: string;
    confirmada: boolean;
    proveedores: unknown;
    proveedor: string | null;
    bloqueada: boolean;
  }>(res)[0];
  if (!f) return null;
  let lista: unknown = f.proveedores;
  if (typeof lista === "string") {
    try {
      lista = JSON.parse(lista);
    } catch {
      lista = null;
    }
  }
  const proveedores = Array.isArray(lista) ? lista.map(String) : f.proveedor ? [f.proveedor] : [];
  return { id: f.id, confirmada: f.confirmada, proveedores, bloqueada: f.bloqueada };
}

/** Solo se vinculan cuentas confirmadas y de email y contraseña (la sesión exige solo email). */
function exigirVinculable(cuenta: CuentaAuth) {
  if (!cuenta.confirmada) {
    throw new ErrorAdmin(
      "Esa cuenta existe pero nunca confirmó su email: bórrala en Supabase o pide que use «¿Olvidaste tu contraseña?».",
    );
  }
  if (cuenta.proveedores.some((p) => p !== "email")) {
    throw new ErrorAdmin(
      "Esa cuenta usa otro método de acceso y MetricFlow solo admite email y contraseña.",
    );
  }
}

/**
 * Cuenta de Auth para una invitación: la existente (vinculable) o una nueva creada con
 * inviteUserByEmail (envía el correo). Se mira ANTES de invitar para que solo se compense
 * (deleteUser) una cuenta creada por esta llamada.
 */
async function obtenerCuentaParaInvitar(
  baseDeDatos: BaseDeDatos,
  admin: ClienteAdminAuth,
  email: string,
): Promise<{ id: string; nuevo: boolean; bloqueada: boolean }> {
  const previa = await buscarCuentaAuth(baseDeDatos, email);
  if (previa) {
    exigirVinculable(previa);
    return { id: previa.id, nuevo: false, bloqueada: previa.bloqueada };
  }
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email);
  if (error && esEmailExistente(error)) {
    // Otra invitación concurrente la creó entre la consulta y esta llamada: se vincula.
    const creada = await buscarCuentaAuth(baseDeDatos, email);
    if (!creada) throw new ErrorAdmin(GENERICO);
    exigirVinculable(creada);
    return { id: creada.id, nuevo: false, bloqueada: creada.bloqueada };
  }
  if (error || !data?.user) throw traducir("invitar", error ?? {});
  return { id: data.user.id, nuevo: true, bloqueada: false };
}

/** Invita a un usuario: crea la cuenta en Auth (envía el correo) y su fila de permisos. */
export async function invitarUsuario(
  baseDeDatos: BaseDeDatos,
  admin: ClienteAdminAuth,
  entrada: unknown,
  ctx: Contexto,
): Promise<ResultadoInvitacion> {
  const datos = DatosUsuario.parse(entrada);

  if (esDeArranque(datos.email, ctx)) {
    throw new ErrorAdmin("Ese email ya es admin de arranque (ALLOWED_EMAILS).");
  }
  const [existente] = await baseDeDatos
    .select({ id: usuarios.id })
    .from(usuarios)
    .where(eq(usuarios.email, datos.email))
    .limit(1);
  if (existente) throw new ErrorAdmin("Ese email ya tiene acceso. Edita sus permisos en la tabla.");
  if (datos.rol === "cliente") {
    await exigirClienteActivo(baseDeDatos, datos.clienteId);
    await exigirAdicionalesActivos(baseDeDatos, datos.clientesAdicionales);
  }

  const cuenta = await obtenerCuentaParaInvitar(baseDeDatos, admin, datos.email);
  const { id, nuevo } = cuenta;
  let desbloqueada = false;
  // Una cuenta vinculada puede seguir bloqueada (se desactivó y luego se borró su fila).
  // Invitarla es dar acceso: se quita el ban ANTES de crear la fila, así nunca queda activa
  // y baneada a la vez.
  if (!nuevo && cuenta.bloqueada) {
    const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
    if (error) throw traducir("desbloquear al vincular", error);
    desbloqueada = true;
  }

  try {
    await baseDeDatos.transaction(async (tx) => {
      await tx.insert(usuarios).values({
        id,
        email: datos.email,
        rol: datos.rol,
        clientId: datos.rol === "cliente" ? datos.clienteId : null,
        secciones: datos.rol === "cliente" ? [...SECCIONES_CLIENTE] : [],
        activo: true,
        invitadoPor: ctx.actor.email,
      });
      await reemplazarAdicionales(tx, id, adicionalesDe(datos));
    });
  } catch (fallo) {
    registrar("insertar usuario", fallo);
    if (nuevo) {
      // No dejar una cuenta huérfana en Auth con el correo ya enviado.
      const { error: errorBorrado } = await admin.auth.admin.deleteUser(id);
      if (errorBorrado) registrar("compensar alta", errorBorrado);
    } else if (desbloqueada) {
      // Sin fila, la cuenta vuelve a quedar como estaba: bloqueada.
      const { error: errorBan } = await admin.auth.admin.updateUserById(id, {
        ban_duration: BAN_INDEFINIDO,
      });
      if (errorBan) registrar("compensar desbloqueo", errorBan);
    }
    throw new ErrorAdmin("No se pudo guardar el usuario. Inténtalo de nuevo.");
  }
  return { id, correoEnviado: nuevo, vinculada: !nuevo };
}

/** Cambia rol, cliente y clientes adicionales (un cliente siempre queda con SECCIONES_CLIENTE). El email no se cambia. */
export async function actualizarUsuario(
  baseDeDatos: BaseDeDatos,
  id: string,
  cambios: unknown,
  ctx: Contexto,
): Promise<void> {
  const fila = await buscarFila(baseDeDatos, id);
  exigirEditable(fila, ctx);
  const datos = DatosUsuario.parse({ ...(cambios as object), email: fila.email });
  if (fila.id === ctx.actor.id && datos.rol !== "admin") {
    throw new ErrorAdmin("No puedes quitarte el rol de admin a ti mismo.");
  }
  if (datos.rol === "cliente") {
    await exigirClienteActivo(baseDeDatos, datos.clienteId);
    await exigirAdicionalesActivos(baseDeDatos, datos.clientesAdicionales);
  }
  // Una sola transacción: la ficha y sus workspaces adicionales cambian juntos o no cambian.
  await baseDeDatos.transaction(async (tx) => {
    await tx
      .update(usuarios)
      .set({
        rol: datos.rol,
        clientId: datos.rol === "cliente" ? datos.clienteId : null,
        secciones: datos.rol === "cliente" ? [...SECCIONES_CLIENTE] : [],
      })
      .where(eq(usuarios.id, id));
    await reemplazarAdicionales(tx, id, adicionalesDe(datos));
  });
}

/**
 * Desactiva: primero la fila (corta el acceso en la siguiente request) y luego el ban en Auth
 * (impide nuevos inicios de sesión y renovaciones del token).
 */
export async function desactivarUsuario(
  baseDeDatos: BaseDeDatos,
  admin: ClienteAdminAuth,
  id: string,
  ctx: Contexto,
): Promise<void> {
  const fila = await buscarFila(baseDeDatos, id);
  exigirEditable(fila, ctx);
  if (fila.id === ctx.actor.id) throw new ErrorAdmin("No puedes desactivarte a ti mismo.");
  await baseDeDatos.update(usuarios).set({ activo: false }).where(eq(usuarios.id, id));
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: BAN_INDEFINIDO });
  if (error) {
    registrar("banear", error);
    throw new ErrorAdmin(
      "Se desactivó el acceso, pero no se pudo bloquear la cuenta en Supabase. Vuelve a intentarlo.",
    );
  }
}

/** Reactiva: primero quita el ban; solo si funciona se marca activo (nunca queda activo y baneado). */
export async function reactivarUsuario(
  baseDeDatos: BaseDeDatos,
  admin: ClienteAdminAuth,
  id: string,
  ctx: Contexto,
): Promise<void> {
  const fila = await buscarFila(baseDeDatos, id);
  exigirEditable(fila, ctx);
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
  if (error) throw traducir("desbanear", error);
  await baseDeDatos.update(usuarios).set({ activo: true }).where(eq(usuarios.id, id));
}

/**
 * Reenvía la invitación a quien aún no la ha aceptado. Supabase reenvía el correo si la cuenta
 * sigue sin confirmar y responde "email_exists" si ya la aceptó.
 */
export async function reenviarInvitacion(
  baseDeDatos: BaseDeDatos,
  admin: ClienteAdminAuth,
  id: string,
  ctx: Contexto,
): Promise<void> {
  const fila = await buscarFila(baseDeDatos, id);
  exigirEditable(fila, ctx);
  if (!fila.activo) throw new ErrorAdmin("El usuario está desactivado. Reactívalo primero.");
  // La cuenta de Auth debe ser la de esta fila: si no existe, invitar crearía una huérfana.
  const cuenta = await buscarCuentaAuth(baseDeDatos, fila.email);
  if (!cuenta || cuenta.id !== fila.id) throw new ErrorAdmin(DESAJUSTE);
  const { data, error } = await admin.auth.admin.inviteUserByEmail(fila.email);
  if (!error && data?.user && data.user.id !== fila.id) throw new ErrorAdmin(DESAJUSTE);
  if (error && esEmailExistente(error)) {
    throw new ErrorAdmin("Esa persona ya aceptó la invitación. Puede usar «Olvidé mi contraseña».");
  }
  if (error) throw traducir("reenviar", error);
}

export type TipoEnlace = "invite" | "recovery";

/**
 * Origen (esquema + host) para construir enlaces de la app. Acepta solo http(s) y, en
 * producción, solo https. Devuelve null si no es válido.
 */
export function resolverOrigen(candidato: string | null | undefined, produccion: boolean) {
  if (!candidato) return null;
  try {
    const url = new URL(candidato);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && !produccion)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Enlace de acceso para entregar a mano (sin correo): invitación si la cuenta nunca se
 * confirmó, recuperación si ya está confirmada. Se usa el `hashed_token` con la ruta
 * /confirmar de la app (verifyOtp), NO la action_link de Supabase (flujo implícito con #access_token).
 * El enlace es un secreto de un solo uso: no se registra ni se guarda.
 */
export async function generarEnlaceAcceso(
  baseDeDatos: BaseDeDatos,
  admin: ClienteAdminAuth,
  id: string,
  origen: string,
  ctx: Contexto,
): Promise<{ enlace: string; tipo: TipoEnlace }> {
  const fila = await buscarFila(baseDeDatos, id);
  exigirEditable(fila, ctx);
  if (!fila.activo) throw new ErrorAdmin("El usuario está desactivado. Reactívalo primero.");
  const cuenta = await buscarCuentaAuth(baseDeDatos, fila.email);
  if (!cuenta || cuenta.id !== fila.id) throw new ErrorAdmin(DESAJUSTE);

  const tipo: TipoEnlace = cuenta.confirmada ? "recovery" : "invite";
  const { data, error } = await admin.auth.admin.generateLink({ type: tipo, email: fila.email });
  if (error) throw traducir("generar enlace", error);
  const token = data?.properties?.hashed_token;
  if (!token) throw new ErrorAdmin(GENERICO);
  const enlace = `${origen}/confirmar?token_hash=${encodeURIComponent(token)}&type=${tipo}&next=${encodeURIComponent("/nueva-contrasena")}`;
  return { enlace, tipo };
}
