"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const SECCIONES = [
  { ruta: "", nombre: "Resumen" },
  { ruta: "/seo", nombre: "Google" },
  { ruta: "/trafico", nombre: "Tráfico web" },
  { ruta: "/tendencias", nombre: "Tendencias" },
  { ruta: "/geo", nombre: "GEO" },
  { ruta: "/anuncios", nombre: "Anuncios" },
  { ruta: "/conexiones", nombre: "Conexiones" },
] as const;

/** Pestañas del tablero como enlaces (cada sección es una subruta con su propia carga). */
export function NavegacionSecciones({ slug }: { slug: string }) {
  const pathname = usePathname();
  const base = `/clientes/${slug}`;
  return (
    <nav aria-label="Secciones del tablero" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max min-w-full gap-1 border-b">
        {SECCIONES.map(({ ruta, nombre }) => {
          const href = `${base}${ruta}`;
          const activa = pathname === href || pathname === `${href}/`;
          return (
            <li key={href}>
              <Link
                href={href}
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
