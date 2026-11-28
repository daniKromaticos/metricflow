import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  SinPermisoFalso: class SinPermisoFalso extends Error {},
  SinClaveFalsa: class SinClaveFalsa extends Error {},
}));
const SinPermisoFalso = estado.SinPermisoFalso;
const SinClaveAdminFalsa = estado.SinClaveFalsa;

vi.mock("@/lib/dal", () => ({
  requireAdmin: estado.requireAdmin,
  SinPermiso: estado.SinPermisoFalso,
}));
vi.mock("@/db", () => ({ db: () => ({}) }));
vi.mock("@/lib/env", () => ({ env: () => ({ ALLOWED_EMAILS: ["root@agencia.com"] }) }));
vi.mock("@/lib/env-public", () => ({ publicEnv: () => ({ NEXT_PUBLIC_SITE_URL: undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const supabaseAdmin = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin, SinClaveAdmin: estado.SinClaveFalsa }));
vi.mock("./usuarios", () => ({
  ErrorAdmin: class ErrorAdmin extends Error {},
  invitarUsuario: vi.fn(),
  actualizarUsuario: vi.fn(),
  desactivarUsuario: vi.fn(),
  reactivarUsuario: vi.fn(),
  reenviarInvitacion: vi.fn(),
  generarEnlaceAcceso: vi.fn(),
  resolverOrigen: (c: string | null | undefined) => (c ? new URL(c).origin : null),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "app.test", origin: "https://app.test" }),
}));

import {
  actualizarUsuarioAccion,
  desactivarUsuarioAccion,
  generarEnlaceAccesoAccion,
  invitarUsuarioAccion,
  reactivarUsuarioAccion,
  reenviarInvitacionAccion,
} from "./acciones";
import * as logica from "./usuarios";

const ID = "00000000-0000-4000-8000-000000000009";
const todas: [string, () => Promise<unknown>][] = [
  ["invitar", () => invitarUsuarioAccion({ email: "a@b.com", rol: "equipo" })],
  ["actualizar", () => actualizarUsuarioAccion(ID, { rol: "equipo" })],
  ["desactivar", () => desactivarUsuarioAccion(ID)],
  ["reactivar", () => reactivarUsuarioAccion(ID)],
  ["reenviar", () => reenviarInvitacionAccion(ID)],
  ["enlace", () => generarEnlaceAccesoAccion(ID)],
];

beforeEach(() => {
  vi.clearAllMocks();
  supabaseAdmin.mockReturnValue({});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("acciones de administración", () => {
  it.each(todas)(
    "%s sin permiso: responde No tienes permiso y no toca nada",
    async (_n, accion) => {
      estado.requireAdmin.mockRejectedValue(new SinPermisoFalso());
      expect(await accion()).toEqual({ ok: false, mensaje: "No tienes permiso." });
      expect(supabaseAdmin).not.toHaveBeenCalled();
      for (const f of Object.values(logica)) {
        if (typeof f === "function" && "mock" in f) expect(f).not.toHaveBeenCalled();
      }
    },
  );

  it("sin sesión: la redirección de requireUser se propaga (no se traga)", async () => {
    const redireccion = new Error("NEXT_REDIRECT");
    estado.requireAdmin.mockRejectedValue(redireccion);
    await expect(desactivarUsuarioAccion(ID)).rejects.toBe(redireccion);
  });

  it("pasa al admin como actor y su email como invitadoPor", async () => {
    estado.requireAdmin.mockResolvedValue({ id: ID, email: "admin@agencia.com", rol: "admin" });
    vi.mocked(logica.invitarUsuario).mockResolvedValue({
      id: ID,
      correoEnviado: true,
      vinculada: false,
    });
    const r = await invitarUsuarioAccion({ email: "a@b.com", rol: "equipo" });
    expect(r).toEqual({ ok: true, correoEnviado: true, vinculada: false });
    expect(vi.mocked(logica.invitarUsuario).mock.calls[0]?.[3]).toEqual({
      actor: { id: ID, email: "admin@agencia.com" },
      emailsArranque: ["root@agencia.com"],
    });
  });

  it("falta la clave de Supabase: devuelve su mensaje", async () => {
    estado.requireAdmin.mockResolvedValue({ id: ID, email: "admin@agencia.com", rol: "admin" });
    supabaseAdmin.mockImplementation(() => {
      throw new SinClaveAdminFalsa("Falta configurar SUPABASE_SECRET_KEY");
    });
    expect(await desactivarUsuarioAccion(ID)).toEqual({
      ok: false,
      mensaje: "Falta configurar SUPABASE_SECRET_KEY",
    });
  });

  it("error inesperado: mensaje genérico sin detalles", async () => {
    estado.requireAdmin.mockResolvedValue({ id: ID, email: "admin@agencia.com", rol: "admin" });
    vi.mocked(logica.desactivarUsuario).mockRejectedValue(new Error("password=hunter2"));
    const r = await desactivarUsuarioAccion(ID);
    expect(r).toEqual({
      ok: false,
      mensaje: "No se pudo completar la operación. Inténtalo de nuevo.",
    });
  });

  it("generar enlace: usa el origen de la petición y devuelve enlace, tipo y caducidad", async () => {
    estado.requireAdmin.mockResolvedValue({ id: ID, email: "admin@agencia.com", rol: "admin" });
    vi.mocked(logica.generarEnlaceAcceso).mockResolvedValue({
      enlace: "https://app.test/x",
      tipo: "invite",
    });
    const r = await generarEnlaceAccesoAccion(ID);
    expect(r).toEqual({
      ok: true,
      enlace: "https://app.test/x",
      tipo: "invite",
      caducaEnHoras: 24,
    });
    expect(vi.mocked(logica.generarEnlaceAcceso).mock.calls[0]?.[3]).toBe("https://app.test");
  });

  it("id inválido: mensaje de validación", async () => {
    estado.requireAdmin.mockResolvedValue({ id: ID, email: "admin@agencia.com", rol: "admin" });
    expect(await reactivarUsuarioAccion("no-es-uuid")).toEqual({
      ok: false,
      mensaje: "Identificador de usuario inválido",
    });
  });
});
