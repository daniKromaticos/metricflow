import { beforeEach, describe, expect, it, vi } from "vitest";
import * as fx from "./__fixtures__/ga4-respuestas";

const runReport = vi.fn();
const batchRunReports = vi.fn();
const listAccountSummariesAsync = vi.fn();

vi.mock("@google-analytics/data", () => ({
  BetaAnalyticsDataClient: class {
    runReport = runReport;
    batchRunReports = batchRunReports;
  },
}));
vi.mock("@google-analytics/admin", () => ({
  AnalyticsAdminServiceClient: class {
    listAccountSummariesAsync = listAccountSummariesAsync;
  },
}));
vi.mock("./google-credenciales", () => ({ crearAuthClientGoogle: () => ({}) }));

import { crearFuenteGa4, traducirErrorGoogle } from "./ga4";
import type { ErrorGa4 } from "./ga4-errores";

const consulta = { propiedadId: "111111111", desde: "2026-11-20", hasta: "2026-11-26" };

beforeEach(() => {
  runReport.mockReset();
  batchRunReports.mockReset();
  listAccountSummariesAsync.mockReset();
});

describe("listarPropiedades", () => {
  it("quita el prefijo properties/ y recorre todas las cuentas", async () => {
    listAccountSummariesAsync.mockReturnValue(
      (async function* () {
        yield* fx.resumenesDeCuentas;
      })(),
    );
    expect(await crearFuenteGa4().listarPropiedades()).toEqual([
      { id: "111111111", nombre: "Tienda Ejemplo", cuenta: "Cuenta Ejemplo" },
      { id: "222222222", nombre: "Blog Ejemplo", cuenta: "Cuenta Ejemplo" },
    ]);
  });

  it("traduce el error de permisos", async () => {
    listAccountSummariesAsync.mockImplementation(() => {
      throw Object.assign(new Error("7 PERMISSION_DENIED"), { code: 7 });
    });
    await expect(crearFuenteGa4().listarPropiedades()).rejects.toThrow(/no tiene acceso/);
  });
});

describe("obtenerDiario", () => {
  it("pagina por offset, convierte fechas y tolera métricas vacías", async () => {
    runReport
      .mockResolvedValueOnce([fx.paginaUno])
      .mockResolvedValueOnce([fx.paginaDos])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosVacio]);

    const snap = await crearFuenteGa4().obtenerDiario(consulta);

    // 2 páginas del diario + totales + páginas + embudo.
    expect(runReport).toHaveBeenCalledTimes(5);
    expect(runReport.mock.calls[0]![0]).toMatchObject({
      property: "properties/111111111",
      limit: 100000,
      offset: 0,
      keepEmptyRows: false,
      dateRanges: [{ startDate: "2026-11-20", endDate: "2026-11-26" }],
    });
    expect(runReport.mock.calls[1]![0]).toMatchObject({ offset: 2 });
    // Tercera llamada: totales sin dimensiones.
    expect(runReport.mock.calls[2]![0].dimensions).toBeUndefined();
    // Cuarta: páginas por pagePath + pageTitle, ordenadas por vistas, máx. 100.
    expect(runReport.mock.calls[3]![0]).toMatchObject({
      dimensions: [{ name: "pagePath" }, { name: "pageTitle" }],
      orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
      limit: 100,
    });
    expect(runReport.mock.calls[0]![0].metrics).toContainEqual({ name: "userEngagementDuration" });

    expect(snap.filas).toHaveLength(4);
    expect(snap.filas[0]).toMatchObject({
      fecha: "2026-11-20",
      canal: "Organic Search",
      campana: "(organic)",
      sesiones: 120,
      ingresos: 245.5,
      eventosClave: 6,
      tiempoInteraccionSeg: 9800.5,
    });
    expect(snap.filas[1]!.campana).toBe("(not set)");
    // (other) se conserva y la métrica vacía vale 0.
    expect(snap.filas[2]).toMatchObject({ campana: "(other)", sesiones: 0 });
    expect(snap.moneda).toBe("EUR");
    expect(snap.zonaHoraria).toBe("Europe/Madrid");
    expect(snap.usuariosActivosTotales).toBe(150);
    expect(snap.paginas).toEqual([
      {
        ruta: "/",
        titulo: "Inicio | Tienda Ejemplo",
        vistas: 900,
        usuariosActivos: 610,
        tiempoInteraccionSeg: 30500.5,
      },
      {
        ruta: "/productos/cafe",
        titulo: "(not set)",
        vistas: 300,
        usuariosActivos: 220,
        tiempoInteraccionSeg: 0,
      },
    ]);
  });

  it("rechaza datos imposibles con un mensaje en español", async () => {
    runReport
      .mockResolvedValueOnce([fx.respuestaImposible])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosVacio]);
    await expect(crearFuenteGa4().obtenerDiario(consulta)).rejects.toThrow(/formato inesperado/);
  });

  it("valida la consulta antes de llamar a Google", async () => {
    await expect(
      crearFuenteGa4().obtenerDiario({ ...consulta, propiedadId: "abc" }),
    ).rejects.toThrow();
    expect(runReport).not.toHaveBeenCalled();
  });
});

