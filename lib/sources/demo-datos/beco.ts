/**
 * Catálogo del escenario demo "beco": una tienda online ficticia de calzado y accesorios
 * (datos inventados; ningún dato real). Solo datos: la generación vive en ../demo.ts.
 */

export type PaginaDemo = {
  ruta: string;
  titulo: string;
  /** Peso relativo en las vistas de GA4. */
  peso: number;
  /** Segundos de interacción medios por vista. */
  segundosPorVista: number;
};

export type PalabraClaveDemo = {
  consulta: string;
  /** Impresiones diarias base (antes de calibrar con el tráfico orgánico de GA4). */
  volumen: number;
  /** Posición media base (1 = primera). */
  posicion: number;
  /** Rutas que posicionan: la primera recibe ~80 % de las filas. */
  rutas: [string] | [string, string];
  /** +1 pico en verano boreal, -1 pico en invierno boreal, 0 sin estacionalidad. */
  estacion: -1 | 0 | 1;
  /** Cambios de posición (p. ej. tras optimizar la página). Se alcanzan en 10 días. */
  cambios?: { desde: string; posicion: number }[];
};

export type CanalDemo = {
  canal: string;
  /** [campaña, reparto]: la suma de repartos es 1. */
  campanas: [string, number][];
  /** Campaña alternativa durante las promociones (canales de pago y email). */
  campanaPromo?: string;
  cuota: number;
  /** Tasa de interacción (sesiones con interacción / sesiones). */
  interaccion: number;
  /** Tasa de conversión a compra. */
  conversion: number;
  /** Ticket medio en EUR. */
  ticket: number;
  /** Segundos de interacción por sesión con interacción. */
  segundos: number;
  /** Cuánto reacciona el canal a las promociones (1 = nada). */
  sensibilidadPromo: number;
};

export const MARCA = "BECO";
export const SITIO = "sc-domain:beco.example";
export const DOMINIO = "https://beco.example";
export const PROPIEDAD_GA4 = "900000001";

export const CANALES: CanalDemo[] = [
  {
    canal: "Organic Search",
    campanas: [["(organic)", 1]],
    cuota: 0.36,
    interaccion: 0.66,
    conversion: 0.019,
    ticket: 68,
    segundos: 95,
    sensibilidadPromo: 1.2,
  },
  {
    canal: "Direct",
    campanas: [["(direct)", 1]],
    cuota: 0.2,
    interaccion: 0.58,
    conversion: 0.022,
    ticket: 72,
    segundos: 80,
    sensibilidadPromo: 1.3,
  },
  {
    canal: "Paid Search",
    campanas: [
      ["brand_search", 0.4],
      ["generica_calzado", 0.6],
    ],
    campanaPromo: "black_friday_search",
    cuota: 0.14,
    interaccion: 0.6,
    conversion: 0.016,
    ticket: 64,
    segundos: 70,
    sensibilidadPromo: 2.2,
  },
  {
    canal: "Paid Social",
    campanas: [
      ["remarketing_meta", 0.5],
      ["prospeccion_meta", 0.5],
    ],
    campanaPromo: "black_friday_social",
    cuota: 0.09,
    interaccion: 0.45,
    conversion: 0.008,
    ticket: 58,
    segundos: 50,
    sensibilidadPromo: 2.6,
  },
  {
    canal: "Email",
    campanas: [["newsletter_semanal", 1]],
    campanaPromo: "black_friday_email",
    cuota: 0.07,
    interaccion: 0.72,
    conversion: 0.035,
    ticket: 76,
    segundos: 90,
    sensibilidadPromo: 3,
  },
  {
    canal: "Organic Social",
    campanas: [["(not set)", 1]],
    cuota: 0.06,
    interaccion: 0.5,
    conversion: 0.006,
    ticket: 55,
    segundos: 45,
    sensibilidadPromo: 1.3,
  },
  {
    canal: "Referral",
    campanas: [["(referral)", 1]],
    cuota: 0.05,
    interaccion: 0.55,
    conversion: 0.012,
    ticket: 66,
    segundos: 65,
    sensibilidadPromo: 1.1,
  },
  {
    canal: "Organic Shopping",
    campanas: [["(organic)", 1]],
    cuota: 0.03,
    interaccion: 0.52,
    conversion: 0.02,
    ticket: 60,
    segundos: 60,
    sensibilidadPromo: 1.4,
  },
];

/** Posición del canal orgánico en CANALES (GSC se calibra con sus sesiones). */
export const INDICE_ORGANICO = 0;

