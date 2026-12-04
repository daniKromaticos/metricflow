import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";

import {
  actualizarUsuario,
  type ClienteAdminAuth,
  type Contexto,
  desactivarUsuario,
  ErrorAdmin,
  generarEnlaceAcceso,
  resolverOrigen,
  invitarUsuario,
  listarUsuarios,
  reactivarUsuario,
  reenviarInvitacion,
} from "./usuarios";

const pg = new PGlite();
const baseDeDatos = drizzle(pg, { schema });

beforeAll(async () => {
  await pg.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE SCHEMA vault;
    CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), secret text NOT NULL);
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, last_sign_in_at timestamptz, banned_until timestamptz);
  `);
  await migrate(baseDeDatos, { migrationsFolder: join(__dirname, "../../db/migrations") });
});
afterAll(async () => {
  await pg.close();
});

const ADMIN = { id: "00000000-0000-4000-8000-000000000001", email: "admin@agencia.com" };
const ctx: Contexto = { actor: ADMIN, emailsArranque: ["root@agencia.com"] };

const ctxCon = (email: string): Contexto => ({ actor: ADMIN, emailsArranque: [email] });

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n + 100).padStart(12, "0")}`;

function authFalso(
  opciones: {
    invitar?: () => ReturnType<ClienteAdminAuth["auth"]["admin"]["inviteUserByEmail"]>;
    actualizar?: () => Promise<{ error: { code?: string } | null }>;
  } = {},
) {
  const nuevoId = uuid();
  const admin = {
    auth: {
      admin: {
        inviteUserByEmail: vi.fn(
          opciones.invitar ?? (async () => ({ data: { user: { id: nuevoId } }, error: null })),
        ),
        generateLink: vi.fn(async () => ({
          data: { properties: { hashed_token: "tok/en+raro&x=1" } },
          error: null,
        })),
        deleteUser: vi.fn(async () => ({ error: null })),
        updateUserById: vi.fn(opciones.actualizar ?? (async () => ({ error: null }))),
      },
    },
  };
  return { admin: admin as ClienteAdminAuth & typeof admin, nuevoId };
}

async function crearCliente(archivado = false) {
  const [c] = await baseDeDatos
    .insert(schema.clients)
    .values({
      name: `Cliente ${++n}`,
      slug: `cliente-${n}`,
      archivedAt: archivado ? new Date() : null,
    })
    .returning();
  return c!;
}

async function crearUsuario(email: string, rol: "admin" | "equipo" = "equipo", activo = true) {
  const id = uuid();
  await baseDeDatos.insert(schema.usuarios).values({ id, email, rol, activo, invitadoPor: "x" });
  return id;
}

const adicionalesDe = async (id: string) =>
  (
    await baseDeDatos
      .select({ clientId: schema.usuariosClientes.clientId })
      .from(schema.usuariosClientes)
      .where(eq(schema.usuariosClientes.usuarioId, id))
  )
    .map((r) => r.clientId)
    .sort();

const fila = async (id: string) =>
  (await baseDeDatos.select().from(schema.usuarios).where(eq(schema.usuarios.id, id)))[0];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function cuentaAuth(
  id: string,
  email: string,
  opciones: { confirmada?: boolean; proveedores?: string[] } = {},
) {
  const { confirmada = true, proveedores = ["email"] } = opciones;
  await pg.exec(`INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data)
    VALUES ('${id}', '${email}', ${confirmada ? "now()" : "NULL"},
    '${JSON.stringify({ provider: proveedores[0], providers: proveedores })}')`);
}

