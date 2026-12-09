import { describe, expect, it } from "vitest";
import {
  TableroCliente,
  type ClaveGrupoResumen,
  type Ga4FilaDiaria,
  type Ga4Snapshot,
  type GeoObservacion,
  type GeoSnapshot,
  type GscFila,
  type GscSnapshot,
  type MetaAdsSnapshot,
  type TrendsSnapshot,
} from "@/lib/contracts";
import { construirTablero, type EntradaTablero } from "./tablero";
import { usuariosEnRango } from "./tablero-trafico";

// ahora = 2026-05-15 → con 7 días: actual 05-08..05-14, anterior 05-01..05-07.
const AHORA = new Date("2026-05-15T12:00:00Z");
const OBTENIDO = "2026-05-15T11:00:00.000Z";
const ACT = { gsc: OBTENIDO, ga4: OBTENIDO, trends: OBTENIDO, geo: OBTENIDO };
const SIN_ACT = { gsc: null, ga4: null, trends: null, geo: null };

function gscFila(p: Partial<GscFila>): GscFila {
  return {
    fecha: "2026-05-10",
    consulta: "cafe",
    pagina: "https://ejemplo.com/a",
    pais: "prt",
    dispositivo: "MOBILE",
    clics: 1,
    impresiones: 10,
    posicion: 5,
    ...p,
  };
}

function gscSnap(filas: GscFila[], totales: GscSnapshot["totalesDiarios"]): GscSnapshot {
  return {
    sitio: "sc-domain:ejemplo.com",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    totalesDiarios: totales,
    filas,
    obtenidoEn: OBTENIDO,
  };
}

function ga4Fila(p: Partial<Ga4FilaDiaria>): Ga4FilaDiaria {
  return {
    fecha: "2026-05-10",
    canal: "Organic Search",
    campana: "(organic)",
    sesiones: 10,
    usuariosActivos: 8,
    usuariosNuevos: 4,
    sesionesConInteraccion: 6,
    eventosClave: 1,
    transacciones: 0,
    vistasProducto: 0,
    agregadosCarrito: 0,
    agregadosFavoritos: 0,
    iniciosCheckout: 0,
    ingresos: 0,
    tiempoInteraccionSeg: 100,
    ...p,
  };
}

function ga4Snap(filas: Ga4FilaDiaria[], extra: Partial<Ga4Snapshot> = {}): Ga4Snapshot {
  return {
    propiedadId: "properties/123",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    filas,
    paginas: [],
    usuariosActivosTotales: 100,
    obtenidoEn: OBTENIDO,
    ...extra,
  } as Ga4Snapshot;
}

function obs(p: Partial<GeoObservacion>): GeoObservacion {
  return {
    fecha: "2026-05-10",
    motor: "chatgpt",
    consulta: "mejor cafe",
    marca: "BECO",
    mencionada: true,
    citadaComoFuente: false,
    urlsCitadas: [],
    ...p,
  };
}

function geoSnap(observaciones: GeoObservacion[]): GeoSnapshot {
  return {
    marcaCliente: "BECO",
    competidores: ["Rival"],
    desde: "2025-06-01",
    hasta: "2026-05-14",
    observaciones,
    obtenidoEn: OBTENIDO,
  };
}

function entrada(
  snapshots: EntradaTablero["snapshots"],
  extra: Partial<EntradaTablero> = {},
): EntradaTablero {
  return {
    cliente: { nombre: "BECO", slug: "beco" },
    ahora: AHORA,
    snapshots,
    actualizacion: ACT,
    esDemo: false,
    preset: "7d",
    ...extra,
  };
}

/** KPI de un grupo del Resumen por clave. */
function kr(t: TableroCliente, grupo: ClaveGrupoResumen, clave: string) {
  const k = t.resumen!.grupos.find((g) => g.clave === grupo)!.kpis.find((x) => x.clave === clave);
  if (!k) throw new Error(`falta el KPI ${grupo}.${clave}`);
  return k;
}

