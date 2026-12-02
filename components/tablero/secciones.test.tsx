import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TableroCliente } from "@/lib/contracts";
import { tableroEjemplo } from "./__fixtures__/tablero-ejemplo";
import { SeccionAnuncios } from "./seccion-anuncios";
import { SeccionGeo } from "./seccion-geo";
import { SeccionResumen } from "./seccion-resumen";
import { SeccionSeo } from "./seccion-seo";
import { SeccionTendencias } from "./seccion-tendencias";
import { SeccionTrafico } from "./seccion-trafico";

const html = (nodo: React.ReactElement) => renderToStaticMarkup(nodo).replace(/&nbsp;| /g, " ");

describe("secciones del tablero (render en servidor con la fixture)", () => {
  it("Resumen muestra los grupos con sus KPIs, variación y comparación con el periodo anterior", () => {
    const salida = html(<SeccionResumen tablero={tableroEjemplo} />);
    for (const titulo of [
      "Anuncios (Meta Ads)",
      "Tráfico web (GA4)",
      "Posicionamiento en Google",
    ]) {
      expect(salida).toContain(titulo);
    }
    expect(salida).toContain("Clics orgánicos");
    expect(salida).toContain("8.420");
    expect(salida).toContain("vs 1 oct – 28 oct 2026");
    expect(salida).toContain("(mejora)"); // la posición media bajó: mejora
    expect(salida).toContain("actualizado");
  });

  it("Resumen usa la moneda del grupo y pinta los KPIs de anuncios", () => {
    const salida = html(<SeccionResumen tablero={tableroEjemplo} />);
    expect(salida).toContain("Alcance");
    expect(salida).toContain("482.000"); // Alcance en el grupo de anuncios
    expect(salida).toContain("Impresiones");
    expect(salida).toContain("Clics en el enlace");
  });

  it("Resumen sin evolución (vista del cliente) no pinta gráficos; con evolución sí", () => {
    const conEvolucion = html(<SeccionResumen tablero={tableroEjemplo} />);
    expect(conEvolucion).toContain("Últimos 12 meses");
    const sinEvolucion = html(
      <SeccionResumen
        tablero={{ ...tableroEjemplo, resumen: { ...tableroEjemplo.resumen!, evolucion: [] } }}
        puedeConectar={false}
      />,
    );
    expect(sinEvolucion).not.toContain("Últimos 12 meses");
    expect(sinEvolucion).toContain("Clics orgánicos");
  });

  it("Resumen: un grupo sin conectar se muestra como «Sin conectar»", () => {
    const [anuncios, ...resto] = tableroEjemplo.resumen!.grupos;
    const salida = html(
      <SeccionResumen
        tablero={{
          ...tableroEjemplo,
          resumen: {
            ...tableroEjemplo.resumen!,
            grupos: [{ ...anuncios!, conectado: false, moneda: null, kpis: [] }, ...resto],
          },
        }}
      />,
    );
    expect(salida).toContain("Sin conectar");
    expect(salida).toContain("Ir a Conexiones");
    expect(salida).toContain("Clics orgánicos"); // los demás grupos siguen
  });

  it("Resumen sin ningún grupo muestra el estado vacío", () => {
    const salida = html(
      <SeccionResumen
        tablero={{ ...tableroEjemplo, resumen: { grupos: [], evolucion: [] } }}
        puedeConectar={false}
      />,
    );
    expect(salida).toContain("Todavía no hay datos para este periodo.");
    expect(salida).not.toContain("Sin conectar");
  });

  it("Tráfico explica por qué no hay páginas si el preset no es 28d", () => {
    const sinPaginas: TableroCliente = {
      ...tableroEjemplo,
      trafico: { ...tableroEjemplo.trafico!, paginas: [] },
    };
    const aviso = "Las páginas más visitadas solo están disponibles para los últimos 28 días.";
    const con = (periodo: Partial<TableroCliente["periodo"]>) =>
      html(
        <SeccionTrafico
          tablero={{ ...sinPaginas, periodo: { ...sinPaginas.periodo, ...periodo } }}
        />,
      );
    expect(con({ preset: "7d" })).toContain(aviso);
    expect(con({ preset: "28d" })).not.toContain(aviso);
    expect(con({ preset: undefined, personalizado: true })).toContain(
      "elige ese periodo para verlas.",
    );
  });

  it("Google, Tráfico, Tendencias y GEO renderizan con datos", () => {
    expect(html(<SeccionSeo tablero={tableroEjemplo} />)).toContain("Rendimiento de «beco café»");
    expect(html(<SeccionTrafico tablero={tableroEjemplo} />)).toContain("2 min 14 s");
    expect(html(<SeccionTendencias tablero={tableroEjemplo} />)).toContain("Interés por regiones");
    expect(html(<SeccionGeo tablero={tableroEjemplo} />)).toContain("ChatGPT");
  });

  it("una sección sin fuente conectada muestra el estado vacío", () => {
    const sinFuentes: TableroCliente = {
      ...tableroEjemplo,
      seo: null,
      trafico: null,
      tendencias: null,
      geo: null,
    };
    for (const salida of [
      html(<SeccionSeo tablero={sinFuentes} />),
      html(<SeccionTrafico tablero={sinFuentes} />),
      html(<SeccionTendencias tablero={sinFuentes} />),
      html(<SeccionGeo tablero={sinFuentes} />),
    ]) {
      expect(salida).toContain("Sin conectar");
    }
  });

  it("una fuente sin actualización se marca como sin conectar", () => {
    const salida = html(
      <SeccionResumen
        tablero={{
          ...tableroEjemplo,
          actualizacion: { ...tableroEjemplo.actualizacion, ga4: null },
        }}
      />,
    );
    expect(salida).toContain("Google Analytics: sin conectar");
  });
});

