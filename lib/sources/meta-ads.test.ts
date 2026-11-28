import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fx from "./__fixtures__/meta-ads-respuestas";

const entorno = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env: () => ({ META_SYSTEM_USER_TOKEN: entorno.token }) }));

import { crearFuenteMetaAds, partirRango, VERSION_GRAPH_API } from "./meta-ads";
import { ErrorMetaAds } from "./meta-ads-errores";

const json = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });

const fetchMock = vi.fn();
const llamadas = () =>
  fetchMock.mock.calls.map(([url, init]) => ({
    url: new URL(String(url)),
    init: init as RequestInit,
  }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  entorno.token = undefined;
});
afterEach(() => vi.unstubAllGlobals());

const consulta = {
  cuentaId: "1234567890",
  desde: "2026-11-20",
  hasta: "2026-11-26",
  rangosAlcance: [{ desde: "2026-11-01", hasta: "2026-11-26" }],
};

/** Enruta por ruta y nivel de insights. */
function enrutar(opciones: { diario?: unknown; estado?: number } = {}) {
  fetchMock.mockImplementation(async (url: URL) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith("/insights")) {
      if (u.searchParams.get("level") === "account") return json(fx.alcanceCuenta("15200"));
      return json(opciones.diario ?? fx.insightsDiarios, opciones.estado);
    }
    return json(fx.infoCuenta);
  });
}