describe("construirTablero: fuentes ausentes", () => {
  it("sin fuentes: secciones null y grupos del resumen sin conectar", () => {
    const t = construirTablero(entrada({}, { actualizacion: SIN_ACT }));
    expect(t.seo).toBeNull();
    expect(t.trafico).toBeNull();
    expect(t.tendencias).toBeNull();
    expect(t.geo).toBeNull();
    expect(t.resumen!.grupos.map((g) => [g.clave, g.conectado])).toEqual([
      ["anuncios", false],
      ["trafico", false],
      ["ecommerce", false],
      ["seo", false],
    ]);
    for (const g of t.resumen!.grupos) {
      for (const k of g.kpis)
        expect(k).toMatchObject({ valor: 0, anterior: null, variacion: null });
    }
    expect(t.resumen!.evolucion).toEqual([]);
    expect(t.periodo.hasta).toBe("2026-05-14");
    expect(t.periodo.mesParcial).toBe("2026-05");
  });

  it("solo GSC deja las demás secciones en null y usa 28 días por defecto", () => {
    const t = construirTablero(
      entrada(
        { gsc: gscSnap([], [{ fecha: "2026-05-10", clics: 5, impresiones: 50, posicion: 3 }]) },
        { preset: undefined },
      ),
    );
    expect(t.seo).not.toBeNull();
    expect(t.trafico).toBeNull();
    expect(kr(t, "trafico", "sesionesOrganicas").anterior).toBeNull();
    expect(t.periodo.desde).toBe("2026-04-17");
  });
});

