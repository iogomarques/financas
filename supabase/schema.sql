-- Banco de dados do site Finanças Gerais (Supabase / Postgres)
-- As tabelas usam o prefixo fin_ porque dividem o projeto Supabase com outro app.
-- Cada usuário só enxerga e altera os próprios dados (Row Level Security).

-- Cartões / categorias de despesa (ex.: Débito, Crédito Iogo, Crédito Ivoney)
create table if not exists public.fin_categorias (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nome       text not null check (char_length(nome) between 1 and 80),
  tipo       text not null check (tipo in ('debito', 'credito')),
  ordem      int  not null default 0,
  ativo      boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists fin_categorias_user_idx on public.fin_categorias (user_id);

-- Um registro por mês (equivale a uma linha da aba do ano na planilha)
create table if not exists public.fin_meses (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ano           int  not null check (ano between 1990 and 2200),
  mes           int  not null check (mes between 1 and 12),
  receita       numeric(14, 2),
  investimento  numeric(14, 2),
  rendimento    numeric(14, 2),
  saldo_inicial numeric(14, 2),
  despesas      jsonb not null default '{}'::jsonb,  -- { "<categoria_id>": valor }
  formulas      jsonb not null default '{}'::jsonb,  -- contas digitadas, ex.: { "receita": "1598.4-38.9" }
  observacao    text,
  updated_at    timestamptz not null default now(),
  primary key (user_id, ano, mes)
);

-- Percentuais do painel "Organização finanças"
create table if not exists public.fin_preferencias (
  user_id       uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  pct_investir  numeric not null default 0.15,
  meses_reserva numeric not null default 6,
  pct_max_gasto numeric not null default 0.70,
  updated_at    timestamptz not null default now()
);

-- updated_at automático
create or replace function public.fin_tocar_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.fin_tocar_updated_at() from public, anon, authenticated;

drop trigger if exists fin_meses_updated on public.fin_meses;
create trigger fin_meses_updated before update on public.fin_meses
  for each row execute function public.fin_tocar_updated_at();
drop trigger if exists fin_preferencias_updated on public.fin_preferencias;
create trigger fin_preferencias_updated before update on public.fin_preferencias
  for each row execute function public.fin_tocar_updated_at();

-- Segurança: cada usuário acessa apenas as próprias linhas
alter table public.fin_categorias   enable row level security;
alter table public.fin_meses        enable row level security;
alter table public.fin_preferencias enable row level security;

drop policy if exists "fin categorias do dono" on public.fin_categorias;
create policy "fin categorias do dono" on public.fin_categorias for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "fin meses do dono" on public.fin_meses;
create policy "fin meses do dono" on public.fin_meses for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "fin preferencias do dono" on public.fin_preferencias;
create policy "fin preferencias do dono" on public.fin_preferencias for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ===================================================================
-- Isolamento do app da confeitaria (aplicado em 16/11/2026)
-- O projeto Supabase é compartilhado; as contas de login (auth.users) também.
-- Garantias:
--  1. Só contas listadas em fin_usuarios acessam qualquer tabela fin_.
--     (Contas da confeitaria NÃO entram aqui; a confeitaria usa a tabela membros.)
--  2. Excluir uma conta nunca apaga dados de finanças (on delete restrict).
--  3. Visitantes sem login não têm permissão nenhuma nas tabelas fin_.
-- Para liberar uma conta:  insert into public.fin_usuarios (user_id) values ('<id da conta>');
-- ===================================================================
create table if not exists public.fin_usuarios (
  user_id   uuid primary key references auth.users (id) on delete restrict,
  criado_em timestamptz not null default now()
);
alter table public.fin_usuarios enable row level security;
drop policy if exists "fin usuario ve a si mesmo" on public.fin_usuarios;
create policy "fin usuario ve a si mesmo" on public.fin_usuarios for select to authenticated
  using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.fin_usuarios from anon, authenticated;

alter table public.fin_categorias   drop constraint fin_categorias_user_id_fkey,
  add constraint fin_categorias_user_id_fkey foreign key (user_id) references auth.users (id) on delete restrict;
alter table public.fin_meses        drop constraint fin_meses_user_id_fkey,
  add constraint fin_meses_user_id_fkey foreign key (user_id) references auth.users (id) on delete restrict;
alter table public.fin_preferencias drop constraint fin_preferencias_user_id_fkey,
  add constraint fin_preferencias_user_id_fkey foreign key (user_id) references auth.users (id) on delete restrict;

drop policy if exists "fin categorias do dono" on public.fin_categorias;
create policy "fin categorias do dono" on public.fin_categorias for all to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid())))
  with check ((select auth.uid()) = user_id and exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid())));
