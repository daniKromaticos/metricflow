import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CabeceraTablero } from "./cabecera-tablero";

let ruta = "/clientes/beco";
let consulta = "";
vi.mock("next/navigation", () => ({
  usePathname: () => ruta,
  useSearchParams: () => new URLSearchParams(consulta),
  useRouter: () => ({ push: vi.fn() }),
}));

const cliente = { nombre: "Beco Café", slug: "beco", logoVersion: null as string | null };
const MOMENTO = "2026-11-30T15:00:00.000Z";

const pintar = (
  props: Partial<React.ComponentProps<typeof CabeceraTablero>> = {},
  url: { ruta?: string; consulta?: string } = {},
) => {
  ruta = url.ruta ?? "/clientes/beco";
  consulta = url.consulta ?? "";
  return renderToStaticMarkup(
    <CabeceraTablero
      cliente={cliente}
      esDemo={false}
      momento={MOMENTO}
      secciones={["resumen"]}
      esAgencia
      {...props}
    />,
  );
};

describe("CabeceraTablero", () => {
  it("la agencia ve el enlace de vuelta a la cartera de clientes", () => {
    const salida = pintar();
    expect(salida).toContain('href="/"');
    expect(salida).toContain("Clientes");
  });

  it("un cliente no ve el enlace a la cartera (solo tiene su workspace)", () => {
    const salida = pintar({ esAgencia: false });
    expect(salida).not.toContain('href="/"');
    expect(salida).not.toContain(">Clientes<");
  });

  it("un cliente con varios workspaces ve «Mis clientes» hacia la cartera", () => {
    const salida = pintar({ esAgencia: false, variosClientes: true });
    expect(salida).toContain('href="/"');
    expect(salida).toContain("Mis clientes");
  });

  it("un cliente (solo Resumen) no ve la barra de pestañas", () => {
    expect(pintar({ esAgencia: false })).not.toContain("Secciones del tablero");
  });

  it("muestra el distintivo demo solo si es demo", () => {
    expect(pintar({ esDemo: true })).toContain("Datos de ejemplo");
    expect(pintar({ esDemo: false })).not.toContain("Datos de ejemplo");
  });
});

describe("CabeceraTablero: periodo", () => {
  it("muestra el selector con el preset de la URL y el rango", () => {
    const salida = pintar({}, { consulta: "periodo=90d" });
    expect(salida).toContain("Periodo:");
    expect(salida).toContain("Últimos 90 días");
  });

  it("en Conexiones no hay selector ni rango", () => {
    const salida = pintar({}, { ruta: "/clientes/beco/conexiones" });
    expect(salida).not.toContain("Periodo:");
  });
});

describe("CabeceraTablero: logo", () => {
  it("con logo muestra la imagen con su alt", () => {
    const salida = pintar({ cliente: { ...cliente, logoVersion: "v1" } });
    expect(salida).toContain(`alt="Logo de ${cliente.nombre}"`);
    expect(salida).toContain("/clientes/beco/logo?v=v1");
  });

  it("sin logo no pinta imagen", () => {
    expect(pintar()).not.toContain("<img");
  });
});
