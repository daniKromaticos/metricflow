import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FilaUsuario } from "@/lib/auth/autorizacion";
import {
  allowlistDePrueba,
  claimsValidos,
  Redireccion,
  redireccionDe,
  supabaseFalso,
} from "@/test/auth-mocks";

const estado = vi.hoisted(() => ({
  cliente: null as unknown,
  perfil: null as FilaUsuario | null,
  confirmado: true,
}));

vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => estado.cliente }));
vi.mock("@/lib/env", () => ({ env: () => ({ ALLOWED_EMAILS: allowlistDePrueba }) }));
vi.mock("@/lib/auth/perfiles", () => ({
  buscarCuenta: async () => ({ emailConfirmado: estado.confirmado, perfil: estado.perfil }),
  emailConPerfilActivo: async () => estado.perfil?.activo ?? false,
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redireccion(url);
  },
}));

const { requireAdmin, requireAgencia, requireUser, SinPermiso, tieneAccesoCliente } =
  await import("./dal");

const ID = "6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5";
const CLIENTE = "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e";
const OTRO = "1c8f2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e6";
const claimsCliente = { ...claimsValidos, sub: ID, email: "maria@beco.com" };
const perfilCliente: FilaUsuario = {
  id: ID,
  email: "maria@beco.com",
  rol: "cliente",
  clientId: CLIENTE,
  secciones: ["resumen", "trafico"],
  activo: true,
};

describe("requireUser", () => {
  beforeEach(() => {
    estado.cliente = supabaseFalso(claimsValidos);
    estado.perfil = null;
    estado.confirmado = true;
  });

  it("un email de ALLOWED_EMAILS entra como admin de arranque", async () => {
    await expect(requireUser()).resolves.toMatchObject({
      id: "u1",
      email: "ana@agencia.com",
      rol: "admin",
      clienteId: null,
    });
  });

  it("sin sesión redirige a /login", async () => {
    estado.cliente = supabaseFalso(null);
    expect(await redireccionDe(requireUser())).toBe("/login");
  });

  it("con sesión no autorizada redirige a /auth/salir para cerrarla", async () => {
    estado.cliente = supabaseFalso({ ...claimsValidos, email: "intruso@gmail.com" });
    expect(await redireccionDe(requireUser())).toBe("/auth/salir");
  });

  it("un cliente con perfil activo entra con su rol", async () => {
    estado.cliente = supabaseFalso(claimsCliente);
    estado.perfil = perfilCliente;
    await expect(requireUser()).resolves.toMatchObject({ rol: "cliente", clienteId: CLIENTE });
  });

  it("una cuenta sin email confirmado no entra, aunque esté en ALLOWED_EMAILS", async () => {
    estado.confirmado = false;
    expect(await redireccionDe(requireUser())).toBe("/auth/salir");
    estado.confirmado = true;
  });

  it("un perfil desactivado se trata como no autorizado", async () => {
    estado.cliente = supabaseFalso(claimsCliente);
    estado.perfil = { ...perfilCliente, activo: false };
    expect(await redireccionDe(requireUser())).toBe("/auth/salir");
  });
});

describe("permisos por rol", () => {
  beforeEach(() => {
    estado.cliente = supabaseFalso(claimsCliente);
    estado.perfil = perfilCliente;
  });

  it("un cliente no pasa requireAgencia ni requireAdmin", async () => {
    await expect(requireAgencia()).rejects.toBeInstanceOf(SinPermiso);
    await expect(requireAdmin()).rejects.toBeInstanceOf(SinPermiso);
  });

  it("un cliente solo accede a su workspace, al Resumen, Tráfico web y Anuncios", async () => {
    await expect(tieneAccesoCliente(CLIENTE)).resolves.toBe(true);
    await expect(tieneAccesoCliente(CLIENTE, "resumen")).resolves.toBe(true);
    await expect(tieneAccesoCliente(CLIENTE, "trafico")).resolves.toBe(true);
    await expect(tieneAccesoCliente(CLIENTE, "anuncios")).resolves.toBe(true);
    await expect(tieneAccesoCliente(CLIENTE, "geo")).resolves.toBe(false);
    await expect(tieneAccesoCliente(OTRO)).resolves.toBe(false);
  });

  it("el equipo pasa requireAgencia pero no requireAdmin", async () => {
    estado.perfil = { ...perfilCliente, rol: "equipo", clientId: null, secciones: [] };
    await expect(requireAgencia()).resolves.toMatchObject({ rol: "equipo" });
    await expect(requireAdmin()).rejects.toBeInstanceOf(SinPermiso);
    await expect(tieneAccesoCliente(OTRO, "anuncios")).resolves.toBe(true);
  });

  it("un admin pasa requireAdmin", async () => {
    estado.cliente = supabaseFalso(claimsValidos);
    estado.perfil = null;
    estado.confirmado = true;
    await expect(requireAdmin()).resolves.toMatchObject({ rol: "admin" });
  });
});
