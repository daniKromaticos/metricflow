/**
 * Formateo de cifras para los mensajes del catálogo. Opciones FIJAS (locale es-ES con
 * agrupación siempre activa) para que el texto no dependa del entorno: "4.210", no "4210".
 */

const ENTERO = new Intl.NumberFormat("es-ES", { useGrouping: "always", maximumFractionDigits: 0 });

const DECIMALES = [0, 1, 2].map(
  (d) =>
    new Intl.NumberFormat("es-ES", {
      useGrouping: "always",
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }),
);

export function fEntero(n: number): string {
  return ENTERO.format(n);
}

/** Número con 1 o 2 decimales fijos (coma decimal). */
export function fDecimal(n: number, decimales: 1 | 2 = 1): string {
  return DECIMALES[decimales]!.format(n);
}

/**
 * Decimales truncados (no redondeados): la cifra mostrada nunca cruza un umbral que el valor
 * real no cruza (frecuencia 4,996 → "4,99", no "5,00"). La tolerancia absorbe el error de coma
 * flotante en valores que están exactamente en el umbral.
 */
export function fTruncado(n: number, decimales: 1 | 2 = 2): string {
  const f = 10 ** decimales;
  return DECIMALES[decimales]!.format(Math.floor(n * f + 1e-9) / f);
}

/** Valor 0..1 como porcentaje: 0,0425 → "4,25 %". */
export function fPorcentaje(fraccion: number, decimales: 0 | 1 | 2 = 1): string {
  return `${DECIMALES[decimales]!.format(fraccion * 100)} %`;
}

/** Magnitud de una variación relativa, sin signo y sin decimales: 0,3187 → "32 %". */
export function fVariacion(variacion: number): string {
  return `${ENTERO.format(Math.abs(variacion) * 100)} %`;
}

const MONEDAS = new Map<string, [Intl.NumberFormat, Intl.NumberFormat]>();

/** Importe en su moneda: sin decimales desde 100, con 2 por debajo. */
export function fMoneda(n: number, moneda: string | null): string {
  // Sin moneda conocida no se asume ninguna: el número va sin símbolo.
  if (moneda === null) return Math.abs(n) >= 100 ? fEntero(n) : fDecimal(n, 2);
  const codigo = moneda;
  let par = MONEDAS.get(codigo);
  if (!par) {
    const crear = (d: number) =>
      new Intl.NumberFormat("es-ES", {
        style: "currency",
        currency: codigo,
        useGrouping: "always",
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });
    par = [crear(0), crear(2)];
    MONEDAS.set(codigo, par);
  }
  return Math.abs(n) >= 100 ? par[0].format(n) : par[1].format(n);
}
