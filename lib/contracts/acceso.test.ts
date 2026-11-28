import { describe, expect, it } from "vitest";
import { DatosUsuario } from "./acceso";

describe("DatosUsuario", () => {
  it("normaliza el email antes de validarlo", () => {
    expect(DatosUsuario.parse({ email: "  Ana@Agencia.COM ", rol: "equipo" }).email).toBe(
      "ana@agencia.com",
    );
  });

  it("un cliente necesita workspace y al menos una sección válida", () => {
    const base = { email: "maria@beco.com", rol: "cliente" };
    expect(DatosUsuario.safeParse(base).success).toBe(false);
    expect(
      DatosUsuario.safeParse({
        ...base,
        clienteId: "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e",
        secciones: [],
      }).success,
    ).toBe(false);
    expect(
      DatosUsuario.safeParse({
        ...base,
        clienteId: "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e",
        secciones: ["trafico", "conexiones"],
      }).success,
    ).toBe(false);
    expect(
      DatosUsuario.safeParse({
        ...base,
        clienteId: "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e",
        secciones: ["trafico"],
      }).success,
    ).toBe(true);
  });
});
