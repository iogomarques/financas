# Finanças Marques — visual (redesign 2026-12)

Direção: **colorido, no estilo do app Minhas Finanças** (formas: pílulas, botão "+" redondo, cards bem
arredondados e sem borda no escuro, logo grande no menu), com menu agrupado e fonte Geist.
Bastante cor onde ajuda a ler: menu, ícones, indicadores e gráficos. Marca: logo do saco de dinheiro com MQ$.

## Tokens (em `css/style.css`)
- Base: `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-2`, `--muted` (topo do arquivo).
- Marca: `--accent` (dourado; claro `#8c6512`, escuro `#d6ab4a`) — botões principais e destaques.
- Cores vivas (camada **SITE COLORIDO**, fim do arquivo): `--cor-azul`, `--cor-verde`, `--cor-vermelho`,
  `--cor-amarelo`, `--cor-roxo`, `--cor-ciano`, `--cor-rosa`, `--cor-laranja`, `--cor-cinza` (claro e escuro).
- Dinheiro: `--pos` (verde) / `--neg` (vermelho). Gráficos: `--c-receita`, `--c-despesa`, `--c-saldo`.
- Forma (camada **ESTILO MINHAS FINANÇAS**, fim do CSS): `--radius` 20px nos cards, botões/menu/mês em pílula,
  "+" redondo, cards sem borda no tema escuro. Campos usam `--radius-sm` 10px. Ícones redondos e coloridos.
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
- Novas regras visuais vão nos tokens ou nas camadas do fim do CSS (REDESIGN 2026-12, SITE COLORIDO e
  ESTILO MINHAS FINANÇAS — a última vale sobre as outras).

- Interação (camada "interações 2026-12-12" no CSS): botões e cartões clicáveis afundam no clique (`scale(.96)`/`.985`);
  troca de tela entra suave (`main.entrando`); janelas abrem com leve zoom; `instalarIndicadorRede()` mostra a
  barrinha `.carregando-topo` e põe `.ocupado` (rodinha) no botão clicado enquanto a nuvem responde. Tudo
  desligado com `prefers-reduced-motion`.
- Ícone dentro de círculo (`.ic-cat`, `.avatar-conta`) é sempre centralizado com `place-items: center`; ao
  alinhar texto de tabela à esquerda, não aplique a regra nos círculos.
- Valor negativo nunca separa o "-" do número: `fmtBRL` usa um "word joiner" (U+2060) depois do sinal.

## Estrutura
- Computador: menu lateral → Início, Transações, Contas, Cartões, Classificar · **Relatórios** (Buscar e relatórios, Gráficos, Categorias, Calendário, Ano, Todos os anos) · **Sistema** (Ajustes, Ajuda, Sincronizar).
- Celular: barra inferior com Início, Transações, Cartões, Gráficos e **Mais** (folha com as outras telas e o tema).
- Início no celular: ordem própria (`ORDEM_CELULAR`): Visão geral (grade 2×2) → Saldo → Avisos → Últimas despesas → Cartões → Contas → gráficos. Vale enquanto a pessoa não salva a própria ordem em "Configurar resumo".

## Marca
- Logo: **saco de dinheiro branco com "MQ$"** sobre quadrado laranja-dourado (`LOGO()` / `LOGO_SVG` em `js/app.js`).
  Desenho próprio, só cores sólidas (sem degradê: o mesmo SVG aparece no menu e no topo, e degradê com id repetido some).
- Ícone da aba e do app: `icons/logo-32.png`, `logo-180.png`, `logo-192.png`, `logo-512.png` (192/512 quadrados, o
  celular arredonda). Os arquivos `icon*` antigos, do desenho 3D, ficaram guardados.

## Importar e classificar
- Importar extratos é um diálogo largo em 3 passos (arquivos → contas → conferir). Números grandes no resumo:
  verde = já com categoria, laranja = com sugestão. Avisos com ícone (`.hint`), sem caixas coloridas.
- Em Classificar, a sugestão fica num bloco laranja claro acima das categorias, com "Confirmar".
  O botão sugerido tem contorno laranja (`.chip.sugerido`).
- Só as categorias principais aparecem; as subcategorias abrem embaixo ao clicar (a categoria da sugestão fica destacada).
