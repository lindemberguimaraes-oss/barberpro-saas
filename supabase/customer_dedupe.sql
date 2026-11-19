-- ============================================================================
-- BARBERSHOP SAAS — CLIENTE ÚNICO POR TELEFONE/E-MAIL (executar no SQL Editor)
-- ============================================================================
-- Idempotente. Pode rodar antes ou depois de schema_security_fixes.sql.
--
-- Problema: o agendamento online procura o cliente pelo telefone exatamente como
-- foi digitado. "(85) 98888-7777" e "85988887777" viravam dois cadastros.
--
-- Solução:
--   1. Função format_br_phone(): mesmo formato que o app usa (src/lib/phone.ts).
--   2. Gatilho em customers: todo telefone/e-mail é salvo no formato único,
--      qualquer que seja a origem (site, CRM, encaixe manual, RPC).
--   3. Padroniza os clientes que já existem.
--   4. Consulta para conferir clientes que já estavam duplicados.
-- ============================================================================

-- 1. Formato único de telefone brasileiro: (DD) 9XXXX-XXXX / (DD) XXXX-XXXX
CREATE OR REPLACE FUNCTION public.format_br_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    d TEXT := regexp_replace(COALESCE(p_phone, ''), '\D', '', 'g');
BEGIN
    IF length(d) IN (12, 13) AND left(d, 2) = '55' THEN
        d := substr(d, 3);
    END IF;
    IF length(d) = 11 THEN
        RETURN '(' || substr(d, 1, 2) || ') ' || substr(d, 3, 5) || '-' || substr(d, 8, 4);
    ELSIF length(d) = 10 THEN
        RETURN '(' || substr(d, 1, 2) || ') ' || substr(d, 3, 4) || '-' || substr(d, 7, 4);
    END IF;
    RETURN btrim(COALESCE(p_phone, ''));
END;
$$;

-- 2. Gatilho: normaliza antes de gravar
CREATE OR REPLACE FUNCTION public.normalize_customer_contact()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.phone := public.format_br_phone(NEW.phone);
    NEW.email := NULLIF(lower(btrim(COALESCE(NEW.email, ''))), '');
    NEW.name  := regexp_replace(btrim(NEW.name), '\s+', ' ', 'g');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_customer_contact ON public.customers;
CREATE TRIGGER trg_normalize_customer_contact
    BEFORE INSERT OR UPDATE OF phone, email, name ON public.customers
    FOR EACH ROW EXECUTE FUNCTION public.normalize_customer_contact();

-- 3. Padroniza os cadastros existentes (o gatilho aplica o formato)
UPDATE public.customers
SET phone = phone, email = email, name = name
WHERE phone IS DISTINCT FROM public.format_br_phone(phone)
   OR email IS DISTINCT FROM NULLIF(lower(btrim(COALESCE(email, ''))), '');

CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers (phone);

-- 4. Conferência: clientes que JÁ estavam duplicados pelo telefone.
--    Se aparecer algo aqui, unifique pelo CRM (mantenha um e ajuste o outro).
SELECT phone, count(*) AS cadastros, string_agg(name || COALESCE(' <' || email || '>', ''), ' | ') AS clientes
FROM public.customers
GROUP BY phone
HAVING count(*) > 1
ORDER BY cadastros DESC;
