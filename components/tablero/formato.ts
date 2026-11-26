import type { FormatoValor } from "@/lib/contracts";

/**
 * Formateo del tablero en un solo sitio: la UI no calcula, solo presenta.
 * Locale es-AR; las fechas se componen a mano para que servidor y cliente coincidan.
 */
const LOCALE = "es-AR";
const ZONA = "America/Argentina/Buenos_Aires";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const nf = (opciones: Intl.NumberFormatOptions) => new Intl.NumberFormat(LOCALE, opciones);

const FORMATO_ENTERO = nf({ maximumFractionDigits: 0 });
const FORMATO_DECIMAL = nf({ maximumFractionDigits: 1, minimumFractionDigits: 0 });
const FORMATO_POSICION = nf({ maximumFractionDigits: 1, minimumFractionDigits: 1 });
const FORMATO_COMPACTO = nf({ notation: "compact", maximumFractionDigits: 1 });
const FORMATO_PORCENTAJE = nf({ style: "percent", maximumFractionDigits: 1 });
const FORMATO_PORCENTAJE_EJE = nf({ style: "percent", maximumFractionDigits: 0 });
const FORMATO_VARIACION = nf({
  style: "percent",
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

export function formatearEntero(n: number): string {
  return FORMATO_ENTERO.format(n);
}

export function formatearDecimal(n: number): string {
  return FORMATO_DECIMAL.format(n);
}

/** Notación compacta para ejes de gráficos: "12,3 mil". */
export function formatearCompacto(n: number): string {
  return FORMATO_COMPACTO.format(n);
}

/** Proporción 0..1 → "4,2 %". */
export function formatearPorcentaje(proporcion: number): string {
  return FORMATO_PORCENTAJE.format(proporcion);
}

/** Variación relativa (fracción) con signo: "+12,4 %". */
export function formatearVariacion(variacion: number): string {
  return FORMATO_VARIACION.format(variacion);
}

/** Posición media con 1 decimal: "7,3". */
export function formatearPosicion(n: number): string {
  return FORMATO_POSICION.format(n);
}

/** Diferencia de posiciones con signo: "−1,2". */
export function formatearDiferenciaPosicion(n: number): string {
  const texto = FORMATO_POSICION.format(Math.abs(n));
  if (n === 0) return texto;
  return `${n > 0 ? "+" : "−"}${texto}`;
}

export function formatearMoneda(n: number, moneda: string): string {
  return nf({ style: "currency", currency: moneda, maximumFractionDigits: 0 }).format(n);
}

/** Segundos → "2 min 14 s" (o "45 s", "1 h 2 min"). */
export function formatearDuracion(segundos: number): string {
  const total = Math.max(0, Math.round(segundos));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

/** Aplica el formato declarado por el contrato. `moneda` solo se usa con "moneda". */
export function formatearValor(valor: number, formato: FormatoValor, moneda?: string): string {
  switch (formato) {
    case "entero":
      return formatearEntero(valor);
    case "decimal":
      return formatearDecimal(valor);
    case "porcentaje":
      return formatearPorcentaje(valor);
    case "moneda":
      return moneda ? formatearMoneda(valor, moneda) : formatearEntero(valor);
    case "posicion":
      return formatearPosicion(valor);
    case "duracion":
      return formatearDuracion(valor);
  }
}

/** Versión corta para ejes de gráficos. */
export function formatearValorEje(valor: number, formato: FormatoValor): string {
  switch (formato) {
    case "entero":
    case "decimal":
    case "moneda":
      return formatearCompacto(valor);
    case "porcentaje":
      return FORMATO_PORCENTAJE_EJE.format(valor);
    case "posicion":
      return formatearPosicion(valor);
    case "duracion":
      return formatearDuracion(valor);
  }
}

/** "2026-11" → "nov 2026". */
export function formatearMes(mes: string): string {
  const [anio, numero] = mes.split("-");
  return `${MESES[Number(numero) - 1] ?? numero} ${anio}`;
}

/** "2026-11" → "nov" (eje X compacto). */
export function formatearMesCorto(mes: string): string {
  return MESES[Number(mes.split("-")[1]) - 1] ?? mes;
}

/** "2026-11-05" → "5 nov 2026". */
export function formatearFecha(fecha: string): string {
  const [anio, mes, dia] = fecha.split("-");
  return `${Number(dia)} ${MESES[Number(mes) - 1]} ${anio}`;
}

/** "2026-11-05" → "5 nov" (eje X de series semanales). */
export function formatearFechaCorta(fecha: string): string {
  const [, mes, dia] = fecha.split("-");
  return `${Number(dia)} ${MESES[Number(mes) - 1]}`;
}

/** Rango legible: "28 oct – 25 nov 2026"; con año en ambos extremos si difiere. */
export function formatearRango(desde: string, hasta: string): string {
  if (desde.slice(0, 4) !== hasta.slice(0, 4)) {
    return `${formatearFecha(desde)} – ${formatearFecha(hasta)}`;
  }
  return `${formatearFechaCorta(desde)} – ${formatearFecha(hasta)}`;
}

/** ISO datetime → "26 nov 2026, 14:30" en hora de Buenos Aires. */
export function formatearFechaHora(iso: string): string {
  const partes = new Intl.DateTimeFormat(LOCALE, {
    timeZone: ZONA,
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const dato = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `${dato("day")} ${MESES[Number(dato("month")) - 1]} ${dato("year")}, ${dato("hour")}:${dato("minute")}`;
}

// Intl.DisplayNames solo acepta región alfa-2; el contrato entrega alfa-3.
const ALFA3_A_ALFA2: Record<string, string> = {
  arg: "AR",
  bol: "BO",
  bra: "BR",
  chl: "CL",
  col: "CO",
  cri: "CR",
  cub: "CU",
  dom: "DO",
  ecu: "EC",
  slv: "SV",
  gtm: "GT",
  hnd: "HN",
  mex: "MX",
  nic: "NI",
  pan: "PA",
  pry: "PY",
  per: "PE",
  pri: "PR",
  ury: "UY",
  ven: "VE",
  usa: "US",
  can: "CA",
  esp: "ES",
  prt: "PT",
  fra: "FR",
  deu: "DE",
  ita: "IT",
  gbr: "GB",
  irl: "IE",
  nld: "NL",
  bel: "BE",
  che: "CH",
  aut: "AT",
  swe: "SE",
  nor: "NO",
  dnk: "DK",
  fin: "FI",
  pol: "PL",
  cze: "CZ",
  rou: "RO",
  grc: "GR",
  tur: "TR",
  rus: "RU",
  ukr: "UA",
  isr: "IL",
  are: "AE",
  sau: "SA",
  egy: "EG",
  zaf: "ZA",
  nga: "NG",
  mar: "MA",
  ind: "IN",
  chn: "CN",
  jpn: "JP",
  kor: "KR",
  idn: "ID",
  phl: "PH",
  vnm: "VN",
  tha: "TH",
  mys: "MY",
  sgp: "SG",
  pak: "PK",
  aus: "AU",
  nzl: "NZ",
  lux: "LU",
  hun: "HU",
  bgr: "BG",
  hrv: "HR",
  srb: "RS",
  isl: "IS",
};

const NOMBRES_REGION = new Intl.DisplayNames([LOCALE], { type: "region" });

/** País alfa-3 (cualquier caja) → nombre en español; si no se conoce, el código en mayúsculas. */
export function formatearPais(alfa3: string): string {
  const alfa2 = ALFA3_A_ALFA2[alfa3.toLowerCase()];
  if (!alfa2) return alfa3.toUpperCase();
  try {
    return NOMBRES_REGION.of(alfa2) ?? alfa3.toUpperCase();
  } catch {
    return alfa3.toUpperCase();
  }
}

const NOMBRES_MOTOR: Record<string, string> = {
  chatgpt: "ChatGPT",
  gemini: "Gemini",
  perplexity: "Perplexity",
  copilot: "Copilot",
};

export function formatearMotor(motor: string): string {
  return NOMBRES_MOTOR[motor] ?? motor;
}

const NOMBRES_DISPOSITIVO: Record<string, string> = {
  DESKTOP: "Ordenador",
  MOBILE: "Móvil",
  TABLET: "Tableta",
};

export function formatearDispositivo(dispositivo: string): string {
  return NOMBRES_DISPOSITIVO[dispositivo] ?? dispositivo;
}

/** URL → ruta corta ("/cafes/etiopia") para tablas; si no se puede parsear, la URL tal cual. */
export function rutaDeUrl(url: string): string {
  try {
    const u = new URL(url);
    const ruta = `${u.pathname}${u.search}`;
    return ruta === "/" || ruta === "" ? u.host : ruta;
  } catch {
    return url;
  }
}