drop policy if exists "fin meses do dono" on public.fin_meses;
create policy "fin meses do dono" on public.fin_meses for all to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid())))
  with check ((select auth.uid()) = user_id and exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid())));
drop policy if exists "fin preferencias do dono" on public.fin_preferencias;
create policy "fin preferencias do dono" on public.fin_preferencias for all to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid())))
  with check ((select auth.uid()) = user_id and exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid())));

revoke all on public.fin_categorias, public.fin_meses, public.fin_preferencias, public.fin_usuarios from anon;

-- ===================================================================
-- Perfis internos e convites por e-mail (aplicado em 16/11/2026)
-- Cada login tem um perfil (criado automaticamente pelo site); pessoal e empresa
-- ficam juntos no mesmo perfil, separados por categoria.
-- Convites: e-mail em fin_convites entra liberado ao criar a conta.
--   insert into public.fin_convites (email) values ('pessoa@exemplo.com');
-- ===================================================================
create table if not exists public.fin_convites (
  email     text primary key check (email = lower(email)),
  criado_em timestamptz not null default now()
);
alter table public.fin_convites enable row level security;
create policy "fin convite proprio" on public.fin_convites for select to authenticated
  using (email = lower(coalesce((select auth.jwt()) ->> 'email', '')));
revoke all on public.fin_convites from anon;
revoke insert, update, delete on public.fin_convites from authenticated;

create or replace function public.fin_acesso() returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.fin_usuarios u where u.user_id = (select auth.uid()))
      or exists (select 1 from public.fin_convites c where c.email = lower(coalesce((select auth.jwt()) ->> 'email', '')));
$$;
revoke execute on function public.fin_acesso() from public, anon;
grant execute on function public.fin_acesso() to authenticated;

create table if not exists public.fin_perfis (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete restrict,
  nome       text not null check (char_length(nome) between 1 and 40),
  tipo       text not null default 'pessoal' check (tipo in ('pessoal', 'empresa')),
  cor        text not null default '#0f766e' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  ordem      int  not null default 0,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
-- fin_categorias, fin_meses e fin_preferencias ganharam perfil_id (not null),
-- FK (perfil_id, user_id) -> fin_perfis on delete cascade, e chaves:
--   fin_meses: (user_id, perfil_id, ano, mes) · fin_preferencias: (user_id, perfil_id)
-- Todas as policies fin_* passaram a usar: (select auth.uid()) = user_id and (select public.fin_acesso())

-- ===================================================================
-- Lançamentos individuais (aplicado em 17/11/2026)
-- O total de cada campo do mês (receita, rendimento, investimento, cada categoria)
-- passa a ser a soma dos lançamentos daquele campo quando houver algum.
-- A chave impede importar a mesma movimentação do banco duas vezes.
-- ===================================================================
create table if not exists public.fin_lancamentos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete restrict,
  perfil_id    uuid not null,
  data         date not null,
  descricao    text not null check (char_length(descricao) between 1 and 200),
  valor        numeric(14, 2) not null check (valor > 0),
  destino      text not null check (destino in ('despesa', 'receita', 'rendimento', 'investimento')),
  categoria_id uuid references public.fin_categorias (id) on delete no action,
  escopo       text not null default 'pessoal' check (escopo in ('pessoal', 'empresa')),
  origem       text not null default 'manual' check (origem in ('manual', 'extrato')),
  conta        text,
  chave        text,
  created_at   timestamptz not null default now(),
  constraint fin_lancamentos_perfil_fkey foreign key (perfil_id, user_id)
    references public.fin_perfis (id, user_id) on delete cascade,
  constraint fin_lancamentos_categoria_ok check ((destino = 'despesa') = (categoria_id is not null)),
  constraint fin_lancamentos_sem_repetir unique (user_id, perfil_id, chave)
);
create index if not exists fin_lancamentos_data_idx on public.fin_lancamentos (user_id, perfil_id, data);
create index if not exists fin_lancamentos_perfil_idx on public.fin_lancamentos (perfil_id, user_id);
create index if not exists fin_lancamentos_categoria_idx on public.fin_lancamentos (categoria_id);
alter table public.fin_lancamentos enable row level security;
revoke all on public.fin_lancamentos from anon;
create policy "fin lancamentos do dono" on public.fin_lancamentos for all to authenticated
  using ((select auth.uid()) = user_id and (select public.fin_acesso()))
  with check ((select auth.uid()) = user_id and (select public.fin_acesso()));

