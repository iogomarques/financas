# Finanças Marques — visual (redesign 2026-12)

Direção: **site colorido e organizado**. Estrutura limpa (cards com borda fina, fonte Geist, menu agrupado),
com bastante cor onde ajuda a ler: menu, ícones, indicadores e gráficos. Marca: dourado do selo MQ$.

## Tokens (em `css/style.css`)
- Base: `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-2`, `--muted` (topo do arquivo).
- Marca: `--accent` (dourado; claro `#8c6512`, escuro `#d6ab4a`) — botões principais e destaques.
- Cores vivas (camada **SITE COLORIDO**, fim do arquivo): `--cor-azul`, `--cor-verde`, `--cor-vermelho`,
  `--cor-amarelo`, `--cor-roxo`, `--cor-ciano`, `--cor-rosa`, `--cor-laranja`, `--cor-cinza` (claro e escuro).
- Dinheiro: `--pos` (verde) / `--neg` (vermelho). Gráficos: `--c-receita`, `--c-despesa`, `--c-saldo`.
- Forma: `--radius` 14px (cards), `--radius-sm` 10px (botões, campos). Ícones redondos e coloridos.
- Fonte: **Geist** (Google Fonts), números tabulares.
- Tema: sempre `html[data-theme="light|dark"]`; o "Auto" é resolvido no `index.html` (`window.aplicarTema`).

## Cor
- Menu: cada tela tem sua cor (`TOM_MENU` em `js/app.js`); o ícone leva a cor e a tela aberta ganha fundo dela.
- Categorias: círculo cheio na cor da categoria (`.ic-cat`). Visão geral e indicadores: círculos coloridos.
- Gráficos: plugin `coresVisiveis` (`js/app.js`) em todos os gráficos:
  - cores **distintas** — fatia/barra com cor igual ou parecida com outra ganha a próxima cor livre de `CORES_VIVAS`;
  - cor que quase some no fundo (contraste < 1,5:1, ex.: branco no tema claro) é puxada até aparecer; as vivas não mudam;
  - fatia mínima de 2,5% na rosca e barra mínima de 2,5% da maior; a dica mostra sempre o valor real.
  - Legendas de pizza usam `fatia.cor` (de `fatiasPorCategoria` → `distinguir`), igual ao gráfico.
- Em JS use `cssVar('--token')` ou as listas `PALETA` / `CORES_VIVAS`; barras em HTML: `corVisivel(cor)`.

## Regras
- Ícones: só Material Symbols Rounded (adicione o nome em `icon_names` no `index.html`). Sem emoji.
- Sem barra colorida de um lado só (card, menu, títulos) e sem rótulo em CAIXA ALTA acima de título/valor.
- Novas regras visuais vão nos tokens ou nas camadas do fim do CSS (REDESIGN 2026-12 e SITE COLORIDO).

## Estrutura
- Computador: menu lateral → Início, Transações, Contas, Cartões, Classificar · **Relatórios** (Gráficos, Categorias, Calendário, Ano, Todos os anos) · **Sistema** (Ajustes, Ajuda, Sincronizar).
- Celular: barra inferior com Início, Transações, Cartões, Gráficos e **Mais** (folha com as outras telas e o tema).
- Início no celular: ordem própria (`ORDEM_CELULAR`): Visão geral (grade 2×2) → Saldo → Avisos → Últimas despesas → Cartões → Contas → gráficos. Vale enquanto a pessoa não salva a própria ordem em "Configurar resumo".

## Marca
- Dentro do site o logo é o selo `LOGO()` ("MQ$" em dourado, fonte do site). Ícone da aba e do app: `icons/mq-*.png` (os arquivos `icon*` antigos, do desenho 3D, ficaram guardados).
