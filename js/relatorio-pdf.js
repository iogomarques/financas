// PDF do relatório (Buscar e relatórios): gerado no navegador com jsPDF, para baixar ou imprimir.
// Recebe os dados já prontos (textos e valores) de app.js; aqui só desenha.
// Muitas transações → a lista vai em 2 colunas por página e com letra menor, para não virar dezenas de folhas.

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
let carregando = null;
function carregarJsPdf() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!carregando) {
    carregando = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = JSPDF; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = () => { if (window.jspdf?.jsPDF) ok(window.jspdf.jsPDF); else { carregando = null; falha(new Error('Não deu para carregar o gerador de PDF.')); } };
      s.onerror = () => { carregando = null; falha(new Error('Não deu para carregar o gerador de PDF. Confira a internet e tente de novo.')); };
      document.head.appendChild(s);
    });
  }
  return carregando;
}

// cores fixas para papel (o tema da tela não vale aqui)
const COR = {
  tinta: '#1f2328', suave: '#6b7280', linha: '#e5e7eb', zebra: '#f8f8f6', faixa: '#1c1a17',
  ouro: '#b8862b', azul: '#2563eb', roxo: '#7c3aed', verde: '#16a34a', vermelho: '#c2410c', cinza: '#64748b',
};
const rgb = (hex) => {
  const h = String(hex || '').trim().replace('#', '');
  const x = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return /^[0-9a-f]{6}$/i.test(x) ? [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)) : [148, 163, 184];
};
const clarear = (hex, f) => rgb(hex).map((v) => Math.round(v + (255 - v) * f));
// a fonte padrão do PDF só tem o alfabeto latino (acentos ok); troca o resto
const txt = (s) => String(s ?? '').replace(/[\u2212]/g, '-').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\u203a]/g, '>')
  .replace(/[^\x20-\x7e\xa1-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/g, '');

export async function gerarPdfRelatorio(d) {
  const JsPDF = await carregarJsPdf();
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  const W = 210, H = 297, M = 12, LARG = W - 2 * M, BASE = H - 14;
  const cor = (hex, tipo = 'text') => { const c = Array.isArray(hex) ? hex : rgb(hex); doc[tipo === 'text' ? 'setTextColor' : tipo === 'fill' ? 'setFillColor' : 'setDrawColor'](...c); };
  const fonte = (tam, peso = 'normal') => { doc.setFont('helvetica', peso); doc.setFontSize(tam); };
  const escrever = (s, x, y, o) => doc.text(txt(s), x, y, o);
  const cortar = (s, larg) => {
    let t = txt(s);
    if (doc.getTextWidth(t) <= larg) return t;
    while (t.length > 1 && doc.getTextWidth(t + '…') > larg) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  };

  // ---------- cabeçalho (só na 1ª página)
  cor(COR.faixa, 'fill'); doc.rect(0, 0, W, 30, 'F');
  cor(COR.ouro, 'fill'); doc.rect(0, 30, W, 1.2, 'F');
  fonte(17, 'bold'); cor('#ffffff'); escrever(d.titulo, M, 13);
  fonte(10); cor(clarear(COR.ouro, .25)); escrever(cortar(d.subtitulo, LARG - 52), M, 21);
  fonte(8); cor('#bdbdbd'); escrever(`Gerado em ${d.geradoEm}`, W - M, 13, { align: 'right' });
  let y = 38;

  // filtros usados (fora o período, que já está no subtítulo)
  if (d.filtros.length) {
    fonte(7.5);
    let x = M;
    for (const [k, v] of d.filtros) {
      const rot = `${k}: `;
      fonte(7.5); const wRot = doc.getTextWidth(txt(rot));
      fonte(7.5, 'bold'); const val = cortar(v, 80), wVal = doc.getTextWidth(val);
      fonte(7.5);
      const w = wRot + wVal + 5;
      if (x + w > W - M) { x = M; y += 6; }
      cor('#f1f0ec', 'fill'); doc.roundedRect(x, y - 3.6, w, 5.2, 1.4, 1.4, 'F');
      cor(COR.suave); escrever(rot, x + 2.5, y);
      fonte(7.5, 'bold'); cor(COR.tinta); escrever(val, x + 2.5 + wRot, y); fonte(7.5);
      x += w + 2.5;
    }
    y += 6;
  }

  // ---------- números do resumo (cartões coloridos)
  const cards = d.cards;
  const gap = 3, cw = (LARG - gap * (cards.length - 1)) / cards.length, ch = 17;
  cards.forEach((c, i) => {
    const x = M + i * (cw + gap);
    cor(clarear(c.cor, .9), 'fill'); doc.roundedRect(x, y, cw, ch, 2, 2, 'F');
    cor(c.cor, 'fill'); doc.roundedRect(x, y, 1.4, ch, .7, .7, 'F');
    fonte(6.5, 'bold'); cor(c.cor); escrever(c.rot.toUpperCase(), x + 4, y + 5.5);
    let tam = 11.5; fonte(tam, 'bold');
    while (tam > 7 && doc.getTextWidth(txt(c.valor)) > cw - 6) { tam -= .5; fonte(tam, 'bold'); }
    cor(COR.tinta); escrever(c.valor, x + 4, y + 12.5);
    if (c.sub) { fonte(6); cor(COR.suave); escrever(cortar(c.sub, cw - 6), x + 4, y + 15.5); }
  });
  y += ch + 5;

  // débito × crédito: uma barra só, com as duas partes
  if (d.formas) {
    const { debito, credito } = d.formas, tot = debito + credito;
    if (tot > 0 && debito >= 0 && credito >= 0) {
      const wd = LARG * (debito / tot);
      cor(COR.azul, 'fill'); doc.roundedRect(M, y, Math.max(wd, .1), 3.2, 1, 1, 'F');
      cor(COR.roxo, 'fill'); if (LARG - wd > .1) doc.roundedRect(M + wd, y, LARG - wd, 3.2, 1, 1, 'F');
      fonte(7, 'bold');
      cor(COR.azul); escrever(`Débito (contas) ${d.formasTxt.debito} · ${Math.round(debito / tot * 100)}%`, M, y + 7.5);
      cor(COR.roxo); escrever(`Crédito (cartões) ${d.formasTxt.credito} · ${Math.round(credito / tot * 100)}%`, W - M, y + 7.5, { align: 'right' });
      y += 13;
    }
  }

  // ---------- resumo por grupo (categoria, conta, mês...) com barras
  if (d.grupos.length > 1) {
    fonte(10, 'bold'); cor(COR.tinta); escrever(d.grupoTitulo, M, y + 3); y += 7;
    const maxAbs = Math.max(...d.grupos.map((g) => Math.abs(g.total))) || 1;
    const colN = M + 70, colBar = M + 86, barW = LARG - 86 - 44;
    fonte(6.5, 'bold'); cor(COR.suave);
    escrever('QTD.', colN, y, { align: 'right' }); escrever('VALOR', W - M - 14, y, { align: 'right' }); escrever('%', W - M, y, { align: 'right' });
    y += 1.5; cor(COR.linha, 'draw'); doc.setLineWidth(.3); doc.line(M, y, W - M, y); y += 3.8;
    for (const g of d.grupos) {
      if (y > BASE - 6) { doc.addPage(); y = M + 4; }
      cor(g.cor, 'fill'); doc.circle(M + 1.3, y - 1.1, 1.3, 'F');
      fonte(8); cor(COR.tinta); escrever(cortar(g.nome, 60), M + 4.5, y);
      fonte(7.5); cor(COR.suave); escrever(String(g.qtd), colN, y, { align: 'right' });
      cor('#f0efea', 'fill'); doc.roundedRect(colBar, y - 2.6, barW, 2.8, 1, 1, 'F');
      cor(g.cor, 'fill'); doc.roundedRect(colBar, y - 2.6, Math.max(.8, barW * Math.abs(g.total) / maxAbs), 2.8, 1, 1, 'F');
      fonte(8, 'bold'); cor(COR.tinta); escrever(g.valor, W - M - 14, y, { align: 'right' });
      fonte(7.5); cor(COR.suave); escrever(g.pct, W - M, y, { align: 'right' });
      y += 5.2;
    }
    y += 3;
  }

  // ---------- lista de transações
  const n = d.linhas.length;
  const duas = n > 35;                 // muitas → 2 colunas
  const enxuta = n > 300;              // muitíssimas → só o nome (até 2 linhas); a cor da faixa é a categoria, o ponto é débito/crédito
  const cols = duas ? 2 : 1, gapC = 6, colW = (LARG - gapC * (cols - 1)) / cols;
  const fD = enxuta ? 6.3 : duas ? 7 : 8.2, fM = enxuta ? 5.6 : duas ? 6 : 6.8;
  const lh = fD * .42;                 // altura de uma linha de texto (mm)
  const mesmoAno = new Set(d.linhas.map((l) => l.data.slice(-2))).size <= 1;
  const wData = enxuta ? (mesmoAno ? 8.5 : 11.5) : duas ? 10.5 : 13, wValor = duas ? 17 : 22, wDesc = colW - 2 - wData - wValor - 2;

  if (y > BASE - 30) { doc.addPage(); y = M + 4; }
  if (enxuta) {
    fonte(6.5); cor(COR.suave);
    escrever('Lista compacta: a faixa à esquerda tem a cor da categoria; o ponto azul é débito e o roxo é crédito. Categoria e conta de cada uma: use o CSV.', M, y + 9.5);
  }
  const tit = `Transações (${n.toLocaleString('pt-BR')})`;
  fonte(10, 'bold'); cor(COR.tinta); escrever(tit, M, y + 3);
  const wTit = doc.getTextWidth(txt(tit));
  fonte(7); cor(COR.suave); escrever('em ordem de data', M + 4 + wTit, y + 3);
  y += enxuta ? 12 : 7;

  const cabecalho = (x, yy) => {
    fonte(6.2, 'bold'); cor(COR.suave);
    escrever('DATA', x + 2, yy); escrever(enxuta ? 'DESCRIÇÃO' : 'DESCRIÇÃO · CATEGORIA · CONTA', x + 2 + wData, yy); escrever('VALOR', x + colW, yy, { align: 'right' });
    cor('#9ca3af', 'draw'); doc.setLineWidth(.35); doc.line(x, yy + 1.3, x + colW, yy + 1.3);
    return yy + 4.2;
  };
  // mede antes de desenhar, para saber quanto cada linha ocupa
  const medir = (l) => {
    fonte(fD, 'bold');
    let linhas = doc.splitTextToSize(txt(l.desc), wDesc);
    if (linhas.length > 2) linhas = [linhas[0], cortar(linhas.slice(1).join(' '), wDesc)];
    return { linhas, h: linhas.length * lh + (enxuta ? 0 : fM * .42 + .4) + (enxuta ? 1.3 : 1.8) };
  };

  let col = 0, topo = y, yc = cabecalho(M, y), zebra = false;
  const xCol = () => M + col * (colW + gapC);
  const proxima = () => {
    if (col < cols - 1) { col += 1; yc = cabecalho(xCol(), topo); return; }
    doc.addPage(); col = 0; topo = M + 4; yc = cabecalho(M, topo);
  };
  for (const l of d.linhas) {
    const m = medir(l);
    if (yc + m.h > BASE) proxima();
    const x = xCol();
    if (zebra) { cor(COR.zebra, 'fill'); doc.rect(x, yc - 0.2, colW, m.h, 'F'); }
    zebra = !zebra;
    cor(l.corCat, 'fill'); doc.rect(x, yc - 0.2, .9, m.h, 'F');
    let yy = yc + lh + .3;
    fonte(fM + .4); cor(COR.suave); escrever(enxuta && mesmoAno ? l.data.slice(0, 5) : l.data, x + 2, yy);
    if (enxuta && l.forma) { cor(l.corForma, 'fill'); doc.circle(x + wData + .6, yy - lh * .35, .65, 'F'); }
    fonte(fD, 'bold'); cor(COR.tinta);
    m.linhas.forEach((ln, i) => escrever(ln, x + 2 + wData, yy + i * lh));
    fonte(fD, 'bold'); cor(l.corValor); escrever(l.valor, x + colW, yy, { align: 'right' });
    if (!enxuta) {
      const ym = yy + (m.linhas.length - 1) * lh + fM * .42 + .5;
      let xm = x + 2 + wData;
      if (l.forma) {
        fonte(fM - .3, 'bold'); const t = l.forma.toUpperCase(), wt = doc.getTextWidth(t) + 2;
        cor(clarear(l.corForma, .86), 'fill'); doc.roundedRect(xm, ym - fM * .32, wt, fM * .42, .8, .8, 'F');
        cor(l.corForma); escrever(t, xm + 1, ym - .05); xm += wt + 1.5;
      }
      fonte(fM); cor(COR.suave); escrever(cortar(l.meta, x + colW - xm - 1), xm, ym);
    }
    yc += m.h;
  }
  // total no fim da lista
  if (yc + 8 > BASE) proxima();
  const xt = xCol();
  cor(COR.tinta, 'draw'); doc.setLineWidth(.4); doc.line(xt, yc + .6, xt + colW, yc + .6);
  fonte(8, 'bold'); cor(COR.tinta);
  escrever(`Total · ${n.toLocaleString('pt-BR')} ${n === 1 ? 'transação' : 'transações'}`, xt + 2, yc + 5);
  escrever(d.totalTxt, xt + colW, yc + 5, { align: 'right' });

  // ---------- rodapé em todas as páginas (sem nome nem endereço do site)
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    cor(COR.linha, 'draw'); doc.setLineWidth(.3); doc.line(M, H - 10, W - M, H - 10);
    fonte(7); cor(COR.suave);
    escrever(cortar(`${d.titulo} · ${d.subtitulo}`, LARG - 30), M, H - 6);
    escrever(`Página ${p} de ${paginas}`, W - M, H - 6, { align: 'right' });
  }
  return doc;
}

/** Baixa o PDF com o nome dado. */
export async function baixarPdfRelatorio(d, nomeArquivo) {
  const doc = await gerarPdfRelatorio(d);
  doc.save(nomeArquivo);
}

/** Abre a janela de impressão já com o PDF pronto (sem cabeçalho/rodapé do navegador). */
export async function imprimirPdfRelatorio(d) {
  const doc = await gerarPdfRelatorio(d);
  const url = URL.createObjectURL(doc.output('blob'));
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  fr.src = url;
  document.body.appendChild(fr);
  await new Promise((ok) => { fr.onload = ok; setTimeout(ok, 4000); });
  try { fr.contentWindow.focus(); fr.contentWindow.print(); }
  catch { window.open(url, '_blank'); }
  setTimeout(() => { fr.remove(); URL.revokeObjectURL(url); }, 120000);
}
