import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuroraMarca } from "./aurora";
import { Logo } from "./logo";

describe("AuroraMarca", () => {
  const html = renderToStaticMarkup(<AuroraMarca />);

  it("es decorativa y queda detrás del contenido", () => {
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("-z-10");
  });

  it("dibuja cuatro olas animadas (avance y oleaje), con halo y área", () => {
    expect(html.match(/class="aurora-serie"/g)).toHaveLength(4);
    expect(html.match(/class="aurora-halo"/g)).toHaveLength(4);
    expect(html.match(/class="aurora-ola"/g)).toHaveLength(4);
    expect(html).toContain("animation-duration");
    expect(html).not.toContain("NaN");
  });

  it("es determinista (mismo dibujo en servidor y cliente)", () => {
    expect(renderToStaticMarkup(<AuroraMarca />)).toBe(html);
  });
});

describe("Logo animado", () => {
  it("solo anima el punto rojo cuando se pide", () => {
    expect(renderToStaticMarkup(<Logo animado />)).toContain("logo-punto-sube");
    expect(renderToStaticMarkup(<Logo />)).not.toContain("logo-punto-sube");
  });

  it("el punto reposa en el pico de la barra mayor", () => {
    expect(renderToStaticMarkup(<Logo />)).toContain('cy="6.5"');
  });
});