-- ===================================================================
-- Categorias de gasto e regras automáticas (aplicado em 17/11/2026)
-- fin_categorias = de onde saiu o dinheiro (contas e cartões)
-- fin_classes    = com o que foi gasto (Funcionários, Assinaturas...)
-- Pessoal × empresa é por lançamento (fin_lancamentos.escopo); a categoria
-- tem um lado padrão e a regra pode fixar o lado.
-- ===================================================================
create table if not exists public.fin_classes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete restrict,
  perfil_id     uuid not null,
  nome          text not null check (char_length(nome) between 1 and 60),
  cor           text not null default '#64748b' check (cor ~ '^#[0-9a-fA-F]{6}$'),
  ordem         int  not null default 0,
  ativo         boolean not null default true,
  escopo_padrao text check (escopo_padrao in ('pessoal', 'empresa')),
  created_at    timestamptz not null default now(),
  constraint fin_classes_perfil_fkey foreign key (perfil_id, user_id)
    references public.fin_perfis (id, user_id) on delete cascade
);
create index if not exists fin_classes_perfil_idx on public.fin_classes (perfil_id, user_id);

create table if not exists public.fin_regras (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete restrict,
  perfil_id  uuid not null,
  texto      text not null check (char_length(texto) between 2 and 120),
  classe_id  uuid not null references public.fin_classes (id) on delete cascade,
  escopo     text check (escopo in ('pessoal', 'empresa')),
  created_at timestamptz not null default now(),
  constraint fin_regras_perfil_fkey foreign key (perfil_id, user_id)
    references public.fin_perfis (id, user_id) on delete cascade,
  constraint fin_regras_texto_unico unique (user_id, perfil_id, texto)
);
create index if not exists fin_regras_classe_idx on public.fin_regras (classe_id);
create index if not exists fin_regras_perfil_idx on public.fin_regras (perfil_id, user_id);

alter table public.fin_lancamentos add column if not exists classe_id uuid
  references public.fin_classes (id) on delete set null;
create index if not exists fin_lancamentos_classe_idx on public.fin_lancamentos (classe_id);

alter table public.fin_classes enable row level security;
alter table public.fin_regras  enable row level security;
revoke all on public.fin_classes, public.fin_regras from anon;
create policy "fin classes do dono" on public.fin_classes for all to authenticated
  using ((select auth.uid()) = user_id and (select public.fin_acesso()))
  with check ((select auth.uid()) = user_id and (select public.fin_acesso()));
create policy "fin regras do dono" on public.fin_regras for all to authenticated
  using ((select auth.uid()) = user_id and (select public.fin_acesso()))
  with check ((select auth.uid()) = user_id and (select public.fin_acesso()));

-- ===================================================================
-- Transferências entre as próprias contas (aplicado em 17/11/2026)
-- destino 'transferencia' fica registrado mas não conta como receita nem despesa.
-- sentido: entrada/saída do dinheiro na conta (para achar o "par" da transferência).
-- meus_nomes: nomes que identificam as próprias contas no extrato.
-- ===================================================================
alter table public.fin_lancamentos drop constraint fin_lancamentos_destino_check;
alter table public.fin_lancamentos add constraint fin_lancamentos_destino_check
  check (destino in ('despesa', 'receita', 'rendimento', 'investimento', 'transferencia'));
alter table public.fin_lancamentos drop constraint fin_lancamentos_categoria_ok;
alter table public.fin_lancamentos add constraint fin_lancamentos_categoria_ok
  check (destino <> 'despesa' or categoria_id is not null);
alter table public.fin_lancamentos add column if not exists sentido text check (sentido in ('entrada', 'saida'));
alter table public.fin_preferencias add column if not exists meus_nomes text[] not null default '{}';

-- Modo de uso (aplicado em 17/11/2026): 'organizacao' (planilha) ou 'controle' (extratos e categorias).
-- Vazio = ainda não escolheu (o site pergunta).
alter table public.fin_preferencias add column if not exists modo text check (modo in ('organizacao', 'controle'));

