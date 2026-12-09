// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tableroEjemplo } from "@/components/tablero/__fixtures__/tablero-ejemplo";

vi.mock("server-only", () => ({}));
const redirect = vi.fn((destino: string) => {
  throw new Error(`REDIRECT:${destino}`);
});
vi.mock("next/navigation", () => ({ redirect: (d: string) => redirect(d) }));
const requireUser = vi.fn();
vi.mock("@/lib/dal", () => ({ requireUser: () => requireUser() }));
const listarClientes = vi.fn();
const obtenerTableroCliente = vi.fn();
vi.mock("@/lib/tablero", () => ({
  listarClientes: () => listarClientes(),
  obtenerTableroCliente: (slug: string) => obtenerTableroCliente(slug),
}));
vi.mock("./tarjeta-cliente", () => ({
  TarjetaCliente: ({ tablero }: { tablero: { cliente: { nombre: string } } }) => (
    <div data-testid="tarjeta">{tablero.cliente.nombre}</div>
  ),
}));

import { Cartera } from "./cartera";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const cliente = {
  id: ID(1),
  email: "c@marca.com",
  rol: "cliente",
  clienteId: ID(2),
  clienteIds: [ID(2), ID(3)],
  secciones: ["resumen"],
};
const agencia = {
  id: ID(1),
  email: "a@agencia.com",
  rol: "equipo",
  clienteId: null,
  secciones: [],
};

const conNombre = (slug: string) => ({
  ...tableroEjemplo,
  cliente: { ...tableroEjemplo.cliente, slug, nombre: slug.toUpperCase() },
});

describe("Cartera", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    obtenerTableroCliente.mockImplementation(async (slug: string) => conNombre(slug));
  });
  afterEach(cleanup);

  it("cliente con 2 workspaces: ve la cartera con 2 tarjetas y el título «Mis clientes»", async () => {
    requireUser.mockResolvedValue(cliente);
    listarClientes.mockResolvedValue([
      { nombre: "Beco", slug: "beco" },
      { nombre: "La Internacional", slug: "la-internacional" },
    ]);
    render(await Cartera());
    expect(screen.getAllByTestId("tarjeta")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Mis clientes" })).toBeTruthy();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("cliente con 1 workspace: redirige directo a él", async () => {
    requireUser.mockResolvedValue({ ...cliente, clienteIds: [ID(2)] });
    listarClientes.mockResolvedValue([{ nombre: "Beco", slug: "beco" }]);
    await expect(Cartera()).rejects.toThrow("REDIRECT:/clientes/beco");
    expect(obtenerTableroCliente).not.toHaveBeenCalled();
  });

  it("cliente sin workspace disponible: mensaje, sin redirigir", async () => {
    requireUser.mockResolvedValue(cliente);
    listarClientes.mockResolvedValue([]);
    render(await Cartera());
    expect(screen.getByText(/Tu workspace no está disponible/)).toBeTruthy();
  });

  it("agencia: ve todos los clientes aunque solo haya uno (sin redirigir)", async () => {
    requireUser.mockResolvedValue(agencia);
    listarClientes.mockResolvedValue([{ nombre: "Beco", slug: "beco" }]);
    render(await Cartera());
    expect(screen.getAllByTestId("tarjeta")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Clientes" })).toBeTruthy();
  });
});
