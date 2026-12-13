# Finanças Marques — site

<p align="center">
  <a href="https://iogomarques.github.io/financas/"><img src="icons/logo-192.png" width="120" alt="Logo Finanças Marques (saco de dinheiro MQ$)"></a>
</p>

<h2 align="center">👉 <a href="https://iogomarques.github.io/financas/">Abrir o site: iogomarques.github.io/financas</a></h2>

---

Versão web da planilha **FINANÇAS GERAIS.xlsx**: lança receita, despesas por cartão (débito/crédito),
investimento, rendimento e saldo inicial mês a mês, e calcula tudo igual à planilha
(totais, médias que ignoram meses vazios, saldo final = saldo inicial do mês seguinte, resultado do saldo,
organização 15% / 6× / 70%).

- Site estático (HTML/CSS/JS puro, sem build) — hospedagem grátis no GitHub Pages ou Netlify.
- Dados e login no **Supabase** — o mesmo dado aparece no computador, celular e iPad.
- Multiusuário pronto: cada conta só enxerga os próprios dados (Row Level Security).
- Sem Supabase configurado, roda em **modo local** (dados só no navegador) — útil para testar.
- Dois modos de uso: **Organização** (igual à planilha) e **Controle** (extratos, cartões e categorias).
- Telas: Início, Transações, Contas, Cartões, Classificar · Relatórios (**Buscar e relatórios**, Gráficos,
  Categorias, Calendário, Ano, Todos os anos) · Ajustes e Ajuda.
- **Buscar e relatórios** (`#/relatorios`): procura transações por palavra, período, tipo, contas/cartões,
  categorias, pessoal/empresa e faixa de valor; agrupa por categoria, conta, mês, dia, descrição ou
  pessoal × empresa; mostra gráfico, resumo e lista, e exporta para Excel (CSV) ou imprime. No celular: barra com Início, Transações, Cartões, Gráficos e **Mais**.
- Importa extratos e faturas em OFX, CSV e PDF direto no navegador (o arquivo não sai do aparelho).
  **Vários arquivos, adicionados aos poucos** ("Adicionar arquivos" quantas vezes quiser, arrastar, ou uma pasta inteira) e um só "Enviar".
  Tela de carregamento com as etapas; a gravação vai em partes, tenta de novo se a internet falhar e, no fim, relê o banco e
  confere cada movimentação pela chave (o que faltar é reenviado; repetir nunca duplica),
  com extratos e faturas misturados: o site separa extrato de conta e fatura de cartão sozinho, o site reconhece a conta pelo número,
  pula arquivo repetido e o que já foi importado, confere os saldos, cria a conta nova com o saldo inicial,
  separa transferências entre as próprias contas e aplicações automáticas, e já põe categoria no que tem certeza.
  Faturas de cartão em PDF (pessoal, com vários cartões adicionais, e empresarial) são conferidas cartão a cartão
  com o total do banco (estornos e IOF de compra no exterior incluídos); com a fatura importada, o pagamento dela
  na conta vira transferência e o gasto conta só uma vez, compra por compra.
- **Classificação que aprende**: o resto vai para Classificar com uma sugestão (um clique para confirmar,
  ou "Confirmar todas"). Cada confirmação ensina o site, e os gastos iguais de outros meses entram sozinhos.
  O modelo de categorias da família (com subcategorias) é criado em Categorias → "Completar com o modelo".

## Estrutura

