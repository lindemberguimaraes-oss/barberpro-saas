# Checklist de Validação Pós-Correções

## 1. Banco de Dados (Supabase)
- [x] `supabase/schema_fixes.sql` aplicado (RPCs `cancel_public_appointment`, `register_product_sale_v2`, `create_public_booking_v2` com validação de expediente/pausas + policies RLS multi-filial + índices `branch_id`)
- Verificação SQL de funções:
  ```sql
  SELECT proname FROM pg_proc WHERE proname IN (
    'cancel_public_appointment',
    'register_product_sale_v2',
    'create_public_booking_v2'
  );
  ```
- Verificação SQL de policies:
  ```sql
  SELECT policyname, tablename FROM pg_policies
  WHERE tablename IN ('appointments', 'product_sales', 'cash_movements');
  ```

## 2. Validação Local
```bash
cd C:\Users\teste\.gemini\antigravity\scratch\barbershop-saas
npm run build
npm test
npm run test:security
```

## 3. Testes Manuais Críticos (Após Login no Ambiente Alvo)
- Portal Público: Agenda horário → recebe e-mail confirmação
- Cancelamento Público: Usa protocolo + e-mail → cancela → horário libera
- Agenda CRM: Conclui atendimento com desconto + produto extra → recibo e-mail líquido
- Remarcação: Move para outro barbeiro da mesma filial → OK
- Remarcação Cross-Filial (`ADMIN` tentando mover para outra filial) → BLOQUEADO (`403`)
- PDV & Financeiro: Lança venda/despesa na filial correta → aparece no caixa → exporta CSV
- Multi-filial: Gerente (`ADMIN`) da Filial A não visualiza nem edita registros da Filial B

## 4. Deploy VPS (Somente quando autorizado)
```bash
docker compose up -d --build
```
- Conferir health check `/` (`HTTP 200`), `/u/matriz` (`HTTP 200`) e `/login` (`HTTP 200`).
