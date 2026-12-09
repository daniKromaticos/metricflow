import type { Kpi, KpiResumen, SerieMensual, SeriePeriodo, TableroCliente } from "@/lib/contracts";

/**
 * Fixture de TableroCliente para desarrollar y testear la UI sin lib/rules ni lib/sources.
 * Cliente ficticio "BECO (demo)". Los números son inventados pero coherentes entre sí.
 * Hace el papel de lib/rules: aquí SÍ se calculan variaciones, porque es el dato de entrada.
 */

const MESES = [
  "2025-12",
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
  "2026-11",
];

function kpi(
  etiqueta: string,
  valor: number,
  anterior: number | null,
  formato: Kpi["formato"],
  mejorSiBaja = false,
): Kpi {
  const variacion = anterior ? (valor - anterior) / anterior : null;
  return { etiqueta, valor, anterior, variacion, formato, mejorSiBaja };
}

/** KPI del Resumen: un Kpi con su clave estable dentro del grupo. */
function kpiR(
  clave: string,
  etiqueta: string,
  valor: number,
  anterior: number | null,
  formato: Kpi["formato"],
  mejorSiBaja = false,
): KpiResumen {
  return { clave, ...kpi(etiqueta, valor, anterior, formato, mejorSiBaja) };
}

/** Serie de 12 meses con crecimiento suave y algo de ruido determinista; el último mes es parcial. */
function serie(
  clave: string,
  etiqueta: string,
  formato: SerieMensual["formato"],
  inicio: number,
  fin: number,
  decimales = 0,
): SerieMensual {
  const factor = 10 ** decimales;
  return {
    clave,
    etiqueta,
    formato,
    puntos: MESES.map((mes, i) => {
      const t = i / (MESES.length - 1);
      const ruido = Math.sin(i * 2.1 + inicio) * 0.04;
      let valor = (inicio + (fin - inicio) * t) * (1 + ruido);
      if (i === MESES.length - 1 && formato !== "porcentaje" && formato !== "posicion") {
        valor *= 0.8; // mes en curso: incompleto
      }
      return { mes, valor: Math.round(valor * factor) / factor };
    }),
  };
}

/** Serie mensual del fixture convertida al formato por periodo (granularidad mes). */
function seriePeriodo(...args: Parameters<typeof serie>): SeriePeriodo {
  const { clave, etiqueta, formato, puntos } = serie(...args);
  return {
    clave,
    etiqueta,
    formato,
    granularidad: "mes",
    puntos: puntos.map((p) => ({ x: p.mes, valor: p.valor })),
    parcial: puntos.at(-1)?.mes,
  };
}

const PAGINAS_GSC = [
  ["https://www.beco.example/", 2140, 41800, 4.2],
  ["https://www.beco.example/cafes/etiopia", 1320, 18900, 3.1],
  ["https://www.beco.example/cafes/colombia-huila", 980, 15200, 5.4],
  ["https://www.beco.example/blog/como-preparar-v60", 870, 26400, 8.7],
  ["https://www.beco.example/blog/diferencia-arabica-robusta", 640, 22100, 9.9],
  ["https://www.beco.example/suscripcion", 520, 7800, 6.2],
  ["https://www.beco.example/cafeteras/prensa-francesa", 410, 9400, 11.3],
  ["https://www.beco.example/tostadores", 260, 5100, 12.8],
] as const;

const palabra = (
  consulta: string,
  clics: number,
  impresiones: number,
  posicion: number,
  variacionPosicion: number | null,
  indicesUrl: number[],
) => ({
  consulta,
  clics,
  impresiones,
  ctr: clics / impresiones,
  posicion,
  variacionPosicion,
  urlPrincipal: PAGINAS_GSC[indicesUrl[0] ?? 0]![0],
  serie: [
    serie("clics", "Clics", "entero", clics / 14, clics / 3.2),
    serie("posicion", "Posición media", "posicion", posicion + 2.5, posicion, 1),
  ],
  urls: indicesUrl.map((i, orden) => ({
    url: PAGINAS_GSC[i]![0],
    clics: Math.round(clics / (orden + 1.4)),
    impresiones: Math.round(impresiones / (orden + 1.2)),
    posicion: Math.round((posicion + orden * 2.3) * 10) / 10,
  })),
});

const interes = (valoresBase: [number, number, number]) =>
  Array.from({ length: 20 }, (_, i) => {
    const fecha = new Date(Date.UTC(2026, 6, 6 + i * 7)).toISOString().slice(0, 10);
    const v = (base: number, fase: number) =>
      Math.max(5, Math.min(100, Math.round(base + 14 * Math.sin(i / 2.2 + fase) + i * 0.6)));
    return {
      fecha,
      valores: {
        "café de especialidad": v(valoresBase[0], 0),
        "café de filtro": v(valoresBase[1], 1.5),
        "granos de café": v(valoresBase[2], 3),
      },
    };
  });

