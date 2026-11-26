import { describe, expect, it } from "vitest";
import {
  type ClaimsSesion,
  esRutaPublica,
  evaluarSesion,
  rutaSegura,
  vieneDeEnlaceReciente,
} from "./autorizacion";

const allowlist = ["ana@agencia.com", "beto@agencia.com"];

const sesionEmail = (extra: ClaimsSesion = {}): ClaimsSesion => ({
  sub: "u1",
  email: "ana@agencia.com",
  app_metadata: { provider: "email", providers: ["email"] },
  ...extra,
});

describe("evaluarSesion", () => {
  it("deja entrar a una cuenta de email en la allowlist", () => {
    expect(evaluarSesion(sesionEmail({ email: "  Ana@Agencia.COM " }), allowlist)).toEqual({
      estado: "ok",
      usuario: { id: "u1", email: "ana@agencia.com" },
    });
  });

  it.each([[null], [undefined], [{}], [{ email: "ana@agencia.com" }]])(
    "sin sub no hay sesión (%o)",
    (claims) => {
      expect(evaluarSesion(claims, allowlist)).toEqual({ estado: "sin-sesion" });
    },
  );

  it("rechaza emails fuera de la allowlist", () => {
    expect(evaluarSesion(sesionEmail({ email: "intruso@gmail.com" }), allowlist).estado).toBe(
      "no-autorizado",
    );
  });

  it("rechaza cuentas creadas con OAuth", () => {
    const claims = sesionEmail({ app_metadata: { provider: "google", providers: ["google"] } });
    expect(evaluarSesion(claims, allowlist).estado).toBe("no-autorizado");
  });

  it("rechaza una cuenta de email con un proveedor OAuth vinculado", () => {
    const claims = sesionEmail({
      app_metadata: { provider: "email", providers: ["email", "google"] },
    });
    expect(evaluarSesion(claims, allowlist).estado).toBe("no-autorizado");
  });

  it("rechaza sesiones sin email o sin app_metadata", () => {
    expect(evaluarSesion(sesionEmail({ email: undefined }), allowlist).estado).toBe(
      "no-autorizado",
    );
    expect(evaluarSesion(sesionEmail({ app_metadata: undefined }), allowlist).estado).toBe(
      "no-autorizado",
    );
  });
});

describe("vieneDeEnlaceReciente", () => {
  const ahora = Date.UTC(2026, 10, 26, 12, 0, 0);
  const hace = (minutos: number) => Math.floor((ahora - minutos * 60_000) / 1000);

  it.each([["otp"], ["recovery"], ["invite"]])("acepta una sesión de enlace (%s) reciente", (m) => {
    expect(vieneDeEnlaceReciente({ amr: [{ method: m, timestamp: hace(2) }] }, ahora)).toBe(true);
  });

  it("un token_refresh reciente NO cuenta como enlace (cookie robada y refrescada)", () => {
    const amr = [
      { method: "password", timestamp: hace(120) },
      { method: "token_refresh", timestamp: hace(0) },
    ];
    expect(vieneDeEnlaceReciente({ amr }, ahora)).toBe(false);
  });

  it.each([["oauth"], ["anonymous"], ["totp"], ["metodo-futuro"]])(
    "rechaza métodos que no prueban acceso al correo (%s)",
    (m) => {
      expect(vieneDeEnlaceReciente({ amr: [{ method: m, timestamp: hace(1) }] }, ahora)).toBe(
        false,
      );
    },
  );

  it("un enlace reciente sigue valiendo aunque la sesión se haya refrescado", () => {
    const amr = [
      { method: "recovery", timestamp: hace(3) },
      { method: "token_refresh", timestamp: hace(0) },
    ];
    expect(vieneDeEnlaceReciente({ amr }, ahora)).toBe(true);
  });

  it("rechaza una sesión de login con contraseña", () => {
    expect(
      vieneDeEnlaceReciente({ amr: [{ method: "password", timestamp: hace(1) }] }, ahora),
    ).toBe(false);
  });

  it("rechaza un enlace de hace más de 10 minutos", () => {
    expect(vieneDeEnlaceReciente({ amr: [{ method: "otp", timestamp: hace(11) }] }, ahora)).toBe(
      false,
    );
  });

  it("rechaza timestamps del futuro, amr sin momento, strings y sesiones vacías", () => {
    expect(vieneDeEnlaceReciente({ amr: [{ method: "otp", timestamp: hace(-5) }] }, ahora)).toBe(
      false,
    );
    expect(vieneDeEnlaceReciente({ amr: [{ method: "otp" }] }, ahora)).toBe(false);
    expect(vieneDeEnlaceReciente({ amr: ["otp"] }, ahora)).toBe(false);
    expect(vieneDeEnlaceReciente({}, ahora)).toBe(false);
    expect(vieneDeEnlaceReciente(null, ahora)).toBe(false);
  });
});

describe("rutaSegura", () => {
  it.each([
    ["/", "/"],
    ["/clientes/acme?tab=busquedas", "/clientes/acme?tab=busquedas"],
    ["/reportes#ultimo", "/reportes#ultimo"],
    ["/a/../b", "/b"],
  ])("conserva rutas internas: %s", (entrada, salida) => {
    expect(rutaSegura(entrada)).toBe(salida);
  });

  it.each([
    ["https://evil.com"],
    ["//evil.com"],
    ["/\\evil.com"],
    ["\\\\evil.com"],
    ["/.//evil.com"],
    ["/..//evil.com"],
    ["/a/../..//evil.com"],
    ["/\t/evil.com"],
    ["evil.com"],
    ["javascript:alert(1)"],
    [""],
    [null],
    [123],
  ])("rechaza destinos externos o raros: %o", (entrada) => {
    expect(rutaSegura(entrada)).toBe("/");
  });

  it("deja %2F%2F como ruta interna codificada, nunca como host", () => {
    const salida = rutaSegura("/%2F%2Fevil.com");
    expect(salida.startsWith("//")).toBe(false);
    expect(new URL(salida, "https://app.test").host).toBe("app.test");
  });

  it("usa el destino por defecto indicado", () => {
    expect(rutaSegura("//evil.com", "/nueva-contrasena")).toBe("/nueva-contrasena");
  });
});

describe("esRutaPublica", () => {
  it.each([
    ["/login", true],
    ["/recuperar-contrasena", true],
    ["/confirmar", true],
    ["/auth/confirm", true],
    ["/auth/salir", true],
    ["/", false],
    ["/nueva-contrasena", false],
    ["/clientes", false],
    ["/loginfalso", false],
  ])("%s → %s", (ruta, publica) => {
    expect(esRutaPublica(ruta)).toBe(publica);
  });
});
