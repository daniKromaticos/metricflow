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

describe("TarjetaCliente sin resumen (recortado por permisos)", () => {
  it("no pinta KPIs ni falla", () => {
    const salida = html({ ...tableroEjemplo, resumen: null });
    expect(salida).toContain(tableroEjemplo.cliente.nombre);
    expect(salida).not.toContain("Clics orgánicos");
    expect(salida).toContain("Entra para ver las secciones disponibles");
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