describe("construirTablero: SEO", () => {
  const totales = [
    { fecha: "2026-05-03", clics: 50, impresiones: 1000, posicion: 8 },
    { fecha: "2026-05-10", clics: 100, impresiones: 1000, posicion: 4 },
    { fecha: "2026-05-11", clics: 20, impresiones: 3000, posicion: 10 },
  ];

  it("KPI desde totalesDiarios con variación y posición ponderada", () => {
    const t = construirTablero(entrada({ gsc: gscSnap([], totales) }));
    const k = t.seo!.kpis;
    expect(k.clics).toMatchObject({ valor: 120, anterior: 50 });
    expect(k.clics.variacion).toBeCloseTo(1.4);
    expect(k.impresiones.valor).toBe(4000);
    expect(k.ctr.valor).toBeCloseTo(0.03);
    // (4*1000 + 10*3000) / 4000 = 8.5
    expect(k.posicionMedia.valor).toBeCloseTo(8.5);
    expect(k.posicionMedia.anterior).toBe(8);
    expect(k.posicionMedia.mejorSiBaja).toBe(true);
    expect(kr(t, "seo", "clicsOrganicos").valor).toBe(120);
  });

  it("sin datos en el periodo anterior: anterior y variación null; CTR 0 con 0 impresiones", () => {
    const t = construirTablero(
      entrada({
        gsc: gscSnap([], [{ fecha: "2026-05-10", clics: 0, impresiones: 0, posicion: 1 }]),
      }),
    );
    expect(t.seo!.kpis.clics).toMatchObject({ anterior: null, variacion: null });
    expect(t.seo!.kpis.ctr.valor).toBe(0);
  });

  it("anterior en 0 da variación null", () => {
    const t = construirTablero(
      entrada({
        gsc: gscSnap(
          [],
          [
            { fecha: "2026-05-03", clics: 0, impresiones: 10, posicion: 5 },
            { fecha: "2026-05-10", clics: 5, impresiones: 10, posicion: 5 },
          ],
        ),
      }),
    );
    expect(t.seo!.kpis.clics).toMatchObject({ valor: 5, anterior: 0, variacion: null });
  });

  it("palabras clave: urlPrincipal, urls, variación de posición, serie y orden", () => {
    const filas = [
      gscFila({
        consulta: "cafe",
        pagina: "https://ejemplo.com/a",
        clics: 3,
        impresiones: 100,
        posicion: 4,
      }),
      gscFila({
        consulta: "cafe",
        pagina: "https://ejemplo.com/b",
        clics: 9,
        impresiones: 100,
        posicion: 6,
        fecha: "2026-05-11",
      }),
      gscFila({
        consulta: "cafe",
        pagina: "https://ejemplo.com/a",
        clics: 1,
        impresiones: 50,
        posicion: 9,
        fecha: "2026-05-03",
      }),
      gscFila({ consulta: "te", clics: 20, impresiones: 200, posicion: 2 }),
      gscFila({ consulta: "nuevo", clics: 0, impresiones: 5, posicion: 20 }),
    ];
    const t = construirTablero(entrada({ gsc: gscSnap(filas, []) }));
    const pk = t.seo!.palabrasClave;
    expect(pk.map((p) => p.consulta)).toEqual(["te", "cafe", "nuevo"]);
    const cafe = pk[1]!;
    expect(cafe.clics).toBe(12);
    expect(cafe.urlPrincipal).toBe("https://ejemplo.com/b");
    expect(cafe.urls.map((u) => u.url)).toEqual(["https://ejemplo.com/b", "https://ejemplo.com/a"]);
    // actual: (4*100+6*100)/200 = 5 ; anterior: 9 → -4
    expect(cafe.posicion).toBeCloseTo(5);
    expect(cafe.variacionPosicion).toBeCloseTo(-4);
    expect(pk[0]!.variacionPosicion).toBeNull();
    expect(cafe.serie.map((s) => s.clave)).toEqual(["clics", "posicion"]);
    expect(cafe.serie[0]!.puntos.at(-1)).toEqual({ mes: "2026-05", valor: 13 });
    // la posición omite los meses sin datos
    expect(cafe.serie[1]!.puntos).toHaveLength(1);
  });

  it("recorta rankings: 50 palabras, 20 páginas, 10 países", () => {
    const filas: GscFila[] = [];
    for (let i = 0; i < 60; i++) {
      filas.push(
        gscFila({
          consulta: `q${String(i).padStart(2, "0")}`,
          pagina: `https://ejemplo.com/p${String(i).padStart(2, "0")}`,
          pais: String.fromCharCode(97 + (i % 26)).repeat(3),
          clics: i,
          impresiones: 100,
        }),
      );
    }
    const t = construirTablero(entrada({ gsc: gscSnap(filas, []) }));
    expect(t.seo!.palabrasClave).toHaveLength(50);
    expect(t.seo!.palabrasClave[0]!.consulta).toBe("q59");
    expect(t.seo!.paginas).toHaveLength(20);
    expect(t.seo!.paises).toHaveLength(10);
    expect(t.seo!.paises[0]!.clics).toBeGreaterThanOrEqual(t.seo!.paises[1]!.clics);
  });

  it("dispositivos con proporción de clics y empates deterministas", () => {
    const filas = [
      gscFila({ dispositivo: "MOBILE", clics: 6, impresiones: 20 }),
      gscFila({ dispositivo: "DESKTOP", clics: 2, impresiones: 20 }),
      gscFila({ dispositivo: "TABLET", clics: 2, impresiones: 20 }),
    ];
    const d = construirTablero(entrada({ gsc: gscSnap(filas, []) })).seo!.dispositivos;
    expect(d.map((x) => x.dispositivo)).toEqual(["MOBILE", "DESKTOP", "TABLET"]);
    expect(d[0]!.proporcion).toBeCloseTo(0.6);
  });
});

