"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { SeccionTablero, SeleccionPeriodo } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { conSeleccion, SELECCION_POR_DEFECTO } from "./periodo";
import { PESTANAS } from "./secciones-ruta";
import { direccionTransicion } from "./transicion";

/**
 * Pestañas del tablero como enlaces (cada sección es una subruta con su propia carga).
 * Solo se pintan las secciones permitidas; "Conexiones" únicamente para la agencia. Con una
 * sola pestaña (un cliente solo ve el Resumen) no se pinta la barra. Los enlaces conservan el
 * periodo elegido (`?periodo=` o `?desde=&hasta=`), salvo Conexiones, que no depende de él.
 */
export function NavegacionSecciones({
  slug,
  secciones,
  mostrarConexiones,
  seleccion = SELECCION_POR_DEFECTO,
}: {
  slug: string;
  secciones: readonly SeccionTablero[];
  mostrarConexiones: boolean;
  seleccion?: SeleccionPeriodo;
}) {
  const pathname = usePathname();
  // Pestaña pulsada: se marca al instante, sin esperar a que llegue la página. Se OLVIDA en
  // cuanto cambia la ruta: si no, al volver a la ruta de origen por otro enlace (p. ej. una
  // tarjeta del Resumen que lleva a la pestaña desde la que se pulsó Resumen) revivía y dejaba
  // marcada la pestaña equivocada.
  const [pulsada, setPulsada] = useState<{ href: string; desde: string } | null>(null);
  const [rutaPrevia, setRutaPrevia] = useState(pathname);
  if (rutaPrevia !== pathname) {
    setRutaPrevia(pathname);
    setPulsada(null);
  }
  const actual =
    rutaPrevia === pathname && pulsada && pulsada.desde === pathname ? pulsada.href : pathname;
  const base = `/clientes/${slug}`;
  const pestanas = [
    ...PESTANAS.filter((p) => secciones.includes(p.seccion)),
    ...(mostrarConexiones ? [{ ruta: "/conexiones", nombre: "Conexiones" }] : []),
  ];
  if (pestanas.length <= 1) return null;
  return (
    <nav
      aria-label="Secciones del tablero"
      data-tour="pestanas"
      className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
    >
      <ul className="flex w-max min-w-full gap-1 border-b">
        {pestanas.map(({ ruta, nombre }) => {
          const href = `${base}${ruta}`;
          const activa = actual === href || actual === `${href}/`;
          const tipo = direccionTransicion(pathname, href);
          const destino = ruta === "/conexiones" ? href : conSeleccion(href, seleccion);
          return (
            <li key={href}>
              <Link
                href={destino}
                transitionTypes={tipo ? [tipo] : undefined}
                onClick={() => setPulsada({ href, desde: pathname })}
                aria-current={activa ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-10 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  activa
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {nombre}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
