"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type EnlaceNav = { href: string; texto: string };

/** «/» está activo en la cartera y en los tableros de cliente; el resto, por prefijo. */
function estaActivo(href: string, ruta: string) {
  if (href === "/") return ruta === "/" || ruta.startsWith("/clientes");
  return ruta === href || ruta.startsWith(`${href}/`);
}

/** Navegación principal del header, con la sección actual marcada. */
export function EnlacesNav({ enlaces }: { enlaces: EnlaceNav[] }) {
  const ruta = usePathname();
  return (
    <nav aria-label="Principal">
      <ul className="flex items-center gap-1">
        {enlaces.map((e) => {
          const activo = estaActivo(e.href, ruta);
          return (
            <li key={e.href}>
              <Link
                href={e.href}
                aria-current={activo ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  activo
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {e.texto}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
