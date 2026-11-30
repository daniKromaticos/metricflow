import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const requireUser = vi.fn();
vi.mock("@/lib/dal", () => ({ requireUser: () => requireUser() }));
const obtenerTableroCliente = vi.fn();
vi.mock("@/lib/tablero", () => ({
  obtenerTableroCliente: (...a: unknown[]) => obtenerTableroCliente(...a),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import { cargarCabecera, cargarSeccion } from "./datos";

const params = Promise.resolve({ slug: "beco" });
const cliente = { rol: "cliente", email: "c@x.com", clienteId: "1" };
const equipo = { rol: "equipo", email: "e@x.com" };

describe("cargarCabecera y cargarSeccion fallan igual", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obtenerTableroCliente.mockResolvedValue({ cliente: { slug: "beco" } });
  });

  it("un cliente en una sección que no es Resumen: 404 en ambas, sin calcular el tablero", async () => {
    requireUser.mockResolvedValue(cliente);
    await expect(cargarCabecera(params, "28d", "seo")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(cargarSeccion(params, "seo", "28d")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(obtenerTableroCliente).not.toHaveBeenCalled();
  });

  it("un cliente en Conexiones: 404 sin calcular el tablero", async () => {
    requireUser.mockResolvedValue(cliente);
    await expect(cargarCabecera(params, "28d", "conexiones")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(obtenerTableroCliente).not.toHaveBeenCalled();
  });

  it("la agencia sí carga la cabecera", async () => {
    requireUser.mockResolvedValue(equipo);
    const r = await cargarCabecera(params, "28d", "conexiones");
    expect(r.esAgencia).toBe(true);
  });
});