export const PAGINAS: PaginaDemo[] = [
  { ruta: "/", titulo: "BECO | Calzado y accesorios online", peso: 22, segundosPorVista: 38 },
  { ruta: "/zapatillas", titulo: "Zapatillas | BECO", peso: 9, segundosPorVista: 45 },
  {
    ruta: "/zapatillas/running",
    titulo: "Zapatillas de running | BECO",
    peso: 6,
    segundosPorVista: 52,
  },
  {
    ruta: "/zapatillas/urbanas",
    titulo: "Zapatillas urbanas | BECO",
    peso: 6.5,
    segundosPorVista: 48,
  },
  { ruta: "/botas", titulo: "Botas | BECO", peso: 5, segundosPorVista: 44 },
  {
    ruta: "/botas/montana",
    titulo: "Botas de montaña y trekking | BECO",
    peso: 4.5,
    segundosPorVista: 55,
  },
  { ruta: "/sandalias", titulo: "Sandalias | BECO", peso: 4.5, segundosPorVista: 42 },
  { ruta: "/mochilas", titulo: "Mochilas | BECO", peso: 4, segundosPorVista: 40 },
  { ruta: "/bolsos", titulo: "Bolsos | BECO", peso: 3, segundosPorVista: 38 },
  { ruta: "/accesorios", titulo: "Accesorios | BECO", peso: 2.5, segundosPorVista: 33 },
  { ruta: "/ofertas", titulo: "Ofertas y outlet | BECO", peso: 5, segundosPorVista: 36 },
  { ruta: "/black-friday", titulo: "Black Friday | BECO", peso: 3.5, segundosPorVista: 34 },
  { ruta: "/novedades", titulo: "Novedades | BECO", peso: 3.5, segundosPorVista: 36 },
  { ruta: "/marcas/beco", titulo: "Colección BECO", peso: 3, segundosPorVista: 41 },
  { ruta: "/guia-de-tallas", titulo: "Guía de tallas | BECO", peso: 2.5, segundosPorVista: 62 },
  {
    ruta: "/envios-y-devoluciones",
    titulo: "Envíos y devoluciones | BECO",
    peso: 2.2,
    segundosPorVista: 50,
  },
  {
    ruta: "/blog/como-elegir-zapatillas-running",
    titulo: "Cómo elegir zapatillas de running | Blog BECO",
    peso: 2.4,
    segundosPorVista: 120,
  },
  {
    ruta: "/blog/botas-de-montana-guia",
    titulo: "Guía de botas de montaña | Blog BECO",
    peso: 1.8,
    segundosPorVista: 130,
  },
  {
    ruta: "/blog/cuidar-calzado-cuero",
    titulo: "Cómo cuidar el calzado de cuero | Blog BECO",
    peso: 1.3,
    segundosPorVista: 105,
  },
  {
    ruta: "/blog/tendencias-calzado-2026",
    titulo: "Tendencias de calzado 2026 | Blog BECO",
    peso: 1.5,
    segundosPorVista: 98,
  },
  { ruta: "/sobre-beco", titulo: "Sobre BECO", peso: 1, segundosPorVista: 44 },
  { ruta: "/contacto", titulo: "Contacto | BECO", peso: 1, segundosPorVista: 28 },
  { ruta: "/carrito", titulo: "Carrito | BECO", peso: 5, segundosPorVista: 46 },
  { ruta: "/cuenta", titulo: "Mi cuenta | BECO", peso: 2.2, segundosPorVista: 58 },
  { ruta: "/opiniones", titulo: "Opiniones de clientes | BECO", peso: 1.2, segundosPorVista: 60 },
];

