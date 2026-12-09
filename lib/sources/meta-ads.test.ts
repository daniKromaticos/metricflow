import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fx from "./__fixtures__/meta-ads-respuestas";

const entorno = vi.hoisted(() => ({ token: undefined as string | undefined }));
vi.mock("@/lib/env", () => ({ env: () => ({ META_SYSTEM_USER_TOKEN: entorno.token }) }));

import {
  crearFuenteMetaAds,
  importeDeMeta,
  mapearCampana,
  mapearFila,
  MONEDAS_SIN_DECIMALES,
  partirRango,
  VERSION_GRAPH_API,
} from "./meta-ads";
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
function enrutar(
  opciones: {
    diario?: unknown;
    estado?: number;
    moneda?: string;
    paginado?: boolean;
    anuncios?: unknown;
    anunciosDatos?: (ids: string[]) => unknown;
    anunciosGrandes?: (ids: string[]) => unknown;
    /** Estado HTTP con el que falla la petición de miniaturas grandes. */
    falloGrande?: number;
  } = {},
) {
  fetchMock.mockImplementation(async (url: URL) => {
    const u = new URL(String(url));
    const despues = u.searchParams.get("after");
    if (u.pathname.endsWith("/insights")) {
      if (u.searchParams.get("level") === "account") return json(fx.alcanceCuenta("15200"));
      if (u.searchParams.get("level") === "ad") return json(opciones.anuncios ?? { data: [] });
      // Alcance por campaña: nivel campaign SIN time_increment.
      if (!u.searchParams.has("time_increment")) {
        if (!opciones.paginado) return json({ data: [] });
        return json(despues === "r2" ? fx.alcancePorCampanaPagina2 : fx.alcancePorCampanaPagina1);
      }
      return json(opciones.diario ?? fx.insightsDiarios, opciones.estado);
    }
    if (u.pathname.endsWith("/campaigns")) {
      if (!opciones.paginado) return json({ data: [] });
      return json(despues === "c2" ? fx.campanasPagina2 : fx.campanasPagina1);
    }
    if (u.pathname.endsWith("/ads")) {
      const ids = JSON.parse(u.searchParams.get("filtering")!)[0].value as string[];
      if (u.searchParams.get("fields")!.includes("thumbnail_width(600)")) {
        if (opciones.falloGrande) return json({ error: {} }, opciones.falloGrande);
        return json(opciones.anunciosGrandes ? opciones.anunciosGrandes(ids) : fx.anunciosGrandes);
      }
      return json(opciones.anunciosDatos ? opciones.anunciosDatos(ids) : fx.anunciosDatos);
    }
    return json(opciones.moneda ? { ...fx.infoCuenta, currency: opciones.moneda } : fx.infoCuenta);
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
  it("nunca hay más de 4 peticiones de alcance (cuenta + campañas) en vuelo", async () => {
    let enVuelo = 0;
    let maximo = 0;
    fetchMock.mockImplementation(async (url: URL) => {
      const u = new URL(String(url));
      const esAlcance = u.pathname.endsWith("/insights") && !u.searchParams.has("time_increment");
      if (esAlcance) {
        enVuelo++;
        maximo = Math.max(maximo, enVuelo);
        await new Promise((r) => setTimeout(r, 5));
        enVuelo--;
        return u.searchParams.get("level") === "account"
          ? json(fx.alcanceCuenta("100"))
          : json({ data: [] });
      }
      if (u.pathname.endsWith("/insights")) return json({ data: [] });
      if (u.pathname.endsWith("/campaigns")) return json({ data: [] });
      return json(fx.infoCuenta);
    });
    const rango = (i: number) => ({
      desde: `2026-01-${String(i + 1).padStart(2, "0")}`,
      hasta: `2026-02-${String(i + 1).padStart(2, "0")}`,
    });
    await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
      ...consulta,
      rangosAlcance: Array.from({ length: 11 }, (_, i) => rango(i)),
      rangosAlcanceCampanas: Array.from({ length: 5 }, (_, i) => rango(i + 20)),
    });
    const alcance = llamadas().filter(
      (l) => l.url.pathname.endsWith("/insights") && !l.url.searchParams.has("time_increment"),
    );
    // 12 de cuenta + 5 de campañas + 5 de anuncios, todas por el mismo limitador.
    expect(alcance).toHaveLength(12 + 5 + 5);
    expect(maximo).toBe(4);
  });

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
    const diario = llamadas().find((c) => c.url.searchParams.has("time_increment"))!;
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
      .filter((c) => c.url.searchParams.has("time_increment"))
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

describe("campos de la tabla de campañas en la fila diaria", () => {
  const f = (o: object) => mapearFila(o as never);

  it("pide results, clicks e instagram_profile_visits en la llamada diaria", async () => {
    enrutar();
    await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    const diario = llamadas().find((c) => c.url.searchParams.has("time_increment"))!;
    const campos = diario.url.searchParams.get("fields")!.split(",");
    expect(campos).toEqual(
      expect.arrayContaining(["results", "clicks", "instagram_profile_visits"]),
    );
  });

  it("results con attribution_windows: toma values[0].value e indicator", () => {
    expect(f(fx.filaConResultados)).toMatchObject({
      resultados: 210,
      tipoResultado: "actions:omni_landing_page_view",
      clics: 450,
      visitasPerfilInstagram: 12,
    });
  });

  it("results sin attribution_windows", () => {
    expect(f(fx.filaResultadosSinVentanas)).toMatchObject({
      resultados: 35,
      tipoResultado: "profile_visit_view",
    });
  });

  it("results ausente, vacío o sin valores: 0 y cadena vacía; clics e IG ausentes: 0", () => {
    for (const fila of [fx.filaSinAcciones, fx.filaResultadosVacios, fx.filaResultadosSinValores]) {
      expect(f(fila)).toMatchObject({ resultados: 0, tipoResultado: "" });
    }
    expect(f(fx.filaResultadosVacios)).toMatchObject({ clics: 0, visitasPerfilInstagram: 0 });
  });

  it("visitasPaginaDestino usa landing_page_view y no suma omni_landing_page_view", () => {
    expect(f(fx.filaConResultados).visitasPaginaDestino).toBe(210);
    expect(
      f({
        ...fx.filaConResultados,
        actions: [{ action_type: "omni_landing_page_view", value: "99" }],
      }).visitasPaginaDestino,
    ).toBe(0);
  });

  it("filas duplicadas suman los campos nuevos", async () => {
    enrutar({ diario: { data: [fx.filaConResultados, fx.filaConResultados] } });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.filas[0]).toMatchObject({
      clics: 900,
      visitasPaginaDestino: 420,
      visitasPerfilInstagram: 24,
      resultados: 420,
      tipoResultado: "actions:omni_landing_page_view",
    });
  });
});

