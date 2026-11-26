import { beforeEach, describe, expect, it, vi } from "vitest";
import * as fx from "./__fixtures__/ga4-respuestas";

const runReport = vi.fn();
const listAccountSummariesAsync = vi.fn();

vi.mock("@google-analytics/data", () => ({
  BetaAnalyticsDataClient: class {
    runReport = runReport;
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
      .mockResolvedValueOnce([fx.paginas]);

    const snap = await crearFuenteGa4().obtenerDiario(consulta);

    expect(runReport).toHaveBeenCalledTimes(4);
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
      .mockResolvedValueOnce([fx.paginas]);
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
      .mockResolvedValueOnce([fx.paginas]);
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
      .mockResolvedValueOnce([fx.paginas]);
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
      .mockResolvedValueOnce([fx.paginas]);

    const snap = await crearFuenteGa4().obtenerDiario(consulta);

    expect(snap.filas).toHaveLength(100_001);
    expect(runReport.mock.calls[1]![0]).toMatchObject({ offset: 100_000 });
  });
});
