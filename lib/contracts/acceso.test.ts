import { describe, expect, it } from "vitest";
import { DatosUsuario } from "./acceso";

describe("DatosUsuario", () => {
  it("normaliza el email antes de validarlo", () => {
    expect(DatosUsuario.parse({ email: "  Ana@Agencia.COM ", rol: "equipo" }).email).toBe(
      "ana@agencia.com",
    );
  });

  it("un cliente necesita workspace; ya no lleva secciones (siempre ve el Resumen)", () => {
    const base = { email: "maria@beco.com", rol: "cliente" };
    expect(DatosUsuario.safeParse(base).success).toBe(false);
    const ok = DatosUsuario.safeParse({ ...base, clienteId: "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e" });
    expect(ok.success).toBe(true);
    // Un "secciones" enviado de más se descarta: no se guarda ni se usa.
    const extra = DatosUsuario.safeParse({
      ...base,
      clienteId: "0b7e1c2d-3f4a-4b5c-9d6e-7f8a9b0c1d2e",
      secciones: ["trafico"],
    });
    expect(extra.success && "secciones" in extra.data).toBe(false);
  });
});
