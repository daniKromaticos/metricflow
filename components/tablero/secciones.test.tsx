import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TableroCliente } from "@/lib/contracts";
import { tableroEjemplo } from "./__fixtures__/tablero-ejemplo";
import { SeccionAnuncios } from "./seccion-anuncios";
import { SeccionGeo } from "./seccion-geo";
import { SeccionResumen } from "./seccion-resumen";
import { SeccionSeo } from "./seccion-seo";
import { SeccionTendencias } from "./seccion-tendencias";
import { SeccionTrafico } from "./seccion-trafico";

const html = (nodo: React.ReactElement) => renderToStaticMarkup(nodo).replace(/&nbsp;| /g, " ");

describe("secciones del tablero (render en servidor con la fixture)", () => {
  it("Resumen muestra KPIs, variación y comparación con el periodo anterior", () => {
    const salida = html(<SeccionResumen tablero={tableroEjemplo} />);
    expect(salida).toContain("Clics orgánicos");
    expect(salida).toContain("8.420");
    expect(salida).toContain("vs 1 oct – 28 oct 2026");
    expect(salida).toContain("(mejora)"); // la posición media bajó: mejora
    expect(salida).toContain("Actualizado".toLowerCase());
  });

  it("Google, Tráfico, Tendencias y GEO renderizan con datos", () => {
    expect(html(<SeccionSeo tablero={tableroEjemplo} />)).toContain("Rendimiento de «beco café»");
    expect(html(<SeccionTrafico tablero={tableroEjemplo} />)).toContain("2 min 14 s");
    expect(html(<SeccionTendencias tablero={tableroEjemplo} />)).toContain("Interés por regiones");
    expect(html(<SeccionGeo tablero={tableroEjemplo} />)).toContain("ChatGPT");
  });

  it("una sección sin fuente conectada muestra el estado vacío", () => {
    const sinFuentes: TableroCliente = {
      ...tableroEjemplo,
      seo: null,
      trafico: null,
      tendencias: null,
      geo: null,
    };
    for (const salida of [
      html(<SeccionSeo tablero={sinFuentes} />),
      html(<SeccionTrafico tablero={sinFuentes} />),
      html(<SeccionTendencias tablero={sinFuentes} />),
      html(<SeccionGeo tablero={sinFuentes} />),
    ]) {
      expect(salida).toContain("Sin conectar");
    }
  });

  it("una fuente sin actualización se marca como sin conectar", () => {
    const salida = html(
      <SeccionResumen
        tablero={{
          ...tableroEjemplo,
          actualizacion: { ...tableroEjemplo.actualizacion, geo: null },
        }}
      />,
    );
    expect(salida).toContain("GEO: sin conectar");
  });
});

describe("permisos en las secciones", () => {
  const sinFuentes: TableroCliente = {
    ...tableroEjemplo,
    seo: null,
    trafico: null,
    tendencias: null,
    geo: null,
    anuncios: null,
  };

  it("a la agencia le enlaza a Conexiones", () => {
    const salida = html(<SeccionAnuncios tablero={sinFuentes} />);
    expect(salida).toContain("Ir a Conexiones");
  });

  it("a un cliente no le muestra Conexiones y le explica que la agencia le avisará", () => {
    for (const salida of [
      html(<SeccionAnuncios tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionSeo tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionTrafico tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionTendencias tablero={sinFuentes} puedeConectar={false} />),
      html(<SeccionGeo tablero={sinFuentes} puedeConectar={false} />),
    ]) {
      expect(salida).not.toContain("Conexiones");
      expect(salida).toContain(
        "Esta fuente aún no está conectada. Tu agencia te avisará cuando esté lista.",
      );
    }
  });

  it("Resumen con resumen null no revienta y no invita a conectar a un cliente", () => {
    const salida = html(
      <SeccionResumen tablero={{ ...tableroEjemplo, resumen: null }} puedeConectar={false} />,
    );
    expect(salida).toContain("Sin conectar");
    expect(salida).not.toContain("Conexiones");
  });
});
