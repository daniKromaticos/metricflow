// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let ruta = "/clientes/beco";
const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => ruta,
  useRouter: () => ({ push }),
}));

const marcarTourVisto = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/lib/tour/acciones", () => ({ marcarTourVisto }));

// driver.js falso: guarda la config y simula drive/destroy.
const instancias = vi.hoisted(
  () => [] as { config: import("driver.js").Config; activo: boolean }[],
);
vi.mock("driver.js", () => ({
  driver: (config: import("driver.js").Config) => {
    const inst = { config, activo: false };
    instancias.push(inst);
    return {
      drive: () => {
        inst.activo = true;
      },
      isActive: () => inst.activo,
      destroy: () => {
        inst.activo = false;
        (config.onDestroyed as (() => void) | undefined)?.();
      },
    };
  },
}));
vi.mock("driver.js/dist/driver.css", () => ({}));

import { pasosPresentes, pasosTour, resumenCargado } from "./pasos-tour";
import { TourBienvenida } from "./tour-bienvenida";

function montarResumen(extra = "") {
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div id="contenido">
       <p data-tour="comparacion">Periodo</p>
       <section data-tour="grupo-trafico"></section>
       <section data-tour="grupo-seo"></section>
       ${extra}
     </div>`,
  );
}

const cerrar = () => (instancias[0]!.config.onDestroyed as () => void)();
const esperar = (ms = 400) => act(() => new Promise((r) => setTimeout(r, ms)));

describe("pasosPresentes", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("descarta los pasos cuyo elemento no existe y conserva el de bienvenida", () => {
    montarResumen();
    const pasos = pasosPresentes(pasosTour("Beco"));
    const textos = pasos.map((p) => p.popover?.description);
    expect(textos[0]).toBe(
      "¡Bienvenido a tu panel, Beco! En un minuto te enseñamos a leer tus resultados.",
    );
    expect(textos).toContain(
      "Cada cifra se compara con el periodo anterior de la misma duración, para que veas si vas mejor o peor.",
    );
    expect(textos.some((t) => t?.startsWith("Anuncios en Meta"))).toBe(false);
    expect(textos.some((t) => t?.startsWith("Estas pestañas"))).toBe(false);
    expect(textos.some((t) => t?.includes("aprox."))).toBe(false);
    expect(pasos).toHaveLength(4);
  });

  it("incluye las pestañas y la marca aprox. cuando existen", () => {
    montarResumen('<nav data-tour="pestanas"></nav><abbr data-tour="aprox"></abbr>');
    const textos = pasosPresentes(pasosTour("Beco")).map((p) => p.popover?.description);
    expect(textos.some((t) => t?.startsWith("Estas pestañas"))).toBe(true);
    expect(textos.some((t) => t?.startsWith('"aprox."'))).toBe(true);
  });

  it("resumenCargado detecta un grupo o el estado vacío", () => {
    expect(resumenCargado()).toBe(false);
    document.body.innerHTML = '<div data-tour="resumen-vacio"></div>';
    expect(resumenCargado()).toBe(true);
  });
});

describe("TourBienvenida", () => {
  beforeEach(() => {
    ruta = "/clientes/beco";
    push.mockClear();
    marcarTourVisto.mockClear();
    instancias.length = 0;
    sessionStorage.clear();
    montarResumen();
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  const pintar = (props: Partial<React.ComponentProps<typeof TourBienvenida>> = {}) =>
    render(<TourBienvenida slug="beco" nombreCliente="Beco" pendiente={false} marcar {...props} />);

  it("arranca solo si está pendiente, una vez, con textos en español", async () => {
    pintar({ pendiente: true });
    await esperar();
    expect(instancias).toHaveLength(1);
    const c = instancias[0]!.config;
    expect(c.nextBtnText).toBe("Siguiente");
    expect(c.prevBtnText).toBe("Anterior");
    expect(c.doneBtnText).toBe("Terminar");
    expect(c.progressText).toBe("{{current}} de {{total}}");
    await esperar();
    expect(instancias).toHaveLength(1);
  });

  it("no arranca solo si no está pendiente", async () => {
    pintar({ pendiente: false });
    await esperar();
    expect(instancias).toHaveLength(0);
  });

  it("no arranca solo fuera del Resumen", async () => {
    ruta = "/clientes/beco/trafico";
    pintar({ pendiente: true });
    await esperar();
    expect(instancias).toHaveLength(0);
  });

  it("al cerrar llama a marcarTourVisto una sola vez", async () => {
    pintar({ pendiente: true });
    await esperar();
    act(() => {
      cerrar();
      cerrar();
    });
    expect(marcarTourVisto).toHaveBeenCalledTimes(1);
  });

  it("si el usuario no es cliente, cerrar no marca nada", async () => {
    pintar({ pendiente: false, marcar: false });
    fireEvent.click(screen.getByRole("button", { name: "Ver recorrido" }));
    await esperar();
    expect(instancias).toHaveLength(1);
    act(() => cerrar());
    expect(marcarTourVisto).not.toHaveBeenCalled();
  });

  it("Ver recorrido en el Resumen lo abre", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ver recorrido" }));
    await esperar(50);
    expect(instancias).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("Ver recorrido desde otra sección navega al Resumen conservando el periodo", () => {
    ruta = "/clientes/beco/trafico";
    window.history.pushState({}, "", "/clientes/beco/trafico?periodo=90d");
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ver recorrido" }));
    expect(push).toHaveBeenCalledWith("/clientes/beco?periodo=90d");
    window.history.pushState({}, "", "/");
  });

  it("dos clics rápidos y el temporizador no crean dos tours", async () => {
    pintar({ pendiente: true });
    const boton = screen.getByRole("button", { name: "Ver recorrido" });
    fireEvent.click(boton);
    fireEvent.click(boton);
    await esperar();
    expect(instancias).toHaveLength(1);
  });

  it("si sale del Resumen mientras carga el chunk, no lanza un tour parcial", async () => {
    const { rerender } = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Ver recorrido" }));
    ruta = "/clientes/beco/seo";
    rerender(<TourBienvenida slug="beco" nombreCliente="Beco" pendiente={false} marcar />);
    await esperar(50);
    expect(instancias).toHaveLength(0);
  });

  it("si marcarTourVisto falla, se reintenta en el siguiente cierre", async () => {
    marcarTourVisto.mockRejectedValueOnce(new Error("red"));
    pintar({ pendiente: true });
    await esperar();
    act(() => cerrar());
    await esperar(20);
    expect(marcarTourVisto).toHaveBeenCalledTimes(1);
    act(() => cerrar());
    expect(marcarTourVisto).toHaveBeenCalledTimes(2);
  });

  it("tras marcarlo, un remontaje con pendiente=true en la misma sesión no lo relanza", async () => {
    const primera = pintar({ pendiente: true });
    await esperar();
    act(() => cerrar());
    primera.unmount();
    instancias.length = 0;
    pintar({ pendiente: true });
    await esperar();
    expect(instancias).toHaveLength(0);
  });

  it("navegar a mitad del tour lo cierra y lo marca", async () => {
    const { rerender } = pintar({ pendiente: true });
    await esperar();
    expect(instancias[0]!.activo).toBe(true);
    ruta = "/clientes/beco/seo";
    rerender(<TourBienvenida slug="beco" nombreCliente="Beco" pendiente marcar />);
    expect(instancias[0]!.activo).toBe(false);
    expect(marcarTourVisto).toHaveBeenCalledTimes(1);
  });
});
