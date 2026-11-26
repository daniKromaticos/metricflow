import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaimsSesion } from "@/lib/auth/autorizacion";

const estado = vi.hoisted(() => ({ claims: null as ClaimsSesion | null }));

// Simula un refresco de sesión que rota la cookie.
vi.mock("@/lib/supabase/proxy", () => ({
  actualizarSesion: async (request: NextRequest) => {
    const respuesta = NextResponse.next({ request });
    respuesta.cookies.set("sb-token", "rotado");
    return { respuesta, claims: estado.claims };
  },
}));

const { proxy } = await import("./proxy");
const pedir = (ruta: string) => new NextRequest(`https://app.test${ruta}`);

describe("proxy", () => {
  beforeEach(() => {
    estado.claims = null;
  });

  it("sin sesión, una ruta privada redirige al login conservando el destino", async () => {
    const respuesta = await proxy(pedir("/clientes/acme?tab=1"));
    const location = new URL(respuesta.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/clientes/acme?tab=1");
  });

  it("sin sesión, la raíz redirige al login sin next", async () => {
    const respuesta = await proxy(pedir("/"));
    expect(respuesta.headers.get("location")).toBe("https://app.test/login");
  });

  it("la redirección conserva las cookies refrescadas y no se cachea", async () => {
    const respuesta = await proxy(pedir("/clientes"));
    expect(respuesta.cookies.get("sb-token")?.value).toBe("rotado");
    expect(respuesta.headers.get("cache-control")).toContain("no-store");
  });

  it.each([["/login"], ["/recuperar-contrasena"], ["/auth/confirm"], ["/auth/salir"]])(
    "sin sesión deja pasar la ruta pública %s",
    async (ruta) => {
      const respuesta = await proxy(pedir(ruta));
      expect(respuesta.headers.get("location")).toBeNull();
    },
  );

  it("con sesión deja pasar (la allowlist la aplica el DAL, no el proxy)", async () => {
    estado.claims = { sub: "u1" };
    const respuesta = await proxy(pedir("/clientes"));
    expect(respuesta.headers.get("location")).toBeNull();
    expect(respuesta.cookies.get("sb-token")?.value).toBe("rotado");
  });
});
