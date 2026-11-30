import type { DriveStep } from "driver.js";

/** Un paso del tour: sin `elemento`, el popover va centrado. */
export type PasoTour = { elemento?: string; texto: string };

/** Pasos del recorrido de bienvenida, en orden. Cada `elemento` es un `data-tour="…"`. */
export function pasosTour(nombreCliente: string): PasoTour[] {
  return [
    {
      texto: `¡Bienvenido a tu panel, ${nombreCliente}! En un minuto te enseñamos a leer tus resultados.`,
    },
    {
      elemento: "periodo",
      texto:
        "Elige qué periodo ver: últimos 7, 28 o 90 días, este mes, el mes pasado o un rango propio en el calendario. Todo el panel se actualiza.",
    },
    {
      elemento: "comparacion",
      texto:
        "Cada cifra se compara con el periodo anterior de la misma duración, para que veas si vas mejor o peor.",
    },
    {
      elemento: "pestanas",
      texto:
        "Estas pestañas llevan al detalle de cada fuente: tráfico, anuncios, posicionamiento y más.",
    },
    {
      elemento: "grupo-anuncios",
      texto: "Anuncios en Meta: lo invertido en Facebook e Instagram y lo que generó.",
    },
    {
      elemento: "grupo-trafico",
      texto:
        "Tráfico web: cuántas personas visitan tu web y cuántas llegan desde Google sin anuncios.",
    },
    {
      elemento: "grupo-ecommerce",
      texto:
        "Tienda online: el camino de compra, desde ver un producto hasta completar el pedido, y los ingresos.",
    },
    {
      elemento: "grupo-seo",
      texto:
        "Google: cuántas veces apareces en los resultados de búsqueda y cuántos clics recibes.",
    },
    {
      elemento: "ayuda",
      texto: "¿Dudas con una cifra? Toca este icono y verás qué mide y de dónde sale el dato.",
    },
    {
      elemento: "aprox",
      texto:
        '"aprox." indica un valor estimado: algunas plataformas no dan el total exacto para todos los periodos.',
    },
    {
      elemento: "ver-recorrido",
      texto: "Puedes repetir este recorrido cuando quieras desde aquí.",
    },
  ];
}

/**
 * Pasos listos para driver.js, descartando los que apuntan a un elemento que no está en el DOM
 * (al cliente se le ocultan los grupos sin datos, la agencia ve pestañas y el cliente no, y
 * «aprox.» puede no aparecer). Se usa el primer elemento que coincida.
 */
export function pasosPresentes(
  pasos: readonly PasoTour[],
  raiz: ParentNode = document,
): DriveStep[] {
  const resultado: DriveStep[] = [];
  for (const paso of pasos) {
    if (!paso.elemento) {
      resultado.push({ popover: { description: paso.texto } });
      continue;
    }
    const el = raiz.querySelector(`[data-tour="${paso.elemento}"]`);
    if (el) resultado.push({ element: el, popover: { description: paso.texto } });
  }
  return resultado;
}

/** ¿Ya cargó el contenido del Resumen (algún grupo o el estado vacío)? */
export function resumenCargado(raiz: ParentNode = document): boolean {
  return raiz.querySelector('[data-tour^="grupo-"], [data-tour="resumen-vacio"]') !== null;
}
