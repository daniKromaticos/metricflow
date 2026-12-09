// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClaveGrupoResumen, TableroCliente } from "@/lib/contracts";
import { tableroConAnuncios } from "./__fixtures__/anuncios-ejemplo";
import { ayudaDe } from "./ayuda-kpis";
import { DesplazarAlAncla } from "./anclas";
import { SeccionAnuncios } from "./seccion-anuncios";
import { SeccionResumen } from "./seccion-resumen";
import { SeccionSeo } from "./seccion-seo";
import { SeccionTrafico } from "./seccion-trafico";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.location.hash = "";
});

const tablero: TableroCliente = tableroConAnuncios;
const enlace = (nombre: string) => screen.queryByRole("link", { name: nombre });

describe("Resumen: tarjetas que enlazan a su pestaña", () => {
  it("cada grupo lleva a su pestaña con el ancla del indicador", () => {
    render(<SeccionResumen tablero={tablero} />);
    const base = "/clientes/beco-demo";
    expect(enlace("Ver Alcance en Anuncios")?.getAttribute("href")).toBe(
      `${base}/anuncios#kpi-alcance`,
    );
    expect(enlace("Ver Usuarios en Tráfico web")?.getAttribute("href")).toBe(
      `${base}/trafico#kpi-usuarios`,
    );
    // Ecommerce vive en la pestaña de Tráfico web.
    expect(enlace("Ver Compras en Tráfico web")?.getAttribute("href")).toBe(
      `${base}/trafico#kpi-compras`,
    );
    expect(enlace("Ver Clics orgánicos en Google")?.getAttribute("href")).toBe(
      `${base}/seo#kpi-clicsOrganicos`,
    );
  });

  it("conserva el periodo elegido (preset y rango personalizado)", () => {
    const con7d = { ...tablero, periodo: { ...tablero.periodo, preset: "7d" as const } };
    const { unmount } = render(<SeccionResumen tablero={con7d} />);
    expect(enlace("Ver Alcance en Anuncios")?.getAttribute("href")).toBe(
      "/clientes/beco-demo/anuncios?periodo=7d#kpi-alcance",
    );
    unmount();
    const personalizado = { ...tablero, periodo: { ...tablero.periodo, personalizado: true } };
    render(<SeccionResumen tablero={personalizado} />);
    expect(enlace("Ver Alcance en Anuncios")?.getAttribute("href")).toBe(
      "/clientes/beco-demo/anuncios?desde=2026-10-29&hasta=2026-11-25#kpi-alcance",
    );
  });

  it("sin la sección (null) la tarjeta no enlaza", () => {
    render(<SeccionResumen tablero={{ ...tablero, anuncios: null, seo: null }} />);
    expect(enlace("Ver Alcance en Anuncios")).toBeNull();
    expect(enlace("Ver Clics orgánicos en Google")).toBeNull();
    // Las demás siguen enlazando.
    expect(enlace("Ver Usuarios en Tráfico web")).not.toBeNull();
    // La tarjeta sigue mostrando su valor.
    expect(screen.getByText("Alcance")).toBeTruthy();
  });

  it("el ⓘ es un botón fuera del enlace y sigue abriendo su ayuda", async () => {
    render(<SeccionResumen tablero={tablero} />);
    const boton = screen.getAllByRole("button", { name: "Qué mide: Alcance" })[0]!;
    expect(boton.closest("a")).toBeNull();
    fireEvent.click(boton);
    expect(await screen.findByText(ayudaDe("anuncios", "alcance")!)).toBeTruthy();
  });
});

describe("anclas en las pestañas destino", () => {
  const destino: Record<ClaveGrupoResumen, (t: TableroCliente) => React.ReactElement> = {
    anuncios: (t) => <SeccionAnuncios tablero={t} />,
    trafico: (t) => <SeccionTrafico tablero={t} />,
    ecommerce: (t) => <SeccionTrafico tablero={t} />,
    seo: (t) => <SeccionSeo tablero={t} />,
  };

  it("toda clave del Resumen tiene su id en la pestaña a la que enlaza", () => {
    for (const grupo of tablero.resumen!.grupos) {
      const { container, unmount } = render(destino[grupo.clave](tablero));
      for (const kpi of grupo.kpis) {
        expect(
          container.querySelector(`#kpi-${kpi.clave}`),
          `${grupo.clave}/${kpi.clave}`,
        ).not.toBeNull();
      }
      unmount();
    }
  });

  it("varias claves apuntan al mismo bloque (embudo y sesiones orgánicas)", () => {
    const { container } = render(<SeccionTrafico tablero={tablero} />);
    const embudo = container.querySelector("#kpi-vistasProducto")!.parentElement!;
    for (const clave of ["agregadosCarrito", "iniciosCheckout", "compras"]) {
      expect(container.querySelector(`#kpi-${clave}`)!.parentElement).toBe(embudo);
    }
    expect(container.querySelector("#kpi-usuariosOrganicos")!.parentElement).toBe(
      container.querySelector("#kpi-sesionesOrganicas")!.parentElement,
    );
  });

  it("la vista de cliente de Anuncios conserva los ids de lo que ve", () => {
    const k = tablero.anuncios!.kpis;
    const cliente = {
      ...tablero,
      anuncios: {
        moneda: "ARS",
        kpis: { alcance: k.alcance, impresiones: k.impresiones, clicsEnlace: k.clicsEnlace },
        tablaAnuncios: [],
        tablaAnunciosDisponible: true,
      },
    } as TableroCliente;
    const { container } = render(<SeccionAnuncios tablero={cliente} puedeConectar={false} />);
    for (const clave of ["alcance", "impresiones", "clicsEnlace"]) {
      expect(container.querySelector(`#kpi-${clave}`)).not.toBeNull();
    }
  });
});

describe("DesplazarAlAncla", () => {
  let scroll: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView;
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });

  it("no hace nada sin hash", () => {
    render(<DesplazarAlAncla />);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("desplaza y resalta si el elemento ya existe", () => {
    window.location.hash = "#kpi-usuarios";
    render(<div id="kpi-usuarios" />);
    render(<DesplazarAlAncla />);
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    expect(document.getElementById("kpi-usuarios")!.className).toContain("ring-2");
  });

  it("encuentra un elemento que aparece tarde (streaming)", async () => {
    vi.useFakeTimers();
    window.location.hash = "#kpi-ctr";
    render(<DesplazarAlAncla />);
    expect(scroll).not.toHaveBeenCalled();
    const el = document.createElement("div");
    el.id = "kpi-ctr";
    await act(async () => {
      document.body.appendChild(el);
      await Promise.resolve();
    });
    expect(scroll).toHaveBeenCalledTimes(1);
    // El resalte desaparece solo.
    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(el.className).not.toContain("ring-2");
    el.remove();
  });

  it("deja de esperar pasados ~3 s", async () => {
    vi.useFakeTimers();
    window.location.hash = "#kpi-nunca";
    render(<DesplazarAlAncla />);
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    const el = document.createElement("div");
    el.id = "kpi-nunca";
    await act(async () => {
      document.body.appendChild(el);
      await Promise.resolve();
    });
    expect(scroll).not.toHaveBeenCalled();
    el.remove();
  });

  it("con prefers-reduced-motion no usa smooth", () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    window.location.hash = "#kpi-sesiones";
    render(<div id="kpi-sesiones" />);
    render(<DesplazarAlAncla />);
    expect(scroll).toHaveBeenCalledWith({ behavior: "auto", block: "center" });
  });
});
