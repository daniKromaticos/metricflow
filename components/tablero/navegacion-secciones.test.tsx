import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NavegacionSecciones } from "./navegacion-secciones";
import { primeraRutaPermitida } from "./secciones-ruta";

vi.mock("next/navigation", () => ({ usePathname: () => "/clientes/beco" }));

const html = (props: Parameters<typeof NavegacionSecciones>[0]) =>
  renderToStaticMarkup(<NavegacionSecciones {...props} />);

describe("NavegacionSecciones", () => {
  it("la agencia ve todas las pestañas y Conexiones", () => {
    const salida = html({
      slug: "beco",
      secciones: ["resumen", "seo", "trafico", "anuncios", "tendencias", "geo", "reportes"],
      mostrarConexiones: true,
    });
    for (const nombre of ["Resumen", "Google", "Tráfico web", "Tendencias", "GEO", "Anuncios"]) {
      expect(salida).toContain(`>${nombre}<`);
    }
    expect(salida).toContain(">Conexiones<");
  });

  it("un cliente solo ve sus secciones y nunca Conexiones", () => {
    const salida = html({ slug: "beco", secciones: ["seo", "anuncios"], mostrarConexiones: false });
    expect(salida).toContain(">Google<");
    expect(salida).toContain(">Anuncios<");
    expect(salida).not.toContain(">Resumen<");
    expect(salida).not.toContain(">Tráfico web<");
    expect(salida).not.toContain("Conexiones");
  });

  it("marca la pestaña activa", () => {
    const salida = html({ slug: "beco", secciones: ["resumen", "seo"], mostrarConexiones: false });
    expect(salida).toMatch(/aria-current="page"[^>]*>Resumen</);
  });
});

describe("primeraRutaPermitida", () => {
  it("devuelve la primera sección con pantalla, en orden de navegación", () => {
    expect(primeraRutaPermitida(["anuncios", "seo"])).toBe("/seo");
    expect(primeraRutaPermitida(["resumen"])).toBe("");
  });

  it("ignora secciones sin pantalla", () => {
    expect(primeraRutaPermitida(["reportes"])).toBeNull();
  });
});