describe("campañas", () => {
  it("pagina /campaigns y mapea estado y presupuesto", async () => {
    enrutar({ paginado: true });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.campanas).toEqual([
      {
        campanaId: "120200000000010",
        nombre: "Tráfico | Web",
        estado: "activa",
        presupuesto: { tipo: "diario", importe: 25.5 },
      },
      {
        campanaId: "120200000000011",
        nombre: "Perfil",
        estado: "en_pausa",
        presupuesto: { tipo: "total", importe: 1000 },
      },
      {
        campanaId: "120200000000012",
        nombre: "Con conjuntos",
        estado: "con_problemas",
        presupuesto: { tipo: "conjuntos" },
      },
      {
        campanaId: "120200000000013",
        nombre: "Vieja",
        estado: "archivada",
        presupuesto: { tipo: "conjuntos" },
      },
      {
        campanaId: "120200000000014",
        nombre: "En revisión",
        estado: "otro",
        presupuesto: { tipo: "conjuntos" },
      },
    ]);
    const c = llamadas().filter((x) => x.url.pathname.endsWith("/campaigns"));
    expect(c).toHaveLength(2);
    expect(c[0]!.url.searchParams.get("limit")).toBe("100");
    expect(c[0]!.url.searchParams.get("fields")).toBe(
      "id,name,effective_status,daily_budget,lifetime_budget",
    );
    expect(c[1]!.url.searchParams.has("access_token")).toBe(false);
  });

  it.each([
    ["ACTIVE", "activa"],
    ["PAUSED", "en_pausa"],
    ["CAMPAIGN_PAUSED", "en_pausa"],
    ["ARCHIVED", "archivada"],
    ["DELETED", "archivada"],
    ["WITH_ISSUES", "con_problemas"],
    ["DISAPPROVED", "con_problemas"],
    ["IN_PROCESS", "otro"],
    [undefined, "otro"],
  ])("effective_status %s -> %s", (estado, esperado) => {
    expect(mapearCampana({ id: "1", name: "x", effective_status: estado }, "USD")?.estado).toBe(
      esperado,
    );
  });

  it("presupuesto: diario manda sobre total; total; conjuntos si faltan o valen 0", () => {
    const m = (o: object) => mapearCampana({ id: "1", name: "x", ...o }, "USD")?.presupuesto;
    expect(m({ daily_budget: "1234", lifetime_budget: "9999" })).toEqual({
      tipo: "diario",
      importe: 12.34,
    });
    expect(m({ daily_budget: "0", lifetime_budget: "50000" })).toEqual({
      tipo: "total",
      importe: 500,
    });
    expect(m({})).toEqual({ tipo: "conjuntos" });
    expect(m({ daily_budget: "0", lifetime_budget: "0" })).toEqual({ tipo: "conjuntos" });
  });

  it("monedas sin decimales no se dividen entre 100", () => {
    expect([...MONEDAS_SIN_DECIMALES].sort()).toEqual(
      ["CLP", "COP", "CRC", "HUF", "IDR", "ISK", "JPY", "KRW", "PYG", "TWD", "VND"].sort(),
    );
    expect(importeDeMeta("5000", "JPY")).toBe(5000);
    expect(importeDeMeta("5000", "USD")).toBe(50);
    expect(
      mapearCampana({ id: "1", name: "x", daily_budget: "20000" }, "CLP")?.presupuesto,
    ).toEqual({ tipo: "diario", importe: 20000 });
  });

  it("la moneda de la cuenta decide la conversión en obtenerDiario", async () => {
    enrutar({ paginado: true, moneda: "COP" });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.campanas[0]!.presupuesto).toEqual({ tipo: "diario", importe: 2550 });
  });
});

