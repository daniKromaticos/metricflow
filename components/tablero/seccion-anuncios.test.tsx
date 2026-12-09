// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
        tablaAnuncios: [
          {
            anuncioId: "9001",
            anuncio: "Reel · Cata de especialidad",
            conjunto: "Amantes del café 25-44",
            campana: "Conversión · Cafés de especialidad",
            miniatura: null,
            miniaturaGrande: null,
            enlaces: { instagram: null, facebook: null, vistaPrevia: null },
            resultado: null,
            alcance: 61_000,
            impresiones: 210_000,
            clicsEnlace: 3_900,
            ctr: 0.0186,
            compras: 140,
          },
        ],
        tablaAnunciosDisponible: true,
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
      "Inversión",
      "Evolución mensual",
      "Campañas",
    ]) {
      expect(salida).not.toContain(oculto);
    }
    expect(salida).toContain("Reel · Cata de especialidad");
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

describe("TablaAnuncios", () => {
  const tabla = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot=tabla-anuncios]")!;
  const nombres = (c: HTMLElement) =>
    Array.from(tabla(c).querySelectorAll("tbody tr")).map(
      (tr) => tr.querySelector("th span[title]")?.textContent ?? "",
    );
  const cabeceras = (c: HTMLElement) =>
    Array.from(tabla(c).querySelectorAll("thead th")).map((th) => th.textContent?.trim());
  /** Renderiza la sección y, si hay pestañas, abre Anuncios. */
  const ver = (tablero: typeof tableroConAnuncios, puedeConectar = true) => {
    const r = render(<SeccionAnuncios tablero={tablero} puedeConectar={puedeConectar} />);
    const tab = r.queryByRole("tab", { name: "Anuncios" });
    if (tab) fireEvent.click(tab);
    return r;
  };
  const base = tableroConAnuncios.anuncios!.tablaAnuncios;

  const clienteFilas = base.map((f) => ({
    anuncioId: f.anuncioId,
    anuncio: f.anuncio,
    conjunto: f.conjunto,
    campana: f.campana,
    miniatura: f.miniatura,
    miniaturaGrande: f.miniaturaGrande,
    enlaces: f.enlaces,
    resultado: null,
    alcance: f.alcance,
    impresiones: f.impresiones,
    clicsEnlace: f.clicsEnlace,
    ctr: f.ctr,
    compras: f.compras,
  }));

  it("agencia: todas las columnas, miniatura y conjunto · campaña", () => {
    const { container } = ver(tableroConAnuncios);
    expect(cabeceras(container)).toEqual([
      "Anuncio",
      "Estado",
      "Resultados",
      "Coste por resultado",
      "Importe gastado",
      "Impresiones",
      "Alcance",
      "Clics en el enlace",
      "CTR",
      "Compras",
      "Valor de compras",
      "ROAS",
    ]);
    const img = tabla(container).querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(tabla(container).textContent).toContain("Amantes del café 25-44 · Conversión");
    expect(tabla(container).textContent).toContain("Por visita a la página de destino");
    expect(container.textContent).toContain("Ordenados por gasto en el periodo");
  });

  it("cliente: solo las columnas que llegan, sin importe, ROAS ni coste", () => {
    const tablero = conAnuncios({ tablaAnuncios: clienteFilas });
    const { container } = ver(tablero, false);
    expect(cabeceras(container)).toEqual([
      "Anuncio",
      "Impresiones",
      "Alcance",
      "Clics en el enlace",
      "CTR",
      "Compras",
    ]);
    const t = tabla(container).textContent!;
    for (const oculto of ["Importe gastado", "ROAS", "Coste por resultado", "Estado"]) {
      expect(t).not.toContain(oculto);
    }
    expect(container.textContent).toContain("Ordenados por impresiones en el periodo");
  });

  it("no disponible: muestra el aviso y no la tabla", () => {
    const { container } = ver(conAnuncios({ tablaAnuncios: [], tablaAnunciosDisponible: false }));
    expect(container.textContent).toContain("disponible solo para los periodos predefinidos");
    expect(tabla(container)).toBeNull();
  });

  it("disponible y vacía: indica que no hubo actividad", () => {
    const { container } = ver(conAnuncios({ tablaAnuncios: [] }));
    expect(container.textContent).toContain("Ningún anuncio tuvo actividad en este periodo.");
  });

  it("sin miniatura o con error al cargarla muestra el marcador", () => {
    const { container } = ver(tableroConAnuncios);
    const t = tabla(container);
    // 4 filas: 3 con URL y 1 sin miniatura.
    expect(t.querySelectorAll("img")).toHaveLength(3);
    expect(t.querySelectorAll("[data-slot=miniatura-marcador]")).toHaveLength(1);
    fireEvent.error(t.querySelector("img")!);
    expect(t.querySelectorAll("img")).toHaveLength(2);
    expect(t.querySelectorAll("[data-slot=miniatura-marcador]")).toHaveLength(2);
  });

  it("el estado nulo se muestra como guion", () => {
    const { container } = ver(tableroConAnuncios);
    expect(tabla(container).querySelector('[aria-label="Estado desconocido"]')).not.toBeNull();
    expect(tabla(container).querySelector('[aria-label="Estado: Activa"]')).not.toBeNull();
  });

  it("conserva el orden recibido y ordena por cabecera con aria-sort", () => {
    const { container } = ver(tableroConAnuncios);
    expect(nombres(container)).toEqual(base.map((f) => f.anuncio));
    const th = within(tabla(container)).getByRole("columnheader", { name: /Impresiones/ });
    expect(th.getAttribute("aria-sort")).toBe("none");
    fireEvent.click(within(th).getByRole("button"));
    expect(th.getAttribute("aria-sort")).toBe("descending");
    expect(nombres(container)[0]).toBe("Reel · Cata de especialidad");
    fireEvent.click(within(th).getByRole("button"));
    expect(th.getAttribute("aria-sort")).toBe("ascending");
    expect(nombres(container)[0]).toBe("Historia · Lanzamiento");
  });

  it("ordena por nombre de A a Z", () => {
    const { container } = ver(tableroConAnuncios);
    const th = within(tabla(container)).getByRole("columnheader", { name: /^Anuncio/ });
    fireEvent.click(within(th).getByRole("button"));
    expect(nombres(container)[0]).toBe("Carrusel · Kit V60");
  });

  it("agencia: hay pestañas Campañas y Anuncios, con Campañas activa al inicio", () => {
    const { getByRole, container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    expect(getByRole("tab", { name: "Campañas" }).getAttribute("aria-selected")).toBe("true");
    expect(getByRole("tab", { name: "Anuncios" }).getAttribute("aria-selected")).toBe("false");
    expect(tablaCampanas(container)).not.toBeNull();
    expect(tabla(container)).toBeNull();
  });

  it("cliente: sin pestañas, solo el panel Anuncios", () => {
    const tablero = conAnuncios({
      campanas: undefined,
      tablaAnuncios: clienteFilas,
    });
    const { queryAllByRole, container } = render(
      <SeccionAnuncios tablero={tablero} puedeConectar={false} />,
    );
    expect(queryAllByRole("tab")).toHaveLength(0);
    expect(tabla(container)).not.toBeNull();
  });

  it("el nombre de la campaña es un botón accesible que filtra los anuncios", () => {
    const { getByRole, container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    fireEvent.click(getByRole("button", { name: "Ver anuncios de la campaña Tráfico · Blog V60" }));
    expect(getByRole("tab", { name: "Anuncios" }).getAttribute("aria-selected")).toBe("true");
    expect(nombres(container)).toEqual(["Imagen · Guía del blog", "Historia · Lanzamiento"]);
    expect(container.textContent).toContain("Campaña: Tráfico · Blog V60");
  });

  it("Quitar filtro muestra todos los anuncios; cambiar de pestaña no lo borra", () => {
    const { getByRole, container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    fireEvent.click(
      getByRole("button", { name: "Ver anuncios de la campaña Remarketing · Carrito abandonado" }),
    );
    fireEvent.click(getByRole("tab", { name: "Campañas" }));
    fireEvent.click(getByRole("tab", { name: "Anuncios" }));
    expect(nombres(container)).toEqual(["Carrusel · Kit V60"]);
    fireEvent.click(getByRole("button", { name: /Quitar filtro/ }));
    expect(nombres(container)).toHaveLength(4);
    expect(container.textContent).not.toContain("Campaña: ");
  });

  it("campaña sin anuncios: mensaje específico", () => {
    const { getByRole, container } = render(<SeccionAnuncios tablero={tableroConAnuncios} />);
    fireEvent.click(
      getByRole("button", { name: "Ver anuncios de la campaña Reconocimiento · Lanzamiento" }),
    );
    expect(container.textContent).toContain(
      "Esta campaña no tuvo anuncios con actividad en el periodo.",
    );
  });

  it("no disponible con filtro: sigue el aviso de periodos predefinidos", () => {
    const { getByRole, container } = render(
      <SeccionAnuncios
        tablero={conAnuncios({ tablaAnuncios: [], tablaAnunciosDisponible: false })}
      />,
    );
    fireEvent.click(getByRole("button", { name: "Ver anuncios de la campaña Tráfico · Blog V60" }));
    expect(container.textContent).toContain("disponible solo para los periodos predefinidos");
  });

  describe("tarjeta flotante", () => {
    const GRANDE = "ejemplo-9001-grande.jpg";
    const abrir = (c: HTMLElement, nombre = "Reel · Cata de especialidad") => {
      const disparador = within(tabla(c)).getByRole("button", {
        name: `Ver detalle del anuncio ${nombre}`,
      });
      act(() => disparador.focus());
      return disparador;
    };
    const grande = () => document.querySelector(`img[src*="${GRANDE}"]`);

    it("la imagen grande no está en el DOM hasta abrir la tarjeta", () => {
      const { container } = ver(tableroConAnuncios);
      expect(grande()).toBeNull();
      abrir(container);
      expect(grande()).not.toBeNull();
    });

    it("el foco abre la tarjeta con imagen y detalles de la fila", async () => {
      const { container } = ver(tableroConAnuncios);
      abrir(container);
      const tarjeta = (await screen.findByText("Importe gastado", { selector: "dt" })).closest(
        "div[class*='w-[320px]']",
      )! as HTMLElement;
      const img = grande()!;
      expect(img.getAttribute("loading")).toBe("eager");
      expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
      for (const t of ["Estado", "Compras", "Impresiones", "Alcance", "CTR", "ROAS"]) {
        expect(within(tarjeta).getAllByText(t, { selector: "dt" }).length).toBeGreaterThan(0);
      }
      expect(tarjeta.textContent).toContain("Amantes del café 25-44 · Conversión");
    });

    it("el cursor la abre tras un pequeño retardo", async () => {
      const { container } = ver(tableroConAnuncios);
      const disparador = within(tabla(container)).getByRole("button", {
        name: "Ver detalle del anuncio Reel · Cata de especialidad",
      });
      fireEvent.pointerEnter(disparador, { pointerType: "mouse" });
      fireEvent.mouseEnter(disparador);
      fireEvent.pointerMove(disparador, { pointerType: "mouse" });
      fireEvent.mouseMove(disparador);
      await waitFor(() => expect(grande()).not.toBeNull(), { timeout: 2000 });
    });

    it("Escape la cierra", async () => {
      const { container } = ver(tableroConAnuncios);
      abrir(container);
      expect(grande()).not.toBeNull();
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      await waitFor(() => expect(grande()).toBeNull());
    });

    it("sin grande usa la miniatura pequeña; sin ninguna, marcador", () => {
      const filas = [
        { ...base[0]!, miniaturaGrande: null },
        { ...base[1]!, miniatura: null, miniaturaGrande: null },
      ];
      const { container } = ver(conAnuncios({ tablaAnuncios: filas }));
      abrir(container);
      expect(document.querySelector('img[src*="ejemplo-9001.jpg"][width="280"]')).not.toBeNull();
      cleanup();
      const r = ver(conAnuncios({ tablaAnuncios: [filas[1]!] }));
      abrir(r.container, "Carrusel · Kit V60");
      expect(document.querySelector("[data-slot=imagen-marcador]")).not.toBeNull();
    });

    it("cliente: la tarjeta no muestra gasto, ROAS ni estado", async () => {
      const { container } = ver(
        conAnuncios({ campanas: undefined, tablaAnuncios: clienteFilas }),
        false,
      );
      abrir(container);
      await screen.findByText("Clics en el enlace", { selector: "dt" });
      const dts = Array.from(document.querySelectorAll("dt")).map((d) => d.textContent);
      expect(dts).toEqual(["Impresiones", "Alcance", "Clics en el enlace", "CTR", "Compras"]);
    });

    describe("enlaces a la publicación", () => {
      const pie = () => document.querySelector<HTMLElement>("[data-slot=enlaces-publicacion]");
      const enlacesDe = () => Array.from(pie()?.querySelectorAll("a") ?? []);

      it("Instagram y Facebook se abren en otra pestaña, sin vista previa", () => {
        const { container } = ver(tableroConAnuncios);
        abrir(container);
        const [ig, fb] = enlacesDe();
        expect(enlacesDe()).toHaveLength(2);
        expect(ig!.textContent).toContain("Ver en Instagram");
        expect(ig!.getAttribute("href")).toBe("https://www.instagram.com/p/Cexample9001/");
        expect(fb!.textContent).toContain("Ver en Facebook");
        expect(fb!.getAttribute("href")).toBe("https://www.facebook.com/beco/posts/9001");
        for (const a of [ig!, fb!]) {
          expect(a.getAttribute("target")).toBe("_blank");
          expect(a.getAttribute("rel")).toBe("noopener noreferrer");
          expect(a.textContent).toContain("(se abre en otra pestaña)");
        }
        expect(pie()!.textContent).not.toContain("vista previa");
      });

      it("la vista previa solo aparece sin Instagram ni Facebook", () => {
        const { container } = ver(tableroConAnuncios);
        abrir(container, "Carrusel · Kit V60");
        const [vp] = enlacesDe();
        expect(enlacesDe()).toHaveLength(1);
        expect(vp!.textContent).toContain("Ver vista previa");
        expect(vp!.getAttribute("href")).toBe("https://fb.me/ejemplo9002");
        expect(vp!.getAttribute("rel")).toBe("noopener noreferrer");
      });

      it("sin enlaces no se pinta nada", () => {
        const { container } = ver(tableroConAnuncios);
        abrir(container, "Imagen · Guía del blog");
        expect(screen.getByText("Impresiones", { selector: "dt" })).toBeTruthy();
        expect(pie()).toBeNull();
      });

      it("el cliente también ve los enlaces", () => {
        const { container } = ver(
          conAnuncios({ campanas: undefined, tablaAnuncios: clienteFilas }),
          false,
        );
        abrir(container);
        expect(enlacesDe().map((a) => a.textContent)).toEqual([
          "Ver en Instagram(se abre en otra pestaña)",
          "Ver en Facebook(se abre en otra pestaña)",
        ]);
      });

      // Eventos nativos: Base UI escucha mouseenter/mouseleave directamente en el DOM.
      const nativo = (el: Element, tipo: string, rel: Element | null = null) =>
        el.dispatchEvent(
          new MouseEvent(tipo, {
            bubbles: tipo === "mousemove",
            relatedTarget: rel,
            clientX: 5,
            clientY: 5,
          }),
        );
      const abrirConCursor = async (c: HTMLElement) => {
        const disparador = within(tabla(c)).getByRole("button", {
          name: "Ver detalle del anuncio Reel · Cata de especialidad",
        });
        act(() => {
          nativo(disparador, "pointerenter");
          nativo(disparador, "mouseenter");
          nativo(disparador, "mousemove");
        });
        await waitFor(() => expect(grande()).not.toBeNull(), { timeout: 2000 });
        return disparador;
      };

      it("al salir del disparador sin entrar en la tarjeta, se cierra", async () => {
        const { container } = ver(tableroConAnuncios);
        const disparador = await abrirConCursor(container);
        act(() => {
          nativo(disparador, "mouseleave", document.body);
          nativo(disparador, "pointerleave", document.body);
          nativo(document.body, "mousemove");
        });
        await waitFor(() => expect(grande()).toBeNull(), { timeout: 2000 });
      });

      it("la tarjeta sigue abierta al pasar el cursor del disparador a ella", async () => {
        const { container } = ver(tableroConAnuncios);
        const disparador = await abrirConCursor(container);
        const tarjeta = screen
          .getByText("Importe gastado", { selector: "dt" })
          .closest("[data-slot=popover-content]")! as HTMLElement;
        act(() => {
          nativo(disparador, "mouseleave", tarjeta);
          nativo(tarjeta, "pointerenter", disparador);
          nativo(tarjeta, "mouseenter", disparador);
        });
        await new Promise((r) => setTimeout(r, 600));
        expect(grande()).not.toBeNull();
        expect(pie()).not.toBeNull();
      });
    });
  });
});

describe("TablaAnuncios: rango personalizado, variación y motivos", () => {
  const tabla = (c: HTMLElement) => c.querySelector<HTMLElement>("[data-slot=tabla-anuncios]")!;
  const ver = (tablero: typeof tableroConAnuncios) => {
    const r = render(<SeccionAnuncios tablero={tablero} />);
    const tab = r.queryByRole("tab", { name: "Anuncios" });
    if (tab) fireEvent.click(tab);
    return r;
  };
  const base = tableroConAnuncios.anuncios!.tablaAnuncios;
  const sinVar = {
    resultados: null,
    costePorResultado: null,
    gasto: null,
    impresiones: null,
    clicsEnlace: null,
    ctr: null,
    compras: null,
    valorCompras: null,
    roas: null,
  };
  const AVISO = "El alcance no se puede sumar por días";

  it("alcance null: guion con aviso accesible y los null van al final al ordenar", () => {
    const filas = base.map((f, i) => (i === 0 ? { ...f, alcance: null } : f));
    const { container } = ver(conAnuncios({ tablaAnuncios: filas }));
    expect(within(tabla(container)).getAllByTitle(new RegExp(AVISO))).toHaveLength(1);
    expect(tabla(container).textContent).toContain(AVISO);
    const th = within(tabla(container)).getByRole("columnheader", { name: /Alcance/ });
    const nombres = () =>
      Array.from(tabla(container).querySelectorAll("tbody tr")).map(
        (tr) => tr.querySelector("th span[title]")?.textContent,
      );
    fireEvent.click(within(th).getByRole("button"));
    expect(nombres().at(-1)).toBe(base[0]!.anuncio);
    fireEvent.click(within(th).getByRole("button"));
    expect(nombres().at(-1)).toBe(base[0]!.anuncio);
  });

  it("variación positiva y negativa con su leyenda", () => {
    const filas = [
      { ...base[0]!, variacion: { ...sinVar, impresiones: 0.123, clicsEnlace: -0.05 } },
      ...base.slice(1),
    ];
    const { container } = ver(conAnuncios({ tablaAnuncios: filas }));
    const t = tabla(container);
    const sube = within(t).getByText(/\+12,3/);
    const baja = within(t).getByText(/-5/);
    expect(sube.closest("span.text-exito")).not.toBeNull();
    expect(baja.closest("span.text-destructive")).not.toBeNull();
    expect(t.textContent).toContain("(mejora)");
    expect(t.textContent).toContain("(empeora)");
    expect(container.textContent).toContain("Variación vs. periodo anterior");
  });

  it("coste por resultado: mejor si baja", () => {
    const filas = [
      { ...base[0]!, variacion: { ...sinVar, costePorResultado: -0.1 } },
      ...base.slice(1),
    ];
    const { container } = ver(conAnuncios({ tablaAnuncios: filas }));
    const v = within(tabla(container)).getByText(/-10/);
    expect(v.closest("span.text-exito")).not.toBeNull();
  });

  it("sin variación no hay leyenda ni flechas", () => {
    const { container } = ver(tableroConAnuncios);
    expect(container.textContent).not.toContain("vs. periodo anterior");
    const filas = base.map((f) => ({ ...f, variacion: sinVar }));
    cleanup();
    const r = ver(conAnuncios({ tablaAnuncios: filas }));
    expect(r.container.textContent).not.toContain("vs. periodo anterior");
  });

  it("cliente: la variación de gasto no aparece", () => {
    const filas = base.map((f) => ({
      anuncioId: f.anuncioId,
      anuncio: f.anuncio,
      conjunto: f.conjunto,
      campana: f.campana,
      miniatura: f.miniatura,
      miniaturaGrande: f.miniaturaGrande,
      enlaces: f.enlaces,
      resultado: null,
      alcance: f.alcance,
      impresiones: f.impresiones,
      clicsEnlace: f.clicsEnlace,
      ctr: f.ctr,
      compras: f.compras,
      variacion: {
        resultados: null,
        impresiones: 0.2,
        clicsEnlace: null,
        ctr: null,
        compras: null,
      },
    }));
    const { container } = render(
      <SeccionAnuncios
        tablero={conAnuncios({ campanas: undefined, tablaAnuncios: filas })}
        puedeConectar={false}
      />,
    );
    const t = tabla(container).textContent!;
    expect(t).toContain("+20");
    expect(t).not.toContain("Importe gastado");
    expect(tabla(container).querySelectorAll("tbody .text-exito")).toHaveLength(filas.length);
  });

  describe("motivos sin tabla", () => {
    const sin = (extra: Partial<NonNullable<typeof tableroConAnuncios.anuncios>>) =>
      conAnuncios({ tablaAnuncios: [], tablaAnunciosDisponible: false, ...extra });

    it("rango_largo", () => {
      const { container } = ver(sin({ motivoSinTablaAnuncios: "rango_largo" }));
      expect(container.textContent).toContain(
        "La tabla por anuncio admite rangos de hasta 60 días. Elige un rango más corto.",
      );
    });

    it("fuera_de_cobertura con y sin cobertura", () => {
      const { container } = ver(
        sin({
          motivoSinTablaAnuncios: "fuera_de_cobertura",
          coberturaAnunciosDiario: { desde: "2026-08-07", hasta: "2026-12-04" },
        }),
      );
      expect(container.textContent).toContain(
        "La tabla por anuncio guarda solo los últimos 120 días (del 7 ago al 4 dic).",
      );
      cleanup();
      const r = ver(
        sin({ motivoSinTablaAnuncios: "fuera_de_cobertura", coberturaAnunciosDiario: null }),
      );
      expect(r.container.textContent).toContain("guarda solo los últimos 120 días.");
      expect(r.container.textContent).not.toContain("(del");
    });

    it("sin_historico_diario: agencia y cliente", () => {
      const { container } = ver(sin({ motivoSinTablaAnuncios: "sin_historico_diario" }));
      expect(container.textContent).toContain(
        "Aún no hay histórico diario por anuncio. Vuelve a sincronizar Meta Ads desde Conexiones.",
      );
      cleanup();
      const r = render(
        <SeccionAnuncios
          tablero={sin({
            motivoSinTablaAnuncios: "sin_historico_diario",
            campanas: undefined,
            presupuestoVisible: false,
          })}
          puedeConectar={false}
        />,
      );
      expect(r.container.textContent).toContain("Aún no hay datos por anuncio para este periodo.");
      expect(r.container.textContent).not.toContain("sincronizar");
    });

    it("sin_sincronizar o ausente: el mensaje de periodos predefinidos", () => {
      for (const m of ["sin_sincronizar", undefined] as const) {
        const { container } = ver(sin({ motivoSinTablaAnuncios: m }));
        expect(container.textContent).toContain("disponible solo para los periodos predefinidos");
        cleanup();
      }
    });
  });
});
