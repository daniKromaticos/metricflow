"use client";

import { Toaster as Sonner, type ToasterProps } from "sonner";
import {
  CircleAlert,
  CircleCheck,
  Info,
  Loader2,
  TriangleAlert,
  X,
} from "lucide-react";

/**
 * Toasts con los tokens de la marca: superficie neutra (popover), borde fino y el color
 * solo en el icono. `unstyled` desactiva el aspecto de sonner (no su posición ni su
 * apilado), así el modo oscuro sigue la clase `.dark` de la app y no el sistema operativo.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      gap={8}
      icons={{
        success: <CircleCheck className="size-4 text-exito" />,
        info: <Info className="size-4 text-ring" />,
        warning: <TriangleAlert className="size-4 text-amber-600 dark:text-amber-400" />,
        error: <CircleAlert className="size-4 text-destructive" />,
        loading: <Loader2 className="size-4 animate-spin text-muted-foreground" />,
        close: <X className="size-3.5" />,
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: "Cerrar aviso",
        classNames: {
          toast:
            "group/toast flex w-(--width) max-w-[calc(100vw-2rem)] items-start gap-2.5 rounded-lg border border-border bg-popover py-3 pr-9 pl-3.5 text-popover-foreground shadow-[0_4px_16px_-6px_rgb(0_0_0/0.12)] dark:shadow-[0_4px_16px_-6px_rgb(0_0_0/0.5)]",
          icon: "mt-0.5 flex size-4 shrink-0 items-center justify-center",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          title: "text-sm leading-5 font-medium",
          description: "text-xs leading-4 text-muted-foreground",
          closeButton:
            "absolute top-2.5 right-2.5 flex size-5 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity outline-none group-hover/toast:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-3 focus-visible:ring-ring/50 group-focus-within/toast:opacity-100 [@media(hover:none)]:opacity-100",
          actionButton:
            "ml-auto h-7 shrink-0 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground",
          cancelButton: "h-7 shrink-0 rounded-md px-2.5 text-xs text-muted-foreground hover:bg-muted",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
