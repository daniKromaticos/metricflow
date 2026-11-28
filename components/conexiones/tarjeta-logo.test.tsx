// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/clientes/acciones-logo", () => ({
  subirLogoCliente: vi.fn(),
  quitarLogoCliente: vi.fn(),
}));

import { quitarLogoCliente, subirLogoCliente } from "@/lib/clientes/acciones-logo";
import { LOGO_MAX_BYTES } from "@/lib/clientes/logo-limites";
import { avisoDeArchivo, TarjetaLogo } from "./tarjeta-logo";

const props = { clientId: "id", slug: "beco", nombre: "Beco" };

beforeEach(() => {
  vi.resetAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:prueba");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe("avisoDeArchivo", () => {
  it("acepta imágenes permitidas dentro del límite", () => {
    expect(avisoDeArchivo({ size: 1000, type: "image/webp" })).toBeNull();
  });
  it("un tipo vacío no se rechaza en el cliente (decide el servidor)", () => {
    expect(avisoDeArchivo({ size: 10, type: "" })).toBeNull();
  });
  it("avisa de tipo no permitido y de tamaño", () => {
    expect(avisoDeArchivo({ size: 10, type: "image/svg+xml" })).toMatch(/PNG, JPEG o WebP/);
    expect(avisoDeArchivo({ size: LOGO_MAX_BYTES + 1, type: "image/png" })).toMatch(/máximo/);
  });
});

describe("TarjetaLogo", () => {
  it("sin logo ofrece elegir imagen y no muestra Quitar", () => {
    render(<TarjetaLogo {...props} logoVersion={null} />);
    expect(screen.getByRole("button", { name: /Elegir imagen/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Quitar logo/ })).toBeNull();
  });

  it("con logo ofrece Reemplazar y Quitar", () => {
    render(<TarjetaLogo {...props} logoVersion="v1" />);
    expect(screen.getByRole("button", { name: /Reemplazar logo/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Quitar logo/ })).toBeTruthy();
  });

  it("un archivo demasiado grande avisa y no se envía", () => {
    render(<TarjetaLogo {...props} logoVersion={null} />);
    const grande = new File([new Uint8Array(LOGO_MAX_BYTES + 1)], "a.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Archivo del logo"), { target: { files: [grande] } });
    expect(screen.getByRole("alert").textContent).toMatch(/máximo/);
    expect(screen.queryByRole("button", { name: /Subir logo/ })).toBeNull();
  });

  it("sube un archivo válido, avisa con toast y refresca", async () => {
    vi.mocked(subirLogoCliente).mockResolvedValue({ ok: true });
    render(<TarjetaLogo {...props} logoVersion={null} />);
    const ok = new File([new Uint8Array([1, 2])], "a.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Archivo del logo"), { target: { files: [ok] } });
    fireEvent.click(screen.getByRole("button", { name: "Subir logo" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(subirLogoCliente).toHaveBeenCalledWith("id", expect.any(FormData));
    expect(refresh).toHaveBeenCalled();
  });

  it("un error del servidor sale en un toast de error", async () => {
    vi.mocked(subirLogoCliente).mockResolvedValue({ ok: false, mensaje: "Falló" });
    render(<TarjetaLogo {...props} logoVersion="v1" />);
    const ok = new File([new Uint8Array([1])], "a.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("Archivo del logo"), { target: { files: [ok] } });
    fireEvent.click(screen.getByRole("button", { name: /Subir y reemplazar/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Falló"));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("quitar pide confirmación antes de borrar", async () => {
    vi.mocked(quitarLogoCliente).mockResolvedValue({ ok: true });
    render(<TarjetaLogo {...props} logoVersion="v1" />);
    fireEvent.click(screen.getByRole("button", { name: /Quitar logo/ }));
    expect(quitarLogoCliente).not.toHaveBeenCalled();
    const botones = await screen.findAllByRole("button", { name: "Quitar logo" });
    fireEvent.click(botones[botones.length - 1]!);
    await waitFor(() => expect(quitarLogoCliente).toHaveBeenCalledWith("id"));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });
});