describe("construirTablero: tráfico", () => {
  it("orgánico, tiempo medio, conversiones, canales y moneda", () => {
    const filas = [
      ga4Fila({
        canal: "Organic Search",
        sesiones: 30,
        tiempoInteraccionSeg: 300,
        eventosClave: 3,
      }),
      ga4Fila({
        canal: "Direct",
        campana: "(direct)",
        sesiones: 10,
        tiempoInteraccionSeg: 100,
        ingresos: 50,
      }),
      ga4Fila({ fecha: "2026-05-03", sesiones: 20, tiempoInteraccionSeg: 100 }),
    ];
    const t = construirTablero(entrada({ ga4: ga4Snap(filas) }));
    const k = t.trafico!.kpis;
    expect(t.trafico!.moneda).toBe("EUR");
    expect(k.sesiones).toMatchObject({ valor: 40, anterior: 20 });
    expect(k.sesionesOrganicas).toMatchObject({ valor: 30, anterior: 20 });
    expect(k.tiempoInteraccionMedio!.valor).toBeCloseTo(10);
    expect(k.conversiones.valor).toBe(4);
    expect(k.ingresos!.valor).toBe(50);
    expect(k.compras).toMatchObject({ valor: 0, formato: "entero" });
    expect(k.tasaConversion).toMatchObject({ valor: 0, formato: "porcentaje" });
    expect(k.vistasProducto).toMatchObject({ valor: 0, anterior: 0 });
    expect(t.trafico!.canales.map((c) => c.canal)).toEqual(["Organic Search", "Direct"]);
    expect(t.trafico!.canales[0]!.proporcion).toBeCloseTo(0.75);
    expect(kr(t, "trafico", "sesionesOrganicas").valor).toBe(30);
  });

  it("tiempo medio es 0 sin sesiones", () => {
    const t = construirTablero(
      entrada({ ga4: ga4Snap([ga4Fila({ sesiones: 0, tiempoInteraccionSeg: 0 })]) }),
    );
    expect(t.trafico!.kpis.tiempoInteraccionMedio!.valor).toBe(0);
  });

  it("usuarios: exacto si el rango coincide con el snapshot; estimado y acotado si no", () => {
    const filas = [
      ga4Fila({ fecha: "2026-05-10", sesiones: 50, usuariosActivos: 40 }),
      ga4Fila({ fecha: "2026-05-03", sesiones: 50, usuariosActivos: 40 }),
    ];
    const largo = ga4Snap(filas, { usuariosActivosTotales: 60 });
    expect(usuariosEnRango(largo, "2026-05-08", "2026-05-14")).toBe(30);
    expect(usuariosEnRango(largo, "2025-06-01", "2026-05-14")).toBe(60);
    const corto = ga4Snap(filas, {
      desde: "2026-05-08",
      hasta: "2026-05-14",
      filas: [filas[0]!],
      usuariosActivosTotales: 35,
    });
    expect(usuariosEnRango(corto, "2026-05-08", "2026-05-14")).toBe(35);
    // acotado por la suma diaria
    const acotado = ga4Snap([ga4Fila({ sesiones: 10, usuariosActivos: 2 })], {
      usuariosActivosTotales: 1000,
    });
    expect(usuariosEnRango(acotado, "2026-05-08", "2026-05-14", true)).toBe(2);
  });

  it("usuarios: exacto por rango (todos y orgánico) cuando usuariosPorRango coincide", () => {
    const filas = [ga4Fila({ fecha: "2026-05-10", sesiones: 50, usuariosActivos: 40 })];
    const snap = ga4Snap(filas, {
      usuariosActivosTotales: 60,
      usuariosPorRango: [
        { desde: "2026-05-08", hasta: "2026-05-14", usuariosActivos: 77, usuariosOrganicos: 33 },
        { desde: "2026-05-01", hasta: "2026-05-07", usuariosActivos: 55, usuariosOrganicos: 22 },
      ],
    });
    expect(usuariosEnRango(snap, "2026-05-08", "2026-05-14")).toBe(77);
    expect(usuariosEnRango(snap, "2026-05-08", "2026-05-14", true)).toBe(33);
    expect(usuariosEnRango(snap, "2026-05-01", "2026-05-07")).toBe(55);
    // rango distinto (un día de diferencia): estimación acotada por la suma diaria (40), no la entrada exacta
    expect(usuariosEnRango(snap, "2026-05-09", "2026-05-14")).toBe(40);
    const t = construirTablero(entrada({ ga4: snap }));
    expect(t.trafico!.kpis.usuarios.valor).toBe(77);
    expect(kr(t, "trafico", "usuariosOrganicos").valor).toBe(33);
  });

  it("usuarios: rango desplazado usa la entrada que más solape, escalada por sesiones", () => {
    const filas = Array.from({ length: 14 }, (_, i) =>
      ga4Fila({
        fecha: `2026-05-${String(i + 1).padStart(2, "0")}`,
        sesiones: 10,
        usuariosActivos: 100,
      }),
    );
    const snap = ga4Snap(filas, {
      desde: "2026-05-01",
      hasta: "2026-05-14",
      usuariosActivosTotales: 600,
      usuariosPorRango: [
        { desde: "2026-05-01", hasta: "2026-05-14", usuariosActivos: 600, usuariosOrganicos: 500 },
        { desde: "2026-05-08", hasta: "2026-05-14", usuariosActivos: 300, usuariosOrganicos: 200 },
      ],
    });
    expect(usuariosEnRango(snap, "2026-05-07", "2026-05-13")).toBe(300);
    expect(usuariosEnRango(snap, "2026-05-06", "2026-05-12", true)).toBe(200);
    // sin solape con ninguna entrada: reparto del total por sesiones (comportamiento previo)
    const sin = ga4Snap(filas, { usuariosActivosTotales: 140, usuariosPorRango: [] });
    expect(usuariosEnRango(sin, "2026-05-08", "2026-05-14")).toBe(70);
  });

  it("cobertura: meses previos a ga4.desde sin dato y anterior null si es parcial", () => {
    // Datos desde 2026-03-01: el periodo (05-08..05-14) está cubierto; el anterior (05-01..05-07) también.
    const filas = [
      ga4Fila({ fecha: "2026-03-05", sesiones: 5 }),
      ga4Fila({ fecha: "2026-04-05", sesiones: 6 }),
      ga4Fila({ fecha: "2026-05-03", sesiones: 7 }),
      ga4Fila({ fecha: "2026-05-10", sesiones: 8 }),
    ];
    const t = construirTablero(entrada({ ga4: ga4Snap(filas, { desde: "2026-03-01" }) }));
    const ses = t.trafico!.evolucion.find((e) => e.clave === "sesiones")!;
    // la evolución del Tráfico es del periodo (7 días, 05-08..05-14), no de 12 meses
    expect(ses.granularidad).toBe("dia");
    expect(ses.puntos.map((x) => x.x)).toEqual([
      "2026-05-08",
      "2026-05-09",
      "2026-05-10",
      "2026-05-11",
      "2026-05-12",
      "2026-05-13",
      "2026-05-14",
    ]);
    for (const clave of ["sesionesOrganicas", "conversiones", "ingresos"]) {
      expect(t.trafico!.evolucion.find((e) => e.clave === clave)!.puntos).toHaveLength(7);
    }
    expect(t.resumen!.evolucion.find((e) => e.clave === "sesionesOrganicas")!.puntos).toHaveLength(
      3,
    );
    expect(t.trafico!.kpis.sesiones.anterior).toBe(7);

    // desde dentro del periodo: los días anteriores a ga4.desde se omiten
    const mitad = construirTablero(entrada({ ga4: ga4Snap(filas, { desde: "2026-05-10" }) }));
    expect(
      mitad.trafico!.evolucion.find((e) => e.clave === "sesiones")!.puntos.map((x) => x.x),
    ).toEqual(["2026-05-10", "2026-05-11", "2026-05-12", "2026-05-13", "2026-05-14"]);

    // cobertura parcial del periodo anterior: anterior null (aunque haya filas)
    const parcial = construirTablero(entrada({ ga4: ga4Snap(filas, { desde: "2026-05-04" }) }));
    for (const k of Object.values(parcial.trafico!.kpis)) {
      expect(k.anterior).toBeNull();
      expect(k.variacion).toBeNull();
    }
    expect(kr(parcial, "trafico", "sesionesOrganicas").anterior).toBeNull();
    expect(kr(parcial, "trafico", "usuariosOrganicos").anterior).toBeNull();
    expect(parcial.trafico!.kpis.sesiones.valor).toBe(8);
  });

  it("páginas: top 20 por vistas y tiempo medio por vista", () => {
    const paginas = Array.from({ length: 30 }, (_, i) => ({
      ruta: `/p${i}`,
      titulo: `P${i}`,
      vistas: i,
      usuariosActivos: i,
      tiempoInteraccionSeg: i * 10,
    }));
    const t = construirTablero(entrada({ ga4: ga4Snap([ga4Fila({})], { paginas }) }));
    expect(t.trafico!.paginas).toHaveLength(20);
    expect(t.trafico!.paginas[0]).toMatchObject({ ruta: "/p29", tiempoMedioSeg: 10 });
  });
});

