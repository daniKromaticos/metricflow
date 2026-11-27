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
