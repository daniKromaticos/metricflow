import { cn } from "@/lib/utils";

/**
 * Franja cromática de la marca: los tonos de la agencia como relleno (nunca como texto).
 * Es decorativa; se usa en login y en el filo de la cabecera.
 */
export function FranjaMarca({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex h-1 w-full overflow-hidden", className)}>
      <span className="flex-[3] bg-[#8ac1c2]" />
      <span className="flex-[2] bg-[#f1d07a]" />
      <span className="flex-[2] bg-[#cbdebe]" />
      <span className="flex-[2] bg-[#d57b6e]" />
      <span className="flex-[1] bg-[#c8414b]" />
    </div>
  );
}
