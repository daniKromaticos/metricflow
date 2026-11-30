import { describe, expect, it } from "vitest";
import { Ga4Snapshot, GeoSnapshot, GscSnapshot, TrendsSnapshot } from "@/lib/contracts";
import { crearFuenteDemo } from "./demo";

const AHORA = new Date("2026-11-26T10:00:00Z");
const fuente = () => crearFuenteDemo("beco", { ahora: () => AHORA });
const ANIO = { desde: "2025-10-27", hasta: "2026-11-26" };

describe("crearFuenteDemo", () => {
  it("rechaza un escenario desconocido con un mensaje claro en español", () => {
    expect(() => crearFuenteDemo("nada")).toThrow(/Escenario demo desconocido: "nada".*beco/);
  });

  it("lista una propiedad ficticia", async () => {
    const props = await fuente().listarPropiedades();
    expect(props).toHaveLength(1);
    expect(props[0]!.nombre).toContain("demo");
  });

  it("rechaza rangos inválidos o demasiado largos", async () => {
    await expect(fuente().obtenerGsc({ desde: "2026-02-01", hasta: "2026-01-01" })).rejects.toThrow(
      /Rango/,
    );
    await expect(fuente().obtenerGeo({ desde: "2020-01-01", hasta: "2026-01-01" })).rejects.toThrow(
      /800 días/,
    );
  });
});

describe("embudo demo", () => {
  it("cumple el contrato y es coherente: vistas > carrito > checkout > compras", async () => {
    const snap = await fuente().obtenerGa4Diario({ propiedadId: "123456789", ...ANIO });
    expect(Ga4Snapshot.safeParse(snap).success).toBe(true);
    expect(snap.filas.some((f) => f.transacciones > 0)).toBe(true);
    for (const f of snap.filas) {
      expect(f.vistasProducto).toBeGreaterThanOrEqual(f.agregadosCarrito);
      expect(f.agregadosCarrito).toBeGreaterThanOrEqual(f.iniciosCheckout);
      expect(f.iniciosCheckout).toBeGreaterThanOrEqual(f.transacciones);
      expect(f.agregadosFavoritos).toBeLessThanOrEqual(f.vistasProducto);
    }
    const suma = (k: "vistasProducto" | "agregadosFavoritos") =>
      snap.filas.reduce((s, f) => s + f[k], 0);
    expect(suma("vistasProducto")).toBeGreaterThan(0);
    expect(suma("agregadosFavoritos")).toBeGreaterThan(0);
  });
});

describe("determinismo", () => {
  it("mismo escenario y rango dan los mismos datos", async () => {
    const r = { desde: "2026-10-01", hasta: "2026-10-31" };
    expect(await fuente().obtenerGsc(r)).toEqual(await fuente().obtenerGsc(r));
    expect(await fuente().obtenerGeo(r)).toEqual(await fuente().obtenerGeo(r));
    expect(await fuente().obtenerTrends(r)).toEqual(await fuente().obtenerTrends(r));
    const g = { propiedadId: "123456789", ...r };
    expect(await fuente().obtenerGa4Diario(g)).toEqual(await fuente().obtenerGa4Diario(g));
  });

  it("un día concreto da lo mismo aunque cambie el rango pedido", async () => {
    const corto = { desde: "2026-10-14", hasta: "2026-10-14" };
    const largo = { desde: "2026-10-01", hasta: "2026-10-31" };
    const dia = <T extends { fecha: string }>(filas: T[]) =>
      filas.filter((f) => f.fecha === "2026-10-14");

    const gscA = await fuente().obtenerGsc(corto);
    const gscB = await fuente().obtenerGsc(largo);
    expect(gscA.filas).toEqual(dia(gscB.filas));
    expect(gscA.totalesDiarios).toEqual(dia(gscB.totalesDiarios));

    const ga4A = await fuente().obtenerGa4Diario({ propiedadId: "1", ...corto });
    const ga4B = await fuente().obtenerGa4Diario({ propiedadId: "1", ...largo });
    expect(ga4A.filas).toEqual(dia(ga4B.filas));
  });

  it("fechas distintas cambian los datos", async () => {
    const a = await fuente().obtenerGsc({ desde: "2026-10-01", hasta: "2026-10-03" });
    const b = await fuente().obtenerGsc({ desde: "2026-10-02", hasta: "2026-10-04" });
    expect(a.filas[0]).not.toEqual(b.filas[0]);
  });

  it("obtenidoEn se inyecta", async () => {
    const s = await fuente().obtenerTrends({ desde: "2026-10-01", hasta: "2026-10-31" });
    expect(s.obtenidoEn).toBe(AHORA.toISOString());
  });
});

describe("GA4 demo", () => {
  it("cumple el contrato, con estacionalidad, crecimiento y pico de campaña", async () => {
    const snap = await fuente().obtenerGa4Diario({ propiedadId: "123456789", ...ANIO });
    expect(Ga4Snapshot.safeParse(snap).success).toBe(true);
    expect(snap.moneda).toBe("EUR");
    expect(snap.paginas.length).toBeGreaterThanOrEqual(20);
    expect(snap.paginas.length).toBeLessThanOrEqual(100);
    expect(snap.filas.some((f) => f.ingresos > 0 && f.tiempoInteraccionSeg > 0)).toBe(true);

    const sesionesDe = (pred: (f: string) => boolean) =>
      snap.filas.filter((f) => pred(f.fecha)).reduce((s, f) => s + f.sesiones, 0);
    const dow = (f: string) => new Date(`${f}T00:00:00Z`).getUTCDay();
    const finde = sesionesDe((f) => [0, 6].includes(dow(f))) / (2 / 7);
    const laborable = sesionesDe((f) => ![0, 6].includes(dow(f))) / (5 / 7);
    expect(finde).toBeLessThan(laborable);

    // Crecimiento: el mismo tramo, un año después, es mayor (sin contar Black Friday).
    const primero = sesionesDe((f) => f >= "2025-10-27" && f <= "2025-11-20");
    const ultimo = sesionesDe((f) => f >= "2026-10-27" && f <= "2026-11-20");
    expect(ultimo).toBeGreaterThan(primero);

    // Pico de Black Friday.
    const normal = sesionesDe((f) => f >= "2026-11-10" && f <= "2026-11-16") / 7;
    const bf = sesionesDe((f) => f >= "2026-11-24" && f <= "2026-11-26") / 3;
    expect(bf).toBeGreaterThan(normal * 1.2);

    expect(snap.usuariosActivosTotales).toBeGreaterThan(0);
  });
});

