import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  allowlistDePrueba,
  claimsValidos,
  Redireccion,
  redireccionDe,
  supabaseFalso,
} from "@/test/auth-mocks";

const estado = vi.hoisted(() => ({ cliente: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => estado.cliente }));
vi.mock("@/lib/env", () => ({ env: () => ({ ALLOWED_EMAILS: allowlistDePrueba }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redireccion(url);
  },
}));

const { requireUser } = await import("./dal");

describe("requireUser", () => {
  beforeEach(() => {
    estado.cliente = supabaseFalso(claimsValidos);
  });

  it("devuelve el usuario si la sesión es válida", async () => {
    await expect(requireUser()).resolves.toEqual({ id: "u1", email: "ana@agencia.com" });
  });

  it("sin sesión redirige a /login", async () => {
    estado.cliente = supabaseFalso(null);
    expect(await redireccionDe(requireUser())).toBe("/login");
  });

  it("con sesión no autorizada redirige a /auth/salir para cerrarla", async () => {
    estado.cliente = supabaseFalso({ ...claimsValidos, email: "intruso@gmail.com" });
    expect(await redireccionDe(requireUser())).toBe("/auth/salir");
  });
});
