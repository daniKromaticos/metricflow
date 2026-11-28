import { FormularioRecuperacion } from "@/components/auth/formulario-recuperacion";
import { TarjetaAuth } from "@/components/auth/tarjeta-auth";

export default function PaginaRecuperarContrasena() {
  return (
    <TarjetaAuth descripcion="Te enviaremos un enlace para crear una contraseña nueva">
      <FormularioRecuperacion />
    </TarjetaAuth>
  );
}
