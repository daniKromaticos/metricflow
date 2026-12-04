import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TableroCliente } from "@/lib/contracts";
import { tableroEjemplo } from "@/components/tablero/__fixtures__/tablero-ejemplo";
import { TarjetaCliente } from "./tarjeta-cliente";

const html = (t: TableroCliente) =>
  renderToStaticMarkup(<TarjetaCliente tablero={t} />).replace(/&nbsp;| /g, " ");

describe("TarjetaCliente (cartera del inicio)", () => {
  it("enlaza al tablero y muestra KPIs con variación", () => {
    const salida = html(tableroEjemplo);
    expect(salida).toContain(`href="/clientes/${tableroEjemplo.cliente.slug}"`);
    expect(salida).toContain(tableroEjemplo.cliente.nombre);
    expect(salida).toContain("Clics orgánicos");
    expect(salida).toContain("8.420");
    expect(salida).toContain("Sesiones orgánicas");
    expect(salida).toContain("Alcance");
    expect(salida).toContain("482.000"); // Alcance del grupo de anuncios
    expect(salida).toContain("(conectada)");
  });

  it("sin fuentes conectadas no pinta ceros: muestra el estado vacío", () => {
    const sinFuentes: TableroCliente = {
      ...tableroEjemplo,
      actualizacion: { gsc: null, ga4: null, trends: null, geo: null },
      esDemo: false,
    };
    const salida = html(sinFuentes);
    expect(salida).toContain("Ninguna fuente conectada");
    expect(salida).not.toContain("Clics orgánicos");
    expect(salida).toContain("Sin datos todavía");
  });
});

describe("TarjetaCliente sin resumen o con grupos sin conectar", () => {
  it("sin resumen no pinta KPIs ni falla", () => {
    const salida = html({ ...tableroEjemplo, resumen: null });
    expect(salida).toContain(tableroEjemplo.cliente.nombre);
    expect(salida).not.toContain("Clics orgánicos");
    expect(salida).toContain("Aún no hay indicadores para este cliente");
  });

  it("solo pinta los KPI de grupos conectados", () => {
    const grupos = tableroEjemplo.resumen!.grupos.map((g) =>
      g.clave === "seo" ? { ...g, conectado: false } : g,
    );
    const salida = html({ ...tableroEjemplo, resumen: { grupos, evolucion: [] } });
    expect(salida).not.toContain("Clics orgánicos");
    expect(salida).toContain("Sesiones orgánicas");
  });
});

describe("TarjetaCliente: logo", () => {
  it("con logo lo muestra en pequeño y sin logo usa el monograma", () => {
    const con = html({
      ...tableroEjemplo,
      cliente: { ...tableroEjemplo.cliente, logoVersion: "v1" },
    });
    expect(con).toContain(`alt="Logo de ${tableroEjemplo.cliente.nombre}"`);
    expect(con).toContain('height="28"');
    const sin = html({
      ...tableroEjemplo,
      cliente: { ...tableroEjemplo.cliente, logoVersion: null },
    });
    expect(sin).not.toContain("<img");
  });
});

describe("TarjetaCliente para el rol cliente (soloConectadas)", () => {
  const htmlCliente = (t: TableroCliente) =>
    renderToStaticMarkup(<TarjetaCliente tablero={t} soloConectadas />).replace(/&nbsp;| /g, " ");

  it("lista solo las fuentes conectadas, sin las grises de «sin conectar»", () => {
    const soloMeta: TableroCliente = {
      ...tableroEjemplo,
      actualizacion: {
        gsc: null,
        ga4: null,
        trends: null,
        geo: null,
        metaAds: "2026-12-04T12:00:00.000Z",
      },
      esDemo: false,
    };
    const salida = htmlCliente(soloMeta);
    expect(salida).toContain("Meta Ads");
    expect(salida).toContain("(conectada)");
    expect(salida).not.toContain("(sin conectar)");
    for (const fuente of ["Search Console", "Analytics", "Trends", "GEO"]) {
      expect(salida).not.toContain(fuente);
    }
  });

  it("sin fuentes no le pide conectar nada", () => {
    const salida = htmlCliente({
      ...tableroEjemplo,
      actualizacion: { gsc: null, ga4: null, trends: null, geo: null },
      esDemo: false,
    });
    expect(salida).toContain("Aún no hay datos para este cliente.");
    expect(salida).not.toContain("conectar");
  });

  it("la agencia sigue viendo todas las fuentes, también las no conectadas", () => {
    const salida = html({
      ...tableroEjemplo,
      actualizacion: { ...tableroEjemplo.actualizacion, geo: null },
    });
    expect(salida).toContain("(sin conectar)");
  });
});
