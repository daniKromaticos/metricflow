import { beforeEach, describe, expect, it, vi } from "vitest";
import { GIF, PNG } from "@/test/logos";

const m = vi.hoisted(() => ({
  requireAgencia: vi.fn(),
  refresh: vi.fn(),
  guardarLogo: vi.fn(),
  borrarLogo: vi.fn(),
  existeClienteActivo: vi.fn(),
}));

vi.mock("@/lib/dal", () => ({ requireAgencia: m.requireAgencia }));
vi.mock("@/db", () => ({ db: () => ({}) }));
vi.mock("next/cache", () => ({ refresh: m.refresh }));
vi.mock("./logo", async (original) => ({
  ...(await original<typeof import("./logo")>()),
  guardarLogo: m.guardarLogo,
  borrarLogo: m.borrarLogo,
  existeClienteActivo: m.existeClienteActivo,
}));

import { LOGO_MAX_BYTES } from "./logo-limites";
import { quitarLogoCliente, subirLogoCliente } from "./acciones-logo";

const ID = "6f1f1b1e-0f0a-4a0e-9a64-3a2b1c0d9e8f";

function formulario(bytes: Uint8Array, tipo = "image/png") {
  const f = new FormData();
  f.set("logo", new File([bytes.slice()], "logo.png", { type: tipo }));
  return f;
}

beforeEach(() => {
  vi.resetAllMocks();
  m.existeClienteActivo.mockResolvedValue(true);
});

describe("subirLogoCliente", () => {
  it("guarda el logo e invalida la caché del tablero", async () => {
    expect(await subirLogoCliente(ID, formulario(PNG))).toEqual({ ok: true });
    expect(m.guardarLogo).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: ID, mime: "image/png" }),
    );
    expect(m.refresh).toHaveBeenCalled();
  });

  it("sin permiso propaga el error y no toca nada", async () => {
    m.requireAgencia.mockRejectedValue(new Error("SinPermiso"));
    await expect(subirLogoCliente(ID, formulario(PNG))).rejects.toThrow("SinPermiso");
    expect(m.guardarLogo).not.toHaveBeenCalled();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("cliente archivado o inexistente: error y no guarda", async () => {
    m.existeClienteActivo.mockResolvedValue(false);
    expect(await subirLogoCliente(ID, formulario(PNG))).toMatchObject({ ok: false });
    expect(m.guardarLogo).not.toHaveBeenCalled();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("uuid inválido, sin archivo, GIF y demasiado grande: error", async () => {
    expect(await subirLogoCliente("x", formulario(PNG))).toMatchObject({ ok: false });
    expect(await subirLogoCliente(ID, new FormData())).toMatchObject({ ok: false });
    expect(await subirLogoCliente(ID, formulario(GIF, "image/gif"))).toMatchObject({ ok: false });
    const grande = new Uint8Array(LOGO_MAX_BYTES + 1);
    grande.set(PNG);
    const r = await subirLogoCliente(ID, formulario(grande));
    expect(r).toMatchObject({ ok: false, mensaje: expect.stringContaining("pesa demasiado") });
    expect(m.guardarLogo).not.toHaveBeenCalled();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("un fallo inesperado devuelve un mensaje genérico", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    m.guardarLogo.mockRejectedValue(new Error("detalle SQL interno"));
    const r = await subirLogoCliente(ID, formulario(PNG));
    consola.mockRestore();
    expect(r).toMatchObject({ ok: false });
    expect(JSON.stringify(r)).not.toContain("SQL");
  });
});

describe("quitarLogoCliente", () => {
  it("borra e invalida la caché", async () => {
    expect(await quitarLogoCliente(ID)).toEqual({ ok: true });
    expect(m.borrarLogo).toHaveBeenCalledWith(expect.objectContaining({ clientId: ID }));
    expect(m.refresh).toHaveBeenCalled();
  });

  it("sin permiso propaga el error", async () => {
    m.requireAgencia.mockRejectedValue(new Error("SinPermiso"));
    await expect(quitarLogoCliente(ID)).rejects.toThrow("SinPermiso");
    expect(m.borrarLogo).not.toHaveBeenCalled();
  });

  it("cliente archivado: error", async () => {
    m.existeClienteActivo.mockResolvedValue(false);
    expect(await quitarLogoCliente(ID)).toMatchObject({ ok: false });
    expect(m.borrarLogo).not.toHaveBeenCalled();
  });
});
