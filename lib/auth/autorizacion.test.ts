import { describe, expect, it } from "vitest";
import { SECCIONES_TABLERO } from "@/lib/contracts/acceso";
import {
  type ClaimsSesion,
  esRutaPublica,
  esAgencia,
  evaluarSesion,
  type FilaUsuario,
  clientesDeUsuario,
  puedeVerCliente,
  puedeVerSeccion,
  puedeVerSeccionConectada,
  resolverAcceso,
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
    expect(
      evaluarSesion(sesionEmail({ email: "  Ana@Agencia.COM " }), null, allowlist, true),
    ).toEqual({
      estado: "ok",
      usuario: {
        id: "u1",
        email: "ana@agencia.com",
        rol: "admin",
        clienteId: null,
        secciones: [...SECCIONES_TABLERO],
      },
    });
  });

  it.each([[null], [undefined], [{}], [{ email: "ana@agencia.com" }]])(
    "sin sub no hay sesión (%o)",
    (claims) => {
      expect(evaluarSesion(claims, null, allowlist, true)).toEqual({ estado: "sin-sesion" });
    },
  );

  it("rechaza emails fuera de la allowlist", () => {
    expect(
      evaluarSesion(sesionEmail({ email: "intruso@gmail.com" }), null, allowlist, true).estado,
    ).toBe("no-autorizado");
  });

  it("rechaza cuentas creadas con OAuth", () => {
    const claims = sesionEmail({ app_metadata: { provider: "google", providers: ["google"] } });
    expect(evaluarSesion(claims, null, allowlist, true).estado).toBe("no-autorizado");
  });

  it("rechaza una cuenta de email con un proveedor OAuth vinculado", () => {
    const claims = sesionEmail({
      app_metadata: { provider: "email", providers: ["email", "google"] },
    });
    expect(evaluarSesion(claims, null, allowlist, true).estado).toBe("no-autorizado");
  });

  it("rechaza sesiones sin email o sin app_metadata", () => {
    expect(evaluarSesion(sesionEmail({ email: undefined }), null, allowlist, true).estado).toBe(
      "no-autorizado",
    );
    expect(
      evaluarSesion(sesionEmail({ app_metadata: undefined }), null, allowlist, true).estado,
    ).toBe("no-autorizado");
  });
});

describe("evaluarSesion: email confirmado", () => {
  it("sin email confirmado no entra, ni siquiera un email de ALLOWED_EMAILS", () => {
    expect(evaluarSesion(sesionEmail(), null, allowlist, false)).toEqual({
      estado: "no-autorizado",
    });
    expect(evaluarSesion(sesionEmail(), null, allowlist)).toEqual({ estado: "no-autorizado" });
  });
});

