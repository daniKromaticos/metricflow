// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { tableroConAnuncios } from "./__fixtures__/anuncios-ejemplo";
import { tableroEjemplo } from "./__fixtures__/tablero-ejemplo";
import { SeccionAnuncios } from "./seccion-anuncios";

afterEach(cleanup);

const html = (nodo: React.ReactElement) => renderToStaticMarkup(nodo).replace(/&nbsp;| /g, " ");

const conAnuncios = (cambios: Partial<NonNullable<typeof tableroConAnuncios.anuncios>>) => ({
  ...tableroConAnuncios,
  anuncios: { ...tableroConAnuncios.anuncios!, ...cambios },
});

const tablaCampanas = (c: HTMLElement) =>
  c.querySelector<HTMLElement>("[data-slot=tabla-campanas]")!;

/** Nombres de campaña en el orden en que aparecen en el cuerpo de la tabla. */
function ordenFilas(contenedor: HTMLElement): string[] {
  const tabla = tablaCampanas(contenedor);
  return Array.from(tabla.querySelectorAll("tbody tr")).map(
    (tr) => tr.querySelector("th")?.textContent ?? "",
  );
}

describe("SeccionAnuncios (render en servidor con la fixture)", () => {
  it("vista de cliente: solo alcance, impresiones y clics, sin inversión, gráficos ni campañas", () => {
    const k = tableroConAnuncios.anuncios!.kpis;
    const tablero = {
      ...tableroConAnuncios,
      anuncios: {
        moneda: tableroConAnuncios.anuncios!.moneda,
        kpis: { alcance: k.alcance, impresiones: k.impresiones, clicsEnlace: k.clicsEnlace },
        presupuestoVisible: false,
      },
    };
    const salida = html(<SeccionAnuncios tablero={tablero} puedeConectar={false} />);
    expect(salida).toContain(k.alcance.etiqueta);
    expect(salida).toContain(k.impresiones.etiqueta);
    expect(salida).toContain(k.clicsEnlace.etiqueta);
    for (const oculto of [
      "Gasto",
      "ROAS",
      "Coste por compra",
      "CPM",
      "CTR",
      "Inversión",
      "Evolución mensual",
      "Campañas",
    ]) {
      expect(salida).not.toContain(oculto);
    }
  });

  it("con datos muestra KPI, gráficos y tabla de campañas", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    expect(salida).toContain("ROAS");
    expect(salida).toContain("Coste por compra");
    expect(salida).toContain("Evolución mensual");
    expect(salida).toContain("Conversión · Cafés de especialidad");
    expect(salida).toContain("Meta Ads");
  });

  it("muestra las 14 columnas con la etiqueta del resultado debajo de la cifra", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    for (const titulo of [
      "Estado",
      "Campaña",
      "Resultados",
      "Coste por resultado",
      "Presupuesto",
      "Importe gastado",
      "Impresiones",
      "Alcance",
      "Tasa de resultados",
      "Clics (todos)",
      "Clics en el enlace",
      "CTR (todos)",
      "Visitas al perfil de Instagram",
      "Visitas a la página de destino",
    ]) {
      expect(salida).toContain(titulo);
    }
    expect(salida).toContain("Por visita a la página de destino");
    expect(salida).toContain('scope="col"');
  });

  it("presenta los tres tipos de presupuesto", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    expect(salida).toContain("Diario");
    expect(salida).toContain("Duración total");
    expect(salida).toContain("Con el presupuesto del conjunto de anuncios");
  });

  it("el estado es texto con aria-label y no hay interruptores", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    for (const texto of ["Activa", "En pausa", "Archivada", "Con problemas"]) {
      expect(salida).toContain(`aria-label="Estado: ${texto}"`);
    }
    expect(salida).not.toContain('role="switch"');
    expect(salida).not.toContain('type="checkbox"');
  });

  it("presupuestoVisible=false oculta la columna de presupuesto", () => {
    const salida = html(<SeccionAnuncios tablero={conAnuncios({ presupuestoVisible: false })} />);
    expect(salida).not.toContain(">Presupuesto<");
    expect(salida).not.toContain("Duración total");
  });

  it("la fila de totales indica «Conversiones múltiples» si no hay resultado común", () => {
    const { container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    const pie = container.querySelector("tfoot")!;
    expect(pie.textContent).toContain("Resultados de 5 campañas");
    expect(pie.textContent).toContain("Gasto total");
    expect(pie.textContent).toContain("Personas");
    expect(pie.textContent).toContain("Por impresiones");
    expect(pie.textContent?.match(/Conversiones múltiples/g)).toHaveLength(2);
  });

  it("con resultado común los totales muestran el valor y su etiqueta", () => {
    const totales = {
      ...tableroConAnuncios.anuncios!.totalesCampanas!,
      resultado: { tipo: "x", etiqueta: "Compras", etiquetaCoste: "Por compra" },
      resultados: 312,
      costePorResultado: 4000,
    };
    const { container } = render(
      <SeccionAnuncios tablero={conAnuncios({ totalesCampanas: totales })} />,
    );
    const pie = container.querySelector("tfoot")!;
    expect(pie.textContent).not.toContain("Conversiones múltiples");
    expect(pie.textContent).toContain("312");
    expect(pie.textContent).toContain("Por compra");
  });

  it("sin totalesCampanas no hay fila de totales", () => {
    const salida = html(<SeccionAnuncios tablero={conAnuncios({ totalesCampanas: undefined })} />);
    expect(salida).not.toContain("<tfoot");
  });

  it("los valores nulos de una campaña se muestran como guion", () => {
    const salida = html(<SeccionAnuncios tablero={tableroConAnuncios} />);
    // Campaña sin actividad: sin estado, presupuesto ni resultado.
    const fila = salida.split("Reconocimiento · Lanzamiento").at(-1)!.split("</tr>")[0]!;
    expect(fila.match(/—/g)!.length).toBeGreaterThanOrEqual(6);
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
  });

  it("sin campañas muestra el estado vacío de la tabla", () => {
    const salida = html(<SeccionAnuncios tablero={conAnuncios({ campanas: [] })} />);
    expect(salida).toContain("Ninguna campaña tuvo actividad");
  });
});