export const tableroEjemplo: TableroCliente = {
  cliente: { nombre: "BECO (demo)", slug: "beco-demo" },
  periodo: {
    desde: "2026-10-29",
    hasta: "2026-11-25",
    anteriorDesde: "2026-10-01",
    anteriorHasta: "2026-10-28",
    mesParcial: "2026-11",
  },
  actualizacion: {
    gsc: "2026-11-26T09:15:00.000Z",
    ga4: "2026-11-26T09:20:00.000Z",
    trends: "2026-11-24T06:00:00.000Z",
    geo: "2026-11-25T22:40:00.000Z",
  },
  esDemo: true,
  resumen: {
    grupos: [
      {
        clave: "anuncios",
        titulo: "Anuncios (Meta Ads)",
        moneda: "ARS",
        conectado: true,
        kpis: [
          kpiR("alcance", "Alcance", 482_000, 455_000, "entero"),
          kpiR("impresiones", "Impresiones", 612_400, 566_900, "entero"),
          kpiR("clicsEnlace", "Clics en el enlace", 9840, 8750, "entero"),
        ],
      },
      {
        clave: "trafico",
        titulo: "Tráfico web (GA4)",
        moneda: "ARS",
        conectado: true,
        kpis: [
          kpiR("usuarios", "Usuarios", 14250, 13100, "entero"),
          kpiR("sesiones", "Sesiones", 19800, 18400, "entero"),
          kpiR("usuariosOrganicos", "Usuarios orgánicos", 6180, 5920, "entero"),
          kpiR("sesionesOrganicas", "Sesiones orgánicas", 7940, 7610, "entero"),
        ],
      },
      {
        clave: "ecommerce",
        titulo: "Ecommerce (GA4)",
        moneda: "ARS",
        conectado: true,
        kpis: [
          kpiR("vistasProducto", "Vistas de producto", 31200, 28900, "entero"),
          kpiR("agregadosCarrito", "Agregados al carrito", 2140, 1890, "entero"),
          kpiR("agregadosFavoritos", "Agregados a favoritos", 0, 0, "entero"),
          kpiR("iniciosCheckout", "Inicios de checkout", 980, 870, "entero"),
          kpiR("compras", "Compras", 412, 361, "entero"),
          kpiR("ingresos", "Ingresos", 9480000, 8120000, "moneda"),
        ],
      },
      {
        clave: "seo",
        titulo: "Posicionamiento en Google",
        moneda: null,
        conectado: true,
        kpis: [
          kpiR("clicsOrganicos", "Clics orgánicos", 8420, 7390, "entero"),
          kpiR("impresiones", "Impresiones", 186500, 171200, "entero"),
          kpiR("ctr", "CTR", 0.0451, 0.0432, "porcentaje"),
          kpiR("posicionMedia", "Posición media", 7.3, 8.1, "posicion", true),
        ],
      },
    ],
    evolucion: [
      serie("clics", "Clics orgánicos", "entero", 5200, 9300),
      serie("impresiones", "Impresiones", "entero", 128000, 205000),
      serie("sesiones", "Sesiones orgánicas", "entero", 5600, 8700),
      serie("visibilidad", "Visibilidad en IA", "porcentaje", 0.21, 0.38, 3),
    ],
  },
  seo: {
    kpis: {
      clics: kpi("Clics", 8420, 7390, "entero"),
      impresiones: kpi("Impresiones", 186500, 171200, "entero"),
      ctr: kpi("CTR", 0.0451, 0.0432, "porcentaje"),
      posicionMedia: kpi("Posición media", 7.3, 8.1, "posicion", true),
    },
    evolucion: [
      serie("clics", "Clics", "entero", 5200, 9300),
      serie("impresiones", "Impresiones", "entero", 128000, 205000),
      serie("ctr", "CTR", "porcentaje", 0.039, 0.046, 4),
      serie("posicion", "Posición media", "posicion", 9.4, 7.3, 1),
    ],
    palabrasClave: [
      palabra("beco café", 1840, 6100, 1.3, -0.1, [0]),
      palabra("café de especialidad", 920, 24800, 4.8, -1.2, [0, 1]),
      palabra("café etiopía", 740, 9300, 2.9, -0.4, [1, 0]),
      palabra("como preparar v60", 610, 21900, 8.4, -2.0, [3]),
      palabra("café colombiano huila", 520, 7800, 5.1, 0.3, [2, 0]),
      palabra("diferencia arábica robusta", 470, 18200, 9.7, -0.8, [4]),
      palabra("suscripción de café", 390, 5200, 6.0, null, [5, 0]),
      palabra("prensa francesa", 310, 8700, 11.2, 1.1, [6]),
      palabra("tostadores de café cerca", 220, 4300, 12.5, 0.6, [7]),
      palabra("café en grano online", 190, 9900, 14.8, -3.1, [0, 2]),
      palabra("granos de café etiopía", 160, 2900, 5.7, -0.2, [1]),
      palabra("beco tostadores", 140, 480, 1.8, 0, [7]),
    ],
    paginas: PAGINAS_GSC.map(([url, clics, impresiones, posicion]) => ({
      url,
      clics,
      impresiones,
      ctr: clics / impresiones,
      posicion,
    })),
    paises: [
      { pais: "arg", clics: 3320, impresiones: 71400 },
      { pais: "esp", clics: 1980, impresiones: 44200 },
      { pais: "mex", clics: 1240, impresiones: 29800 },
      { pais: "chl", clics: 690, impresiones: 14500 },
      { pais: "col", clics: 540, impresiones: 11900 },
      { pais: "ury", clics: 310, impresiones: 6700 },
      { pais: "usa", clics: 220, impresiones: 5100 },
      { pais: "xyz", clics: 120, impresiones: 2900 },
    ],
    dispositivos: [
      { dispositivo: "MOBILE", clics: 5010, impresiones: 118000, proporcion: 0.595 },
      { dispositivo: "DESKTOP", clics: 3050, impresiones: 61000, proporcion: 0.362 },
      { dispositivo: "TABLET", clics: 360, impresiones: 7500, proporcion: 0.043 },
    ],
  },
  trafico: {
    moneda: "ARS",
    kpis: {
      usuarios: kpi("Usuarios", 14250, 13100, "entero"),
      sesiones: kpi("Sesiones", 19800, 18400, "entero"),
      usuariosNuevos: kpi("Usuarios nuevos", 9120, 8650, "entero"),
      sesionesOrganicas: kpi("Sesiones orgánicas", 7940, 7610, "entero"),
      tiempoInteraccionMedio: kpi("Tiempo de interacción medio", 134, 141, "duracion"),
      conversiones: kpi("Conversiones", 412, 361, "entero"),
      ingresos: kpi("Ingresos", 9480000, 8120000, "moneda"),
      vistasProducto: kpi("Vistas de producto", 31200, 28900, "entero"),
      agregadosCarrito: kpi("Agregados al carrito", 2140, 1890, "entero"),
      agregadosFavoritos: kpi("Agregados a favoritos", 0, 0, "entero"),
      iniciosCheckout: kpi("Inicios de checkout", 980, 870, "entero"),
      compras: kpi("Compras", 412, 361, "entero"),
      tasaConversion: kpi("Tasa de conversión", 0.0208, 0.0196, "porcentaje"),
    },
    evolucion: [
      seriePeriodo("usuarios", "Usuarios", "entero", 9800, 15200),
      seriePeriodo("sesiones", "Sesiones", "entero", 13200, 21400),
      seriePeriodo("conversiones", "Conversiones", "entero", 260, 440),
      seriePeriodo("ingresos", "Ingresos", "moneda", 5200000, 10100000),
    ],
    canales: [
      { canal: "Búsqueda orgánica", sesiones: 7940, proporcion: 0.401 },
      { canal: "Directo", sesiones: 4420, proporcion: 0.223 },
      { canal: "Redes sociales", sesiones: 3130, proporcion: 0.158 },
      { canal: "Email", sesiones: 2260, proporcion: 0.114 },
      { canal: "Referidos", sesiones: 1230, proporcion: 0.062 },
      { canal: "Búsqueda de pago", sesiones: 820, proporcion: 0.041 },
    ],
    paginas: [
      ["/", "BECO | Café de especialidad", 8900, 6100, 96],
      ["/cafes/etiopia", "Café de Etiopía", 4120, 3300, 154],
      ["/blog/como-preparar-v60", "Cómo preparar un V60 paso a paso", 3880, 3500, 201],
      ["/suscripcion", "Suscripción mensual", 2650, 1980, 118],
      ["/cafes/colombia-huila", "Café de Colombia, Huila", 2410, 1900, 142],
      ["/blog/diferencia-arabica-robusta", "Arábica vs. robusta", 2130, 1950, 187],
    ].map(([ruta, titulo, vistas, usuarios, tiempoMedioSeg]) => ({
      ruta: ruta as string,
      titulo: titulo as string,
      vistas: vistas as number,
      usuarios: usuarios as number,
      tiempoMedioSeg: tiempoMedioSeg as number,
    })),
  },
  tendencias: {
    terminos: ["café de especialidad", "café de filtro", "granos de café"],
    geo: "AR",
    interes: interes([58, 34, 46]),
    enAlza: [
      {
        termino: "café de especialidad",
        consulta: "café de especialidad cerca",
        crecimiento: 450,
        explosiva: false,
      },
      {
        termino: "café de filtro",
        consulta: "cafetera v60 oferta",
        crecimiento: 5200,
        explosiva: true,
      },
      {
        termino: "granos de café",
        consulta: "granos de café etiopía",
        crecimiento: 280,
        explosiva: false,
      },
      {
        termino: "café de especialidad",
        consulta: "cold brew casero",
        crecimiento: 160,
        explosiva: false,
      },
    ],
    relacionadas: [
      {
        termino: "café de especialidad",
        consulta: "café de especialidad buenos aires",
        valor: 100,
      },
      { termino: "café de especialidad", consulta: "cafeterías de especialidad", valor: 71 },
      { termino: "café de filtro", consulta: "como hacer café de filtro", valor: 88 },
      { termino: "granos de café", consulta: "granos de café por kilo", valor: 64 },
    ],
    regiones: [
      { termino: "café de especialidad", region: "Ciudad de Buenos Aires", interes: 100 },
      { termino: "café de especialidad", region: "Córdoba", interes: 74 },
      { termino: "café de especialidad", region: "Santa Fe", interes: 61 },
      { termino: "café de filtro", region: "Mendoza", interes: 100 },
      { termino: "café de filtro", region: "Ciudad de Buenos Aires", interes: 83 },
      { termino: "granos de café", region: "Tucumán", interes: 100 },
      { termino: "granos de café", region: "Córdoba", interes: 69 },
    ],
    comparacion: [
      { termino: "café de especialidad", interesMedio: 64 },
      { termino: "granos de café", interesMedio: 52 },
      { termino: "café de filtro", interesMedio: 41 },
    ],
  },
  geo: {
    marca: "BECO",
    motores: ["chatgpt", "gemini", "perplexity", "copilot"],
    kpis: {
      menciones: kpi("Menciones de la marca", 214, 231, "entero"),
      comoFuente: kpi("Apariciones como fuente", 88, 71, "entero"),
      consultasConMarca: kpi("Consultas con la marca", 37, 35, "entero"),
      cuotaDeVoz: kpi("Cuota de voz", 0.27, 0.3, "porcentaje"),
    },
    porMotor: [
      { motor: "chatgpt", menciones: 96, comoFuente: 31, consultas: 22 },
      { motor: "gemini", menciones: 58, comoFuente: 27, consultas: 17 },
      { motor: "perplexity", menciones: 41, comoFuente: 24, consultas: 14 },
      { motor: "copilot", menciones: 19, comoFuente: 6, consultas: 9 },
    ],
    competidores: [
      { marca: "Cafés Aurora", esCliente: false, menciones: 301, cuota: 0.38 },
      { marca: "BECO", esCliente: true, menciones: 214, cuota: 0.27 },
      { marca: "Tostadores del Sur", esCliente: false, menciones: 168, cuota: 0.21 },
      { marca: "Granos Andinos", esCliente: false, menciones: 112, cuota: 0.14 },
    ],
    consultas: [
      {
        consulta: "mejores cafés de especialidad en Buenos Aires",
        motores: ["chatgpt", "gemini", "perplexity"],
        menciones: 31,
        comoFuente: 14,
        posicionMedia: 2.1,
      },
      {
        consulta: "dónde comprar café en grano online en Argentina",
        motores: ["chatgpt", "perplexity"],
        menciones: 24,
        comoFuente: 11,
        posicionMedia: 3.4,
      },
      {
        consulta: "suscripción de café mensual",
        motores: ["gemini", "copilot"],
        menciones: 17,
        comoFuente: 5,
        posicionMedia: 1.8,
      },
      {
        consulta: "diferencia entre café arábica y robusta",
        motores: ["chatgpt", "gemini", "perplexity", "copilot"],
        menciones: 12,
        comoFuente: 9,
        posicionMedia: null,
      },
    ],
    urlsCitadas: [
      {
        url: "https://www.beco.example/blog/diferencia-arabica-robusta",
        veces: 29,
        motores: ["chatgpt", "gemini", "perplexity"],
      },
      {
        url: "https://www.beco.example/blog/como-preparar-v60",
        veces: 22,
        motores: ["chatgpt", "perplexity"],
      },
      { url: "https://www.beco.example/suscripcion", veces: 14, motores: ["gemini", "copilot"] },
      { url: "https://www.beco.example/cafes/etiopia", veces: 9, motores: ["chatgpt"] },
    ],
    evolucion: [
      serie("visibilidad", "Visibilidad", "porcentaje", 0.21, 0.38, 3),
      serie("menciones", "Menciones", "entero", 120, 250),
    ],
  },
};