describe("construirTablero: tendencias", () => {
  const trends: TrendsSnapshot = {
    terminos: ["cafe", "te"],
    geo: "PT",
    desde: "2026-04-01",
    hasta: "2026-05-14",
    interes: [
      { fecha: "2026-04-01", valores: { cafe: 40, te: 10 } },
      { fecha: "2026-04-08", valores: { cafe: 60 } },
    ],
    relacionadas: [
      { termino: "cafe", consulta: "cafe frio", tipo: "en-alza", valor: 300, explosiva: false },
      { termino: "cafe", consulta: "cafe nitro", tipo: "en-alza", valor: 100, explosiva: true },
      { termino: "cafe", consulta: "cafe moka", tipo: "en-alza", valor: 500, explosiva: false },
      { termino: "cafe", consulta: "cafe en grano", tipo: "top", valor: 100, explosiva: false },
      { termino: "te", consulta: "te verde", tipo: "top", valor: 80, explosiva: false },
    ],
    regiones: [{ termino: "cafe", region: "Lisboa", interes: 90 }],
    obtenidoEn: OBTENIDO,
  };

  it("enAlza con explosivas primero, relacionadas top y comparación", () => {
    const s = construirTablero(entrada({ trends })).tendencias!;
    expect(s.enAlza.map((e) => e.consulta)).toEqual(["cafe nitro", "cafe moka", "cafe frio"]);
    expect(s.relacionadas.map((e) => e.consulta)).toEqual(["cafe en grano", "te verde"]);
    expect(s.comparacion).toEqual([
      { termino: "cafe", interesMedio: 50 },
      { termino: "te", interesMedio: 10 },
    ]);
    expect(s.regiones).toHaveLength(1);
  });

  it("término sin valores tiene interés medio 0", () => {
    const s = construirTablero(entrada({ trends: { ...trends, interes: [] } })).tendencias!;
    expect(s.comparacion.every((c) => c.interesMedio === 0)).toBe(true);
  });
});

