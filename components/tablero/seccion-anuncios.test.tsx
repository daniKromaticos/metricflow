import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tableroConAnuncios } from "./__fixtures__/anuncios-ejemplo";
import { tableroEjemplo } from "./__fixtures__/tablero-ejemplo";
import { SeccionAnuncios } from "./seccion-anuncios";

const html = (nodo: React.ReactElement) => renderToStaticMarkup(nodo).replace(/&nbsp;| /g, " ");

describe("SeccionAnuncios (render en servidor con la fixture)", () => {
  it("con datos muestra KPI, gráficos y tabla de campañas", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    expect(salida).toContain("ROAS");
    expect(salida).toContain("Coste por compra");
    expect(salida).toContain("Evolución mensual");
    expect(salida).toContain("Conversión · Cafés de especialidad");
    expect(salida).toContain("OUTCOME_SALES");
    expect(salida).toContain("5,4");
    expect(salida).toContain("Meta Ads");
  });

  it("los ratios nulos de una campaña se muestran como guion", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    // Campaña sin gasto: CTR, ROAS y coste por compra son null.
    const fila = salida.split("Reconocimiento · Lanzamiento").at(-1)!.split("</tr>")[0]!;
    expect(fila.match(/>—</g)).toHaveLength(3);
  });

  it("sin conectar (null o ausente) muestra el estado vacío con enlace a Conexiones", () => {
    for (const anuncios of [null, undefined]) {
      const salida = html(<SeccionAnuncios tablero={{ ...tableroEjemplo, anuncios }} />);
      expect(salida).toContain("Sin conectar");
      expect(salida).toContain("Meta Ads");
      expect(salida).toContain(`href="/clientes/${tableroEjemplo.cliente.slug}/conexiones"`);
    }
  });

  it("un KPI sinDato muestra guion accesible, sin variación", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    expect(salida).toContain('aria-label="Sin datos suficientes para calcularlo"');
    expect(salida).toContain("Coste por compra");
    expect(salida).not.toContain("$ 0");
  });

  it("sin campañas muestra el estado vacío de la tabla", () => {
    const anuncios = { ...tableroConAnuncios.anuncios!, campanas: [] };
    const salida = html(<SeccionAnuncios tablero={{ ...tableroConAnuncios, anuncios }} />);
    expect(salida).toContain("Ninguna campaña tuvo actividad");
  });
});
