/**
 * Aurora de marca para las pantallas de acceso: olas suaves con los tonos de la agencia, cada
 * una con un halo difuminado y un área degradada debajo. Cada ola avanza sin fin de derecha a
 * izquierda y a la vez sube, baja y respira (oleaje), en capas con profundidad. Decorativa (aria-hidden),
 * detrás del contenido y desvanecida hacia abajo; con "reducir movimiento" queda quieta.
 * Estilos y animación en app/globals.css (.aurora-*).
 *
 * Bucle sin saltos: cada curva es periódica (y(0) = y(ANCHO)) y se dibuja dos veces seguidas;
 * desplazarla exactamente un periodo deja la imagen igual que al principio.
 */

/** Ancho de un periodo y alto del lienzo, en unidades del viewBox. */
const ANCHO = 1200;
const ALTO = 320;
const PASOS = 24;

type Serie = {
  clave: string;
  color: string;
  /** Altura media (0 = arriba, 1 = abajo) y amplitud relativa al alto. */
  base: number;
  amplitud: number;
  /** Armónicos enteros del periodo (así la curva empalma consigo misma) y sus fases. */
  armonicos: readonly [frecuencia: number, peso: number, fase: number][];
  /** Segundos que tarda en avanzar un periodo (oleaje que fluye). */
  avance: number;
  /** Segundos de un vaivén vertical completo (subir y bajar) y su desfase. */
  vaiven: number;
  retardo: number;
  /** Opacidad de la capa: las del fondo, más tenues. */
  opacidad: number;
};

// De fondo a frente: las olas del frente son más amplias, rápidas y visibles.
const SERIES: readonly Serie[] = [
  {
    clave: "1",
    color: "#cbdebe",
    base: 0.3,
    amplitud: 0.1,
    armonicos: [
      [1, 1, 4.2],
      [2, 0.35, 1.1],
    ],
    avance: 30,
    vaiven: 8,
    retardo: -2,
    opacidad: 0.5,
  },
  {
    clave: "2",
    color: "#f1d07a",
    base: 0.4,
    amplitud: 0.13,
    armonicos: [
      [2, 1, 2.1],
      [1, 0.4, 0.4],
    ],
    avance: 24,
    vaiven: 7,
    retardo: -5,
    opacidad: 0.6,
  },
  {
    clave: "3",
    color: "#8ac1c2",
    base: 0.48,
    amplitud: 0.16,
    armonicos: [
      [1, 1, 0.3],
      [2, 0.45, 1.7],
      [3, 0.12, 0.9],
    ],
    avance: 19,
    vaiven: 6,
    retardo: -1,
    opacidad: 0.75,
  },
  {
    clave: "4",
    color: "#d57b6e",
    base: 0.58,
    amplitud: 0.18,
    armonicos: [
      [2, 0.9, 5.1],
      [1, 0.5, 2.4],
    ],
    avance: 16,
    vaiven: 5,
    retardo: -3,
    opacidad: 0.6,
  },
];

/** Puntos de un periodo de la serie (deterministas: mismo dibujo en servidor y cliente). */
function puntos(serie: Serie): [number, number][] {
  const total = serie.armonicos.reduce((suma, [, peso]) => suma + peso, 0);
  return Array.from({ length: PASOS + 1 }, (_, i) => {
    const t = i / PASOS;
    const onda =
      serie.armonicos.reduce(
        (suma, [frecuencia, peso, fase]) =>
          suma + peso * Math.sin(2 * Math.PI * frecuencia * t + fase),
        0,
      ) / total;
    return [t * ANCHO, (serie.base + serie.amplitud * onda) * ALTO];
  });
}

/** Curva suave (Catmull-Rom → Bézier cúbica) por los puntos, repetida dos periodos. */
function trazo(serie: Serie): string {
  const uno = puntos(serie);
  // Dos periodos seguidos + un punto extra a cada lado para cerrar la curva sin pico.
  const p = [
    [uno[PASOS - 1]![0] - ANCHO, uno[PASOS - 1]![1]] as [number, number],
    ...uno,
    ...uno.slice(1).map(([x, y]) => [x + ANCHO, y] as [number, number]),
    [uno[1]![0] + 2 * ANCHO, uno[1]![1]] as [number, number],
  ];
  const r = (n: number) => Math.round(n * 10) / 10;
  let d = `M ${r(p[1]![0])} ${r(p[1]![1])}`;
  for (let i = 1; i < p.length - 2; i++) {
    const [p0, p1, p2, p3] = [p[i - 1]!, p[i]!, p[i + 1]!, p[i + 2]!];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${r(c1[0]!)} ${r(c1[1]!)}, ${r(c2[0]!)} ${r(c2[1]!)}, ${r(p2[0])} ${r(p2[1])}`;
  }
  return d;
}

const CURVAS = SERIES.map((serie) => {
  const linea = trazo(serie);
  return { ...serie, linea, area: `${linea} L ${2 * ANCHO} ${ALTO} L 0 ${ALTO} Z` };
});

export function AuroraMarca() {
  return (
    <div aria-hidden="true" className="aurora pointer-events-none absolute inset-x-0 top-0 -z-10">
      <div className="aurora-lienzo">
        {CURVAS.map((curva) => (
          <div
            key={curva.clave}
            className="aurora-ola"
            style={{
              animationDuration: `${curva.vaiven}s`,
              animationDelay: `${curva.retardo}s`,
              opacity: curva.opacidad,
            }}
          >
            <svg
              className="aurora-serie"
              style={{ animationDuration: `${curva.avance}s` }}
              viewBox={`0 0 ${2 * ANCHO} ${ALTO}`}
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id={`aurora-area-${curva.clave}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={curva.color} stopOpacity="0.3" />
                  <stop offset="100%" stopColor={curva.color} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={curva.area} fill={`url(#aurora-area-${curva.clave})`} />
              {/* Halo difuminado + línea nítida: el brillo de la aurora sobre la ola. */}
              <path
                d={curva.linea}
                className="aurora-halo"
                stroke={curva.color}
                strokeWidth="14"
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={curva.linea}
                stroke={curva.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
        ))}
      </div>
    </div>
  );
}
