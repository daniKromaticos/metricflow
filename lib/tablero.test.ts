import { describe, expect, it } from "vitest";
import {
  anunciosEjemplo,
  tableroConAnuncios,
} from "@/components/tablero/__fixtures__/anuncios-ejemplo";
import {
  type GrupoResumen,
  type Kpi,
  type KpiResumen,
  SECCIONES_TABLERO,
  type SeccionTablero,
  TableroCliente,
} from "@/lib/contracts";
import type { Usuario } from "@/lib/dal";
import { calcularPeriodo, periodosDeTodosLosPresets } from "@/lib/rules/periodos";
import {
  kpiVisibleParaCliente,
  momentoDelTablero,
  rangoDelTablero,
  recortarTablero,
  tableroDesdeDemo,
} from "./tablero";

const ahora = new Date("2026-11-26T12:00:00Z");

describe("rangoDelTablero", () => {
  it("cubre los 12 meses de las series y el periodo anterior, y termina ayer", () => {
    const rango = rangoDelTablero(ahora);
    const periodo = calcularPeriodo(ahora);
    expect(rango.hasta).toBe("2026-11-25");
    expect(rango.desde).toBe("2025-12-01");
    expect(rango.desde <= periodo.anteriorDesde).toBe(true);
  });

  it("cubre el anterior de todos los presets del filtro", () => {
    const rango = rangoDelTablero(ahora);
    for (const { periodo } of periodosDeTodosLosPresets(ahora)) {
      expect(rango.desde <= periodo.anteriorDesde).toBe(true);
      expect(rango.hasta >= periodo.hasta).toBe(true);
    }
  });
});

describe("tableroDesdeDemo", () => {
  it("produce un tablero completo, válido y marcado como demo", async () => {
    const tablero = await tableroDesdeDemo({
      cliente: { nombre: "BECO (demo)", slug: "beco-demo" },
      escenario: "beco",
      ahora,
    });

    expect(TableroCliente.safeParse(tablero).success).toBe(true);
    expect(tablero.esDemo).toBe(true);
    expect(tablero.seo).not.toBeNull();
    expect(tablero.trafico).not.toBeNull();
    expect(tablero.tendencias).not.toBeNull();
    expect(tablero.geo).not.toBeNull();
    const seo = tablero.resumen!.grupos.find((g) => g.clave === "seo")!;
    const clics = seo.kpis.find((k) => k.clave === "clicsOrganicos")!;
    expect(clics.valor).toBeGreaterThan(0);
    expect(clics.anterior).not.toBeNull();
    expect(tablero.resumen!.evolucion.length).toBeGreaterThan(0);
  }, 20_000);

  it("usa el preset pedido para el periodo", async () => {
    const tablero = await tableroDesdeDemo({
      cliente: { nombre: "B", slug: "b" },
      escenario: "beco",
      ahora,
      preset: "7d",
    });
    expect(tablero.periodo.preset).toBe("7d");
    expect(tablero.periodo.desde).toBe("2026-11-19");
    expect(tablero.periodo.hasta).toBe("2026-11-25");
  }, 20_000);

  it("acepta un rango personalizado y lo normaliza (recorta a ayer, invierte)", async () => {
    const tablero = await tableroDesdeDemo({
      cliente: { nombre: "B", slug: "b" },
      escenario: "beco",
      ahora,
      seleccion: { tipo: "personalizado", desde: "2026-12-31", hasta: "2026-11-01" },
    });
    expect(tablero.periodo.personalizado).toBe(true);
    expect(tablero.periodo.desde).toBe("2026-11-01");
    expect(tablero.periodo.hasta).toBe("2026-11-25");
    expect(tablero.limitesPeriodo?.maximo).toBe("2026-11-25");
    expect(TableroCliente.safeParse(tablero).success).toBe(true);
  }, 20_000);

  it("es determinista: el mismo día da el mismo tablero", async () => {
    const entrada = { cliente: { nombre: "B", slug: "b" }, escenario: "beco", ahora };
    const [a, b] = await Promise.all([tableroDesdeDemo(entrada), tableroDesdeDemo(entrada)]);
    expect(a).toEqual(b);
  }, 20_000);
});

