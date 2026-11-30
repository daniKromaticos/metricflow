// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Kpi, PeriodoComparado, SeleccionPeriodo } from "@/lib/contracts";
import { conSeleccion, leerSeleccion, OPCIONES_PERIODO } from "./periodo";
import { aDia, elegirDia, rangoAIso, rangoAplicable } from "./rango-calendario";
import { TarjetaKpi } from "./tarjeta-kpi";

const push = vi.fn();
let ruta = "/clientes/beco/trafico";
vi.mock("next/navigation", () => ({
  usePathname: () => ruta,
  useRouter: () => ({ push }),
}));

import { SelectorPeriodo } from "./selector-periodo";

const preset = (p: "7d" | "28d" | "90d" | "este_mes" | "mes_pasado"): SeleccionPeriodo => ({
  tipo: "preset",
  preset: p,
});
const LIMITES = { minimo: "2026-01-01", maximo: "2026-11-29" };

describe("leerSeleccion", () => {
  it("sin parámetros: el preset por defecto", () => {
    expect(leerSeleccion({})).toEqual(preset("28d"));
  });

  it("toma el preset de ?periodo=", () => {
    expect(leerSeleccion({ periodo: "90d" })).toEqual(preset("90d"));
    expect(leerSeleccion({ periodo: ["7d", "90d"] })).toEqual(preset("7d"));
    expect(leerSeleccion({ periodo: "hoy" })).toEqual(preset("28d"));
  });

  it("desde y hasta válidos: personalizado, con prioridad sobre periodo", () => {
    expect(leerSeleccion({ desde: "2026-03-01", hasta: "2026-03-15", periodo: "7d" })).toEqual({
      tipo: "personalizado",
      desde: "2026-03-01",
      hasta: "2026-03-15",
    });
  });

  it("fechas inválidas caen en el preset", () => {
    expect(leerSeleccion({ desde: "2026-02-30", hasta: "2026-03-15" })).toEqual(preset("28d"));
    expect(leerSeleccion({ desde: "hola", hasta: "2026-03-15", periodo: "7d" })).toEqual(
      preset("7d"),
    );
    expect(leerSeleccion({ desde: "2026-03-01" })).toEqual(preset("28d"));
    expect(leerSeleccion({ desde: "2026-3-1", hasta: "2026-03-15" })).toEqual(preset("28d"));
  });
});

describe("conSeleccion", () => {
  it("preset: añade ?periodo= y omite el por defecto", () => {
    expect(conSeleccion("/clientes/beco", preset("7d"))).toBe("/clientes/beco?periodo=7d");
    expect(conSeleccion("/clientes/beco", preset("28d"))).toBe("/clientes/beco");
    expect(conSeleccion("/clientes/beco?periodo=90d", preset("28d"))).toBe("/clientes/beco");
  });

  it("personalizado: ?desde=&hasta= y quita periodo", () => {
    expect(
      conSeleccion("/a?periodo=7d", {
        tipo: "personalizado",
        desde: "2026-03-01",
        hasta: "2026-03-15",
      }),
    ).toBe("/a?desde=2026-03-01&hasta=2026-03-15");
  });

  it("cambiar a preset limpia desde y hasta", () => {
    expect(conSeleccion("/a?desde=2026-03-01&hasta=2026-03-15", preset("90d"))).toBe(
      "/a?periodo=90d",
    );
    expect(conSeleccion("/a?desde=2026-03-01&hasta=2026-03-15", preset("28d"))).toBe("/a");
  });

  it("conserva otros parámetros y el hash", () => {
    expect(conSeleccion("/a?x=1#t", preset("este_mes"))).toBe("/a?x=1&periodo=este_mes#t");
    expect(
      conSeleccion("/a?x=1&periodo=7d#t", {
        tipo: "personalizado",
        desde: "2026-03-01",
        hasta: "2026-03-02",
      }),
    ).toBe("/a?x=1&desde=2026-03-01&hasta=2026-03-02#t");
  });
});

