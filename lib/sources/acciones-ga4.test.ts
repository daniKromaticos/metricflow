import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireUser,
  sincronizarGa4,
  crearFuenteGa4,
  listarPropiedades,
  conectarPropiedad,
  updateTag,
} = vi.hoisted(() => ({
  conectarPropiedad: vi.fn(),
  requireUser: vi.fn(),
  sincronizarGa4: vi.fn(),
  crearFuenteGa4: vi.fn(),
  listarPropiedades: vi.fn(),
  updateTag: vi.fn(),
}));

vi.mock("@/lib/dal", () => ({ requireAgencia: requireUser }));
vi.mock("@/db", () => ({ db: () => ({}) }));
vi.mock("next/cache", () => ({ updateTag }));
vi.mock("./ga4", () => ({ crearFuenteGa4 }));
vi.mock("./ga4-conexion", () => ({ conectarPropiedad }));
vi.mock("./ga4-sync", async (original) => ({
  ...(await original<typeof import("./ga4-sync")>()),
  sincronizarGa4,
}));

import { conectarPropiedadGa4, listarPropiedadesGa4, sincronizarClienteGa4 } from "./acciones-ga4";
import { ErrorGa4 } from "./ga4-errores";

const ID = "6f1f1b1e-0f0a-4a0e-9a64-3a2b1c0d9e8f";

beforeEach(() => {
  vi.resetAllMocks();
  crearFuenteGa4.mockReturnValue({ listarPropiedades });
});

describe("sincronizarClienteGa4", () => {
  it("devuelve ok con el resultado", async () => {
    sincronizarGa4.mockResolvedValue({ desde: "a", hasta: "b", filas: 3 });
    expect(await sincronizarClienteGa4(ID)).toEqual({ ok: true, desde: "a", hasta: "b", filas: 3 });
    // El tablero del cliente se recalcula en la próxima visita.
    expect(updateTag).toHaveBeenCalledWith(`tablero-cliente:${ID}`);
  });

  it("sin sesión (requireUser lanza) propaga el error y no toca la fuente", async () => {
    requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(sincronizarClienteGa4(ID)).rejects.toThrow("NEXT_REDIRECT");
    expect(crearFuenteGa4).not.toHaveBeenCalled();
    expect(sincronizarGa4).not.toHaveBeenCalled();
  });

  it("ErrorGa4 se devuelve como mensaje", async () => {
    sincronizarGa4.mockRejectedValue(new ErrorGa4("Se agotó la cuota.", "cuota"));
    expect(await sincronizarClienteGa4(ID)).toEqual({ ok: false, mensaje: "Se agotó la cuota." });
  });

  it("otros errores dan un mensaje genérico", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    sincronizarGa4.mockRejectedValue(new Error("detalle interno con SQL"));
    const r = await sincronizarClienteGa4(ID);
    consola.mockRestore();
    expect(r).toMatchObject({ ok: false });
    expect(JSON.stringify(r)).not.toContain("SQL");
  });

  it("uuid inválido: no sincroniza", async () => {
    expect(await sincronizarClienteGa4("no-es-uuid")).toMatchObject({ ok: false });
    expect(sincronizarGa4).not.toHaveBeenCalled();
  });
});

describe("listarPropiedadesGa4", () => {
  it("devuelve las propiedades", async () => {
    listarPropiedades.mockResolvedValue([{ id: "1", nombre: "n", cuenta: "c" }]);
    expect(await listarPropiedadesGa4()).toEqual({
      ok: true,
      propiedades: [{ id: "1", nombre: "n", cuenta: "c" }],
    });
  });

  it("sin sesión no llama a la fuente", async () => {
    requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(listarPropiedadesGa4()).rejects.toThrow("NEXT_REDIRECT");
    expect(crearFuenteGa4).not.toHaveBeenCalled();
  });

  it("ErrorGa4 se devuelve como mensaje", async () => {
    listarPropiedades.mockRejectedValue(new ErrorGa4("Sin acceso.", "permiso"));
    expect(await listarPropiedadesGa4()).toEqual({ ok: false, mensaje: "Sin acceso." });
  });
});

describe("conectarPropiedadGa4", () => {
  it("conecta si la propiedad es accesible", async () => {
    listarPropiedades.mockResolvedValue([{ id: "123", nombre: "n", cuenta: "c" }]);
    conectarPropiedad.mockResolvedValue({ cambio: "nueva" });
    expect(await conectarPropiedadGa4(ID, "123")).toEqual({ ok: true, cambio: "nueva" });
    expect(updateTag).toHaveBeenCalledWith(`tablero-cliente:${ID}`);
    expect(conectarPropiedad).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: ID, propiedadId: "123" }),
    );
  });

  it("propiedad no accesible: no conecta", async () => {
    listarPropiedades.mockResolvedValue([{ id: "999", nombre: "n", cuenta: "c" }]);
    expect(await conectarPropiedadGa4(ID, "123")).toEqual({
      ok: false,
      mensaje: "La cuenta de servicio no tiene acceso a esa propiedad de GA4.",
    });
    expect(conectarPropiedad).not.toHaveBeenCalled();
  });

  it("propiedadId inválido: mensaje propio y sin llamar a la fuente", async () => {
    const r = await conectarPropiedadGa4(ID, "abc");
    expect(r).toEqual({
      ok: false,
      mensaje: "El ID de la propiedad de GA4 debe contener solo dígitos.",
    });
    expect(listarPropiedades).not.toHaveBeenCalled();
    expect(conectarPropiedad).not.toHaveBeenCalled();
  });

  it("clientId inválido", async () => {
    expect(await conectarPropiedadGa4("x", "123")).toEqual({
      ok: false,
      mensaje: "Identificador de cliente inválido.",
    });
  });

  it("ErrorGa4 de la conexión se devuelve como mensaje", async () => {
    listarPropiedades.mockResolvedValue([{ id: "123", nombre: "n", cuenta: "c" }]);
    conectarPropiedad.mockRejectedValue(new ErrorGa4("El cliente está archivado.", "otro"));
    expect(await conectarPropiedadGa4(ID, "123")).toEqual({
      ok: false,
      mensaje: "El cliente está archivado.",
    });
  });

  it("sin sesión propaga el error", async () => {
    requireUser.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(conectarPropiedadGa4(ID, "123")).rejects.toThrow("NEXT_REDIRECT");
    expect(crearFuenteGa4).not.toHaveBeenCalled();
  });
});