describe("invitarUsuario", () => {
  it("cuenta existente sin confirmar: no se vincula", async () => {
    await cuentaAuth(uuid(), "sinconf@agencia.com", { confirmada: false });
    const { admin } = authFalso();
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "sinconf@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/nunca confirmó/);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("cuenta existente con OAuth: no se vincula", async () => {
    await cuentaAuth(uuid(), "oauth@agencia.com", { proveedores: ["email", "google"] });
    const { admin } = authFalso();
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "oauth@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/otro método de acceso/);
  });

  it("invitación concurrente: el insert falla con cuenta preexistente y NO se borra", async () => {
    const concurrente = uuid();
    const { admin } = authFalso({
      invitar: async () => {
        // Otra petición crea la cuenta y su ficha justo antes de que esta termine.
        await cuentaAuth(concurrente, "carrera@agencia.com");
        await baseDeDatos
          .insert(schema.usuarios)
          .values({ id: concurrente, email: "carrera@agencia.com", rol: "equipo" });
        return { data: null, error: { code: "email_exists", status: 422 } };
      },
    });
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "carrera@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/No se pudo guardar/);
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("usuario nuevo: invita en Auth y guarda la fila con quién invitó", async () => {
    const { admin, nuevoId } = authFalso();
    const r = await invitarUsuario(
      baseDeDatos,
      admin,
      { email: "Nuevo@Agencia.com", rol: "equipo" },
      ctx,
    );
    expect(r).toEqual({ id: nuevoId, correoEnviado: true, vinculada: false });
    expect(admin.auth.admin.inviteUserByEmail).toHaveBeenCalledWith("nuevo@agencia.com");
    expect(await fila(nuevoId)).toMatchObject({
      email: "nuevo@agencia.com",
      rol: "equipo",
      clientId: null,
      secciones: [],
      activo: true,
      invitadoPor: "admin@agencia.com",
    });
  });

  it("cliente: guarda su cliente y siempre SECCIONES_CLIENTE (ignora secciones enviadas)", async () => {
    const c = await crearCliente();
    const { admin, nuevoId } = authFalso();
    await invitarUsuario(
      baseDeDatos,
      admin,
      { email: "cli@marca.com", rol: "cliente", clienteId: c.id, secciones: ["resumen", "seo"] },
      ctx,
    );
    expect(await fila(nuevoId)).toMatchObject({
      rol: "cliente",
      clientId: c.id,
      secciones: ["resumen", "trafico", "anuncios"],
    });
  });

  it("email ya en Auth: vincula la cuenta existente y no reenvía", async () => {
    const previo = uuid();
    await pg.exec(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data) VALUES ('${previo}', 'Vieja@Agencia.com', now(), '{"provider":"email","providers":["email"]}')`,
    );
    const { admin } = authFalso();
    const r = await invitarUsuario(
      baseDeDatos,
      admin,
      { email: "vieja@agencia.com", rol: "admin" },
      ctx,
    );
    expect(r).toEqual({ id: previo, correoEnviado: false, vinculada: true });
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
    expect((await fila(previo))?.rol).toBe("admin");
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("cuenta existente bloqueada (desactivada y luego borrada): la desbloquea al vincular", async () => {
    const previo = uuid();
    await pg.exec(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data, banned_until) VALUES ('${previo}', 'baneada@agencia.com', now(), '{"provider":"email","providers":["email"]}', now() + interval '100 years')`,
    );
    const { admin } = authFalso();
    const r = await invitarUsuario(
      baseDeDatos,
      admin,
      { email: "baneada@agencia.com", rol: "equipo" },
      ctx,
    );
    expect(r).toEqual({ id: previo, correoEnviado: false, vinculada: true });
    expect(admin.auth.admin.updateUserById).toHaveBeenCalledWith(previo, { ban_duration: "none" });
    expect((await fila(previo))?.activo).toBe(true);
  });

  it("ban caducado: vincula sin tocar el ban", async () => {
    const previo = uuid();
    await pg.exec(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data, banned_until) VALUES ('${previo}', 'ban-viejo@agencia.com', now(), '{"provider":"email","providers":["email"]}', now() - interval '1 day')`,
    );
    const { admin } = authFalso();
    await invitarUsuario(
      baseDeDatos,
      admin,
      { email: "ban-viejo@agencia.com", rol: "equipo" },
      ctx,
    );
    expect(admin.auth.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("si no se puede desbloquear, no crea la fila", async () => {
    const previo = uuid();
    await pg.exec(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data, banned_until) VALUES ('${previo}', 'sin-desbloqueo@agencia.com', now(), '{"provider":"email","providers":["email"]}', now() + interval '100 years')`,
    );
    const { admin } = authFalso({ actualizar: async () => ({ error: { code: "unexpected" } }) });
    await expect(
      invitarUsuario(
        baseDeDatos,
        admin,
        { email: "sin-desbloqueo@agencia.com", rol: "equipo" },
        ctx,
      ),
    ).rejects.toThrow(/No se pudo completar/);
    expect(await fila(previo)).toBeUndefined();
  });

  it("si el insert falla tras desbloquear, vuelve a bloquear la cuenta", async () => {
    // La fila ya existe con otro email y el mismo id: el insert falla por clave primaria.
    const previo = await crearUsuario("ocupa-id@agencia.com");
    await pg.exec(
      `INSERT INTO auth.users (id, email, email_confirmed_at, raw_app_meta_data, banned_until) VALUES ('${previo}', 'rebloqueo@agencia.com', now(), '{"provider":"email","providers":["email"]}', now() + interval '100 years')`,
    );
    const { admin } = authFalso();
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "rebloqueo@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/No se pudo guardar/);
    expect(admin.auth.admin.updateUserById).toHaveBeenNthCalledWith(1, previo, {
      ban_duration: "none",
    });
    expect(admin.auth.admin.updateUserById).toHaveBeenNthCalledWith(2, previo, {
      ban_duration: "876000h",
    });
    expect(admin.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("email ya en usuarios: error claro y no llama a Auth", async () => {
    await crearUsuario("dup@agencia.com");
    const { admin } = authFalso();
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "DUP@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/ya tiene acceso/);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("email de un admin de arranque: rechazado", async () => {
    const { admin } = authFalso();
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "root@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/admin de arranque/);
  });

  it("si el insert falla tras crear la cuenta nueva, la borra de Auth", async () => {
    // Un id ya usado hace fallar el insert (clave primaria).
    const ocupado = await crearUsuario("ocupado@agencia.com");
    const { admin } = authFalso({
      invitar: async () => ({ data: { user: { id: ocupado } }, error: null }),
    });
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "otro@agencia.com", rol: "equipo" }, ctx),
    ).rejects.toThrow(/No se pudo guardar/);
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith(ocupado);
  });

  it("cliente archivado o inexistente: rechazado sin invitar", async () => {
    const archivado = await crearCliente(true);
    const { admin } = authFalso();
    await expect(
      invitarUsuario(
        baseDeDatos,
        admin,
        { email: "a@marca.com", rol: "cliente", clienteId: archivado.id, secciones: ["seo"] },
        ctx,
      ),
    ).rejects.toThrow(/archivado/);
    await expect(
      invitarUsuario(
        baseDeDatos,
        admin,
        { email: "b@marca.com", rol: "cliente", clienteId: uuid(), secciones: ["seo"] },
        ctx,
      ),
    ).rejects.toThrow(/no existe/);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("cliente con adicionales: guarda el principal y los otros workspaces", async () => {
    const [p, a, b] = [await crearCliente(), await crearCliente(), await crearCliente()];
    const { admin, nuevoId } = authFalso();
    await invitarUsuario(
      baseDeDatos,
      admin,
      {
        email: "multi@marca.com",
        rol: "cliente",
        clienteId: p.id,
        clientesAdicionales: [a.id, b.id],
      },
      ctx,
    );
    expect((await fila(nuevoId))?.clientId).toBe(p.id);
    expect(await adicionalesDe(nuevoId)).toEqual([a.id, b.id].sort());
  });

  it("adicional archivado o inexistente: rechazado sin invitar", async () => {
    const p = await crearCliente();
    const archivado = await crearCliente(true);
    const { admin } = authFalso();
    await expect(
      invitarUsuario(
        baseDeDatos,
        admin,
        {
          email: "x1@marca.com",
          rol: "cliente",
          clienteId: p.id,
          clientesAdicionales: [archivado.id],
        },
        ctx,
      ),
    ).rejects.toThrow(/archivado/);
    await expect(
      invitarUsuario(
        baseDeDatos,
        admin,
        { email: "x2@marca.com", rol: "cliente", clienteId: p.id, clientesAdicionales: [uuid()] },
        ctx,
      ),
    ).rejects.toThrow(/no existe/);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("si falla la inserción con adicionales, no queda nada y se compensa la cuenta nueva", async () => {
    const p = await crearCliente();
    const a = await crearCliente();
    const ocupado = await crearUsuario("ocupado2@agencia.com");
    const { admin } = authFalso({
      invitar: async () => ({ data: { user: { id: ocupado } }, error: null }),
    });
    await expect(
      invitarUsuario(
        baseDeDatos,
        admin,
        { email: "otro2@marca.com", rol: "cliente", clienteId: p.id, clientesAdicionales: [a.id] },
        ctx,
      ),
    ).rejects.toThrow(/No se pudo guardar/);
    expect(admin.auth.admin.deleteUser).toHaveBeenCalledWith(ocupado);
    expect(await adicionalesDe(ocupado)).toEqual([]);
  });

  it("valida con el contrato (cliente sin cliente)", async () => {
    const { admin } = authFalso();
    await expect(
      invitarUsuario(baseDeDatos, admin, { email: "c@marca.com", rol: "cliente" }, ctx),
    ).rejects.toThrow();
  });

  it("errores de Supabase: mensaje en español, sin filtrar detalles ni el email en logs", async () => {
    const { admin } = authFalso({
      invitar: async () => ({
        data: null,
        error: { message: "boom secreto sb_secret_abc", status: 500 },
      }),
    });
    const intento = invitarUsuario(
      baseDeDatos,
      admin,
      { email: "x@agencia.com", rol: "equipo" },
      ctx,
    );
    await expect(intento).rejects.toThrow(ErrorAdmin);
    await expect(intento).rejects.not.toThrow(/secreto/);
    const registrado = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(registrado).not.toContain("x@agencia.com");
    expect(registrado).not.toContain("sb_secret");
  });
});

describe("actualizarUsuario", () => {
  it("cambia de equipo a cliente y de vuelta limpia cliente y secciones", async () => {
    const c = await crearCliente();
    const id = await crearUsuario("edit@agencia.com");
    await actualizarUsuario(
      baseDeDatos,
      id,
      { rol: "cliente", clienteId: c.id, secciones: ["geo"] },
      ctx,
    );
    expect(await fila(id)).toMatchObject({
      rol: "cliente",
      clientId: c.id,
      secciones: ["resumen", "trafico", "anuncios"],
    });
    await actualizarUsuario(baseDeDatos, id, { rol: "equipo" }, ctx);
    expect(await fila(id)).toMatchObject({ rol: "equipo", clientId: null, secciones: [] });
  });

  it("edición: añade y quita adicionales reemplazando el conjunto", async () => {
    const [p, a, b, c] = [
      await crearCliente(),
      await crearCliente(),
      await crearCliente(),
      await crearCliente(),
    ];
    const id = await crearUsuario("edit-multi@agencia.com");
    await actualizarUsuario(
      baseDeDatos,
      id,
      { rol: "cliente", clienteId: p.id, clientesAdicionales: [a.id, b.id] },
      ctx,
    );
    expect(await adicionalesDe(id)).toEqual([a.id, b.id].sort());
    // Quita a, mantiene b y añade c.
    await actualizarUsuario(
      baseDeDatos,
      id,
      { rol: "cliente", clienteId: p.id, clientesAdicionales: [b.id, c.id] },
      ctx,
    );
    expect(await adicionalesDe(id)).toEqual([b.id, c.id].sort());
    // El nuevo principal estaba entre los adicionales: el contrato lo rechaza y nada cambia.
    await expect(
      actualizarUsuario(
        baseDeDatos,
        id,
        { rol: "cliente", clienteId: b.id, clientesAdicionales: [b.id] },
        ctx,
      ),
    ).rejects.toThrow();
    expect(await adicionalesDe(id)).toEqual([b.id, c.id].sort());
  });

  it("cambiar a equipo o admin vacía los adicionales", async () => {
    const p = await crearCliente();
    const a = await crearCliente();
    const id = await crearUsuario("edit-vacia@agencia.com");
    await actualizarUsuario(
      baseDeDatos,
      id,
      { rol: "cliente", clienteId: p.id, clientesAdicionales: [a.id] },
      ctx,
    );
    expect(await adicionalesDe(id)).toEqual([a.id]);
    await actualizarUsuario(baseDeDatos, id, { rol: "equipo" }, ctx);
    expect(await adicionalesDe(id)).toEqual([]);
    expect(await fila(id)).toMatchObject({ rol: "equipo", clientId: null });
  });

  it("adicional archivado o inexistente: rechazado y no se escribe nada", async () => {
    const p = await crearCliente();
    const a = await crearCliente();
    const archivado = await crearCliente(true);
    const id = await crearUsuario("edit-rechaza@agencia.com");
    await actualizarUsuario(
      baseDeDatos,
      id,
      { rol: "cliente", clienteId: p.id, clientesAdicionales: [a.id] },
      ctx,
    );
    await expect(
      actualizarUsuario(
        baseDeDatos,
        id,
        { rol: "cliente", clienteId: p.id, clientesAdicionales: [archivado.id] },
        ctx,
      ),
    ).rejects.toThrow(/archivado/);
    await expect(
      actualizarUsuario(
        baseDeDatos,
        id,
        { rol: "cliente", clienteId: p.id, clientesAdicionales: [uuid()] },
        ctx,
      ),
    ).rejects.toThrow(/no existe/);
    expect(await adicionalesDe(id)).toEqual([a.id]);
  });

  it("un admin no puede quitarse el rol admin a sí mismo", async () => {
    await baseDeDatos
      .insert(schema.usuarios)
      .values({ id: ADMIN.id, email: ADMIN.email, rol: "admin" });
    await expect(actualizarUsuario(baseDeDatos, ADMIN.id, { rol: "equipo" }, ctx)).rejects.toThrow(
      /ti mismo/,
    );
    await expect(
      actualizarUsuario(baseDeDatos, ADMIN.id, { rol: "admin" }, ctx),
    ).resolves.toBeUndefined();
  });

  it("los admins de arranque no se editan", async () => {
    const id = await crearUsuario("root-edit@agencia.com", "admin");
    await expect(
      actualizarUsuario(baseDeDatos, id, { rol: "equipo" }, ctxCon("root-edit@agencia.com")),
    ).rejects.toThrow(/arranque/);
    expect((await fila(id))?.rol).toBe("admin");
  });

  it("cliente archivado: rechazado", async () => {
    const c = await crearCliente(true);
    const id = await crearUsuario("edit2@agencia.com");
    await expect(
      actualizarUsuario(
        baseDeDatos,
        id,
        { rol: "cliente", clienteId: c.id, secciones: ["seo"] },
        ctx,
      ),
    ).rejects.toThrow(/archivado/);
  });
});

describe("desactivar y reactivar", () => {
  it("desactivar marca inactivo y banea la cuenta en Auth", async () => {
    const id = await crearUsuario("baja@agencia.com");
    const { admin } = authFalso();
    await desactivarUsuario(baseDeDatos, admin, id, ctx);
    expect((await fila(id))?.activo).toBe(false);
    expect(admin.auth.admin.updateUserById).toHaveBeenCalledWith(id, { ban_duration: "876000h" });
  });

  it("no se puede desactivar a uno mismo ni a un admin de arranque", async () => {
    await baseDeDatos
      .insert(schema.usuarios)
      .values({ id: ADMIN.id, email: ADMIN.email, rol: "admin" })
      .onConflictDoNothing();
    const raiz = await crearUsuario("root-baja@agencia.com", "admin");
    const ctxRaiz = ctxCon("root-baja@agencia.com");
    const { admin } = authFalso();
    await expect(desactivarUsuario(baseDeDatos, admin, ADMIN.id, ctxRaiz)).rejects.toThrow(
      /ti mismo/,
    );
    await expect(desactivarUsuario(baseDeDatos, admin, raiz, ctxRaiz)).rejects.toThrow(/arranque/);
    expect(admin.auth.admin.updateUserById).not.toHaveBeenCalled();
    expect((await fila(ADMIN.id))?.activo).toBe(true);
  });

  it("reactivar quita el ban y marca activo; si el ban no se quita, sigue inactivo", async () => {
    const id = await crearUsuario("vuelve@agencia.com", "equipo", false);
    const fallo = authFalso({ actualizar: async () => ({ error: { code: "x", status: 500 } }) });
    await expect(reactivarUsuario(baseDeDatos, fallo.admin, id, ctx)).rejects.toThrow(ErrorAdmin);
    expect((await fila(id))?.activo).toBe(false);

    const { admin } = authFalso();
    await reactivarUsuario(baseDeDatos, admin, id, ctx);
    expect(admin.auth.admin.updateUserById).toHaveBeenCalledWith(id, { ban_duration: "none" });
    expect((await fila(id))?.activo).toBe(true);
  });

  it("usuario inexistente: error claro", async () => {
    const { admin } = authFalso();
    await expect(desactivarUsuario(baseDeDatos, admin, uuid(), ctx)).rejects.toThrow(/no existe/);
  });
});

describe("reenviarInvitacion", () => {
  it("cuenta de Auth con otro id (antes de invitar): aborta sin invitar", async () => {
    const id = await crearUsuario("desajuste@agencia.com");
    await cuentaAuth(uuid(), "desajuste@agencia.com");
    const { admin } = authFalso();
    await expect(reenviarInvitacion(baseDeDatos, admin, id, ctx)).rejects.toThrow(/no coincide/);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("Supabase devuelve una cuenta con otro id: aborta", async () => {
    const id = await crearUsuario("desajuste2@agencia.com");
    await cuentaAuth(id, "desajuste2@agencia.com");
    const { admin } = authFalso({
      invitar: async () => ({ data: { user: { id: uuid() } }, error: null }),
    });
    await expect(reenviarInvitacion(baseDeDatos, admin, id, ctx)).rejects.toThrow(/no coincide/);
  });

  it("sin cuenta en Auth: aborta sin invitar (no crea huérfanas)", async () => {
    const id = await crearUsuario("sincuenta@agencia.com");
    const { admin } = authFalso();
    await expect(reenviarInvitacion(baseDeDatos, admin, id, ctx)).rejects.toThrow(/no coincide/);
    expect(admin.auth.admin.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("reenvía si Supabase lo permite", async () => {
    const id = await crearUsuario("pend@agencia.com");
    await cuentaAuth(id, "pend@agencia.com");
    const { admin } = authFalso({ invitar: async () => ({ data: { user: { id } }, error: null }) });
    await reenviarInvitacion(baseDeDatos, admin, id, ctx);
    expect(admin.auth.admin.inviteUserByEmail).toHaveBeenCalledWith("pend@agencia.com");
  });

  it("si ya aceptó la invitación, lo explica", async () => {
    const id = await crearUsuario("acepto@agencia.com");
    await cuentaAuth(id, "acepto@agencia.com");
    const { admin } = authFalso({
      invitar: async () => ({ data: null, error: { code: "email_exists", status: 422 } }),
    });
    await expect(reenviarInvitacion(baseDeDatos, admin, id, ctx)).rejects.toThrow(/ya aceptó/);
  });
});

describe("listarUsuarios", () => {
  it("incluye cliente, estado pendiente/desactivado y admins de arranque sin fila", async () => {
    const c = await crearCliente();
    const pendiente = uuid();
    const activo = uuid();
    await baseDeDatos.insert(schema.usuarios).values([
      { id: pendiente, email: "lista-pend@agencia.com", rol: "equipo" },
      {
        id: activo,
        email: "lista-act@marca.com",
        rol: "cliente",
        clientId: c.id,
        secciones: ["seo"],
      },
    ]);
    await pg.exec(`
      INSERT INTO auth.users (id, email, email_confirmed_at, last_sign_in_at) VALUES
        ('${pendiente}', 'lista-pend@agencia.com', NULL, NULL),
        ('${activo}', 'lista-act@marca.com', now(), '2026-11-20T15:30:00Z'),
        ('${uuid()}', 'Root-Lista@agencia.com', now(), '2026-11-21T08:00:00Z')`);
    const lista = await listarUsuarios(baseDeDatos, ["root-lista@agencia.com"]);
    expect(lista[0]).toMatchObject({
      email: "root-lista@agencia.com",
      esArranque: true,
      id: null,
      rol: "admin",
      ultimaConexion: "2026-11-21T08:00:00.000Z",
    });
    expect(lista.find((u) => u.id === pendiente)).toMatchObject({
      estado: "pendiente",
      ultimaConexion: null,
    });
    expect(lista.find((u) => u.id === activo)).toMatchObject({
      estado: "activo",
      ultimaConexion: "2026-11-20T15:30:00.000Z",
      clienteNombre: c.name,
      secciones: ["seo"],
    });
  });
});

describe("listarUsuarios con adicionales", () => {
  it("rellena clientesAdicionales por nombre, sin archivados y [] para quien no es cliente", async () => {
    const p = await crearCliente();
    const [z, a] = [await crearCliente(), await crearCliente()];
    await baseDeDatos
      .update(schema.clients)
      .set({ name: "Zeta adic" })
      .where(eq(schema.clients.id, z.id));
    await baseDeDatos
      .update(schema.clients)
      .set({ name: "Alfa adic" })
      .where(eq(schema.clients.id, a.id));
    const archivado = await crearCliente(true);
    const id = await crearUsuario("lista-multi@marca.com");
    const otro = await crearUsuario("lista-eq@agencia.com");
    await actualizarUsuario(
      baseDeDatos,
      id,
      { rol: "cliente", clienteId: p.id, clientesAdicionales: [z.id, a.id] },
      ctx,
    );
    // El cliente adicional se archiva después: deja de listarse.
    await baseDeDatos
      .insert(schema.usuariosClientes)
      .values({ usuarioId: id, clientId: archivado.id });
    const lista = await listarUsuarios(baseDeDatos, []);
    expect(lista.find((u) => u.id === id)?.clientesAdicionales).toEqual([
      { id: a.id, nombre: "Alfa adic" },
      { id: z.id, nombre: "Zeta adic" },
    ]);
    expect(lista.find((u) => u.id === otro)?.clientesAdicionales).toEqual([]);
  });
});

describe("generarEnlaceAcceso", () => {
  const ORIGEN = "https://app.agencia.com";

  it("cuenta sin confirmar: invitación; confirmada: recuperación; URL con hashed_token escapado", async () => {
    const a = await crearUsuario("enl-a@agencia.com");
    await cuentaAuth(a, "enl-a@agencia.com", { confirmada: false });
    const b = await crearUsuario("enl-b@agencia.com");
    await cuentaAuth(b, "enl-b@agencia.com");
    const { admin } = authFalso();

    const ra = await generarEnlaceAcceso(baseDeDatos, admin, a, ORIGEN, ctx);
    expect(ra.tipo).toBe("invite");
    expect(admin.auth.admin.generateLink).toHaveBeenCalledWith({
      type: "invite",
      email: "enl-a@agencia.com",
    });
    const url = new URL(ra.enlace);
    expect(url.origin + url.pathname).toBe(`${ORIGEN}/confirmar`);
    expect(url.searchParams.get("token_hash")).toBe("tok/en+raro&x=1");
    expect(ra.enlace).toContain("token_hash=tok%2Fen%2Braro%26x%3D1");
    expect(url.searchParams.get("type")).toBe("invite");
    expect(url.searchParams.get("next")).toBe("/nueva-contrasena");

    const rb = await generarEnlaceAcceso(baseDeDatos, admin, b, ORIGEN, ctx);
    expect(rb.tipo).toBe("recovery");
    expect(new URL(rb.enlace).searchParams.get("type")).toBe("recovery");
  });

  it("no registra el enlace, el token ni el email en consola", async () => {
    const id = await crearUsuario("enl-log@agencia.com");
    await cuentaAuth(id, "enl-log@agencia.com");
    const espias = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const { admin } = authFalso();
    await generarEnlaceAcceso(baseDeDatos, admin, id, ORIGEN, ctx);
    const fallo = authFalso();
    fallo.admin.auth.admin.generateLink.mockResolvedValue({
      data: null,
      error: { code: "x", status: 500, message: "enl-log@agencia.com tok" },
    } as never);
    await expect(generarEnlaceAcceso(baseDeDatos, fallo.admin, id, ORIGEN, ctx)).rejects.toThrow();
    const todo = JSON.stringify(espias.flatMap((e) => e.mock.calls));
    expect(todo).not.toContain("tok");
    expect(todo).not.toContain("enl-log@agencia.com");
  });

  it("cuenta de Auth con otro id: error de ficha y no genera", async () => {
    const id = await crearUsuario("enl-id@agencia.com");
    await cuentaAuth(uuid(), "enl-id@agencia.com");
    const { admin } = authFalso();
    await expect(generarEnlaceAcceso(baseDeDatos, admin, id, ORIGEN, ctx)).rejects.toThrow(
      /no coincide/,
    );
    expect(admin.auth.admin.generateLink).not.toHaveBeenCalled();
  });

  it("admin de arranque o usuario inactivo: rechazados", async () => {
    const raiz = await crearUsuario("enl-root@agencia.com", "admin");
    await cuentaAuth(raiz, "enl-root@agencia.com");
    const baja = await crearUsuario("enl-baja@agencia.com", "equipo", false);
    await cuentaAuth(baja, "enl-baja@agencia.com");
    const { admin } = authFalso();
    await expect(
      generarEnlaceAcceso(baseDeDatos, admin, raiz, ORIGEN, ctxCon("enl-root@agencia.com")),
    ).rejects.toThrow(/arranque/);
    await expect(generarEnlaceAcceso(baseDeDatos, admin, baja, ORIGEN, ctx)).rejects.toThrow(
      /desactivado/,
    );
    expect(admin.auth.admin.generateLink).not.toHaveBeenCalled();
  });
});

describe("resolverOrigen", () => {
  it("normaliza a origen y exige https en producción", () => {
    expect(resolverOrigen("https://app.com/ruta?x=1", true)).toBe("https://app.com");
    expect(resolverOrigen("http://localhost:3000", false)).toBe("http://localhost:3000");
    expect(resolverOrigen("http://app.com", true)).toBeNull();
    expect(resolverOrigen("javascript:alert(1)", false)).toBeNull();
    expect(resolverOrigen("ftp://app.com", false)).toBeNull();
    expect(resolverOrigen(null, false)).toBeNull();
  });
});