describe("momentoDelTablero", () => {
  const ahora = new Date("2026-11-27T12:00:00Z");

  it("sin fuentes reales usa ahora", () => {
    expect(momentoDelTablero([undefined, undefined], ahora)).toEqual(ahora);
  });

  it("usa la sincronización más antigua de las fuentes", () => {
    expect(
      momentoDelTablero(["2026-11-27T09:00:00.000Z", "2026-11-25T18:30:00.000Z"], ahora),
    ).toEqual(new Date("2026-11-25T18:30:00.000Z"));
    expect(momentoDelTablero([undefined, "2026-11-26T10:00:00.000Z"], ahora)).toEqual(
      new Date("2026-11-26T10:00:00.000Z"),
    );
  });
});

describe("recortarTablero", () => {
  const CLIENTE = "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e";
  const cliente = (secciones: SeccionTablero[]): Usuario => ({
    id: "6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5",
    email: "maria@beco.com",
    rol: "cliente",
    clienteId: CLIENTE,
    secciones,
  });
  const demo = () =>
    tableroDesdeDemo({ cliente: { nombre: "B", slug: "b" }, escenario: "beco", ahora });

  it("la agencia ve el tablero completo", async () => {
    const tablero = await demo();
    const admin: Usuario = {
      id: "u1",
      email: "ana@agencia.com",
      rol: "admin",
      clienteId: null,
      secciones: [...SECCIONES_TABLERO],
    };
    expect(recortarTablero(tablero, admin)).toBe(tablero);
  }, 20_000);

  it("Resumen del cliente: Tráfico web sin Usuarios orgánicos (4 tarjetas); la agencia lo conserva", async () => {
    const tablero = await demo();
    const claves = (t: typeof tablero) =>
      t.resumen!.grupos.find((g) => g.clave === "trafico")!.kpis.map((k) => k.clave);
    expect(claves(tablero)).toContain("usuariosOrganicos");
    const delCliente = claves(recortarTablero(tablero, cliente(["resumen"])));
    expect(delCliente).not.toContain("usuariosOrganicos");
    expect(delCliente).toEqual(["usuarios", "sesiones", "usuariosNuevos", "sesionesOrganicas"]);
  }, 20_000);

  it("un cliente solo recibe el Resumen y Tráfico web, aunque tenga otras secciones guardadas", async () => {
    const recortado = recortarTablero(await demo(), cliente(["resumen", "trafico", "anuncios"]));
    expect(recortado.resumen).not.toBeNull();
    expect(recortado.seo).toBeNull();
    expect(recortado.trafico).not.toBeNull();
    expect(recortado.tendencias).toBeNull();
    expect(recortado.geo).toBeNull();
    expect(recortado.anuncios).toBeNull();
    // Conserva las fechas de las fuentes del Resumen, no las demás.
    expect(recortado.actualizacion.ga4).not.toBeNull();
    expect(recortado.actualizacion.gsc).not.toBeNull();
    expect(recortado.actualizacion.trends).toBeNull();
    expect(recortado.actualizacion.geo).toBeNull();
    expect(TableroCliente.safeParse(recortado).success).toBe(true);
  }, 20_000);

  describe("Tráfico web del cliente: sin métricas internas", () => {
    const kpiDe = (valor: number, extra: Partial<Kpi> = {}): Kpi => ({
      etiqueta: "k",
      valor,
      anterior: null,
      variacion: null,
      formato: "entero",
      mejorSiBaja: false,
      ...extra,
    });

    it("quita tiempo de interacción, ingresos, favoritos, tasa de conversión, vistas de producto y tiempo medio por página", async () => {
      const t = await demo();
      const recortado = recortarTablero(t, cliente(["resumen"])).trafico!;
      const claves = Object.keys(recortado.kpis);
      for (const interna of [
        "tiempoInteraccionMedio",
        "ingresos",
        "agregadosFavoritos",
        "tasaConversion",
        "vistasProducto",
      ]) {
        expect(claves).not.toContain(interna);
      }
      expect(claves).toEqual(
        expect.arrayContaining([
          "usuarios",
          "sesiones",
          "usuariosNuevos",
          "sesionesOrganicas",
          "conversiones",
        ]),
      );
      expect(recortado.evolucion.map((s) => s.clave)).not.toContain("ingresos");
      expect(recortado.evolucion.length).toBeGreaterThan(0);
      for (const pagina of recortado.paginas) expect(pagina).not.toHaveProperty("tiempoMedioSeg");
      expect(recortado.paginas.length).toBe(t.trafico!.paginas.length);
      // Ni rastro de los valores quitados en lo que llega al navegador.
      expect(JSON.stringify(recortado)).not.toContain("Tiempo de interacción");
      expect(JSON.stringify(recortado)).not.toContain("Tasa de conversión");
      expect(TableroCliente.safeParse(recortarTablero(t, cliente(["resumen"]))).success).toBe(true);
    }, 20_000);

    it("conserva los pasos del embudo con dato y quita los que valen 0 o no tienen dato", async () => {
      const t = await demo();
      const conCeros: TableroCliente = {
        ...t,
        trafico: {
          ...t.trafico!,
          kpis: {
            ...t.trafico!.kpis,
            agregadosCarrito: kpiDe(40),
            iniciosCheckout: kpiDe(0),
            compras: kpiDe(0, { sinDato: true }),
          },
        },
      };
      const kpis = recortarTablero(conCeros, cliente(["resumen"])).trafico!.kpis;
      expect(kpis.agregadosCarrito?.valor).toBe(40);
      expect(kpis).not.toHaveProperty("iniciosCheckout");
      expect(kpis).not.toHaveProperty("compras");
    }, 20_000);

    it("la agencia conserva todo el Tráfico web", async () => {
      const t = await demo();
      const admin: Usuario = {
        id: "u1",
        email: "ana@agencia.com",
        rol: "admin",
        clienteId: null,
        secciones: [...SECCIONES_TABLERO],
      };
      const trafico = recortarTablero(t, admin).trafico!;
      expect(trafico.kpis.ingresos).toBeDefined();
      expect(trafico.kpis.tiempoInteraccionMedio).toBeDefined();
      expect(trafico.paginas.every((p) => p.tiempoMedioSeg !== undefined)).toBe(true);
    }, 20_000);
  });

  it("un cliente solo recibe alcance, impresiones y clics en enlaces de Anuncios", () => {
    const recortado = recortarTablero(tableroConAnuncios, cliente(["resumen"]));
    const anuncios = recortado.anuncios!;
    expect(Object.keys(anuncios.kpis).sort()).toEqual(["alcance", "clicsEnlace", "impresiones"]);
    expect(anuncios.kpis.alcance).toEqual(anunciosEjemplo.kpis.alcance);
    expect(anuncios.evolucion).toBeUndefined();
    expect(anuncios.campanas).toBeUndefined();
    expect(anuncios.totalesCampanas).toBeUndefined();
    // Ni campañas, ni presupuestos, ni gasto en lo que llega al navegador.
    const json = JSON.stringify(recortado.anuncios);
    expect(json).not.toContain(String(anunciosEjemplo.campanas[0]!.campanaId));
    expect(json).not.toContain(anunciosEjemplo.kpis.gasto.etiqueta);
    expect(json).not.toContain(anunciosEjemplo.kpis.roas.etiqueta);
    expect(TableroCliente.safeParse(recortado).success).toBe(true);
  });

  it("tabla de anuncios del cliente: solo activos, sin inversión ni estado, ordenada por impresiones", () => {
    const recortado = recortarTablero(tableroConAnuncios, cliente(["resumen"])).anuncios!;
    const filas = recortado.tablaAnuncios;
    expect(recortado.tablaAnunciosDisponible).toBe(true);
    const esperado = anunciosEjemplo.tablaAnuncios
      .filter((f) => f.estado === "activa" && f.impresiones > 0)
      .sort((x, y) => y.impresiones - x.impresiones)
      .map((f) => f.anuncioId);
    expect(esperado.length).toBeGreaterThan(0);
    expect(esperado.length).toBeLessThan(anunciosEjemplo.tablaAnuncios.length);
    expect(filas.map((f) => f.anuncioId)).toEqual(esperado);
    const permitidas = new Set([
      "anuncioId",
      "anuncio",
      "conjunto",
      "campana",
      "miniatura",
      "miniaturaGrande",
      "enlaces",
      "resultado",
      "resultados",
      "impresiones",
      "alcance",
      "clicsEnlace",
      "ctr",
      "compras",
      "variacion",
    ]);
    for (const f of filas) for (const k of Object.keys(f)) expect(permitidas.has(k)).toBe(true);
    const json = JSON.stringify(filas);
    for (const interno of [
      "gasto",
      "roas",
      "costePorResultado",
      "valorCompras",
      "estado",
      "campanaId",
    ]) {
      expect(json).not.toContain(`"${interno}"`);
    }
  });

  it("variación del anuncio para el cliente: lista blanca sin inversión y sin el resultado oculto", () => {
    const variacion = {
      resultados: 0.5,
      costePorResultado: -0.2,
      gasto: 0.3,
      impresiones: 0.1,
      clicsEnlace: 0.2,
      ctr: 0.05,
      compras: 1,
      valorCompras: 0.4,
      roas: 0.1,
    };
    const activas = anunciosEjemplo.tablaAnuncios.filter(
      (f) => f.estado === "activa" && f.impresiones > 0,
    );
    const id = activas[0]?.anuncioId;
    expect(id).toBeDefined();
    const recortarCon = (resultadoOculto: boolean) => {
      const tablero = {
        ...tableroConAnuncios,
        anuncios: {
          ...anunciosEjemplo,
          coberturaAnunciosDiario: { desde: "2026-08-01", hasta: "2026-11-25" },
          tablaAnuncios: anunciosEjemplo.tablaAnuncios.map((f) => ({
            ...f,
            variacion,
            ...(resultadoOculto && f.anuncioId === id
              ? { resultado: { tipo: "actions:omni_landing_page_view", etiqueta: "Visitas" } }
              : {}),
          })),
        },
      } as typeof tableroConAnuncios;
      return recortarTablero(tablero, cliente(["resumen"])).anuncios!;
    };

    const recortado = recortarCon(false);
    expect(recortado.coberturaAnunciosDiario).toEqual({ desde: "2026-08-01", hasta: "2026-11-25" });
    expect(recortado.tablaAnuncios.find((f) => f.anuncioId === id)!.variacion).toEqual({
      resultados: 0.5,
      impresiones: 0.1,
      clicsEnlace: 0.2,
      ctr: 0.05,
      compras: 1,
    });
    const json = JSON.stringify(recortado);
    for (const interno of ["gasto", "roas", "costePorResultado", "valorCompras"]) {
      expect(json).not.toContain(`"${interno}"`);
    }
    expect(TableroCliente.shape.anuncios.safeParse(recortado).success).toBe(true);

    const conOculto = recortarCon(true);
    expect(conOculto.tablaAnuncios.find((f) => f.anuncioId === id)!.variacion).toMatchObject({
      resultados: null,
    });
  });

  it("tabla de anuncios del cliente: oculta los resultados de mensajes y de visitas a la página", () => {
    const base = anunciosEjemplo.tablaAnuncios[0]!;
    const fila = (anuncioId: string, tipo: string) => ({
      ...base,
      anuncioId,
      estado: "activa" as const,
      impresiones: 100,
      resultado: { tipo, etiqueta: "x", etiquetaCoste: "y" },
      resultados: 7,
    });
    const tablero = {
      ...tableroConAnuncios,
      anuncios: {
        ...anunciosEjemplo,
        tablaAnuncios: [
          fila("1", "actions:onsite_conversion.messaging_conversation_started_7d"),
          fila("2", "actions:omni_landing_page_view"),
          fila("3", "actions:link_click"),
        ],
      },
    };
    const filas = recortarTablero(tablero, cliente(["resumen"])).anuncios!.tablaAnuncios;
    const porId = new Map(filas.map((f) => [f.anuncioId, f]));
    expect(porId.get("1")!.resultado).toBeNull();
    expect(porId.get("1")).not.toHaveProperty("resultados");
    expect(porId.get("2")!.resultado).toBeNull();
    expect(porId.get("2")).not.toHaveProperty("resultados");
    expect(porId.get("3")!.resultado?.tipo).toBe("actions:link_click");
    expect(porId.get("3")!.resultados).toBe(7);
  });

  it("la agencia conserva Anuncios completo", () => {
    const admin: Usuario = {
      id: "u1",
      email: "ana@agencia.com",
      rol: "admin",
      clienteId: null,
      secciones: [...SECCIONES_TABLERO],
    };
    expect(recortarTablero(tableroConAnuncios, admin).anuncios).toBe(tableroConAnuncios.anuncios);
  });

  describe("Resumen del cliente: sin ceros, sin datos vacíos y sin evolución", () => {
    const kpi = (clave: string, valor: number, extra: Partial<KpiResumen> = {}): KpiResumen => ({
      clave,
      etiqueta: clave,
      valor,
      anterior: null,
      variacion: null,
      formato: "entero",
      mejorSiBaja: false,
      ...extra,
    });
    const grupo = (g: Partial<GrupoResumen> & Pick<GrupoResumen, "clave">): GrupoResumen => ({
      titulo: g.clave,
      moneda: null,
      conectado: true,
      kpis: [],
      ...g,
    });
    const base = async (grupos: GrupoResumen[]): Promise<TableroCliente> => {
      const t = await demo();
      return { ...t, resumen: { grupos, evolucion: t.resumen!.evolucion } };
    };

    it("kpiVisibleParaCliente: fuera valor 0 y sinDato", () => {
      expect(kpiVisibleParaCliente(kpi("a", 5))).toBe(true);
      expect(kpiVisibleParaCliente(kpi("a", 0))).toBe(false);
      expect(kpiVisibleParaCliente(kpi("a", 0, { sinDato: true }))).toBe(false);
      expect(kpiVisibleParaCliente(kpi("a", 3, { sinDato: true }))).toBe(false);
      // Una variación negativa con valor > 0 se sigue mostrando.
      expect(kpiVisibleParaCliente(kpi("a", 1, { anterior: 10, variacion: -0.9 }))).toBe(true);
    });

    it("quita KPIs en 0, grupos vacíos o sin conectar y la evolución", async () => {
      const t = await base([
        grupo({ clave: "anuncios", conectado: false, kpis: [kpi("gasto", 0)] }),
        grupo({ clave: "trafico", kpis: [kpi("usuarios", 120), kpi("conversiones", 0)] }),
        grupo({ clave: "seo", kpis: [kpi("clicsOrganicos", 0), kpi("ctr", 0, { sinDato: true })] }),
      ]);
      const recortado = recortarTablero(t, cliente(["resumen"]));
      expect(recortado.resumen!.evolucion).toEqual([]);
      expect(recortado.resumen!.grupos.map((g) => g.clave)).toEqual(["trafico"]);
      expect(recortado.resumen!.grupos[0]!.kpis.map((k) => k.clave)).toEqual(["usuarios"]);
      expect(TableroCliente.safeParse(recortado).success).toBe(true);
    }, 20_000);

    it("la agencia ve todos los grupos y KPIs, también los ceros", async () => {
      const t = await base([
        grupo({ clave: "anuncios", conectado: false, kpis: [kpi("gasto", 0)] }),
        grupo({ clave: "seo", kpis: [kpi("clicsOrganicos", 0)] }),
      ]);
      const admin: Usuario = {
        id: "u1",
        email: "ana@agencia.com",
        rol: "admin",
        clienteId: null,
        secciones: [...SECCIONES_TABLERO],
      };
      expect(recortarTablero(t, admin)).toBe(t);
    }, 20_000);
  });
});
