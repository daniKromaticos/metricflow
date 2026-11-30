import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NavegacionSecciones } from "./navegacion-secciones";

vi.mock("next/navigation", () => ({ usePathname: () => "/clientes/beco" }));

const html = (props: Parameters<typeof NavegacionSecciones>[0]) =>
  renderToStaticMarkup(<NavegacionSecciones {...props} />);

const TODAS = ["resumen", "seo", "trafico", "anuncios", "tendencias", "geo", "reportes"] as const;

describe("NavegacionSecciones", () => {
  it("la agencia ve todas las pestañas y Conexiones", () => {
    const salida = html({ slug: "beco", secciones: TODAS, mostrarConexiones: true });
    for (const nombre of ["Resumen", "Google", "Tráfico web", "Tendencias", "GEO", "Anuncios"]) {
      expect(salida).toContain(`>${nombre}<`);
    }
    expect(salida).toContain(">Conexiones<");
  });

  it("un cliente con una sola sección no ve la barra de pestañas", () => {
    expect(html({ slug: "beco", secciones: ["resumen"], mostrarConexiones: false })).toBe("");
  });

  it("marca la pestaña activa", () => {
    const salida = html({ slug: "beco", secciones: TODAS, mostrarConexiones: false });
    expect(salida).toMatch(/aria-current="page"[^>]*>Resumen</);
  });

  it("conserva el periodo en los enlaces, salvo Conexiones; el por defecto se omite", () => {
    const con = html({
      slug: "beco",
      secciones: TODAS,
      mostrarConexiones: true,
      seleccion: { tipo: "preset", preset: "90d" },
    });
    expect(con).toContain('href="/clientes/beco?periodo=90d"');
    expect(con).toContain('href="/clientes/beco/trafico?periodo=90d"');
    expect(con).toContain('href="/clientes/beco/conexiones"');
    const sin = html({
      slug: "beco",
      secciones: TODAS,
      mostrarConexiones: true,
      seleccion: { tipo: "preset", preset: "28d" },
    });
    expect(sin).not.toContain("periodo=");
  });
});