describe("TablaCampanas: orden al hacer clic", () => {
  const inicial = [
    "Conversión · Cafés de especialidad",
    "Remarketing · Carrito abandonado",
    "Tráfico · Blog V60",
    "Reconocimiento · Lanzamiento",
    "Campaña antigua · Navidad 2025",
  ];
  const nulosAlcance = ["Remarketing · Carrito abandonado", "Reconocimiento · Lanzamiento"];

  it("conserva el orden recibido y ordena por columna alternando asc/desc", () => {
    const { container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    expect(ordenFilas(container)).toEqual(inicial);

    const th = within(tablaCampanas(container)).getByRole("columnheader", { name: /Impresiones/ });
    expect(th.getAttribute("aria-sort")).toBe("none");

    fireEvent.click(within(th).getByRole("button"));
    expect(th.getAttribute("aria-sort")).toBe("descending");
    expect(ordenFilas(container)[0]).toBe("Conversión · Cafés de especialidad");

    fireEvent.click(within(th).getByRole("button"));
    expect(th.getAttribute("aria-sort")).toBe("ascending");
    // La campaña sin actividad (0 impresiones) sube al principio en ascendente.
    expect(ordenFilas(container)[0]).toBe("Reconocimiento · Lanzamiento");
  });

  it("los nulos van siempre al final, en ascendente y en descendente", () => {
    const { container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    const th = within(tablaCampanas(container)).getByRole("columnheader", { name: /Alcance/ });
    const boton = within(th).getByRole("button");

    fireEvent.click(boton); // descendente
    let filas = ordenFilas(container);
    expect(filas.slice(-2).sort()).toEqual([...nulosAlcance].sort());
    expect(filas[0]).toBe("Conversión · Cafés de especialidad");

    fireEvent.click(boton); // ascendente
    filas = ordenFilas(container);
    expect(filas.slice(-2).sort()).toEqual([...nulosAlcance].sort());
    expect(filas[0]).toBe("Campaña antigua · Navidad 2025");
  });

  it("ordena por nombre de campaña de A a Z", () => {
    const { container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    const th = within(tablaCampanas(container)).getByRole("columnheader", { name: /^Campaña/ });
    fireEvent.click(within(th).getByRole("button"));
    expect(ordenFilas(container)[0]).toBe("Campaña antigua · Navidad 2025");
  });
});

describe("Hardening y totales sin resultado común", () => {
  const totalesBase = () => tableroConAnuncios.anuncios!.totalesCampanas!;

  it("presupuestoVisible ausente oculta la columna de presupuesto", () => {
    const salida = html(
      <SeccionAnuncios tablero={conAnuncios({ presupuestoVisible: undefined })} />,
    );
    expect(salida).not.toContain(">Presupuesto<");
    expect(salida).not.toContain("Duración total");
  });

  it("sin resultado y sin mezcla (mixto=false) muestra guion sin subtexto", () => {
    const totales = {
      ...totalesBase(),
      resultado: null,
      resultados: null,
      costePorResultado: null,
      mixto: false,
    };
    const { container } = render(
      <SeccionAnuncios tablero={conAnuncios({ totalesCampanas: totales })} />,
    );
    const pie = container.querySelector("tfoot")!;
    expect(pie.textContent).not.toContain("Conversiones múltiples");
  });

  it("mixto=true muestra «Conversiones múltiples» en Resultados y Coste por resultado", () => {
    const totales = {
      ...totalesBase(),
      resultado: null,
      resultados: null,
      costePorResultado: null,
      mixto: true,
    };
    const { container } = render(
      <SeccionAnuncios tablero={conAnuncios({ totalesCampanas: totales })} />,
    );
    expect(
      container.querySelector("tfoot")!.textContent?.match(/Conversiones múltiples/g),
    ).toHaveLength(2);
  });
});