describe("traducirErrorGoogle", () => {
  it("sin token OIDC de Vercel: pide activar OIDC Federation", () => {
    const e = traducirErrorGoogle(
      new Error("The 'x-vercel-oidc-token' header is missing from the request."),
    );
    expect(e.message).toContain("OIDC Federation");
    expect((e as ErrorGa4).codigo).toBe("credenciales");
  });

  it("rechazo de STS: muestra solo el código OAuth, no la descripción", () => {
    const e = traducirErrorGoogle(
      new Error(
        "Error code unauthorized_client: The given credential is rejected by the attribute condition.",
      ),
    );
    expect(e.message).toContain("(unauthorized_client)");
    expect(e.message).not.toContain("attribute condition");
    expect((e as ErrorGa4).codigo).toBe("credenciales");
  });

  it("404 en la suplantación: la cuenta de servicio no existe", () => {
    const e = traducirErrorGoogle(
      Object.assign(new Error("Not found"), {
        code: 404,
        config: {
          url: "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/x:generateAccessToken",
        },
      }),
    );
    expect(e.message).toContain("GCP_SERVICE_ACCOUNT_EMAIL");
    expect((e as ErrorGa4).codigo).toBe("credenciales");
  });

  it("404 de otro origen: nombra el host y la propiedad", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = traducirErrorGoogle(Object.assign(new Error("x"), { code: 404 }), "42");
    expect(e.message).toContain("no encontrado");
    expect(e.message).toContain("GA4 42");
    expect(log).toHaveBeenCalledWith("[ga4] no encontrado", { code: 404, origen: undefined });
    log.mockRestore();
  });

  it("sin clasificar: registra name/code/status, nunca el mensaje", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = traducirErrorGoogle(
      Object.assign(new Error("token=abc123"), { code: "X", response: { status: 400 } }),
    );
    expect(e.message).toBe("Error inesperado al consultar Google Analytics.");
    expect(log).toHaveBeenCalledWith("[ga4] error sin clasificar", {
      name: "Error",
      code: "X",
      status: 400,
      origen: undefined,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("abc123");
    log.mockRestore();
  });

  it("permiso denegado nombra la propiedad", () => {
    const e = traducirErrorGoogle(Object.assign(new Error("PERMISSION_DENIED"), { code: 7 }), "42");
    expect(e.message).toBe(
      "La cuenta de servicio no tiene acceso a la propiedad GA4 42. Añádela como Lector en Admin → Acceso a la propiedad.",
    );
    expect((e as ErrorGa4).codigo).toBe("permiso");
  });

  it("API no habilitada", () => {
    const e = traducirErrorGoogle(new Error("SERVICE_DISABLED: API has not been used in project"));
    expect((e as ErrorGa4).codigo).toBe("api-deshabilitada");
  });

  it("cuota agotada", () => {
    const e = traducirErrorGoogle(Object.assign(new Error("RESOURCE_EXHAUSTED"), { code: 8 }));
    expect(e.message).toMatch(/cuota/);
    expect((e as ErrorGa4).codigo).toBe("cuota");
  });

  it("credenciales locales ausentes indican el comando de gcloud", () => {
    const e = traducirErrorGoogle(new Error("Could not load the default credentials."));
    expect(e.message).toContain("gcloud auth application-default login");
  });

  it("no filtra el mensaje original en errores desconocidos", () => {
    const e = traducirErrorGoogle(new Error("token=abc123 secreto"));
    expect(e.message).not.toContain("abc123");
  });
});

