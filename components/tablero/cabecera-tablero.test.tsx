import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { tableroEjemplo } from "./__fixtures__/tablero-ejemplo";
import { CabeceraTablero } from "./cabecera-tablero";

vi.mock("next/navigation", () => ({ usePathname: () => "/clientes/beco" }));

describe("CabeceraTablero", () => {
  it("la agencia ve el enlace de vuelta a la cartera de clientes", () => {
    const salida = renderToStaticMarkup(
      <CabeceraTablero tablero={tableroEjemplo} secciones={["resumen"]} esAgencia />,
    );
    expect(salida).toContain('href="/"');
    expect(salida).toContain("Clientes");
  });

  it("un cliente no ve el enlace a la cartera (solo tiene su workspace)", () => {
    const salida = renderToStaticMarkup(
      <CabeceraTablero tablero={tableroEjemplo} secciones={["resumen"]} esAgencia={false} />,
    );
    expect(salida).not.toContain('href="/"');
    expect(salida).not.toContain(">Clientes<");
  });
});

describe("CabeceraTablero: logo", () => {
  const conLogo = (logoVersion: string | null) => ({
    ...tableroEjemplo,
    cliente: { ...tableroEjemplo.cliente, logoVersion },
  });

  it("con logo muestra la imagen con su alt", () => {
    const salida = renderToStaticMarkup(
      <CabeceraTablero tablero={conLogo("v1")} secciones={["resumen"]} esAgencia />,
    );
    expect(salida).toContain(`alt="Logo de ${tableroEjemplo.cliente.nombre}"`);
    expect(salida).toContain(`/clientes/${tableroEjemplo.cliente.slug}/logo?v=v1`);
  });

  it("sin logo muestra el monograma, no una imagen", () => {
    const salida = renderToStaticMarkup(
      <CabeceraTablero tablero={conLogo(null)} secciones={["resumen"]} esAgencia />,
    );
    expect(salida).not.toContain("<img");
  });
});