describe("alcance por campaña", () => {
  const rangoActual = { desde: "2026-11-01", hasta: "2026-11-26" };

  it("una llamada por rango, nivel campaign sin time_increment, con paginación", async () => {
    enrutar({ paginado: true });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
      ...consulta,
      rangosAlcance: [],
      rangosAlcanceCampanas: [rangoActual, rangoActual],
    });
    expect(s.alcancePorCampana).toEqual([
      { campanaId: "120200000000010", ...rangoActual, alcance: 5100 },
      { campanaId: "120200000000011", ...rangoActual, alcance: 800 },
    ]);
    const c = llamadas().filter(
      (x) =>
        x.url.pathname.endsWith("/insights") &&
        x.url.searchParams.get("level") === "campaign" &&
        !x.url.searchParams.has("time_increment"),
    );
    // 2 páginas de un solo rango (el repetido no se pide dos veces).
    expect(c).toHaveLength(2);
    expect(c[0]!.url.searchParams.get("fields")).toBe("campaign_id,reach");
    expect(JSON.parse(c[0]!.url.searchParams.get("time_range")!)).toEqual({
      since: "2026-11-01",
      until: "2026-11-26",
    });
    expect(c[1]!.url.searchParams.has("access_token")).toBe(false);
  });

  it("sin rangosAlcanceCampanas (default) no pide alcance por campaña", async () => {
    enrutar({ paginado: true });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.alcancePorCampana).toEqual([]);
    const c = llamadas().filter(
      (x) =>
        x.url.searchParams.get("level") === "campaign" && !x.url.searchParams.has("time_increment"),
    );
    expect(c).toHaveLength(0);
  });
});