describe("obtenerDiario: casos límite", () => {
  const v = (value: string) => ({ value });
  const fila = (campana: string, sesiones: string, canal = "Paid Search") => ({
    dimensionValues: [v("20261120"), v(canal), v(campana)],
    metricValues: [v(sesiones), v("2"), v("1"), v("1"), v("0"), v("1"), v("10.5"), v("60")],
  });

  it("agrupa filas con la misma clave sumando métricas", async () => {
    runReport
      .mockResolvedValueOnce([
        {
          rows: [fila("(other)", "5"), fila("(other)", "7"), fila("x", "1")],
          rowCount: 3,
          metadata: fx.metadata,
        },
      ])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosVacio]);
    const snap = await crearFuenteGa4().obtenerDiario(consulta);
    expect(snap.filas).toHaveLength(2);
    expect(snap.filas[0]).toMatchObject({
      campana: "(other)",
      sesiones: 12,
      usuariosActivos: 4,
      transacciones: 2,
      ingresos: 21,
      tiempoInteraccionSeg: 120,
    });
  });

  it("canal o campaña vacíos pasan a (not set)", async () => {
    runReport
      .mockResolvedValueOnce([{ rows: [fila("", "5", "")], rowCount: 1, metadata: fx.metadata }])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosVacio]);
    const snap = await crearFuenteGa4().obtenerDiario(consulta);
    expect(snap.filas[0]).toMatchObject({ canal: "(not set)", campana: "(not set)" });
  });

  it("si se alcanza el máximo de páginas lanza error y no devuelve datos truncados", async () => {
    runReport.mockResolvedValue([
      { rows: [fila("a", "1")], rowCount: 1_000_000_000, metadata: fx.metadata },
    ]);
    await expect(crearFuenteGa4().obtenerDiario(consulta)).rejects.toThrow(/demasiadas filas/);
    expect(runReport).toHaveBeenCalledTimes(50);
  });
});

