import { redirect } from "next/navigation";

// La cartera de clientes vive en el inicio; /clientes se mantiene como alias.
export default function PaginaClientes() {
  redirect("/");
}
