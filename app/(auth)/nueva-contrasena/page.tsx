import { Suspense } from "react";
import { Aviso } from "@/components/auth/aviso";
import { EnlaceRecuperar } from "@/components/auth/formulario-confirmar";
import { FormularioNuevaContrasena } from "@/components/auth/formulario-nueva-contrasena";
import { FormularioCargando, TarjetaAuth } from "@/components/auth/tarjeta-auth";
import { requireUser, sesionDeEnlaceReciente } from "@/lib/dal";

export default function PaginaNuevaContrasena() {
  return (
    <Suspense
      fallback={
        <TarjetaAuth titulo="Un momento" descripcion="Cargando…">
          <FormularioCargando />
        </TarjetaAuth>
      }
    >
      <ContenidoNuevaContrasena />
    </Suspense>
  );
}

// requireUser() dentro del Suspense: la sesión no entra en el static shell.
async function ContenidoNuevaContrasena() {
  const usuario = await requireUser();
  const permitido = await sesionDeEnlaceReciente();

  return (
    <TarjetaAuth
      titulo="Crea tu contraseña"
      descripcion={`Define tu contraseña para ${usuario.email}`}
    >
      {permitido ? (
        <FormularioNuevaContrasena />
      ) : (
        // La acción también lo comprueba; esto solo evita un formulario que no funcionaría.
        <div className="flex flex-col gap-4">
          <Aviso tipo="error">
            Por seguridad, la contraseña solo se puede cambiar desde un enlace de correo reciente.
          </Aviso>
          <EnlaceRecuperar />
        </div>
      )}
    </TarjetaAuth>
  );
}
