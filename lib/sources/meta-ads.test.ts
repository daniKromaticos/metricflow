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
  opciones: { diario?: unknown; estado?: number; moneda?: string; paginado?: boolean } = {},
) {
  fetchMock.mockImplementation(async (url: URL) => {
    const u = new URL(String(url));
    const despues = u.searchParams.get("after");
    if (u.pathname.endsWith("/insights")) {
      if (u.searchParams.get("level") === "account") return json(fx.alcanceCuenta("15200"));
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
    expect(alcance).toHaveLength(12 + 5);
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
