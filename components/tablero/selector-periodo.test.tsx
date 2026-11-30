// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conPeriodo, leerPreset, OPCIONES_PERIODO } from "./periodo";

const push = vi.fn();
let ruta = "/clientes/beco/trafico";
vi.mock("next/navigation", () => ({
  usePathname: () => ruta,
  useRouter: () => ({ push }),
}));

import { SelectorPeriodo } from "./selector-periodo";

describe("conPeriodo / leerPreset", () => {
  it("añade ?periodo= y omite el preset por defecto", () => {
    expect(conPeriodo("/clientes/beco", "7d")).toBe("/clientes/beco?periodo=7d");
    expect(conPeriodo("/clientes/beco", "28d")).toBe("/clientes/beco");
    expect(conPeriodo("/clientes/beco?periodo=90d", "28d")).toBe("/clientes/beco");
    expect(conPeriodo("/clientes/beco?periodo=90d", "mes_pasado")).toBe(
      "/clientes/beco?periodo=mes_pasado",
    );
  });

  it("conserva otros parámetros y el hash", () => {
    expect(conPeriodo("/a?x=1#t", "este_mes")).toBe("/a?x=1&periodo=este_mes#t");
    expect(conPeriodo("/a?x=1&periodo=7d#t", "28d")).toBe("/a?x=1#t");
  });

  it("un valor inválido o ausente cae en el por defecto", () => {
    expect(leerPreset("7d")).toBe("7d");
    expect(leerPreset(["90d", "7d"])).toBe("90d");
    expect(leerPreset("hoy")).toBe("28d");
    expect(leerPreset(undefined)).toBe("28d");
  });
});

describe("SelectorPeriodo", () => {
  beforeEach(() => {
    push.mockClear();
    ruta = "/clientes/beco/trafico";
  });
  afterEach(cleanup);

  it("ofrece los 5 presets en español y marca el activo", () => {
    render(<SelectorPeriodo preset="28d" />);
    const select = screen.getByLabelText("Periodo") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(
      OPCIONES_PERIODO.map((o) => o.etiqueta),
    );
    expect(select.options[select.selectedIndex]?.textContent).toBe("Últimos 28 días");
  });

  it("al elegir otro preset navega con ?periodo=", () => {
    render(<SelectorPeriodo preset="28d" />);
    fireEvent.change(screen.getByLabelText("Periodo"), { target: { value: "90d" } });
    expect(push).toHaveBeenCalledWith("/clientes/beco/trafico?periodo=90d");
  });

  it("al volver al preset por defecto omite el parámetro", () => {
    render(<SelectorPeriodo preset="7d" />);
    fireEvent.change(screen.getByLabelText("Periodo"), { target: { value: "28d" } });
    expect(push).toHaveBeenCalledWith("/clientes/beco/trafico");
  });
});
