import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { allowlistDePrueba, claimsValidos, supabaseFalso } from "@/test/auth-mocks";

const estado = vi.hoisted(() => ({ cliente: null as unknown }));

vi.mock("@/lib/supabase/server", () => ({ supabaseServidor: async () => estado.cliente }));
vi.mock("@/lib/env", () => ({ env: () => ({ ALLOWED_EMAILS: allowlistDePrueba }) }));
vi.mock("@/lib/auth/perfiles", () => ({
  buscarCuenta: async () => ({ emailConfirmado: true, perfil: null }),
  emailConPerfilActivo: async () => false,
}));

const { GET: salir } = await import("./salir/route");

const cliente = () => estado.cliente as ReturnType<typeof supabaseFalso>;
const pedir = (ruta: string) => new NextRequest(`https://app.test${ruta}`);

function expectSinCache(respuesta: Response) {
  expect(respuesta.headers.get("cache-control")).toContain("no-store");
}

describe("GET /auth/salir", () => {
  it("cierra una sesión no autorizada", async () => {
    estado.cliente = supabaseFalso({ ...claimsValidos, email: "intruso@gmail.com" });
    const respuesta = await salir(pedir("/auth/salir"));
    expect(cliente().auth.signOut).toHaveBeenCalledOnce();
    expect(respuesta.headers.get("location")).toBe("https://app.test/login?error=no-autorizado");
    expectSinCache(respuesta);
  });

  it("no desloguea a un usuario válido (sin CSRF de logout)", async () => {
    estado.cliente = supabaseFalso(claimsValidos);
    const respuesta = await salir(pedir("/auth/salir"));
    expect(cliente().auth.signOut).not.toHaveBeenCalled();
    expect(respuesta.headers.get("location")).toBe("https://app.test/");
  });

  it("sin sesión manda al login", async () => {
    estado.cliente = supabaseFalso(null);
    const respuesta = await salir(pedir("/auth/salir"));
    expect(cliente().auth.signOut).not.toHaveBeenCalled();
    expect(respuesta.headers.get("location")).toBe("https://app.test/login");
  });
});
