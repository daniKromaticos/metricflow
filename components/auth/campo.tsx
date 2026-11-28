import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = Omit<ComponentProps<typeof Input>, "id" | "name"> & {
  nombre: string;
  etiqueta: string;
  error?: string;
  ayuda?: string;
};

/** Campo de formulario accesible: label asociado, ayuda y error enlazados por aria-describedby. */
export function Campo({ nombre, etiqueta, error, ayuda, ...resto }: Props) {
  const idError = `${nombre}-error`;
  const idAyuda = `${nombre}-ayuda`;
  const descritoPor = [error ? idError : null, ayuda ? idAyuda : null].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={nombre}>{etiqueta}</Label>
      <Input
        {...resto}
        id={nombre}
        name={nombre}
        aria-invalid={error ? true : undefined}
        aria-describedby={descritoPor || undefined}
        className="h-9"
      />
      {ayuda ? (
        <p id={idAyuda} className="text-xs text-muted-foreground">
          {ayuda}
        </p>
      ) : null}
      {error ? (
        <p id={idError} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