describe("GSC demo", () => {
  it("cumple el contrato y es coherente con GA4", async () => {
    const [gsc, ga4] = await Promise.all([
      fuente().obtenerGsc(ANIO),
      fuente().obtenerGa4Diario({ propiedadId: "123456789", ...ANIO }),
    ]);
    expect(GscSnapshot.safeParse(gsc).success).toBe(true);
    expect(gsc.sitio).toBe("sc-domain:beco.example");

    // Volumen razonable para ~13 meses.
    expect(gsc.filas.length).toBeLessThan(120_000);
    expect(gsc.totalesDiarios).toHaveLength(396);

    const clics = gsc.totalesDiarios.reduce((s, t) => s + t.clics, 0);
    const impresiones = gsc.totalesDiarios.reduce((s, t) => s + t.impresiones, 0);
    const organicas = ga4.filas
      .filter((f) => f.canal === "Organic Search")
      .reduce((s, f) => s + f.sesiones, 0);
    expect(clics / organicas).toBeGreaterThan(0.85);
    expect(clics / organicas).toBeLessThan(1.3);
    const ctr = clics / impresiones;
    expect(ctr).toBeGreaterThan(0.01);
    expect(ctr).toBeLessThan(0.08);

    expect(gsc.filas.every((f) => f.posicion >= 1 && f.posicion <= 45)).toBe(true);
    expect(new Set(gsc.filas.map((f) => f.consulta)).size).toBeGreaterThanOrEqual(38);
    expect(new Set(gsc.filas.map((f) => f.pagina)).size).toBeGreaterThanOrEqual(15);
  });

  it("las consultas de marca están en posiciones altas, hay países esperados y ~65 % es móvil", async () => {
    const gsc = await fuente().obtenerGsc({ desde: "2026-09-01", hasta: "2026-10-31" });
    const marca = gsc.filas.filter((f) => f.consulta.includes("beco"));
    const posMarca = marca.reduce((s, f) => s + f.posicion * f.impresiones, 0);
    const impMarca = marca.reduce((s, f) => s + f.impresiones, 0);
    expect(posMarca / impMarca).toBeLessThan(2.5);

    const paises = new Set(gsc.filas.map((f) => f.pais));
    for (const p of ["arg", "prt", "esp", "mex", "ven"]) expect(paises).toContain(p);

    const imp = gsc.filas.reduce((s, f) => s + f.impresiones, 0);
    const movil = gsc.filas
      .filter((f) => f.dispositivo === "MOBILE")
      .reduce((s, f) => s + f.impresiones, 0);
    expect(movil / imp).toBeGreaterThan(0.55);
    expect(movil / imp).toBeLessThan(0.75);
  });

  it("no repite claves fecha × consulta × página × país × dispositivo", async () => {
    const gsc = await fuente().obtenerGsc({ desde: "2026-10-01", hasta: "2026-10-31" });
    const claves = new Set(
      gsc.filas.map((f) => [f.fecha, f.consulta, f.pagina, f.pais, f.dispositivo].join("|")),
    );
    expect(claves.size).toBe(gsc.filas.length);
  });
});

describe("Trends demo", () => {
  it("cumple el contrato con series semanales, relacionadas y regiones", async () => {
    const t = await fuente().obtenerTrends(ANIO);
    expect(TrendsSnapshot.safeParse(t).success).toBe(true);
    expect(t.terminos.length).toBeGreaterThanOrEqual(3);
    expect(t.terminos.length).toBeLessThanOrEqual(5);
    expect(t.geo).toBe("AR");
    expect(t.interes.length).toBeGreaterThanOrEqual(56);
    expect(t.relacionadas.some((r) => r.tipo === "top")).toBe(true);
    expect(t.relacionadas.some((r) => r.tipo === "en-alza" && r.explosiva)).toBe(true);
    expect(t.regiones.length).toBeGreaterThan(0);
  });
});

describe("GEO demo", () => {
  it("cumple el contrato con 4 motores, competidores y consultas", async () => {
    const g = await fuente().obtenerGeo(ANIO);
    expect(GeoSnapshot.safeParse(g).success).toBe(true);
    expect(g.marcaCliente).toBe("BECO");
    expect(g.competidores.length).toBeGreaterThanOrEqual(3);
    expect(new Set(g.observaciones.map((o) => o.motor))).toEqual(
      new Set(["chatgpt", "gemini", "perplexity", "copilot"]),
    );
    expect(new Set(g.observaciones.map((o) => o.consulta)).size).toBeGreaterThanOrEqual(25);
    expect(g.observaciones.length).toBeLessThan(40_000);

    const beco = g.observaciones.filter((o) => o.marca === "BECO");
    const tasa = beco.filter((o) => o.mencionada).length / beco.length;
    expect(tasa).toBeGreaterThan(0.1);
    expect(tasa).toBeLessThan(0.6);
    expect(beco.some((o) => o.citadaComoFuente && o.urlsCitadas.length > 0)).toBe(true);
  });
});
