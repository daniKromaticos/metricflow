import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SeccionCargando } from "@/components/tablero/seccion";
import { BarraCarga } from "./barra-carga";

describe("BarraCarga", () => {
  it("es una barra de progreso accesible, fija arriba, con la animación de marca", () => {
    const html = renderToStaticMarkup(<BarraCarga />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Cargando"');
    expect(html).toContain("fixed");
    expect(html).toContain("barra-carga");
  });

  it("aparece dentro de los esqueletos de carga", () => {
    expect(renderToStaticMarkup(<SeccionCargando />)).toContain('role="progressbar"');
  });
});
