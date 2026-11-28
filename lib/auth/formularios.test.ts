import { describe, expect, it } from "vitest";
import {
  erroresPorCampo,
  esquemaEnlace,
  esquemaInicioSesion,
  esquemaNuevaContrasena,
  LONGITUD_MINIMA_CONTRASENA,
} from "./formularios";

describe("esquemaInicioSesion", () => {
  it("normaliza el email", () => {
    const r = esquemaInicioSesion.parse({ email: "  Ana@Agencia.COM ", password: "x" });
    expect(r.email).toBe("ana@agencia.com");
  });

  it("explica en español qué falta", () => {
    const r = esquemaInicioSesion.safeParse({ email: "no-es-email", password: "" });
    expect(r.success).toBe(false);
    expect(erroresPorCampo(r.error!)).toEqual({
      email: "Escribe un email válido.",
      password: "Escribe tu contraseña.",
    });
  });
});

describe("esquemaNuevaContrasena", () => {
  const larga = "a".repeat(LONGITUD_MINIMA_CONTRASENA);

  it("acepta una contraseña suficientemente larga y confirmada", () => {
    expect(esquemaNuevaContrasena.safeParse({ password: larga, confirmacion: larga }).success).toBe(
      true,
    );
  });

  it("rechaza contraseñas cortas", () => {
    const corta = "a".repeat(LONGITUD_MINIMA_CONTRASENA - 1);
    const r = esquemaNuevaContrasena.safeParse({ password: corta, confirmacion: corta });
    expect(erroresPorCampo(r.error!)?.password).toContain(`${LONGITUD_MINIMA_CONTRASENA}`);
  });

  it("mide el límite de bcrypt en bytes, no en caracteres", () => {
    const tildes = "á".repeat(40); // 40 caracteres, 80 bytes
    const r = esquemaNuevaContrasena.safeParse({ password: tildes, confirmacion: tildes });
    expect(erroresPorCampo(r.error!)?.password).toContain("72 bytes");
  });

  it("rechaza confirmaciones distintas", () => {
    const r = esquemaNuevaContrasena.safeParse({ password: larga, confirmacion: `${larga}b` });
    expect(erroresPorCampo(r.error!)).toEqual({ confirmacion: "Las contraseñas no coinciden." });
  });
});

describe("esquemaEnlace", () => {
  it("solo acepta invitación y recuperación", () => {
    expect(esquemaEnlace.safeParse({ token_hash: "t", type: "invite" }).success).toBe(true);
    expect(esquemaEnlace.safeParse({ token_hash: "t", type: "recovery" }).success).toBe(true);
    for (const type of ["magiclink", "signup", "email_change", ""]) {
      expect(esquemaEnlace.safeParse({ token_hash: "t", type }).success).toBe(false);
    }
  });

  it("exige un token razonable", () => {
    expect(esquemaEnlace.safeParse({ token_hash: "", type: "invite" }).success).toBe(false);
    expect(esquemaEnlace.safeParse({ token_hash: "x".repeat(600), type: "invite" }).success).toBe(
      false,
    );
  });
});