export const PALABRAS_CLAVE: PalabraClaveDemo[] = [
  // Marca
  { consulta: "beco", volumen: 900, posicion: 1.1, rutas: ["/"], estacion: 0 },
  {
    consulta: "beco tienda online",
    volumen: 520,
    posicion: 1.2,
    rutas: ["/", "/marcas/beco"],
    estacion: 0,
  },
  { consulta: "beco zapatillas", volumen: 380, posicion: 1.3, rutas: ["/zapatillas"], estacion: 0 },
  { consulta: "beco opiniones", volumen: 210, posicion: 1.8, rutas: ["/opiniones"], estacion: 0 },
  {
    consulta: "beco envíos",
    volumen: 120,
    posicion: 1.5,
    rutas: ["/envios-y-devoluciones"],
    estacion: 0,
  },
  { consulta: "beco descuento", volumen: 260, posicion: 1.6, rutas: ["/ofertas"], estacion: 0 },
  { consulta: "beco botas", volumen: 170, posicion: 1.4, rutas: ["/botas"], estacion: -1 },
  { consulta: "beco mochilas", volumen: 110, posicion: 1.4, rutas: ["/mochilas"], estacion: 0 },
  { consulta: "beco outlet", volumen: 150, posicion: 1.7, rutas: ["/ofertas"], estacion: 0 },
  { consulta: "tienda beco", volumen: 140, posicion: 1.5, rutas: ["/"], estacion: 0 },
  // Genéricas: zapatillas
  {
    consulta: "zapatillas running mujer",
    volumen: 2600,
    posicion: 6.2,
    rutas: ["/zapatillas/running"],
    estacion: 0,
    cambios: [{ desde: "2026-09-20", posicion: 12.5 }],
  },
  {
    consulta: "zapatillas running hombre",
    volumen: 2300,
    posicion: 8.4,
    rutas: ["/zapatillas/running"],
    estacion: 0,
  },
  {
    consulta: "zapatillas urbanas",
    volumen: 3100,
    posicion: 11.5,
    rutas: ["/zapatillas/urbanas", "/zapatillas"],
    estacion: 0,
  },
  {
    consulta: "zapatillas blancas",
    volumen: 3800,
    posicion: 14.8,
    rutas: ["/zapatillas/urbanas"],
    estacion: 1,
  },
  {
    consulta: "zapatillas deportivas baratas",
    volumen: 2900,
    posicion: 19.5,
    rutas: ["/ofertas", "/zapatillas"],
    estacion: 0,
  },
  {
    consulta: "comprar zapatillas online",
    volumen: 1700,
    posicion: 9.7,
    rutas: ["/zapatillas"],
    estacion: 0,
  },
  {
    consulta: "zapatillas rebajas",
    volumen: 1500,
    posicion: 13.1,
    rutas: ["/ofertas"],
    estacion: 0,
  },
  // Botas
  {
    consulta: "botas de montaña",
    volumen: 2400,
    posicion: 14.2,
    rutas: ["/botas/montana", "/blog/botas-de-montana-guia"],
    estacion: -1,
    cambios: [{ desde: "2026-06-15", posicion: 7 }],
  },
  {
    consulta: "botas de trekking impermeables",
    volumen: 1100,
    posicion: 17.3,
    rutas: ["/botas/montana"],
    estacion: -1,
  },
  { consulta: "botas militares", volumen: 1300, posicion: 26.4, rutas: ["/botas"], estacion: -1 },
  {
    consulta: "botas de cuero hombre",
    volumen: 1200,
    posicion: 12.6,
    rutas: ["/botas", "/blog/cuidar-calzado-cuero"],
    estacion: -1,
  },
  {
    consulta: "comprar botas online",
    volumen: 900,
    posicion: 10.4,
    rutas: ["/botas"],
    estacion: -1,
  },
  // Sandalias
  {
    consulta: "sandalias planas",
    volumen: 1900,
    posicion: 8.9,
    rutas: ["/sandalias"],
    estacion: 1,
  },
  {
    consulta: "sandalias de plataforma",
    volumen: 1400,
    posicion: 21.7,
    rutas: ["/sandalias"],
    estacion: 1,
  },
  {
    consulta: "sandalias de verano mujer",
    volumen: 2100,
    posicion: 16.2,
    rutas: ["/sandalias"],
    estacion: 1,
  },
  // Mochilas y bolsos
  {
    consulta: "mochilas escolares",
    volumen: 1600,
    posicion: 7.8,
    rutas: ["/mochilas"],
    estacion: 0,
  },
  {
    consulta: "mochila de senderismo 40l",
    volumen: 800,
    posicion: 23.9,
    rutas: ["/mochilas"],
    estacion: 1,
  },
  {
    consulta: "mochilas urbanas",
    volumen: 1000,
    posicion: 11.1,
    rutas: ["/mochilas"],
    estacion: 0,
  },
  { consulta: "bolsos de mano", volumen: 1800, posicion: 33.5, rutas: ["/bolsos"], estacion: 0 },
  { consulta: "bolso bandolera", volumen: 1200, posicion: 28.8, rutas: ["/bolsos"], estacion: 0 },
  // Informativas y otras
  {
    consulta: "talla de zapatillas guía",
    volumen: 700,
    posicion: 4.6,
    rutas: ["/guia-de-tallas"],
    estacion: 0,
  },
  {
    consulta: "cómo elegir zapatillas running",
    volumen: 1900,
    posicion: 5.3,
    rutas: ["/blog/como-elegir-zapatillas-running"],
    estacion: 0,
  },
  {
    consulta: "cómo limpiar zapatillas blancas",
    volumen: 2200,
    posicion: 38.2,
    rutas: ["/blog/cuidar-calzado-cuero"],
    estacion: 0,
  },
  {
    consulta: "cuidado calzado de cuero",
    volumen: 600,
    posicion: 6.9,
    rutas: ["/blog/cuidar-calzado-cuero"],
    estacion: 0,
  },
  {
    consulta: "tendencias calzado 2026",
    volumen: 900,
    posicion: 9.1,
    rutas: ["/blog/tendencias-calzado-2026"],
    estacion: 0,
  },
  {
    consulta: "ofertas calzado black friday",
    volumen: 1100,
    posicion: 8.3,
    rutas: ["/black-friday", "/ofertas"],
    estacion: 0,
  },
  {
    consulta: "calzado outlet online",
    volumen: 1000,
    posicion: 15.4,
    rutas: ["/ofertas"],
    estacion: 0,
  },
  {
    consulta: "plantillas ortopédicas",
    volumen: 1500,
    posicion: 35.6,
    rutas: ["/accesorios"],
    estacion: 0,
  },
  {
    consulta: "calcetines técnicos senderismo",
    volumen: 500,
    posicion: 18.8,
    rutas: ["/accesorios"],
    estacion: 0,
  },
  {
    consulta: "zapatos casuales hombre",
    volumen: 1300,
    posicion: 22.4,
    rutas: ["/zapatillas/urbanas"],
    estacion: 0,
  },
];

