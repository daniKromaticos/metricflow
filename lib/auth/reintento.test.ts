import { afterEach, describe, expect, it, vi } from "vitest";
import { codigoDeError, esErrorDeConexion, leerConReintento } from "./reintento";

const error = (code: string, envuelto = false) => {
  const base = Object.assign(new Error("select ... params: secreto"), { code });
  return envuelto ? Object.assign(new Error("Failed query"), { cause: base }) : base;
};

afterEach(() => vi.restoreAllMocks());

describe("reintento de lecturas", () => {
  it("lee el código también cuando Drizzle envuelve el error en cause", () => {
    expect(codigoDeError(error("CONNECTION_CLOSED", true))).toBe("CONNECTION_CLOSED");
    expect(esErrorDeConexion(error("08006", true))).toBe(true);
    expect(esErrorDeConexion(error("42501"))).toBe(false);
  });

  it("reintenta una vez si el error es de conexión", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const leer = vi.fn().mockRejectedValueOnce(error("ECONNRESET", true)).mockResolvedValue("ok");
    await expect(leerConReintento("t", leer, 0)).resolves.toBe("ok");
    expect(leer).toHaveBeenCalledTimes(2);
  });

  it("no reintenta errores que no son de conexión y no registra el mensaje", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {});
    const leer = vi.fn().mockRejectedValue(error("42501", true));
    await expect(leerConReintento("t", leer, 0)).rejects.toThrow("Failed query");
    expect(leer).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(consola.mock.calls)).not.toContain("secreto");
  });

  it("si el reintento también falla, propaga el error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const leer = vi.fn().mockRejectedValue(error("CONNECT_TIMEOUT"));
    await expect(leerConReintento("t", leer, 0)).rejects.toThrow();
    expect(leer).toHaveBeenCalledTimes(2);
  });
});