describe("listarCuentas", () => {
  it("pagina por paging.next, mapea los campos y no deja el token en la URL", async () => {
    fetchMock
      .mockResolvedValueOnce(json(fx.cuentasPagina1))
      .mockResolvedValueOnce(json(fx.cuentasPagina2));
    const cuentas = await crearFuenteMetaAds(fx.TOKEN_FALSO).listarCuentas();
    expect(cuentas).toEqual([
      { id: "1234567890", nombre: "Tienda Ejemplo", moneda: "EUR", negocio: "Agencia Ejemplo BM" },
      { id: "9876543210", nombre: "Otra Cuenta", moneda: "USD", negocio: null },
    ]);
    const c = llamadas();
    expect(c).toHaveLength(2);
    expect(c[0]!.url.pathname).toBe(`/${VERSION_GRAPH_API}/me/adaccounts`);
    expect(c[1]!.url.searchParams.get("after")).toBe("QVFJ");
    for (const { url, init } of c) {
      expect(url.href).not.toContain(fx.TOKEN_FALSO);
      expect(url.searchParams.has("access_token")).toBe(false);
      expect((init.headers as Record<string, string>).Authorization).toBe(
        `Bearer ${fx.TOKEN_FALSO}`,
      );
    }
  });

  it("rechaza enlaces de paginación a otro origen", async () => {
    fetchMock.mockResolvedValueOnce(
      json({ data: [], paging: { next: "https://evil.example.com/x" } }),
    );
    await expect(crearFuenteMetaAds(fx.TOKEN_FALSO).listarCuentas()).rejects.toMatchObject({
      tipo: "formato",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("error si se trunca por exceso de páginas", async () => {
    fetchMock.mockImplementation(async () =>
      json({
        data: [],
        paging: { next: "https://graph.facebook.com/v26.0/me/adaccounts?after=x" },
      }),
    );
    await expect(crearFuenteMetaAds(fx.TOKEN_FALSO).listarCuentas()).rejects.toMatchObject({
      tipo: "limite",
    });
  });
});

describe("crearFuenteMetaAds", () => {
  it("sin token (ni argumento ni entorno): error de credenciales", () => {
    expect(() => crearFuenteMetaAds()).toThrowError(
      "Falta configurar META_SYSTEM_USER_TOKEN: el token del usuario del sistema de Meta.",
    );
    try {
      crearFuenteMetaAds();
    } catch (e) {
      expect((e as ErrorMetaAds).tipo).toBe("credenciales");
    }
  });

  it("usa el token del entorno por defecto", async () => {
    entorno.token = fx.TOKEN_FALSO;
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    await crearFuenteMetaAds().listarCuentas();
    expect((llamadas()[0]!.init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${fx.TOKEN_FALSO}`,
    );
  });
});

describe("obtenerDiario", () => {
  it("compras: purchase si existe, si no el evento de píxel; nunca se suman", async () => {
    enrutar();
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    const por = (id: string) => s.filas.find((f) => f.campanaId === id)!;
    expect(por("120200000000001")).toMatchObject({
      compras: 7,
      valorCompras: 620.5,
      leads: 2,
      gasto: 152.34,
      clicsEnlace: 410,
      objetivo: "OUTCOME_SALES",
    });
    expect(por("120200000000002")).toMatchObject({ compras: 3, valorCompras: 210, leads: 0 });
    expect(por("120200000000003")).toMatchObject({
      compras: 0,
      valorCompras: 0,
      clicsEnlace: 0,
      objetivo: "",
    });
    expect(s).toMatchObject({
      moneda: "EUR",
      zonaHoraria: "Europe/Madrid",
      cuentaId: "1234567890",
    });
  });

  it("alcance exacto del rango completo y de cada rango pedido, con insights a nivel account", async () => {
    enrutar();
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.alcancePorRango).toEqual([
      { desde: "2026-11-20", hasta: "2026-11-26", alcance: 15200 },
      { desde: "2026-11-01", hasta: "2026-11-26", alcance: 15200 },
    ]);
    const cuenta = llamadas().filter((c) => c.url.searchParams.get("level") === "account");
    expect(cuenta).toHaveLength(2);
    expect(cuenta.every((c) => !c.url.searchParams.has("time_increment"))).toBe(true);
    const diario = llamadas().find((c) => c.url.searchParams.get("level") === "campaign")!;
    expect(diario.url.searchParams.get("time_increment")).toBe("1");
    expect(diario.url.pathname).toBe(`/${VERSION_GRAPH_API}/act_1234567890/insights`);
    expect(JSON.parse(diario.url.searchParams.get("time_range")!)).toEqual({
      since: "2026-11-20",
      until: "2026-11-26",
    });
  });

  it("parte el rango diario en tramos de 90 días", async () => {
    enrutar({ diario: { data: [] } });
    await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
      ...consulta,
      desde: "2026-01-01",
      hasta: "2026-11-26",
      rangosAlcance: [],
    });
    const tramos = llamadas()
      .filter((c) => c.url.searchParams.get("level") === "campaign")
      .map((c) => JSON.parse(c.url.searchParams.get("time_range")!));
    expect(tramos.length).toBe(4);
    expect(tramos[0]).toEqual({ since: "2026-01-01", until: "2026-03-31" });
    expect(tramos.at(-1).until).toBe("2026-11-26");
  });

  it("filas duplicadas de la misma fecha y campaña se suman", async () => {
    enrutar({
      diario: { data: [fx.filaSoloPixel, fx.filaSoloPixel] },
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.filas).toHaveLength(1);
    expect(s.filas[0]).toMatchObject({ gasto: 60, compras: 6 });
  });

  it("datos que no cumplen el contrato: error de formato con los problemas", async () => {
    enrutar({ diario: { data: [{ ...fx.filaSoloPixel, spend: "abc" }] } });
    const error = await crearFuenteMetaAds(fx.TOKEN_FALSO)
      .obtenerDiario(consulta)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorMetaAds);
    expect((error as ErrorMetaAds).tipo).toBe("formato");
    expect((error as ErrorMetaAds).message).toContain("filas.0.gasto");
  });
});

describe("errores de la API", () => {
  const casos: [string, unknown, number, string, RegExp][] = [
    ["190", fx.errorToken, 400, "credenciales", /token/i],
    ["200", fx.errorPermisos, 403, "permisos", /permiso/i],
    ["17", fx.errorLimite, 400, "limite", /límite/i],
  ];
  it.each(casos)("código %s", async (_n, cuerpo, estado, tipo, texto) => {
    enrutar({ diario: cuerpo, estado });
    fetchMock.mockImplementation(async () => json(cuerpo, estado));
    const error = await crearFuenteMetaAds(fx.TOKEN_FALSO)
      .obtenerDiario(consulta)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorMetaAds);
    expect((error as ErrorMetaAds).tipo).toBe(tipo);
    expect((error as ErrorMetaAds).message).toMatch(texto);
    expect((error as ErrorMetaAds).message).not.toContain(fx.TOKEN_FALSO);
  });

  it("fallo de red: tipo red, sin filtrar el token", async () => {
    fetchMock.mockRejectedValue(new Error(`fallo con ${fx.TOKEN_FALSO}`));
    const error = await crearFuenteMetaAds(fx.TOKEN_FALSO)
      .listarCuentas()
      .catch((e: unknown) => e);
    expect((error as ErrorMetaAds).tipo).toBe("red");
    expect((error as ErrorMetaAds).message).not.toContain(fx.TOKEN_FALSO);
  });

  it("5xx sin JSON: tipo red", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 502 }));
    await expect(crearFuenteMetaAds(fx.TOKEN_FALSO).listarCuentas()).rejects.toMatchObject({
      tipo: "red",
    });
  });
});

describe("partirRango", () => {
  it("un rango corto es un solo tramo", () => {
    expect(partirRango("2026-11-20", "2026-11-26")).toEqual([
      { desde: "2026-11-20", hasta: "2026-11-26" },
    ]);
  });
});

describe("endurecimiento", () => {
  it("fetch no sigue redirecciones", async () => {
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    await crearFuenteMetaAds(fx.TOKEN_FALSO).listarCuentas();
    expect(llamadas()[0]!.init.redirect).toBe("error");
  });

  it("no pide dos veces el mismo rango de alcance", async () => {
    enrutar();
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
      ...consulta,
      rangosAlcance: [
        { desde: consulta.desde, hasta: consulta.hasta },
        { desde: "2026-11-01", hasta: "2026-11-26" },
        { desde: "2026-11-01", hasta: "2026-11-26" },
      ],
    });
    const cuenta = llamadas().filter((c) => c.url.searchParams.get("level") === "account");
    expect(cuenta).toHaveLength(2);
    expect(s.alcancePorRango).toHaveLength(2);
  });

  it("listarCuentas descarta las cuentas inválidas con un aviso sin token", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { account_id: "111", name: "Buena", currency: "EUR" },
          { account_id: "222", name: "Sin moneda", currency: "" },
        ],
      }),
    );
    const cuentas = await crearFuenteMetaAds(fx.TOKEN_FALSO).listarCuentas();
    expect(cuentas.map((c) => c.id)).toEqual(["111"]);
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(aviso.mock.calls)).not.toContain(fx.TOKEN_FALSO);
    aviso.mockRestore();
  });

  it("obtenerCuenta devuelve moneda y zona horaria", async () => {
    fetchMock.mockResolvedValueOnce(json(fx.infoCuenta));
    expect(await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerCuenta("1234567890")).toEqual({
      moneda: "EUR",
      zonaHoraria: "Europe/Madrid",
    });
    await expect(crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerCuenta("abc")).rejects.toMatchObject({
      tipo: "formato",
    });
  });
});
