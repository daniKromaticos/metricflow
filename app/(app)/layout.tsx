import Link from "next/link";
import { Suspense } from "react";
import { EnlaceAdmin } from "@/components/admin/enlace-admin";
import { UsuarioActual, UsuarioActualCargando } from "@/components/auth/usuario-actual";

// La sesión se lee solo dentro del Suspense: {children} no queda bloqueado por ella.
export default function LayoutApp({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="text-base font-semibold tracking-tight">
            MetricFlow
          </Link>
          <div className="flex items-center gap-4">
            <Suspense fallback={null}>
              <EnlaceAdmin />
            </Suspense>
            <Suspense fallback={<UsuarioActualCargando />}>
              <UsuarioActual />
            </Suspense>
          </div>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
    </>
  );
}
