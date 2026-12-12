# Finanças Marques — visual (redesign 2026-12)

Direção: **sóbrio, estilo banco**. Uma cor de marca (dourado do logo MQ$), o resto em tons neutros quentes.
Modo da tela: *Operar* — precisão e contenção, não efeito.

## Tokens (em `css/style.css`, topo)
- Cores: `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-2`, `--muted`.
- Marca: `--accent` (dourado; claro `#8c6512`, escuro `#d6ab4a`), `--accent-2` (hover), `--accent-soft` (fundos).
- Dinheiro: `--pos` / `--neg` só em **números**, nunca em fundos grandes. Gráficos: `--c-receita`, `--c-despesa`, `--c-saldo`.
- Forma: `--radius` 14px (cards), `--radius-sm` 10px (botões, campos). Sem pílulas e sem sombras nos cards.
- Fonte: **Geist** (Google Fonts), números tabulares.
- Tema: sempre `html[data-theme="light|dark"]`; o "Auto" é resolvido no `index.html` (`window.aplicarTema`).

## Regras
- Nada de barra colorida de um lado (card, menu ativo, títulos). Use borda inteira, fundo ou ícone.
- Nada de rótulo em CAIXA ALTA acima de título/valor.
- Ícones: só Material Symbols Rounded (adicione o nome em `icon_names` no `index.html`). Sem emoji.
- Ícone de categoria: fundo suave da cor + desenho na cor (`.ic-cat`).
- Cores em JS (Chart.js): use `cssVar('--token')`, nunca hex fixo. Todo gráfico passa pelo plugin `coresVisiveis` (js/app.js): cor com contraste mínimo de 3:1 com o fundo, fatia mínima de 2,5% na rosca e barra mínima de 2,5% da maior (a dica mostra sempre o valor real). Barras em HTML: use `corVisivel(cor)`.
- Novas regras visuais vão na camada **REDESIGN 2026-12** no fim do CSS ou direto no token.

## Estrutura
- Computador: menu lateral → Início, Transações, Contas, Cartões, Classificar · **Relatórios** (Gráficos, Categorias, Calendário, Ano, Todos os anos) · **Sistema** (Ajustes, Ajuda, Sincronizar).
- Celular: barra inferior com Início, Transações, Cartões, Gráficos e **Mais** (folha com as outras telas e o tema).
- Início no celular: ordem própria (`ORDEM_CELULAR` em `js/app.js`): Visão geral (grade 2×2) → Saldo → Avisos → Últimas despesas → Cartões → Contas → gráficos. Vale enquanto a pessoa não salva a própria ordem em "Configurar resumo".

## Marca
- Dentro do site o logo é o selo `LOGO()` ("MQ$" em dourado, fonte do site). Ícone da aba e do app: `icons/mq-*.png` (os arquivos `icon*` antigos, do desenho 3D, ficaram guardados).
