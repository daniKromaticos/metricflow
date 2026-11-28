-- Migración custom (drizzle-kit generate --custom). Defensa en profundidad sobre RLS.

-- 1. Supabase da GRANT ALL a anon/authenticated sobre public (Data API). RLS sin políticas
--    ya los bloquea; además les quitamos los permisos, por si un día alguien añade una
--    política "para probar" o desactiva RLS. Protegido: los roles no existen fuera de Supabase.
--    ALTER DEFAULT PRIVILEGES aplica a lo que cree el rol que migra: DIRECT_URL debe usar `postgres`.
--    Funciones: el EXECUTE viene del rol PUBLIC, no de anon/authenticated, así que un REVOKE
--    a estos dos no sirve. Cada función de public hace su propio REVOKE ... FROM PUBLIC (ver abajo).
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  END IF;
END
$$;
--> statement-breakpoint

-- 2. Sin secretos huérfanos en Vault: al borrar una fuente (también en cascada desde
--    clients) o al rotar su secret_id, se borra el secreto anterior.
CREATE OR REPLACE FUNCTION public.borrar_secreto_de_fuente()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.secret_id IS NOT NULL
     AND (TG_OP = 'DELETE' OR NEW.secret_id IS DISTINCT FROM OLD.secret_id) THEN
    DELETE FROM vault.secrets WHERE id = OLD.secret_id;
  END IF;
  RETURN NULL;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.borrar_secreto_de_fuente() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER data_sources_borrar_secreto
AFTER DELETE OR UPDATE OF secret_id ON public.data_sources
FOR EACH ROW EXECUTE FUNCTION public.borrar_secreto_de_fuente();
