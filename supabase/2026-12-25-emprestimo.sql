-- Conta de empréstimo/financiamento (dívida) com os dados do contrato.
-- Rodar ANTES de publicar o site que lê a coluna "contrato".
alter table public.fin_categorias drop constraint if exists fin_categorias_subtipo_check;
alter table public.fin_categorias add constraint fin_categorias_subtipo_check
  check (subtipo = any (array['corrente','empresa','investimento','poupanca','emprestimo','outra']));
alter table public.fin_categorias add column if not exists contrato jsonb;
