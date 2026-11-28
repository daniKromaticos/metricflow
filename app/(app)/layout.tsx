import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/marca/logo";
import { MenuPrincipal } from "@/components/navegacion/menu-principal";
import { UsuarioActual, UsuarioActualCargando } from "@/components/auth/usuario-actual";

// La sesión se lee solo dentro del Suspense: {children} no queda bloqueado por ella.
export default function LayoutApp({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <Link
              href="/"
              aria-label="MetricFlow, ir al inicio"
              className="shrink-0 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Logo />
            </Link>
            <Suspense fallback={null}>
              <MenuPrincipal />
            </Suspense>
          </div>
          <Suspense fallback={<UsuarioActualCargando />}>
            <UsuarioActual />
          </Suspense>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        MetricFlow by Kromáticos
      </footer>
    </>
  );
}
