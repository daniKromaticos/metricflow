// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let rutaActual = "/";
vi.mock("next/navigation", () => ({ usePathname: () => rutaActual }));
vi.mock("@/lib/auth/acciones", () => ({ cerrarSesion: vi.fn() }));

import { cerrarSesion } from "@/lib/auth/acciones";
import { iniciales, MenuUsuario } from "@/components/auth/menu-usuario";
import { EnlacesNav } from "./enlaces-nav";

const ENLACES = [
  { href: "/", texto: "Clientes" },
  { href: "/admin/usuarios", texto: "Usuarios" },
];

describe("EnlacesNav", () => {
  afterEach(cleanup);

  it("«Clientes» activo en la cartera y en un tablero de cliente", () => {
    for (const ruta of ["/", "/clientes/beco/seo"]) {
      rutaActual = ruta;
      render(<EnlacesNav enlaces={ENLACES} />);
      expect(screen.getByRole("link", { name: "Clientes" }).getAttribute("aria-current")).toBe(
        "page",
      );
      expect(
        screen.getByRole("link", { name: "Usuarios" }).getAttribute("aria-current"),
      ).toBeNull();
      cleanup();
    }
  });

  it("«Usuarios» activo en /admin/usuarios", () => {
    rutaActual = "/admin/usuarios";
    render(<EnlacesNav enlaces={ENLACES} />);
    expect(screen.getByRole("link", { name: "Usuarios" }).getAttribute("aria-current")).toBe(
      "page",
    );
    expect(screen.getByRole("link", { name: "Clientes" }).getAttribute("aria-current")).toBeNull();
  });
});

describe("MenuUsuario", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("iniciales a partir del email", () => {
    expect(iniciales("ana.perez@agencia.com")).toBe("AP");
    expect(iniciales("daniel@agencia.com")).toBe("DA");
    expect(iniciales("x@agencia.com")).toBe("X");
  });

  const abrirConfirmacion = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Cuenta de ana.perez@agencia.com" }));
    await screen.findByRole("menu");
    fireEvent.click(screen.getByRole("menuitem", { name: /Cerrar sesión/ }));
    return screen.findByRole("alertdialog");
  };

  it("abre con email y rol", async () => {
    render(<MenuUsuario email="ana.perez@agencia.com" rol="admin" />);
    expect(screen.queryByText("ana.perez@agencia.com")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cuenta de ana.perez@agencia.com" }));
    await screen.findByRole("menu");
    expect(screen.getByText("ana.perez@agencia.com")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
  });

  it("«Cerrar sesión» pide confirmación; Cancelar no cierra la sesión", async () => {
    render(<MenuUsuario email="ana.perez@agencia.com" rol="admin" />);
    await abrirConfirmacion();
    expect(screen.getByText("¿Cerrar sesión?")).toBeTruthy();
    expect(cerrarSesion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(cerrarSesion).not.toHaveBeenCalled();
  });

  it("al confirmar, llama a la acción de cerrar sesión", async () => {
    render(<MenuUsuario email="ana.perez@agencia.com" rol="admin" />);
    const dialogo = await abrirConfirmacion();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cerrar sesión" }));
    await waitFor(() => expect(cerrarSesion).toHaveBeenCalled());
  });
});
