import { cn } from "cn";

const TAMANOS = {
  /** Cabecera del tablero. */
  md: { alto: 40, caja: "h-10 min-w-10", texto: "text-base", maximo: "max-w-32" },
  /** Tarjeta de la cartera. */
  sm: { alto: 28, caja: "h-7 min-w-7", texto: "text-xs", maximo: "max-w-24" },
} as const;

/**
 * Logo del cliente (co-branding) o, sin logo, un monograma con su inicial.
 *
 * Usa <img> y no next/image: la ruta del logo exige la cookie de sesión y el optimizador de
 * imágenes de Next la pide desde el servidor, sin cookies, así que siempre recibiría 404.
 * El logo ya está acotado (<= 256 KB), se sirve con caché inmutable por versión y se muestra
 * a 28-40 px: no hay nada que optimizar. width/height fijos evitan el salto de layout.
 *
 * El fondo neutro y el borde sutil cubren los logos con transparencia en claro y oscuro.
 */
export function LogoCliente({
  nombre,
  slug,
  logoVersion,
  tamano = "md",
  className,
}: {
  nombre: string;
  slug: string;
  /** updated_at del logo (ISO) o null/undefined si el cliente no tiene. */
  logoVersion?: string | null;
  tamano?: keyof typeof TAMANOS;
  className?: string;
}) {
  const t = TAMANOS[tamano];
  const caja = cn(
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted ring-1 ring-foreground/10",
    t.caja,
    className,
  );

  if (logoVersion) {
    return (
      <span className={caja}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada: ver nota arriba */}
        <img
          src={`/clientes/${encodeURIComponent(slug)}/logo?v=${encodeURIComponent(logoVersion)}`}
          alt={`Logo de ${nombre}`}
          width={t.alto}
          height={t.alto}
          decoding="async"
          className={cn("h-full w-auto object-contain p-0.5", t.maximo)}
        />
      </span>
    );
  }

  const inicial = Array.from(nombre.trim())[0]?.toLocaleUpperCase("es") ?? "?";
  return (
    <span
      aria-hidden="true"
      className={cn(caja, "font-semibold text-muted-foreground select-none", t.texto)}
    >
      {inicial}
    </span>
  );
}