describe("moneda y campañas sin id", () => {
  it.each([...MONEDAS_SIN_DECIMALES])("%s: sin decimales, no se divide", (moneda) => {
    expect(importeDeMeta("12345", moneda)).toBe(12345);
  });
  it.each(["USD", "EUR"])("%s: se divide entre 100", (moneda) => {
    expect(importeDeMeta("12345", moneda)).toBe(123.45);
  });

  it("campaña sin id válido se descarta con aviso sin datos de Meta y no tumba la carga", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(mapearCampana({ name: "Secreta", effective_status: "ACTIVE" }, "USD")).toBeNull();
    expect(mapearCampana({ id: "abc", name: "Secreta" }, "USD")).toBeNull();
    fetchMock.mockImplementation(async (url: URL) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith("/campaigns")) {
        return json({ data: [{ name: "Secreta" }, { id: "42", name: "Buena" }] });
      }
      if (u.pathname.endsWith("/insights")) return json({ data: [] });
      return json(fx.infoCuenta);
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.campanas.map((c) => c.campanaId)).toEqual(["42"]);
    expect(JSON.stringify(aviso.mock.calls)).not.toContain("Secreta");
    expect(aviso.mock.calls[0]).toEqual(["[meta-ads] campaña sin id descartada"]);
    aviso.mockRestore();
  });
});