-- Aparência dos cartões na aba Cartões (aplicado em 17/11/2026)
alter table public.fin_categorias add column if not exists banco   text check (char_length(banco) <= 40);
alter table public.fin_categorias add column if not exists estilo  text check (char_length(estilo) <= 20);
alter table public.fin_categorias add column if not exists titular text check (char_length(titular) <= 40);

-- Contas com saldo e cartões com limite/datas (aplicado em 17/11/2026)
-- Saldo da conta = saldo_inicial (no início do dia saldo_desde) + entradas − saídas dos lançamentos daquela conta.
alter table public.fin_categorias add column if not exists subtipo text
  check (subtipo in ('corrente', 'empresa', 'investimento', 'poupanca', 'outra'));
alter table public.fin_categorias add column if not exists saldo_inicial numeric(14, 2);
alter table public.fin_categorias add column if not exists saldo_desde date;
alter table public.fin_categorias add column if not exists limite numeric(14, 2) check (limite is null or limite >= 0);
alter table public.fin_categorias add column if not exists dia_fechamento int check (dia_fechamento between 1 and 31);
alter table public.fin_categorias add column if not exists dia_vencimento int check (dia_vencimento between 1 and 31);

-- ===================================================================
-- Categorias de receita e subcategorias (2026-11-17)
-- tipo: 'despesa' (com o que foi gasto) ou 'receita' (de onde veio o dinheiro)
-- pai_id: categoria principal (ex.: Mercado › Hortifruti). Só do mesmo usuário.
-- ===================================================================
alter table public.fin_classes
  add column if not exists tipo text not null default 'despesa',
  add column if not exists pai_id uuid;
alter table public.fin_classes drop constraint if exists fin_classes_tipo_check;
alter table public.fin_classes add constraint fin_classes_tipo_check check (tipo in ('despesa', 'receita'));
alter table public.fin_classes drop constraint if exists fin_classes_id_user_key;
alter table public.fin_classes add constraint fin_classes_id_user_key unique (id, user_id);
alter table public.fin_classes drop constraint if exists fin_classes_pai_fkey;
alter table public.fin_classes add constraint fin_classes_pai_fkey foreign key (pai_id, user_id)
  references public.fin_classes (id, user_id) on delete set null (pai_id);
alter table public.fin_classes drop constraint if exists fin_classes_pai_diferente;
alter table public.fin_classes add constraint fin_classes_pai_diferente check (pai_id is null or pai_id <> id);
create index if not exists fin_classes_pai_idx on public.fin_classes (pai_id);

-- ===================================================================
-- Parcelas e recorrência das transações (2026-11-17)
-- recorrencia: 'fixa' (assinatura, conta todo mês), 'parcelada' ou 'variavel'
-- parcela/parcelas: ex. 3 de 10 (detectado de "PARC 03/10" no extrato)
-- ===================================================================
alter table public.fin_lancamentos
  add column if not exists recorrencia text,
  add column if not exists parcela smallint,
  add column if not exists parcelas smallint;
alter table public.fin_lancamentos drop constraint if exists fin_lancamentos_recorrencia_check;
alter table public.fin_lancamentos add constraint fin_lancamentos_recorrencia_check
  check (recorrencia is null or recorrencia in ('fixa', 'parcelada', 'variavel'));
alter table public.fin_lancamentos drop constraint if exists fin_lancamentos_parcela_check;
alter table public.fin_lancamentos add constraint fin_lancamentos_parcela_check
  check ((parcela is null and parcelas is null) or (parcela between 1 and 99 and parcelas between 1 and 99 and parcela <= parcelas));

-- ===================================================================
-- Liberar acesso pelo próprio site (2026-11-18)
-- Só quem está em fin_admins (o Iogo) pode liberar/remover e-mails.
-- As funções são SECURITY DEFINER e conferem o administrador por dentro.
-- ===================================================================
create table if not exists public.fin_admins (
  user_id   uuid primary key references auth.users (id) on delete restrict,
  criado_em timestamptz not null default now()
);
alter table public.fin_admins enable row level security;
revoke all on public.fin_admins from anon, authenticated;
-- insert into public.fin_admins (user_id) values ('<id do administrador>');

create or replace function public.fin_sou_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.fin_admins a where a.user_id = (select auth.uid())); $$;

