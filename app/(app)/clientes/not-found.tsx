import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function ClienteNoEncontrado() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-start gap-3 px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Cliente no encontrado</h1>
      <p className="text-sm text-muted-foreground">
        No existe un cliente con esa dirección o ya no está disponible para tu equipo.
      </p>
      <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
        Volver a clientes
      </Link>
    </main>
  );
}