describe("anuncios", () => {
  const rangoActual = { desde: "2026-11-01", hasta: "2026-11-26" };
  const conAnuncios = { ...consulta, rangosAlcance: [], rangosAlcanceCampanas: [rangoActual] };

  it("pide level=ad sin time_increment, mapea métricas y omite los anuncios a cero", async () => {
    enrutar({ anuncios: fx.anunciosInsights });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    const c = llamadas().filter((x) => x.url.searchParams.get("level") === "ad");
    expect(c).toHaveLength(1);
    expect(c[0]!.url.searchParams.has("time_increment")).toBe(false);
    expect(c[0]!.url.searchParams.get("limit")).toBe("500");
    expect(c[0]!.url.searchParams.get("fields")).toContain("adset_name");
    expect(s.anunciosPorRango.map((a) => a.anuncioId)).toEqual([
      "120300000000001",
      "120300000000002",
      "120300000000004",
    ]);
    expect(s.anunciosPorRango[0]).toEqual({
      anuncioId: "120300000000001",
      anuncio: "Video | Oferta",
      conjunto: "Conjunto Amplio",
      campanaId: "120200000000010",
      ...rangoActual,
      gasto: 100.5,
      impresiones: 9000,
      alcance: 5000,
      clicsEnlace: 210,
      clics: 300,
      compras: 4,
      valorCompras: 380.25,
      resultados: 4,
      tipoResultado: "actions:purchase",
    });
    expect(s.anunciosPorRango[1]).toMatchObject({ compras: 0, valorCompras: 0, tipoResultado: "" });
  });

  it("un anuncio sin entrada en /ads queda fuera de anuncios; ADSET_PAUSED es en_pausa; miniatura inválida es null", async () => {
    enrutar({ anuncios: fx.anunciosInsights });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios.map((a) => a.anuncioId)).toEqual(["120300000000001", "120300000000002"]);
    expect(s.anuncios[0]).toMatchObject({ estado: "activa" });
    expect(s.anuncios[0]!.miniatura).toMatch(/^https:\/\/.*fbcdn\.net\//);
    expect(s.anuncios[1]).toMatchObject({ estado: "en_pausa", miniatura: null });
    const ads = llamadas().find(
      (x) =>
        x.url.pathname.endsWith("/ads") && !x.url.searchParams.get("fields")!.includes("(600)"),
    )!;
    expect(ads.url.pathname).toBe(`/${VERSION_GRAPH_API}/act_1234567890/ads`);
    expect(ads.url.searchParams.get("limit")).toBe("100");
    expect(ads.url.searchParams.get("fields")).toBe(
      "id,name,effective_status,campaign_id,preview_shareable_link,creative.thumbnail_width(128).thumbnail_height(128){thumbnail_url,effective_object_story_id,instagram_permalink_url}",
    );
    expect(ads.url.searchParams.has("ids")).toBe(false);
    // El estado va dentro de filtering, no como parámetro aparte (Meta da 400).
    expect(ads.url.searchParams.has("effective_status")).toBe(false);
    const filtros = JSON.parse(ads.url.searchParams.get("filtering")!) as {
      field: string;
      value: string[];
    }[];
    expect(filtros[0]!.field).toBe("id");
    const estados = filtros.find((f) => f.field === "effective_status")!.value;
    expect(estados).toHaveLength(12);
    expect(estados).toEqual(expect.arrayContaining(["ARCHIVED", "DELETED", "ADSET_PAUSED"]));
  });

  it("pide por lote una petición de 128 px y otra de 600 px y las une por id", async () => {
    enrutar({ anuncios: fx.anunciosInsights });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    const ads = llamadas().filter((x) => x.url.pathname.endsWith("/ads"));
    expect(ads).toHaveLength(2);
    const grande = ads.find((x) => x.url.searchParams.get("fields")!.includes("(600)"))!;
    expect(grande.url.searchParams.get("fields")).toBe(
      "id,creative.thumbnail_width(600).thumbnail_height(600){thumbnail_url}",
    );
    expect(grande.url.searchParams.get("filtering")).toBe(
      ads.find((x) => x !== grande)!.url.searchParams.get("filtering"),
    );
    expect(s.anuncios[0]!.miniatura).toContain("fbcdn.net");
    expect(s.anuncios[0]!.miniaturaGrande).toBe(fx.MINIATURA_GRANDE);
    // La del segundo anuncio (128 px) es inválida, pero la grande no.
    expect(s.anuncios[1]).toMatchObject({ miniatura: null, miniaturaGrande: fx.MINIATURA_GRANDE });
  });

  it("mapea los tres enlaces; los inválidos (story mal formado, host ajeno, http) son null", async () => {
    enrutar({ anuncios: fx.anunciosInsights });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios[0]!.enlaces).toEqual({
      instagram: "https://www.instagram.com/p/AbCdEfG123/",
      facebook: "https://www.facebook.com/100000000000001_120000000000001",
      vistaPrevia: "https://fb.me/1AbCdEfGh",
    });
    expect(s.anuncios[1]!.enlaces).toEqual({ instagram: null, facebook: null, vistaPrevia: null });
  });

  it("anuncio sin creative ni enlace: enlaces todos null", async () => {
    enrutar({
      anuncios: fx.anunciosInsights,
      anunciosDatos: () => ({
        data: [{ id: "120300000000001", name: "x", effective_status: "ACTIVE", campaign_id: "1" }],
      }),
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios[0]!.enlaces).toEqual({ instagram: null, facebook: null, vistaPrevia: null });
  });

  it("miniatura grande inválida o ausente en su petición es null", async () => {
    enrutar({
      anuncios: fx.anunciosInsights,
      anunciosGrandes: () => ({
        data: [
          { id: "120300000000001", creative: { thumbnail_url: "https://evil.example.com/a.jpg" } },
        ],
      }),
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios.map((a) => a.miniaturaGrande)).toEqual([null, null]);
  });

  it("si falla la petición de miniaturas grandes, miniaturaGrande es null y el resto sigue intacto", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    enrutar({ anuncios: fx.anunciosInsights, falloGrande: 500 });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios).toHaveLength(2);
    expect(s.anuncios[0]).toMatchObject({ estado: "activa", miniaturaGrande: null });
    expect(s.anuncios[0]!.miniatura).toContain("fbcdn.net");
    expect(aviso).toHaveBeenCalledWith(
      "[meta-ads] no se pudieron pedir las miniaturas grandes de un lote",
    );
    aviso.mockRestore();
  });

  it.each([401, 403])("un error %s en la petición grande se propaga", async (estado) => {
    enrutar({ anuncios: fx.anunciosInsights, falloGrande: estado });
    await expect(
      crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios),
    ).rejects.toMatchObject({ tipo: estado === 401 ? "credenciales" : "permisos" });
  });

  it("miniatura de más de 2048 caracteres es null", async () => {
    enrutar({
      anuncios: fx.anunciosInsights,
      anunciosDatos: () => ({
        data: [
          {
            id: "120300000000001",
            name: "Video | Oferta",
            effective_status: "ACTIVE",
            campaign_id: "120200000000010",
            creative: { thumbnail_url: "https://x.fbcdn.net/" + "a".repeat(2100) },
          },
        ],
      }),
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios[0]!.miniatura).toBeNull();
  });

  it.each([
    ["otro host", "https://evil.example.com/a.jpg"],
    ["host que solo termina igual", "https://notfbcdn.net/a.jpg"],
    ["con credenciales", "https://user:clave@scontent.xx.fbcdn.net/a.jpg"],
  ])("miniatura %s es null", async (_n, url) => {
    enrutar({
      anuncios: fx.anunciosInsights,
      anunciosDatos: () => ({
        data: [
          {
            id: "120300000000001",
            name: "Video | Oferta",
            effective_status: "ACTIVE",
            campaign_id: "120200000000010",
            creative: { thumbnail_url: url },
          },
        ],
      }),
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anuncios[0]!.miniatura).toBeNull();
  });

  it("descarta los anuncios sin id o sin campaign_id en vez de romper el parse", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    enrutar({
      anuncios: {
        data: [
          ...fx.anunciosInsights.data,
          { ad_name: "Sin id", campaign_id: "1", spend: "5", impressions: "10" },
          { ad_id: "777", ad_name: "Sin campaña", spend: "5", impressions: "10" },
        ],
      },
      anunciosDatos: () => ({ data: [{ name: "Sin id", campaign_id: "1" }, { id: "777" }] }),
    });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anunciosPorRango.map((a) => a.anuncioId)).toEqual([
      "120300000000001",
      "120300000000002",
      "120300000000004",
    ]);
    expect(s.anuncios).toEqual([]);
    aviso.mockRestore();
  });

  it("pide los datos de los anuncios en lotes de 50 ids", async () => {
    const muchos = {
      data: Array.from({ length: 120 }, (_, i) => ({
        ad_id: String(120300000001000 + i),
        ad_name: "A" + i,
        adset_name: "C",
        campaign_id: "120200000000010",
        spend: "1",
        impressions: "10",
        reach: "9",
      })),
    };
    enrutar({ anuncios: muchos, anunciosDatos: () => ({ data: [] }) });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conAnuncios);
    expect(s.anunciosPorRango).toHaveLength(120);
    expect(s.anuncios).toEqual([]);
    const lotes = llamadas()
      .filter(
        (x) =>
          x.url.pathname.endsWith("/ads") && x.url.searchParams.get("fields")!.includes("name"),
      )
      .map((x) => (JSON.parse(x.url.searchParams.get("filtering")!)[0].value as string[]).length);
    expect(lotes).toEqual([50, 50, 20]);
  });

  it("sin rangosAlcanceCampanas no pide anuncios", async () => {
    enrutar({ anuncios: fx.anunciosInsights });
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.anunciosPorRango).toEqual([]);
    expect(s.anuncios).toEqual([]);
    expect(
      llamadas().filter(
        (x) => x.url.searchParams.get("level") === "ad" || x.url.pathname.endsWith("/ads"),
      ),
    ).toHaveLength(0);
  });

  it("rangos repetidos se piden una sola vez", async () => {
    enrutar({ anuncios: fx.anunciosInsights });
    await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
      ...conAnuncios,
      rangosAlcanceCampanas: [rangoActual, rangoActual],
    });
    expect(llamadas().filter((x) => x.url.searchParams.get("level") === "ad")).toHaveLength(1);
  });
});