describe("construirTablero: GEO", () => {
  const observaciones = [
    obs({
      consulta: "q1",
      mencionada: true,
      citadaComoFuente: true,
      posicion: 1,
      urlsCitadas: ["https://beco.com/a"],
    }),
    obs({ consulta: "q1", motor: "gemini", mencionada: true, posicion: 3 }),
    obs({ consulta: "q2", mencionada: false }),
    obs({
      consulta: "q2",
      motor: "gemini",
      mencionada: true,
      citadaComoFuente: true,
      urlsCitadas: ["https://beco.com/a", "https://beco.com/b"],
    }),
    obs({ marca: "Rival", consulta: "q1", mencionada: true }),
    obs({ marca: "Rival", consulta: "q2", mencionada: true }),
    // periodo anterior
    obs({ fecha: "2026-05-03", mencionada: true }),
    obs({ fecha: "2026-05-03", consulta: "q9", mencionada: false }),
    // fuera del periodo (no cuenta en KPI)
    obs({ fecha: "2026-01-10", mencionada: false }),
  ];

  it("menciones, cuota de voz y visibilidad solo del periodo", () => {
    const t = construirTablero(entrada({ geo: geoSnap(observaciones) }));
    const g = t.geo!;
    expect(g.kpis.menciones).toMatchObject({ valor: 3, anterior: 1 });
    expect(g.kpis.comoFuente.valor).toBe(2);
    expect(g.kpis.consultasConMarca.valor).toBe(2);
    expect(g.kpis.cuotaDeVoz.valor).toBeCloseTo(3 / 5);
    // visibilidad (3 de 4 observaciones del cliente): serie mensual del Resumen
    expect(t.resumen!.evolucion.some((s) => s.clave === "visibilidadIa")).toBe(true);
    expect(g.competidores.map((c) => c.marca)).toEqual(["BECO", "Rival"]);
    expect(g.competidores[0]).toMatchObject({ esCliente: true, menciones: 3 });
    expect(g.motores).toEqual(["chatgpt", "gemini"]);
    expect(g.porMotor).toEqual([
      { motor: "chatgpt", menciones: 1, comoFuente: 1, consultas: 1 },
      { motor: "gemini", menciones: 2, comoFuente: 1, consultas: 2 },
    ]);
  });

  it("consultas y urls citadas ordenadas", () => {
    const g = construirTablero(entrada({ geo: geoSnap(observaciones) })).geo!;
    const q1 = g.consultas.find((c) => c.consulta === "q1")!;
    expect(q1.posicionMedia).toBe(2);
    expect(q1.motores).toEqual(["chatgpt", "gemini"]);
    expect(g.urlsCitadas[0]).toMatchObject({ url: "https://beco.com/a", veces: 2 });
    expect(g.urlsCitadas[1]!.url).toBe("https://beco.com/b");
  });

  it("sin observaciones: todo en 0, sin anterior ni división por cero", () => {
    const t = construirTablero(entrada({ geo: geoSnap([]) }));
    expect(t.geo!.kpis.cuotaDeVoz).toMatchObject({ valor: 0, anterior: null });
  });
});

