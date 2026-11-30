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

import { cargarSeccion } from "./datos";

const SEL = { tipo: "preset", preset: "28d" } as const;
const params = Promise.resolve({ slug: "beco" });
const cliente = { rol: "cliente", email: "c@x.com", clienteId: "1" };
const equipo = { rol: "equipo", email: "e@x.com" };

describe("cargarSeccion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obtenerTableroCliente.mockResolvedValue({ cliente: { slug: "beco" }, periodo: {} });
  });

  it("un cliente en una sección que no es Resumen: 404 sin calcular el tablero", async () => {
    requireUser.mockResolvedValue(cliente);
    await expect(cargarSeccion(params, "seo", SEL)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(obtenerTableroCliente).not.toHaveBeenCalled();
  });

  it("la agencia carga la sección y puede conectar", async () => {
    requireUser.mockResolvedValue(equipo);
    const r = await cargarSeccion(params, "seo", SEL);
    expect(r.puedeConectar).toBe(true);
  });
});