describe("obtenerDiario: embudo de ecommerce", () => {
  it("pide eventCount por eventName con inListFilter y lo fusiona por día × canal × campaña", async () => {
    runReport
      .mockResolvedValueOnce([fx.paginaUno])
      .mockResolvedValueOnce([fx.paginaDos])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosEmbudo]);

    const snap = await crearFuenteGa4().obtenerDiario(consulta);

    // 2 páginas del diario + totales + páginas + 1 del embudo.
    expect(runReport).toHaveBeenCalledTimes(5);
    expect(runReport.mock.calls[4]![0]).toMatchObject({
      dimensions: [
        { name: "date" },
        { name: "sessionDefaultChannelGroup" },
        { name: "sessionCampaignName" },
        { name: "eventName" },
      ],
      metrics: [{ name: "eventCount" }],
      dimensionFilter: {
        filter: {
          fieldName: "eventName",
          inListFilter: {
            values: ["view_item", "add_to_cart", "add_to_wishlist", "begin_checkout"],
          },
        },
      },
      offset: 0,
    });
    const organica = snap.filas.find((f) => f.canal === "Organic Search")!;
    expect(organica).toMatchObject({
      sesiones: 120,
      vistasProducto: 40,
      agregadosCarrito: 14,
      agregadosFavoritos: 0,
      iniciosCheckout: 5,
    });
    // Filas sin eventos: embudo en 0 (page_view no es del embudo y se ignora).
    expect(snap.filas.find((f) => f.canal === "Direct")).toMatchObject({
      vistasProducto: 0,
      agregadosCarrito: 0,
      agregadosFavoritos: 0,
      iniciosCheckout: 0,
    });
    // Clave solo presente en el informe de eventos: entra con el resto a 0.
    expect(snap.filas).toHaveLength(5);
    expect(snap.filas.find((f) => f.canal === "Email")).toEqual({
      fecha: "2026-11-20",
      canal: "Email",
      campana: "lanzamiento",
      sesiones: 0,
      usuariosActivos: 0,
      usuariosNuevos: 0,
      sesionesConInteraccion: 0,
      eventosClave: 0,
      transacciones: 0,
      ingresos: 0,
      vistasProducto: 0,
      agregadosCarrito: 0,
      agregadosFavoritos: 3,
      iniciosCheckout: 0,
      tiempoInteraccionSeg: 0,
    });
  });

  it("sin eventos en el informe, todo el embudo vale 0 sin error", async () => {
    runReport
      .mockResolvedValueOnce([fx.paginaUno])
      .mockResolvedValueOnce([fx.paginaDos])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosVacio]);
    const snap = await crearFuenteGa4().obtenerDiario(consulta);
    expect(
      snap.filas.every(
        (f) =>
          f.vistasProducto + f.agregadosCarrito + f.agregadosFavoritos + f.iniciosCheckout === 0,
      ),
    ).toBe(true);
  });

  it("pagina el informe de eventos y suma las filas de una misma clave", async () => {
    const e = (nombre: string, n: string) => ({
      dimensionValues: [
        { value: "20261120" },
        { value: "Organic Search" },
        { value: "(organic)" },
        { value: nombre },
      ],
      metricValues: [{ value: n }],
    });
    runReport
      .mockResolvedValueOnce([fx.paginaUno])
      .mockResolvedValueOnce([fx.paginaDos])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([{ rows: [e("add_to_cart", "4")], rowCount: 2 }])
      .mockResolvedValueOnce([{ rows: [e("add_to_cart", "6")], rowCount: 2 }]);
    const snap = await crearFuenteGa4().obtenerDiario(consulta);
    expect(runReport.mock.calls[5]![0]).toMatchObject({ offset: 1 });
    expect(snap.filas.find((f) => f.canal === "Organic Search")!.agregadosCarrito).toBe(10);
  });
});

describe("traducirErrorGoogle: IAM, cuota y códigos", () => {
  it.each([
    "Permission 'iam.serviceAccounts.getAccessToken' denied",
    "Error fetching from sts.googleapis.com",
    "The caller does not have permission on workloadIdentityPools/x",
  ])("autenticación WIF/suplantación: %s", (mensaje) => {
    const e = traducirErrorGoogle(Object.assign(new Error(mensaje), { code: 403 }), "42");
    expect((e as ErrorGa4).codigo).toBe("credenciales");
    expect(e.message).toMatch(/Workload Identity Federation/);
  });

  it("proyecto de cuota ausente no se confunde con cuota agotada", () => {
    const e = traducirErrorGoogle(new Error("Your application is missing a quota project"));
    expect(e.message).toContain("set-quota-project");
    expect((e as ErrorGa4).codigo).toBe("credenciales");
  });

  it("compara el código como número aunque llegue como string", () => {
    const permiso = traducirErrorGoogle(Object.assign(new Error("x"), { code: "403" }));
    const cuota = traducirErrorGoogle(Object.assign(new Error("x"), { code: "8" }));
    expect((permiso as ErrorGa4).codigo).toBe("permiso");
    expect((cuota as ErrorGa4).codigo).toBe("cuota");
  });
});

