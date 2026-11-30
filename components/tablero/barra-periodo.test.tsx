// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SeleccionPeriodo } from "@/lib/contracts";
import { resolverPeriodo } from "@/lib/rules/periodos";
import { formatearRango } from "./formato";

let consulta = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/clientes/beco/trafico",
  useSearchParams: () => new URLSearchParams(consulta),
  useRouter: () => ({ push: vi.fn() }),
}));

import { BarraPeriodo } from "./barra-periodo";

const MOMENTO = "2026-11-30T15:00:00.000Z";

function texto(seleccion: SeleccionPeriodo) {
  const p = resolverPeriodo(new Date(MOMENTO), seleccion);
  const actual = formatearRango(p.desde, p.hasta);
  const anterior = formatearRango(p.anteriorDesde, p.anteriorHasta);
  return `Periodo: ${actual} · comparado con ${anterior}`;
}

describe("BarraPeriodo", () => {
  afterEach(cleanup);

  const pintar = (q: string) => {
    consulta = q;
    render(
      <BarraPeriodo slug="beco" secciones={["resumen", "trafico"]} esAgencia momento={MOMENTO} />,
    );
  };

  it("sin parámetros calcula el periodo por defecto igual que resolverPeriodo", () => {
    pintar("");
    expect(screen.getByText(texto({ tipo: "preset", preset: "28d" }))).toBeTruthy();
  });

  it.each(["7d", "90d", "este_mes", "mes_pasado"] as const)("preset %s", (preset) => {
    pintar(`periodo=${preset}`);
    expect(screen.getByText(texto({ tipo: "preset", preset }))).toBeTruthy();
  });

  it("rango personalizado: recorta a los límites como el servidor", () => {
    pintar("desde=2020-01-01&hasta=2026-11-10");
    const seleccion: SeleccionPeriodo = {
      tipo: "personalizado",
      desde: "2020-01-01",
      hasta: "2026-11-10",
    };
    expect(screen.getByText(texto(seleccion))).toBeTruthy();
    expect(screen.getByText("Ajustado al rango con datos disponibles")).toBeTruthy();
  });

  it("las pestañas conservan el periodo de la URL", () => {
    pintar("periodo=90d");
    expect(screen.getByRole("link", { name: "Tráfico web" }).getAttribute("href")).toBe(
      "/clientes/beco/trafico?periodo=90d",
    );
  });
});
