import { CircleCheck, TriangleAlert } from "lucide-react";

type Props = { tipo: "error" | "exito"; children: React.ReactNode };

/** Aviso de formulario. Los errores se anuncian al instante (alert); los éxitos con cortesía (status). */
export function Aviso({ tipo, children }: Props) {
  const esError = tipo === "error";
  const Icono = esError ? TriangleAlert : CircleCheck;
  return (
    <div
      role={esError ? "alert" : "status"}
      className={
        esError
          ? "flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          : "flex items-start gap-2 rounded-lg border border-border bg-muted p-3 text-sm text-foreground"
      }
    >
      <Icono className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}