describe("construirTablero: anuncios", () => {
  const meta: MetaAdsSnapshot = {
    cuentaId: "123",
    moneda: "EUR",
    zonaHoraria: "Europe/Madrid",
    desde: "2025-06-01",
    hasta: "2026-05-14",
    filas: [
      {
        fecha: "2026-05-10",
        campanaId: "1",
        campana: "A",
        objetivo: "OUTCOME_SALES",
        gasto: 50,
        impresiones: 1000,
        alcance: 800,
        clicsEnlace: 20,
        compras: 2,
        valorCompras: 100,
        leads: 0,
        clics: 30,
        visitasPaginaDestino: 0,
        visitasPerfilInstagram: 0,
        resultados: 0,
        tipoResultado: "",
      },
    ],
    alcancePorRango: [],
    campanas: [],
    alcancePorCampana: [],
    anunciosPorRango: [],
    anuncios: [],
    anunciosDiario: [],
    coberturaAnunciosDiario: null,
    obtenidoEn: OBTENIDO,
  };

  it("sin Meta Ads: anuncios null y actualizacion.metaAds null", () => {
    const t = construirTablero(entrada({}, { actualizacion: SIN_ACT }));
    expect(t.anuncios).toBeNull();
    expect(t.actualizacion.metaAds).toBeNull();
  });

  it("con Meta Ads: calcula la sección y pasa actualizacion.metaAds tal cual", () => {
    const t = construirTablero(
      entrada({ metaAds: meta }, { actualizacion: { ...ACT, metaAds: OBTENIDO } }),
    );
    expect(t.anuncios?.kpis.gasto?.valor).toBe(50);
    expect(t.anuncios?.kpis.roas?.valor).toBe(2);
    expect(t.anuncios?.campanas).toHaveLength(1);
    expect(t.actualizacion.metaAds).toBe(OBTENIDO);
  });
});

describe("construirTablero: contrato y determinismo", () => {
  it("la salida valida contra el contrato y es determinista", () => {
    const snaps = {
      gsc: gscSnap(
        [gscFila({})],
        [{ fecha: "2026-05-10", clics: 1, impresiones: 10, posicion: 5 }],
      ),
      ga4: ga4Snap([ga4Fila({})]),
      geo: geoSnap([obs({})]),
    };
    const a = construirTablero(entrada(snaps, { esDemo: true }));
    const b = construirTablero(entrada(snaps, { esDemo: true }));
    expect(TableroCliente.safeParse(a).success).toBe(true);
    expect(a).toEqual(b);
    expect(a.esDemo).toBe(true);
    expect(a.resumen!.evolucion.map((s) => s.clave)).toEqual([
      "clics",
      "impresiones",
      "sesionesOrganicas",
      "visibilidadIa",
    ]);
  });
});