describe("SelectorPeriodo", () => {
  const EFECTIVO = { desde: "2026-11-02", hasta: "2026-11-29" };
  beforeEach(() => {
    push.mockClear();
    ruta = "/clientes/beco/trafico";
  });
  afterEach(cleanup);

  const abrir = (props: Partial<React.ComponentProps<typeof SelectorPeriodo>> = {}) => {
    render(
      <SelectorPeriodo seleccion={preset("28d")} limites={LIMITES} periodo={EFECTIVO} {...props} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Periodo:/ }));
  };
  const dia = (n: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>("[role=grid] button")).find(
      (b) => b.textContent === n,
    )!;

  it("el disparador muestra el preset y el rango efectivo", () => {
    render(<SelectorPeriodo seleccion={preset("28d")} limites={LIMITES} periodo={EFECTIVO} />);
    expect(
      screen.getByRole("button", { name: /Últimos 28 días · 2 nov – 29 nov 2026/ }),
    ).toBeTruthy();
  });

  it("con un personalizado muestra solo el rango", () => {
    render(
      <SelectorPeriodo
        seleccion={{ tipo: "personalizado", ...EFECTIVO }}
        limites={LIMITES}
        periodo={EFECTIVO}
      />,
    );
    const b = screen.getByRole("button", { name: /^Periodo:/ });
    expect(b.textContent).toContain("2 nov – 29 nov 2026");
    expect(b.textContent).not.toContain("Últimos");
  });

  it("ofrece los 5 presets en el popover", () => {
    abrir();
    for (const o of OPCIONES_PERIODO) {
      expect(screen.getByRole("button", { name: o.etiqueta })).toBeTruthy();
    }
  });

  it("un preset navega con ?periodo= al instante", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Últimos 90 días" }));
    expect(push).toHaveBeenCalledWith("/clientes/beco/trafico?periodo=90d");
  });

  it("el preset por defecto omite el parámetro", () => {
    abrir({ seleccion: preset("7d") });
    fireEvent.click(screen.getByRole("button", { name: "Últimos 28 días" }));
    expect(push).toHaveBeenCalledWith("/clientes/beco/trafico");
  });

  it("Aplicar está habilitado con el rango vigente y deshabilitado sin rango", () => {
    abrir({ periodo: undefined });
    expect((screen.getByRole("button", { name: "Aplicar" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("un rango de dos clics aplica ?desde=&hasta=, en cualquier orden", () => {
    abrir();
    fireEvent.click(dia("20"));
    fireEvent.click(dia("10"));
    expect(screen.getByText("10 nov – 20 nov 2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(push).toHaveBeenCalledWith("/clientes/beco/trafico?desde=2026-11-10&hasta=2026-11-20");
  });

  it("un solo día se aplica como desde = hasta", () => {
    abrir();
    fireEvent.click(dia("15"));
    const aplicar = screen.getByRole("button", { name: "Aplicar" }) as HTMLButtonElement;
    expect(aplicar.disabled).toBe(false);
    fireEvent.click(aplicar);
    expect(push).toHaveBeenCalledWith("/clientes/beco/trafico?desde=2026-11-15&hasta=2026-11-15");
  });

  it("los días fuera de límites están deshabilitados", () => {
    abrir();
    expect(dia("29").disabled).toBe(false);
    expect(dia("30").disabled).toBe(true);
  });

  it("Cancelar cierra sin navegar", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(push).not.toHaveBeenCalled();
  });

  it("avisa si el servidor recortó el rango pedido, pero no si solo estaba invertido", () => {
    const { unmount } = render(
      <SelectorPeriodo
        seleccion={{ tipo: "personalizado", desde: "2025-01-01", hasta: "2026-03-10" }}
        limites={LIMITES}
        periodo={{ desde: "2026-01-01", hasta: "2026-03-10" }}
      />,
    );
    expect(screen.getByText("Ajustado al rango con datos disponibles")).toBeTruthy();
    unmount();
    render(
      <SelectorPeriodo
        seleccion={{ tipo: "personalizado", desde: "2026-03-10", hasta: "2026-03-01" }}
        limites={LIMITES}
        periodo={{ desde: "2026-03-01", hasta: "2026-03-10" }}
      />,
    );
    expect(screen.queryByText("Ajustado al rango con datos disponibles")).toBeNull();
  });
});

describe("elegirDia / rangoAIso (lógica pura)", () => {
  const d = (iso: string) => aDia(iso);
  it("primer clic fija el inicio; el segundo completa y ordena", () => {
    const a = elegirDia(undefined, d("2026-03-10"));
    expect(a.to).toBeUndefined();
    const b = elegirDia(a, d("2026-03-01"));
    expect(rangoAIso(b)).toEqual({ desde: "2026-03-01", hasta: "2026-03-10" });
  });

  it("mismo día dos veces: rango de un día; con rango completo, empieza uno nuevo", () => {
    const a = elegirDia(elegirDia(undefined, d("2026-03-10")), d("2026-03-10"));
    expect(rangoAIso(a)).toEqual({ desde: "2026-03-10", hasta: "2026-03-10" });
    const rango = elegirDia(undefined, d("2026-03-01"));
    const completo = elegirDia(rango, d("2026-03-05"));
    expect(elegirDia(completo, d("2026-03-20")).to).toBeUndefined();
  });

  it("recorta a los límites y no aplica sin inicio", () => {
    expect(rangoAIso({ from: d("2025-06-01"), to: d("2026-12-31") }, LIMITES)).toEqual({
      desde: "2026-01-01",
      hasta: "2026-11-29",
    });
    expect(rangoAplicable(undefined)).toBe(false);
    expect(rangoAIso(undefined)).toBeNull();
  });
});

describe("TarjetaKpi: marca aprox.", () => {
  const periodo: PeriodoComparado = {
    desde: "2026-03-01",
    hasta: "2026-03-10",
    anteriorDesde: "2026-02-19",
    anteriorHasta: "2026-02-28",
    mesParcial: "2026-11",
  };
  const kpi: Kpi = {
    etiqueta: "Usuarios",
    valor: 1200,
    anterior: 1000,
    variacion: 0.2,
    formato: "entero",
    mejorSiBaja: false,
  };
  const html = (k: Kpi) => renderToStaticMarkup(<TarjetaKpi kpi={k} periodo={periodo} />);

  it("la muestra con su explicación cuando el valor es aproximado", () => {
    const salida = html({ ...kpi, aproximado: true });
    expect(salida).toContain("aprox.");
    expect(salida).toContain(
      "Valor estimado: Google Analytics y Meta no dan este total exacto para este periodo.",
    );
  });

  it("no la muestra si el valor es exacto", () => {
    expect(html(kpi)).not.toContain("aprox.");
  });
});