describe("obtenerDiario: rowCount ausente", () => {
  it("sigue paginando hasta una página incompleta", async () => {
    const v = (value: string) => ({ value });
    const f = (i: number) => ({
      dimensionValues: [v("20261120"), v(`Canal ${i}`), v("(not set)")],
      metricValues: [v("1"), v("1"), v("1"), v("1"), v("0"), v("0"), v("0"), v("0")],
    });
    const completa = Array.from({ length: 100_000 }, (_, i) => f(i));
    runReport
      .mockResolvedValueOnce([{ rows: completa, metadata: fx.metadata }])
      .mockResolvedValueOnce([{ rows: [f(100_000)], metadata: fx.metadata }])
      .mockResolvedValueOnce([fx.totales])
      .mockResolvedValueOnce([fx.paginas])
      .mockResolvedValueOnce([fx.eventosVacio]);

    const snap = await crearFuenteGa4().obtenerDiario(consulta);

    expect(snap.filas).toHaveLength(100_001);
    expect(runReport.mock.calls[1]![0]).toMatchObject({ offset: 100_000 });
  }, 30_000); // Genera muchas filas: bajo carga del gate puede superar los 5 s por defecto.
});

describe("obtenerTotales", () => {
  const consultaTotales = {
    propiedadId: "111111111",
    rangos: [
      { desde: "2025-12-01", hasta: "2026-11-26" },
      { desde: "2026-10-29", hasta: "2026-11-25" },
      { desde: "2026-10-01", hasta: "2026-10-28" },
    ],
    rangoPaginas: { desde: "2026-10-29", hasta: "2026-11-25" },
  };

  it("pide todo en un solo batchRunReports y asigna cada rango por su índice", async () => {
    batchRunReports.mockResolvedValueOnce([fx.lote]);

    const t = await crearFuenteGa4().obtenerTotales(consultaTotales);

    expect(batchRunReports).toHaveBeenCalledTimes(1);
    expect(runReport).not.toHaveBeenCalled();
    const peticion = batchRunReports.mock.calls[0]![0];
    expect(peticion.property).toBe("properties/111111111");
    expect(peticion.requests).toHaveLength(3);
    expect(peticion.requests[0].dateRanges).toEqual([
      { startDate: "2025-12-01", endDate: "2026-11-26" },
      { startDate: "2026-10-29", endDate: "2026-11-25" },
      { startDate: "2026-10-01", endDate: "2026-10-28" },
    ]);
    expect(peticion.requests[1].dimensionFilter.filter).toMatchObject({
      fieldName: "sessionDefaultChannelGroup",
      stringFilter: { matchType: "EXACT", value: "Organic Search" },
    });
    expect(peticion.requests[2]).toMatchObject({
      dateRanges: [{ startDate: "2026-10-29", endDate: "2026-11-25" }],
      limit: 100,
    });

    expect(t.zonaHoraria).toBe("Europe/Madrid");
    expect(t.usuarios[0]).toEqual({
      ...consultaTotales.rangos[0],
      usuariosActivos: 5000,
      usuariosOrganicos: 2100,
    });
    expect(t.usuarios[1]).toMatchObject({ usuariosActivos: 450, usuariosOrganicos: 190 });
    // Sin fila orgánica para el rango 2: vale 0.
    expect(t.usuarios[2]).toMatchObject({ usuariosActivos: 410, usuariosOrganicos: 0 });
    expect(t.paginas).toHaveLength(2);
    expect(t.paginas[0]).toMatchObject({ ruta: "/", vistas: 900 });
  });

  it("11 rangos: informes de 4 dateRanges y 2 llamadas batchRunReports (5 + 2 informes)", async () => {
    const rangos = Array.from({ length: 11 }, (_, i) => ({
      desde: `2026-01-${String(i + 1).padStart(2, "0")}`,
      hasta: `2026-02-${String(i + 1).padStart(2, "0")}`,
    }));
    let contador = 0;
    // Respuesta sintética: activos = 100 + índice global; orgánicos = 10 + índice global.
    batchRunReports.mockImplementation(
      async ({ requests }: { requests: { dateRanges: unknown[] }[] }) => {
        const base = contador;
        contador += requests.length;
        const reports = requests.map((r, i) => {
          if ("dimensions" in r) {
            return { metadata: { timeZone: "Europe/Madrid" }, rows: [] };
          }
          return {
            metadata: { timeZone: "Europe/Madrid" },
            rows: r.dateRanges.map((_, k) => ({
              dimensionValues: [{ value: `date_range_${k}` }],
              // base según el informe: informes 0-2 son "todos"; 3-5, orgánicos (en el 1.er lote 0-4).
              metricValues: [{ value: String(base + i) }],
            })),
          };
        });
        return [{ reports }];
      },
    );

    const t = await crearFuenteGa4().obtenerTotales({ ...consultaTotales, rangos });

    expect(batchRunReports).toHaveBeenCalledTimes(2);
    const lotes = batchRunReports.mock.calls.map(
      (c) => c[0].requests as { dateRanges: unknown[] }[],
    );
    expect(lotes.map((l) => l.length)).toEqual([5, 2]);
    for (const l of lotes) for (const r of l) expect(r.dateRanges.length).toBeLessThanOrEqual(4);
    expect(lotes.flat().map((r) => r.dateRanges.length)).toEqual([4, 4, 3, 4, 4, 3, 1]);
    expect(t.usuarios).toHaveLength(11);
    expect(t.usuarios.map((u) => u.desde)).toEqual(rangos.map((r) => r.desde));
    // Informes 0,1,2 = todos (índice del informe); 3,4,5 = orgánicos.
    expect(t.usuarios[0]).toMatchObject({ usuariosActivos: 0, usuariosOrganicos: 3 });
    expect(t.usuarios[5]).toMatchObject({ usuariosActivos: 1, usuariosOrganicos: 4 });
    expect(t.usuarios[10]).toMatchObject({ usuariosActivos: 2, usuariosOrganicos: 5 });
  });

  it("traduce errores de cuota a un ErrorGa4 en español", async () => {
    batchRunReports.mockRejectedValueOnce(
      Object.assign(new Error("8 RESOURCE_EXHAUSTED"), { code: 8 }),
    );
    await expect(crearFuenteGa4().obtenerTotales(consultaTotales)).rejects.toThrow(
      /cuota de la API/,
    );
  });

  it("falla si GA4 devuelve menos informes de los pedidos", async () => {
    batchRunReports.mockResolvedValueOnce([{ reports: [fx.lote.reports[0]] }]);
    await expect(crearFuenteGa4().obtenerTotales(consultaTotales)).rejects.toThrow(
      /menos informes/,
    );
  });

  it("filas que no casan con date_range_N o con índice fuera de rango: error, no ceros", async () => {
    const mala = (valor: string) => ({
      reports: [
        {
          metadata: { timeZone: "Europe/Madrid" },
          rows: [{ dimensionValues: [{ value: valor }], metricValues: [{ value: "5" }] }],
        },
        fx.lote.reports[1],
        fx.lote.reports[2],
      ],
    });
    for (const valor of ["algo_raro", "date_range_7"]) {
      batchRunReports.mockResolvedValueOnce([mala(valor)]);
      await expect(crearFuenteGa4().obtenerTotales(consultaTotales)).rejects.toThrow(
        /formato inesperado/,
      );
    }
  });

  it("sin filas devuelve 0 en todos los rangos", async () => {
    batchRunReports.mockResolvedValueOnce([
      { reports: [{ rows: [] }, { rows: [] }, { rows: [] }] },
    ]);
    const t = await crearFuenteGa4().obtenerTotales(consultaTotales);
    expect(t.usuarios.map((r) => r.usuariosActivos)).toEqual([0, 0, 0]);
  });

  it("rechaza un rango invertido antes de llamar a Google", async () => {
    await expect(
      crearFuenteGa4().obtenerTotales({
        ...consultaTotales,
        rangos: [{ desde: "2026-11-25", hasta: "2026-10-29" }],
      }),
    ).rejects.toThrow();
    expect(batchRunReports).not.toHaveBeenCalled();
  });
});