describe("permisos en las secciones", () => {
  const sinFuentes: TableroCliente = {
    ...tableroEjemplo,
    seo: null,
    trafico: null,
    tendencias: null,
    geo: null,
    anuncios: null,
  };

  it("a la agencia le enlaza a Conexiones", () => {
    const salida = html(<SeccionAnuncios tablero={sinFuentes} />);
    expect(salida).toContain("Ir a Conexiones");
  });

  it("a un cliente no le muestra Conexiones y le explica que la agencia le avisará", () => {
    for (const salida of [
      html(<SeccionAnuncios tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionSeo tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionTrafico tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionTendencias tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionGeo tablero={sinFuentes} puedeConectar={false} />),
    ]) {
      expect(salida).not.toContain("Conexiones");
      expect(salida).toContain(
        "Esta fuente aún no está conectada. Tu agencia te avisará cuando esté lista.",
      );
    }
  });

  it("Resumen con resumen null no revienta y no invita a conectar a un cliente", () => {
    const salida = html(
      <SeccionResumen tablero={{ ...tableroEjemplo, resumen: null }} puedeConectar={false} />,
    );
    expect(salida).toContain("Sin conectar");
    expect(salida).not.toContain("Conexiones");
  });
});

describe("indicadores de ecommerce", () => {
  it("Resumen pinta el grupo Ecommerce con sus KPIs", () => {
    const salida = html(<SeccionResumen tablero={tableroEjemplo} />);
    expect(salida).toContain("Ecommerce (GA4)");
    expect(salida).toContain("Vistas de producto");
    expect(salida).toContain("Agregados a favoritos");
    expect(salida).not.toContain("Tasa de conversión");
    // Tráfico y ecommerce comparten fuente: se muestra una sola vez.
    expect(salida.match(/Google Analytics: /g)?.length).toBe(1);
  });

  it("Tráfico pinta el embudo, con la nota en el paso con 0", () => {
    const salida = html(<SeccionTrafico tablero={tableroEjemplo} />);
    expect(salida).toContain("Embudo de ecommerce");
    for (const etiqueta of [
      "Vistas de producto",
      "Agregados al carrito",
      "Inicios de checkout",
      "Compras",
    ]) {
      expect(salida).toContain(etiqueta);
    }
    expect(salida).toMatch(/6,9\s?%\sdel paso anterior/); // 2140 / 31200
    // Favoritos está en 0: lleva la nota; el resto no.
    expect(salida.match(/GA4 no está recibiendo este evento/g)?.length).toBe(1);
  });

  it("Tráfico muestra la nota en un paso del embudo con 0 y omite los KPIs ausentes", () => {
    const base = tableroEjemplo.trafico!;
    const { vistasProducto: _v, agregadosFavoritos: _f, tasaConversion: _t, ...resto } = base.kpis;
    void _v;
    void _f;
    void _t;
    const sinVistas = html(
      <SeccionTrafico
        tablero={{
          ...tableroEjemplo,
          trafico: {
            ...base,
            // Simula un tablero de un productor previo, sin esos KPIs (la UI no debe romper).
            kpis: {
              ...resto,
              agregadosCarrito: { ...base.kpis.agregadosCarrito, valor: 0 },
            } as typeof base.kpis,
          },
        }}
      />,
    );
    expect(sinVistas).not.toContain("Vistas de producto");
    expect(sinVistas).not.toContain("Agregados a favoritos");
    expect(sinVistas).not.toContain("Tasa de conversión");
    expect(sinVistas).toContain("GA4 no está recibiendo este evento");
  });

  describe("Tráfico recortado para el cliente", () => {
    const base = tableroEjemplo.trafico!;
    const {
      tiempoInteraccionMedio: _a,
      ingresos: _b,
      agregadosFavoritos: _c,
      tasaConversion: _d,
      vistasProducto: _e,
      ...kpisCliente
    } = base.kpis;
    void [_a, _b, _c, _d, _e];
    const recortado = {
      ...tableroEjemplo,
      trafico: {
        ...base,
        kpis: kpisCliente,
        evolucion: base.evolucion.filter((s) => s.clave !== "ingresos"),
        paginas: base.paginas.map(({ tiempoMedioSeg: _t, ...p }) => {
          void _t;
          return p;
        }),
      },
    } as TableroCliente;

    it("no pinta las métricas internas ni la columna Tiempo medio", () => {
      const salida = html(<SeccionTrafico tablero={recortado} puedeConectar={false} />);
      for (const prohibido of [
        "Tiempo de interacción",
        "Ingresos",
        "Agregados a favoritos",
        "Tasa de conversión",
        "Vistas de producto",
        "Tiempo medio",
        "resultados",
      ]) {
        expect(salida).not.toContain(prohibido);
      }
      expect(salida).toContain("Sesiones");
      expect(salida).toContain("Páginas más visitadas");
    });

    it("con el tráfico completo de la agencia sí aparecen", () => {
      const salida = html(<SeccionTrafico tablero={tableroEjemplo} />);
      for (const etiqueta of [
        "Tiempo de interacción",
        "Ingresos",
        "Agregados a favoritos",
        "Tasa de conversión",
        "Vistas de producto",
        "Tiempo medio",
      ]) {
        expect(salida).toContain(etiqueta);
      }
    });
  });

  it("las gráficas de Tráfico reflejan la granularidad del periodo", () => {
    const base = tableroEjemplo.trafico!;
    const diaria = {
      ...tableroEjemplo,
      trafico: {
        ...base,
        evolucion: [
          {
            clave: "sesiones",
            etiqueta: "Sesiones",
            formato: "entero" as const,
            granularidad: "dia" as const,
            puntos: [
              { x: "2026-11-01", valor: 10 },
              { x: "2026-11-02", valor: 14 },
            ],
          },
        ],
      },
    };
    const salida = html(<SeccionTrafico tablero={diaria} />);
    expect(salida).not.toContain("Últimos 12 meses");
    expect(salida).toContain("Por día");
    expect(html(<SeccionTrafico tablero={tableroEjemplo} />)).toContain("Por mes");
  });
});