describe("resolverAcceso y permisos", () => {
  const ID = "6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5";
  const CLIENTE = "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e";
  const OTRO = "1c8f2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e6";
  const identidad = { id: ID, email: "maria@beco.com" };
  const fila = (extra: Partial<FilaUsuario> = {}): FilaUsuario => ({
    id: ID,
    email: "maria@beco.com",
    rol: "cliente",
    clientId: CLIENTE,
    secciones: ["resumen", "trafico"],
    activo: true,
    ...extra,
  });

  it("un cliente activo entra solo a su workspace, al Resumen, Tráfico web y Anuncios (ignora sus secciones guardadas)", () => {
    const usuario = resolverAcceso(identidad, fila(), allowlist);
    expect(usuario).toEqual({
      id: ID,
      email: "maria@beco.com",
      rol: "cliente",
      clienteId: CLIENTE,
      clienteIds: [CLIENTE],
      secciones: ["resumen", "trafico", "anuncios"],
    });
    expect(puedeVerCliente(usuario!, CLIENTE)).toBe(true);
    expect(puedeVerCliente(usuario!, OTRO)).toBe(false);
    expect(puedeVerSeccion(usuario!, "resumen")).toBe(true);
    expect(puedeVerSeccion(usuario!, "trafico")).toBe(true);
    expect(puedeVerSeccion(usuario!, "anuncios")).toBe(true);
    expect(puedeVerSeccion(usuario!, "seo")).toBe(false);
    expect(puedeVerSeccion(usuario!, "geo")).toBe(false);
    expect(esAgencia(usuario!)).toBe(false);
  });

  it("un cliente con workspaces adicionales ve el principal y los adicionales, y nada más", () => {
    const TERCERO = "33333333-3333-4333-8333-333333333333";
    const usuario = resolverAcceso(
      identidad,
      fila({ clientesAdicionales: [OTRO, CLIENTE, OTRO] }),
      allowlist,
    );
    expect(usuario?.clienteId).toBe(CLIENTE);
    expect(usuario?.rol === "cliente" && usuario.clienteIds).toEqual([CLIENTE, OTRO]);
    expect(clientesDeUsuario(usuario!)).toEqual([CLIENTE, OTRO]);
    expect(puedeVerCliente(usuario!, CLIENTE)).toBe(true);
    expect(puedeVerCliente(usuario!, OTRO)).toBe(true);
    expect(puedeVerCliente(usuario!, TERCERO)).toBe(false);
    expect(esAgencia(usuario!)).toBe(false);
  });

  it("un Usuario de cliente sin clienteIds (productor previo) solo ve su principal", () => {
    const usuario = {
      id: ID,
      email: "maria@beco.com",
      rol: "cliente" as const,
      clienteId: CLIENTE,
      secciones: ["resumen" as const],
    };
    expect(clientesDeUsuario(usuario)).toEqual([CLIENTE]);
    expect(puedeVerCliente(usuario, OTRO)).toBe(false);
  });

  it("la agencia no tiene lista de workspaces: clientesDeUsuario devuelve []", () => {
    const usuario = resolverAcceso(
      identidad,
      fila({ rol: "equipo", clientId: null, secciones: [], clientesAdicionales: [OTRO] }),
      allowlist,
    );
    expect(clientesDeUsuario(usuario!)).toEqual([]);
    expect(puedeVerCliente(usuario!, OTRO)).toBe(true);
  });

  it("el equipo de la agencia ve todos los clientes y secciones", () => {
    const usuario = resolverAcceso(
      identidad,
      fila({ rol: "equipo", clientId: null, secciones: [] }),
      allowlist,
    );
    expect(usuario?.rol).toBe("equipo");
    expect(esAgencia(usuario!)).toBe(true);
    expect(puedeVerCliente(usuario!, OTRO)).toBe(true);
    expect(puedeVerSeccion(usuario!, "anuncios")).toBe(true);
  });

  it.each([
    ["desactivado", fila({ activo: false })],
    ["otro id", fila({ id: OTRO })],
    ["otro email", fila({ email: "otra@beco.com" })],
    ["cliente sin workspace", fila({ clientId: null })],
  ])("niega el acceso: %s", (_caso, f) => {
    expect(resolverAcceso(identidad, f, allowlist)).toBeNull();
  });

  it.each([
    ["sin secciones guardadas", fila({ secciones: [] })],
    ["con secciones viejas o desconocidas", fila({ secciones: ["trafico", "conexiones"] })],
  ])("un cliente %s entra igual, solo a SECCIONES_CLIENTE", (_caso, f) => {
    const usuario = resolverAcceso(identidad, f, allowlist);
    expect(usuario?.secciones).toEqual(["resumen", "trafico", "anuncios"]);
  });

  it("al cliente solo se le muestran las secciones con la fuente conectada; a la agencia todas", () => {
    const cliente = resolverAcceso(identidad, fila(), allowlist)!;
    expect(puedeVerSeccionConectada(cliente, "resumen", false)).toBe(true);
    expect(puedeVerSeccionConectada(cliente, "trafico", true)).toBe(true);
    expect(puedeVerSeccionConectada(cliente, "trafico", false)).toBe(false);
    expect(puedeVerSeccionConectada(cliente, "anuncios", true)).toBe(true);
    expect(puedeVerSeccionConectada(cliente, "anuncios", false)).toBe(false);
    expect(puedeVerSeccionConectada(cliente, "seo", true)).toBe(false);
    const equipo = resolverAcceso(
      identidad,
      fila({ rol: "equipo", clientId: null, secciones: [] }),
      allowlist,
    )!;
    expect(puedeVerSeccionConectada(equipo, "trafico", false)).toBe(true);
    expect(puedeVerSeccionConectada(equipo, "anuncios", false)).toBe(true);
  });

  it("un Usuario cliente construido a mano con más secciones solo ve SECCIONES_CLIENTE", () => {
    const usuario = {
      id: ID,
      email: "maria@beco.com",
      rol: "cliente" as const,
      clienteId: CLIENTE,
      secciones: ["resumen" as const, "geo" as const],
    };
    expect(puedeVerSeccion(usuario, "resumen")).toBe(true);
    expect(puedeVerSeccion(usuario, "geo")).toBe(false);
  });

  it("sin fila y fuera de ALLOWED_EMAILS no entra", () => {
    expect(resolverAcceso(identidad, null, allowlist)).toBeNull();
  });

  it("ALLOWED_EMAILS es admin de arranque aunque su fila diga otra cosa", () => {
    const usuario = resolverAcceso(
      { id: ID, email: "ana@agencia.com" },
      fila({ email: "ana@agencia.com", activo: false }),
      allowlist,
    );
    expect(usuario?.rol).toBe("admin");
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