describe("diario por anuncio (rangoAnunciosDiario)", () => {
  const rangoDiario = { desde: "2026-11-15", hasta: "2026-11-24" }; // 10 días = 2 tramos de 7 días
  const conDiario = { ...consulta, rangosAlcance: [], rangoAnunciosDiario: rangoDiario };

  /** Enruta el diario por anuncio por tramo; el resto como en enrutar(). */
  function enrutarDiario(opciones: { anuncios?: unknown } = {}) {
    enrutar({ anuncios: opciones.anuncios ?? { data: [] } });
    const base = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: URL) => {
      const u = new URL(String(url));
      if (
        u.pathname.endsWith("/insights") &&
        u.searchParams.get("level") === "ad" &&
        u.searchParams.has("time_increment")
      ) {
        const { since } = JSON.parse(u.searchParams.get("time_range")!) as { since: string };
        if (since !== "2026-11-15") return json({ data: [] });
        return json(
          u.searchParams.get("after") === "d2"
            ? fx.anunciosDiarioPagina2
            : fx.anunciosDiarioPagina1,
        );
      }
      return base(url);
    });
  }
  const pedidasDiario = () =>
    llamadas().filter(
      (x) => x.url.searchParams.get("level") === "ad" && x.url.searchParams.has("time_increment"),
    );

  it("pide level=ad con time_increment=1 en tramos de 7 días, pagina, omite días sin actividad y filas sin id", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    enrutarDiario();
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(conDiario);
    const c = pedidasDiario();
    // 2 tramos (15-21 y 22-24); el primero con 2 páginas.
    expect(c).toHaveLength(3);
    const tramos = c.map((x) => JSON.parse(x.url.searchParams.get("time_range")!).since).sort();
    expect(tramos).toEqual(["2026-11-15", "2026-11-15", "2026-11-22"]);
    expect(c[0]!.url.searchParams.get("time_increment")).toBe("1");
    expect(c[0]!.url.searchParams.get("fields")).toContain("adset_name");
    expect(s.coberturaAnunciosDiario).toEqual(rangoDiario);
    expect(s.anunciosDiario).toEqual([
      {
        fecha: "2026-11-20",
        anuncioId: "120300000000001",
        anuncio: "Video | Oferta",
        conjunto: "Conjunto Amplio",
        campanaId: "120200000000010",
        gasto: 12.5,
        impresiones: 1200,
        alcance: 900,
        clicsEnlace: 30,
        clics: 45,
        compras: 1,
        valorCompras: 49.9,
        resultados: 1,
        tipoResultado: "actions:purchase",
      },
      expect.objectContaining({ fecha: "2026-11-21", gasto: 8, compras: 0, tipoResultado: "" }),
    ]);
    aviso.mockRestore();
  });

  it("pide /ads para la unión de ids del diario y de los totales por rango", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    enrutarDiario({ anuncios: fx.anunciosInsights });
    await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
      ...conDiario,
      rangosAlcanceCampanas: [{ desde: "2026-11-01", hasta: "2026-11-26" }],
    });
    const ids = llamadas()
      .filter(
        (x) =>
          x.url.pathname.endsWith("/ads") && x.url.searchParams.get("fields")!.includes("name"),
      )
      .flatMap((x) => JSON.parse(x.url.searchParams.get("filtering")!)[0].value as string[]);
    expect(ids).toEqual(
      expect.arrayContaining(["120300000000001", "120300000000002", "120300000000004"]),
    );
    expect(new Set(ids).size).toBe(ids.length);
    aviso.mockRestore();
  });

  it("sin rangoAnunciosDiario: [] y cobertura null, sin peticiones de diario", async () => {
    enrutarDiario();
    const s = await crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario(consulta);
    expect(s.anunciosDiario).toEqual([]);
    expect(s.coberturaAnunciosDiario).toBeNull();
    expect(pedidasDiario()).toHaveLength(0);
  });

  it("rechaza un rango de más de 120 días", async () => {
    enrutarDiario();
    await expect(
      crearFuenteMetaAds(fx.TOKEN_FALSO).obtenerDiario({
        ...consulta,
        rangoAnunciosDiario: { desde: "2026-07-01", hasta: "2026-11-25" },
      }),
    ).rejects.toBeInstanceOf(ErrorMetaAds);
  });
});
