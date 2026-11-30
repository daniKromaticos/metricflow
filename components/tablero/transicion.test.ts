import { describe, expect, it } from "vitest";
import { direccionTransicion, indicePestana } from "./transicion";

const B = "/clientes/beco";

describe("direccionTransicion", () => {
  it("destino a la derecha: nav-forward; a la izquierda: nav-back", () => {
    expect(direccionTransicion(B, `${B}/trafico`)).toBe("nav-forward");
    expect(direccionTransicion(`${B}/trafico`, B)).toBe("nav-back");
    expect(direccionTransicion(`${B}/anuncios`, `${B}/seo`)).toBe("nav-back");
    expect(direccionTransicion(`${B}/seo`, `${B}/anuncios`)).toBe("nav-forward");
  });

  it("misma pestaña: sin transición; Conexiones es la última", () => {
    expect(direccionTransicion(`${B}/geo`, `${B}/geo/`)).toBeUndefined();
    expect(direccionTransicion(`${B}/anuncios`, `${B}/conexiones`)).toBe("nav-forward");
    expect(indicePestana(`${B}/conexiones`)).toBeGreaterThan(indicePestana(`${B}/anuncios`));
  });

  it("ignora query e hash", () => {
    expect(direccionTransicion(`${B}?periodo=7d`, `${B}/seo?x=1#a`)).toBe("nav-forward");
  });
});