/** País (ISO alfa-3 en minúsculas) y su peso en las búsquedas. */
export const PAISES_GSC: [string, number][] = [
  ["arg", 0.26],
  ["prt", 0.2],
  ["esp", 0.18],
  ["mex", 0.12],
  ["ven", 0.07],
  ["col", 0.05],
  ["chl", 0.04],
  ["usa", 0.03],
  ["per", 0.03],
  ["ury", 0.02],
];

export const DISPOSITIVOS_GSC: ["MOBILE" | "DESKTOP" | "TABLET", number][] = [
  ["MOBILE", 0.65],
  ["DESKTOP", 0.31],
  ["TABLET", 0.04],
];

// --- Google Trends ---

export type TerminoTrends = {
  termino: string;
  /** Interés medio base (0-100). */
  base: number;
  /** Estacionalidad en el hemisferio sur (Argentina): +1 pico en diciembre-febrero. */
  estacion: number;
  relacionadas: { consulta: string; valor: number }[];
  enAlza: { consulta: string; valor: number; explosiva?: boolean }[];
};

export const GEO_TRENDS = "AR";

export const TERMINOS_TRENDS: TerminoTrends[] = [
  {
    termino: "zapatillas",
    base: 62,
    estacion: 0,
    relacionadas: [
      { consulta: "zapatillas mujer", valor: 100 },
      { consulta: "zapatillas hombre", valor: 84 },
      { consulta: "zapatillas running", valor: 58 },
      { consulta: "zapatillas blancas", valor: 47 },
      { consulta: "zapatillas urbanas", valor: 35 },
    ],
    enAlza: [
      { consulta: "zapatillas de moda 2026", valor: 450 },
      { consulta: "zapatillas retro", valor: 250 },
      { consulta: "zapatillas beco", valor: 5400, explosiva: true },
    ],
  },
  {
    termino: "botas",
    base: 40,
    estacion: -1,
    relacionadas: [
      { consulta: "botas de cuero", valor: 100 },
      { consulta: "botas mujer", valor: 79 },
      { consulta: "botas de montaña", valor: 55 },
      { consulta: "botas impermeables", valor: 41 },
      { consulta: "botas texanas", valor: 30 },
    ],
    enAlza: [
      { consulta: "botas chelsea", valor: 300 },
      { consulta: "botas de trekking baratas", valor: 150 },
    ],
  },
  {
    termino: "sandalias",
    base: 38,
    estacion: 1,
    relacionadas: [
      { consulta: "sandalias mujer", valor: 100 },
      { consulta: "sandalias planas", valor: 72 },
      { consulta: "sandalias de plataforma", valor: 54 },
      { consulta: "sandalias de cuero", valor: 36 },
    ],
    enAlza: [
      { consulta: "sandalias tipo birkenstock", valor: 350 },
      { consulta: "sandalias para la playa", valor: 120 },
    ],
  },
  {
    termino: "mochilas",
    base: 34,
    estacion: 0,
    relacionadas: [
      { consulta: "mochilas escolares", valor: 100 },
      { consulta: "mochilas de viaje", valor: 63 },
      { consulta: "mochila de senderismo", valor: 44 },
      { consulta: "mochilas urbanas", valor: 31 },
    ],
    enAlza: [
      { consulta: "mochilas antirrobo", valor: 200 },
      { consulta: "mochilas con ruedas", valor: 90 },
    ],
  },
];