create or replace function public.fin_convites_listar()
returns table (email text, criado_em timestamptz, cadastrado boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.fin_sou_admin() then raise exception 'Sem permissão'; end if;
  return query
    select c.email, c.criado_em, exists (select 1 from auth.users u where lower(u.email) = c.email)
    from public.fin_convites c order by c.criado_em;
end $$;

create or replace function public.fin_convidar(p_email text)
returns void language plpgsql security definer set search_path = ''
as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.fin_sou_admin() then raise exception 'Sem permissão'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(e) > 254 then raise exception 'E-mail inválido'; end if;
  insert into public.fin_convites (email) values (e) on conflict do nothing;
end $$;

create or replace function public.fin_convite_remover(p_email text)
returns void language plpgsql security definer set search_path = ''
as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.fin_sou_admin() then raise exception 'Sem permissão'; end if;
  if exists (select 1 from auth.users u join public.fin_admins a on a.user_id = u.id where lower(u.email) = e) then
    raise exception 'Não dá para tirar o acesso do administrador';
  end if;
  delete from public.fin_convites where email = e;
  delete from public.fin_usuarios fu using auth.users u where fu.user_id = u.id and lower(u.email) = e;
end $$;

revoke all on function public.fin_sou_admin(), public.fin_convites_listar(), public.fin_convidar(text), public.fin_convite_remover(text) from public, anon;
grant execute on function public.fin_sou_admin(), public.fin_convites_listar(), public.fin_convidar(text), public.fin_convite_remover(text) to authenticated;

-- ===================================================================
-- Portador do cartão (2026-11-18): a fatura junta titular e adicionais;
-- guarda de quem é o cartão de cada compra (ex.: "Fulano 1234").
-- ===================================================================
alter table public.fin_lancamentos add column if not exists portador text;
alter table public.fin_lancamentos drop constraint if exists fin_lancamentos_portador_check;
alter table public.fin_lancamentos add constraint fin_lancamentos_portador_check check (portador is null or char_length(portador) <= 40);

-- Configurar resumo (2026-11-28): quadros escondidos e ordem da tela Resumo / Visão do mês
alter table public.fin_preferencias add column if not exists resumo jsonb;

-- Manter o projeto acordado (2026-12-05): o plano grátis pausa após ~7 dias sem uso.
-- A tarefa .github/workflows/manter-ativo.yml chama esta função a cada 3 dias. Não lê nenhuma tabela.
create or replace function public.fin_ping() returns integer
language sql stable set search_path = '' as $$ select 1 $$;
revoke all on function public.fin_ping() from public;
grant execute on function public.fin_ping() to anon, authenticated;

-- (2026-12-12) O "select 1" sozinho não contou como atividade e o projeto pausou mesmo assim.
-- Agora a função lê uma tabela de verdade, e a tarefa roda 4 vezes por dia.
create or replace function public.fin_ping() returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((select 1 from public.fin_preferencias limit 1), 1)
$$;
revoke all on function public.fin_ping() from public;
grant execute on function public.fin_ping() to anon, authenticated;

-- (2026-12-12) Entradas fora da receita do mês: rendimento (já existia), cashback e outras rendas.
alter table public.fin_meses add column if not exists cashback numeric;
alter table public.fin_meses add column if not exists outras_rendas numeric;

-- (2026-12-12) Tipos de rendimento criados pela pessoa: lista em fin_preferencias.rendas_tipos
-- ([{id, nome}]) e o valor de cada mês em fin_meses.rendas ({ id: valor }).
alter table public.fin_preferencias add column if not exists rendas_tipos jsonb not null default '[]'::jsonb;
alter table public.fin_meses add column if not exists rendas jsonb not null default '{}'::jsonb;

-- (2026-12-12) "Investir o que sobrar": a sobra do mês (receita - despesas - investimento direto)
-- também conta como investimento, somada ao investimento direto.
alter table public.fin_meses add column if not exists investir_sobra boolean not null default false;

-- (2026-12-12) Ícone escolhido da categoria principal (nome do Material Symbols).
-- Subcategorias herdam ícone e cor da principal; vazio = ícone pelo nome.
alter table public.fin_classes add column if not exists icone text;
alter table public.fin_classes drop constraint if exists fin_classes_icone_check;
alter table public.fin_classes add constraint fin_classes_icone_check check (icone is null or icone ~ '^[a-z0-9_]{1,40}$');

-- (2026-12-12) Faturas do cartão marcadas como pagas à mão (lista de 'AAAA-MM' do mês de vencimento),
-- para quando o pagamento não aparece nos extratos importados.
alter table public.fin_categorias add column if not exists faturas_pagas text[] not null default '{}';
