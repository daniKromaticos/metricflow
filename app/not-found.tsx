import Link from "next/link";
import { Logo } from "@/components/marca/logo";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Página no encontrada · MetricFlow" };

/** 404 de cualquier ruta que no existe (no revela si hay datos detrás ni redirige sola). */
export default function NoEncontrada() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-start justify-center gap-4 px-4 py-16">
      <Logo />
      <h1 className="text-2xl font-semibold tracking-tight">Página no encontrada</h1>
      <p className="text-sm text-muted-foreground">
        La dirección no existe o ya no está disponible. Revisa el enlace o vuelve al inicio.
      </p>
      <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
        Ir al inicio
      </Link>
    </main>
  );
}
