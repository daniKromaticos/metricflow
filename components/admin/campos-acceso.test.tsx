// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CamposAcceso } from "./campos-acceso";
import type { ValorAcceso } from "./etiquetas";

const clientes = [
  { id: "11111111-1111-4111-8111-111111111111", nombre: "Beco" },
  { id: "22222222-2222-4222-8222-222222222222", nombre: "La Internacional" },
  { id: "33333333-3333-4333-8333-333333333333", nombre: "Marca Tres" },
];

const montar = (valor: ValorAcceso, onChange = vi.fn()) => {
  render(<CamposAcceso idBase="t" valor={valor} onChange={onChange} clientes={clientes} />);
  return onChange;
};

describe("CamposAcceso: otros clientes que puede ver", () => {
  afterEach(cleanup);

  it("solo aparece con el rol cliente", () => {
    montar({ rol: "equipo", clienteId: null, clientesAdicionales: [] });
    expect(screen.queryByText("Otros clientes que puede ver")).toBeNull();
    cleanup();
    montar({ rol: "cliente", clienteId: clientes[0]!.id, clientesAdicionales: [] });
    expect(screen.getByText("Otros clientes que puede ver")).toBeTruthy();
  });

  it("excluye el cliente principal y marca los ya elegidos", () => {
    montar({
      rol: "cliente",
      clienteId: clientes[0]!.id,
      clientesAdicionales: [clientes[1]!.id],
    });
    expect(screen.queryByRole("checkbox", { name: "Beco" })).toBeNull();
    expect(
      (screen.getByRole("checkbox", { name: "La Internacional" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByRole("checkbox", { name: "Marca Tres" }) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("sin principal pide elegirlo primero y no ofrece casillas", () => {
    montar({ rol: "cliente", clienteId: null, clientesAdicionales: [] });
    expect(screen.getByText("Elige primero el cliente principal.")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("marcar y desmarcar emite la lista de adicionales", () => {
    const onChange = montar({
      rol: "cliente",
      clienteId: clientes[0]!.id,
      clientesAdicionales: [clientes[1]!.id],
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Marca Tres" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ clientesAdicionales: [clientes[1]!.id, clientes[2]!.id] }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "La Internacional" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ clientesAdicionales: [] }));
  });

  it("cambiar a otro rol vacía los adicionales", () => {
    const onChange = montar({
      rol: "cliente",
      clienteId: clientes[0]!.id,
      clientesAdicionales: [clientes[1]!.id],
    });
    fireEvent.click(screen.getByRole("radio", { name: /Equipo/ }));
    expect(onChange).toHaveBeenLastCalledWith({
      rol: "equipo",
      clienteId: null,
      clientesAdicionales: [],
    });
  });
});
