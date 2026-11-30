/** Nota que acompaña a un valor aproximado (la usan la marca «aprox.» y la ayuda). */
export const TEXTO_APROXIMADO =
  "Valor estimado: Google Analytics y Meta no dan este total exacto para este periodo.";

/**
 * Qué mide cada indicador, por `grupo.clave` → `kpi.clave` del Resumen. Una clave que no esté
 * aquí no muestra el icono de ayuda.
 */
export const AYUDA_KPIS: Record<string, Record<string, string>> = {
  anuncios: {
    gasto: "Importe invertido en anuncios de Meta (Facebook e Instagram) en el periodo.",
    resultados:
      "Acciones que buscaban conseguir las campañas (por ejemplo, compras), según las registra Meta.",
    costePorResultado: "Gasto dividido entre resultados: lo que costó, de media, cada resultado.",
    roas: "Retorno de la inversión publicitaria: ingresos por compras atribuidas a los anuncios divididos entre el gasto. Un 4 significa que por cada 1 invertido volvieron 4.",
    alcance: "Personas distintas que vieron al menos un anuncio.",
  },
  trafico: {
    usuarios: "Personas distintas que visitaron la web (Google Analytics).",
    sesiones: "Visitas a la web. Una misma persona puede hacer varias.",
    usuariosNuevos: "Personas que visitaron la web por primera vez.",
    usuariosOrganicos: "Personas que llegaron desde buscadores sin anuncios (Google, Bing…).",
    sesionesOrganicas: "Visitas que llegaron desde buscadores sin anuncios.",
  },
  ecommerce: {
    vistasProducto: "Veces que se vio la ficha de un producto.",
    agregadosCarrito: "Veces que se añadió un producto al carrito.",
    agregadosFavoritos: "Veces que se guardó un producto en favoritos.",
    iniciosCheckout: "Veces que alguien empezó el proceso de pago.",
    compras: "Pedidos completados en la web.",
    ingresos:
      "Facturación de las compras registradas en Google Analytics (ya descuenta los reembolsos).",
    tasaConversion:
      "Porcentaje de visitas que terminaron en compra (compras divididas entre sesiones).",
  },
  seo: {
    clicsOrganicos: "Clics desde los resultados de Google hacia la web (Search Console).",
    impresiones: "Veces que la web apareció en los resultados de Google.",
    ctr: "Porcentaje de apariciones en Google que terminaron en clic.",
    posicionMedia:
      "Posición media en los resultados de Google. Cuanto más baja, mejor (1 es el primer resultado).",
  },
};

/** Texto de ayuda de un indicador, o undefined si no hay. */
export function ayudaDe(grupo: string, clave: string | undefined): string | undefined {
  if (!clave) return undefined;
  const g = AYUDA_KPIS[grupo];
  return g && Object.hasOwn(g, clave) ? g[clave] : undefined;
}