| Arquivo | O que faz |
|---|---|
| `index.html` | Página única do app |
| `js/config.js` | URL e chave do Supabase (vazio = modo local) |
| `js/calc.js` | Todas as fórmulas da planilha |
| `js/app.js` | Todas as telas, o menu e os gráficos (Chart.js) |
| `js/store.js` | Leitura/gravação (Supabase ou local) |
| `js/importer.js` | Importa o `.xlsx` direto no navegador |
| `js/extrato.js` | Lê extratos OFX e CSV (sem duplicar lançamentos) |
| `js/pdf-extrato.js` | Lê extratos e faturas em PDF |
| `js/classes.js` | Categorias de gasto e regras de classificação automática |
| `js/classificador.js` | Modelo de categorias da família e o "cérebro" que sugere categoria (regra → histórico → nome → parecido → palavras do banco) |
| `js/importar.js` | Tela de importar vários extratos de uma vez (contas, conferência, resumo) |
| `js/lote.js` | Contas pelo número, arquivos repetidos, pares de transferência e saldo inicial (lógica pura) |
| `js/editor-categoria.js` | Janela de criar/editar categoria (ícone, cor, lado padrão) |
| `js/icones.js` | Lista de ícones (por grupo) para escolher na categoria e a paleta de cores das categorias |
| `js/ilustra.js` | Ilustrações 3D dos quadros (Fluent Emoji, licença MIT) |
| `js/util.js` | Formatação e contas digitadas direto, sem "=" (ex.: "1598,4-38,9", "3x49,90") |
| `icons/` | Logo do app (`logo-*.png`), logos dos bancos e o desenho 3D antigo |
| `supabase/schema.sql` | Tabelas e regras de segurança do banco |
| `scripts/serve.ps1` | Servidor local para testar (`?local` = dados só no navegador) |
| `scripts/versao.sh` | Carimba a versão nos links antes de cada commit |
| `docs/DESIGN.md` | Regras do visual (cores, fonte, menu) para manter o padrão |

## Publicar (passo a passo)

### 1. Banco de dados (Supabase)
1. Projeto usado: **Precificacao Confeitaria** (`atttyqqmqqqoewcnxpmx`) — as tabelas de finanças têm prefixo `fin_` (já criadas).
2. `supabase/schema.sql` já foi aplicado; `js/config.js` já tem a URL e a chave publicável.
3. Em **Authentication → URL Configuration**, adicione o endereço do site em *Redirect URLs*
   (sem trocar o *Site URL*, que é do app da confeitaria).

### 2. Hospedagem (GitHub Pages)
1. Crie um repositório no GitHub e envie a pasta `financas-app`.
2. **Settings → Pages → Deploy from a branch → main / (root)**.
3. O site fica em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

(Alternativa: Netlify → *Add new site → Import from GitHub*, sem comando de build, pasta de publicação `.`.
Útil se quiser o repositório privado.)

### 3. Primeiro acesso
1. Abra o site → **Criar conta** (confirme pelo e-mail).
2. **Ajustes → Importar planilha** → escolha `FINANÇAS GERAIS.xlsx`.
3. Depois de criar sua conta, desligue novos cadastros em
   **Authentication → Sign In / Providers → Allow new users to sign up** (religue quando quiser liberar outros usuários).

No celular/iPad: abra o site no navegador → *Compartilhar → Adicionar à Tela de Início* para usar como app.

## Testar localmente

```
powershell -ExecutionPolicy Bypass -File scripts/serve.ps1
```
e abra http://localhost:5500

## Privacidade
A planilha nunca vai para o repositório (`.gitignore` bloqueia `.xlsx`). A importação lê o arquivo
no próprio navegador e grava só no seu banco Supabase.

## Atualizar o site
Antes de cada commit, rode `sh scripts/versao.sh` (carimba uma versão nova nos arquivos para os
navegadores não misturarem arquivos antigos do cache com os novos). Depois `git push`:
o GitHub Pages publica em ~1 minuto.

## Voltar a um visual anterior (backup)
Cada mudança grande de visual ganha uma marcação no GitHub antes de começar:

- `backup-visual-2026-11-17` — visual antes da aba Cartões e das ilustrações
- `backup-antes-resumo-2026-11-17` — antes do Resumo e da tela Contas (modo Controle)
- `backup-antes-transacoes-2026-11-17` — antes das abas de Transações e do Calendário (modo Controle)
- `backup-antes-cartoes-2026-11-17` — antes da fatura/limite dos cartões, categorias de receita e subcategorias
- `backup-antes-graficos-2026-11-17` — antes da página de Gráficos
- `backup-antes-visual-mf-2026-11-17` — antes do visual inspirado no Minhas Finanças, das páginas de cartão/conta e das parcelas
- `backup-antes-redesign-2026-12-12` — antes do redesign de 12/12/2026 (fonte Geist, logo novo MQ$, menu com Relatórios e "Mais" no celular, site colorido no estilo Minhas Finanças; ver `docs/DESIGN.md`)

Para voltar: `git checkout backup-visual-2026-11-17 -- css js index.html`, rodar `sh scripts/versao.sh`, fazer commit e `git push`.
(O banco de dados não precisa mudar: as colunas novas são ignoradas pelo visual antigo.)
