import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LogoCliente } from "./logo-cliente";

describe("LogoCliente", () => {
  it("con logo: img a la ruta autenticada con la versión y alt en español", () => {
    const salida = renderToStaticMarkup(
      <LogoCliente nombre="Beco" slug="beco" logoVersion="2026-11-27T10:00:00.000Z" />,
    );
    expect(salida).toContain('alt="Logo de Beco"');
    expect(salida).toContain('src="/clientes/beco/logo?v=2026-11-27T10%3A00%3A00.000Z"');
    expect(salida).toContain('height="40"');
  });

  it("sin logo: monograma con la inicial, decorativo", () => {
    const salida = renderToStaticMarkup(
      <LogoCliente nombre="ébano" slug="ebano" logoVersion={null} />,
    );
    expect(salida).not.toContain("<img");
    expect(salida).toContain(">É<");
    expect(salida).toContain('aria-hidden="true"');
  });

  it("tamaño pequeño usa 28 px", () => {
    const salida = renderToStaticMarkup(
      <LogoCliente nombre="Beco" slug="beco" logoVersion="v" tamano="sm" />,
    );
    expect(salida).toContain('height="28"');
  });
});
