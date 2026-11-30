// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Kpi, PeriodoComparado } from "@/lib/contracts";
import { AYUDA_KPIS, ayudaDe, TEXTO_APROXIMADO } from "./ayuda-kpis";
import { TarjetaKpi } from "./tarjeta-kpi";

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

describe("ayuda de la tarjeta de KPI", () => {
  afterEach(cleanup);

  it("pinta el icono con su etiqueta accesible y el texto al abrirlo", () => {
    const ayuda = AYUDA_KPIS.trafico!.usuarios!;
    render(<TarjetaKpi kpi={kpi} periodo={periodo} ayuda={ayuda} />);
    fireEvent.click(screen.getByRole("button", { name: "Qué mide: Usuarios" }));
    expect(screen.getByText(ayuda)).toBeTruthy();
  });

  it("sin ayuda no hay icono", () => {
    render(<TarjetaKpi kpi={kpi} periodo={periodo} />);
    expect(screen.queryByRole("button", { name: /Qué mide/ })).toBeNull();
  });

  it("con valor aproximado la ayuda añade la nota de estimación", () => {
    render(<TarjetaKpi kpi={{ ...kpi, aproximado: true }} periodo={periodo} ayuda="Texto." />);
    fireEvent.click(screen.getByRole("button", { name: "Qué mide: Usuarios" }));
    expect(screen.getAllByText(TEXTO_APROXIMADO).length).toBeGreaterThan(0);
  });

  it("ayudaDe devuelve undefined para claves desconocidas", () => {
    expect(ayudaDe("trafico", "usuarios")).toContain("Personas distintas");
    expect(ayudaDe("trafico", "inventada")).toBeUndefined();
    expect(ayudaDe("grupoRaro", "usuarios")).toBeUndefined();
    expect(ayudaDe("trafico", undefined)).toBeUndefined();
  });
});