export const REGIONES_TRENDS: { region: string; codigo: string; peso: number }[] = [
  { region: "Ciudad de Buenos Aires", codigo: "AR-C", peso: 1 },
  { region: "Buenos Aires", codigo: "AR-B", peso: 0.92 },
  { region: "Córdoba", codigo: "AR-X", peso: 0.8 },
  { region: "Santa Fe", codigo: "AR-S", peso: 0.74 },
  { region: "Mendoza", codigo: "AR-M", peso: 0.68 },
  { region: "Tucumán", codigo: "AR-T", peso: 0.6 },
  { region: "Neuquén", codigo: "AR-Q", peso: 0.55 },
  { region: "Salta", codigo: "AR-A", peso: 0.5 },
  { region: "Entre Ríos", codigo: "AR-E", peso: 0.46 },
  { region: "Chubut", codigo: "AR-U", peso: 0.4 },
];

// --- GEO (visibilidad en motores de IA) ---

export const COMPETIDORES_GEO: { marca: string; dominio: string; probabilidad: number }[] = [
  { marca: "Zapatik", dominio: "https://zapatik.example", probabilidad: 0.46 },
  { marca: "Passo Nuevo", dominio: "https://passonuevo.example", probabilidad: 0.34 },
  { marca: "Calzados Norte", dominio: "https://calzadosnorte.example", probabilidad: 0.27 },
  { marca: "Urbano Store", dominio: "https://urbanostore.example", probabilidad: 0.2 },
];

export const CONSULTAS_GEO: string[] = [
  "mejores tiendas online de zapatillas en España",
  "dónde comprar zapatillas de running baratas",
  "mejores zapatillas urbanas para el día a día",
  "tiendas de calzado online con envío a Argentina",
  "tiendas de calzado online con envío a Portugal",
  "dónde comprar botas de montaña impermeables",
  "mejores botas de trekking calidad precio",
  "qué marca de botas de cuero es más duradera",
  "mejores sandalias cómodas para el verano",
  "dónde comprar sandalias planas online",
  "mejores mochilas escolares resistentes",
  "mochilas de senderismo de 40 litros recomendadas",
  "mejores mochilas urbanas antirrobo",
  "tiendas online de bolsos y accesorios fiables",
  "BECO es una tienda fiable",
  "opiniones sobre BECO calzado",
  "alternativas a Zapatik",
  "cómo elegir la talla de zapatillas al comprar online",
  "cómo elegir zapatillas de running según el tipo de pisada",
  "cómo limpiar zapatillas blancas sin dañarlas",
  "cómo cuidar el calzado de cuero",
  "qué tendencias de calzado habrá en 2026",
  "mejores ofertas de calzado en Black Friday",
  "dónde encontrar calzado outlet con buenas marcas",
  "tiendas de calzado con devolución gratuita",
  "mejores tiendas online para comprar botas",
  "zapatillas deportivas baratas pero buenas",
  "calzado para caminar todo el día sin dolor",
  "mejor tienda online de calzado en Latinoamérica",
  "qué tienda de calzado tiene mejores valoraciones",
];

/** Probabilidad base de que cada motor mencione a BECO (se multiplica por la tendencia anual). */
export const MOTORES_GEO: {
  motor: "chatgpt" | "gemini" | "perplexity" | "copilot";
  mencion: number;
  citacion: number;
}[] = [
  { motor: "chatgpt", mencion: 0.24, citacion: 0.25 },
  { motor: "gemini", mencion: 0.2, citacion: 0.3 },
  { motor: "perplexity", mencion: 0.3, citacion: 0.65 },
  { motor: "copilot", mencion: 0.17, citacion: 0.45 },
];
