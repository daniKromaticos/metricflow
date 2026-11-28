import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Logo } from "./logo";

describe("Logo", () => {
  it("variante completa: role img con el nombre y el texto visible", () => {
    const html = renderToStaticMarkup(<Logo />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="MetricFlow"');
    expect(html).toContain(">MetricFlow<");
    expect(html).not.toContain("by Kromáticos");
  });

  it("con porKromaticos añade la firma y la incluye en el nombre accesible", () => {
    const html = renderToStaticMarkup(<Logo porKromaticos />);
    expect(html).toContain('aria-label="MetricFlow by Kromáticos"');
    expect(html).toContain(">by Kromáticos<");
  });

  it("variante símbolo: sin texto visible y con nombre accesible", () => {
    const html = renderToStaticMarkup(<Logo variante="simbolo" porKromaticos />);
    expect(html).toContain('aria-label="MetricFlow"');
    expect(html).not.toContain(">MetricFlow<");
  });
});
