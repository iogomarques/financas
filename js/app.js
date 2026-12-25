import { createStore, PREFS_PADRAO } from './store.js?v=20261224220444';
import { MESES, MESES_CURTO, indexMeses, linhaMes, linhasDoAno, estatisticas, anosComDados, mesTemDados, aplicarLancamentos } from './calc.js?v=20261224220444';
import { fmtBRL, fmtNum, fmtPct, esc, parseExpr, toInputText, round2 } from './util.js?v=20261224220444';
import { lerPlanilha } from './importer.js?v=20261224220444';
import { normDesc } from './extrato.js?v=20261224220444';
import { textoBase, regraPara, sugerir, regraPadrao, detectarTransferencia, palavrasChave, mesmaLoja } from './classes.js?v=20261224220444';
import { ILUSTRA } from './ilustra.js?v=20261224220444';
import { criarClassificador, MODELO_CATEGORIAS, MODELO_CONTAS } from './classificador.js?v=20261224220444';
import { CORES_CATEGORIA } from './icones.js?v=20261224220444';
import { abrirEditorCategoria } from './editor-categoria.js?v=20261224220444';
import { baixarPdfRelatorio, imprimirPdfRelatorio } from './relatorio-pdf.js?v=20261224220444';
import { abrirImportacaoLote } from './importar.js?v=20261224220444';

const app = document.getElementById('app');
const S = {
  store: null,
  user: null,
  data: dadosVazios(),
  perfilId: null,
  charts: [],
};

/* ================================================================ helpers */
function toast(msg, tipo = 'ok') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `show ${tipo}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = ''), 3200);
}

/* ---- "Segure para excluir": confirmação sem janela de aviso.
   Adaptado de UI Moments (MIT) — https://github.com/guanmo-ai/ui-moments — © 2026 guanmo-ai */
const ICON_LIXO = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 6h12M8 6V4h4v2m-6.5 0 .7 10h7.6l.7-10M8.5 9v4.5m3-4.5v4.5"/></svg>';
function btnSegurar(rotulo, attrs = '', extra = '') {
  return `<button type="button" class="segurar ${extra}" ${attrs} title="Segure o botão para ${rotulo.toLowerCase()}">
    <span class="segurar-fill" aria-hidden="true"></span>
    <span class="segurar-rotulo">${ICON_LIXO}<span>${rotulo}</span></span>
    <svg class="segurar-ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
    <span class="segurar-dica" aria-live="polite"></span>
  </button>`;
}
/** Liga o botão: segurar ~1 s (mouse, dedo, Enter ou Espaço) confirma; soltar antes desfaz. */
function segurarParaConfirmar(btn, aoConfirmar) {
  const fill = btn.querySelector('.segurar-fill');
  const rotulo = btn.querySelector('.segurar-rotulo');
  const dica = btn.querySelector('.segurar-dica');
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DURACAO = 1000;
  let anim = null, tremor = null, inicio = 0, tDica;
  const avisar = (txt) => {
    clearTimeout(tDica);
    dica.textContent = txt;
    dica.toggleAttribute('data-show', !!txt);
    if (txt) tDica = setTimeout(() => dica.removeAttribute('data-show'), 1600);
  };
  const comecar = () => {
    if (btn.dataset.feito !== undefined || anim?.playbackRate > 0) return;
    inicio = performance.now();
    btn.dataset.segurando = '';
    if (anim) anim.updatePlaybackRate(1);
    else {
      anim = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: DURACAO, easing: 'cubic-bezier(.45,0,.6,1)', fill: 'forwards' });
      anim.onfinish = terminou;
    }
    anim.play();
    if (!calmo) tremor = rotulo.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-.6px)' }, { transform: 'translateX(.6px)' }, { transform: 'translateX(0)' }], { duration: 110, iterations: Infinity, delay: DURACAO * 0.55 });
  };
  const soltar = () => {
    if (!anim || anim.playbackRate < 0 || btn.dataset.feito !== undefined) return;
    delete btn.dataset.segurando;
    tremor?.cancel();
    if (performance.now() - inicio < 260) avisar('Segure o botão para confirmar');
    anim.updatePlaybackRate(calmo ? -100 : -3.2);
  };
  function terminou() {
    if (anim.playbackRate < 0) { anim.cancel(); anim = null; return; }
    tremor?.cancel();
    delete btn.dataset.segurando;
    btn.dataset.feito = '';
    btn.setAttribute('aria-label', 'Confirmado');
    setTimeout(aoConfirmar, calmo ? 0 : 380); // deixa ver o ✓ antes de sumir
  }
  btn.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    btn.setPointerCapture(e.pointerId);
    comecar();
  });
  for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(tipo, soltar);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); comecar(); } });
  btn.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); soltar(); } });
  btn.addEventListener('blur', soltar);
  btn.addEventListener('click', (e) => e.preventDefault()); // um clique rápido não confirma
}

const cls = (v) => (v === null || v === undefined ? '' : v < 0 ? 'neg' : v > 0 ? 'pos' : '');
const money = (v) => `<span class="${cls(v)}">${fmtBRL(v)}</span>`;
/** Valor em destaque: centavos na mesma cor e tamanho do resto (pedido do usuário). */
const grande = (v) => fmtBRL(v);

/* tema: 'light' (padrão), 'dark' ou 'auto' (segue o aparelho) */
function temaAtual() { try { return localStorage.getItem('financas-tema') || 'dark'; } catch { return 'dark'; } }
function definirTema(t) {
  try { localStorage.setItem('financas-tema', t); } catch { /* sem armazenamento */ }
  window.aplicarTema?.();
  render();
}
function seletorTema() {
  const t = temaAtual();
  return `<div class="tema" role="group" aria-label="Tema">
    ${[['light', 'Claro'], ['auto', 'Auto'], ['dark', 'Escuro']].map(([v, n]) =>
      `<button type="button" data-tema="${v}" class="${t === v ? 'ativo' : ''}" aria-pressed="${t === v}">${n}</button>`).join('')}
  </div>`;
}

/* modo de uso: 'organizacao' (planilha) ou 'controle' (extratos e categorias) */
const MODOS = {
  organizacao: {
    nome: 'Organização',
    texto: 'Como a planilha: você lança os totais do mês (receita, débito, cada cartão, investimento, saldo) e vê o resumo do mês e do ano.',
  },
  controle: {
    nome: 'Controle',
    texto: 'Para acompanhar tudo de perto: importa os extratos das contas e cartões, classifica cada gasto (pessoal ou empresa) e vê quanto foi para cada categoria.',
  },
};
function modo() { return prefs().modo || 'organizacao'; }
function ehControle() { return modo() === 'controle'; }
async function definirModo(m) {
  S.data.prefs[S.perfilId] = await S.store.savePrefs(S.perfilId, { ...prefs(), modo: m });
}
/** Cartões para escolher o modo (conta nova e Ajustes). */
function escolhaModo(titulo = 'Como você vai usar o site?') {
  const atual = prefs().modo;
  return `<section class="card escolha-modo">
    <h2>${titulo}</h2>
    <div class="modos">
      ${Object.entries(MODOS).map(([k, m]) => `
        <button type="button" class="modo-op ${atual === k ? 'ativo' : ''}" data-modo="${k}" aria-pressed="${atual === k}">
          <span class="modo-icone" aria-hidden="true">${k === 'controle' ? ICON.classificar : ICON.ano}</span>
          <b>Modo ${m.nome}</b><span>${m.texto}</span>
          ${atual === k ? '<em>Em uso</em>' : ''}
        </button>`).join('')}
    </div>
    <p class="hint">Dá para trocar quando quiser em Ajustes. Nada é apagado ao trocar.</p>
  </section>`;
}
const cats = () => [...S.data.categorias].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome));
const anoAtual = () => new Date().getFullYear();

function dadosVazios() {
  return { perfis: [], categorias: [], classes: [], regras: [], meses: [], lancamentos: [], prefs: {} };
}
/** Categorias de gasto (Funcionários, Assinaturas...) em ordem. */
const classes = () => [...S.data.classes].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.nome.localeCompare(b.nome));
const classePorId = (id) => S.data.classes.find((c) => c.id === id);
const LADO = { pessoal: 'Pessoal', empresa: 'Empresa' };
/** Despesas ainda sem categoria de gasto. */
const semClasse = (lista) => lista.filter((l) => l.destino === 'despesa' && !l.classe_id);
const receitasSemClasse = (lista) => lista.filter((l) => l.destino === 'receita' && !l.classe_id);
/** Que tipo de categoria um lançamento usa: gasto (despesa) ou receita (receita/rendimento). Transferência não tem. */
const tipoClasseDe = (destino) => (destino === 'despesa' ? 'despesa' : destino === 'receita' || destino === 'rendimento' ? 'receita' : null);
const tipoDaClasse = (c) => (c?.tipo === 'receita' ? 'receita' : 'despesa');
const TIPOS_CLASSE = { despesa: 'Gastos', receita: 'Receitas' };
/** Nome completo: "Mercado › Hortifruti" para subcategorias. */
function nomeClasse(c) {
  if (!c) return '';
  const p = c.pai_id && classePorId(c.pai_id);
  return p ? `${p.nome} › ${c.nome}` : c.nome;
}
/** Categoria principal (a própria, se não for subcategoria). */
const raizClasse = (c) => (c?.pai_id && classePorId(c.pai_id)) || c;
/** Categorias de um tipo em árvore: cada principal seguida das suas subcategorias (nivel 0/1). */
function arvoreClasses(tipo, { incluir = null, todas = false } = {}) {
  const lista = classes().filter((c) => tipoDaClasse(c) === tipo && (todas || c.ativo !== false || c.id === incluir));
  const ids = new Set(lista.map((c) => c.id));
  const raizes = lista.filter((c) => !c.pai_id || !ids.has(c.pai_id));
  return raizes.flatMap((r) => [{ ...r, nivel: 0 }, ...lista.filter((c) => c.pai_id === r.id).map((c) => ({ ...c, nivel: 1 }))]);
}
/** <option>s de categoria do tipo, com as subcategorias recuadas. */
function opcoesClasses(tipo, sel, vazio = '— sem categoria —') {
  return `<option value="">${vazio}</option>` + arvoreClasses(tipo, { incluir: sel }).map((c) =>
    `<option value="${c.id}" ${sel === c.id ? 'selected' : ''}>${c.nivel ? '   ↳ ' : ''}${esc(c.nome)}</option>`).join('');
}
/**
 * Palavras comuns nos extratos dos bancos → nome da categoria sugerida.
 * Só vale quando ainda não há regra nem histórico, e só se a pessoa tiver uma categoria com esse nome.
 */
/* Classificação automática (js/classificador.js). O classificador é montado de novo só quando
   os dados mudam (categorias, regras ou lançamentos), então dá para chamar milhares de vezes. */
let cacheClassificador = { chave: '', c: null };
function classificador() {
  const d = S.data;
  const chave = `${d.classes.length}|${d.regras.length}|${d.lancamentos.length}|${d.lancamentos.filter((l) => l.classe_id).length}`;
  if (cacheClassificador.chave !== chave || cacheClassificador.ref !== d) {
    cacheClassificador = { chave, ref: d, c: criarClassificador({ classes: d.classes, regras: d.regras, lancamentos: d.lancamentos }) };
  }
  return cacheClassificador.c;
}
/** Lado padrão de uma conta: "Conta empresa" → empresa; as outras → pessoal (ou o que o arquivo disser). */
const escopoDaConta = (conta, fallback = 'pessoal') => (conta?.subtipo === 'empresa' ? 'empresa' : fallback);
/** Sugere categoria (regra → histórico → nome → parecido → palavra do banco) só entre as do tipo certo. */
function sugerirClasse(descricao, tipo, escopoPadrao) {
  return classificador().sugerir(descricao, { tipo, escopoConta: escopoPadrao });
}
/* ------------------------------------------------ parcelas e recorrência */
const RECORRENCIAS = { fixa: 'Fixa', parcelada: 'Parcelada', variavel: 'Variável' };
const COR_RECORRENCIA = { fixa: '#6366f1', parcelada: '#f59e0b', variavel: '#14b8a6' };
/** "PARC 03/10", "PARCELA 3 DE 10" e, em cartão, "LOJA 03/10" no fim da descrição → { parcela: 3, parcelas: 10 }. */
function detectarParcela(desc, { cartao = false } = {}) {
  const s = String(desc || '').toUpperCase();
  const m = s.match(/PARC(?:ELA)?\.?\s*(\d{1,2})\s*(?:\/|DE)\s*(\d{1,2})/) || s.match(/(\d{1,2})\s+DE\s+(\d{1,2})\s*$/)
    || (cartao && s.match(/(?:^|\s)(\d{1,2})\s*\/\s*(\d{1,2})\s*$/));
  if (!m) return null;
  const p = Number(m[1]), t = Number(m[2]);
  return p >= 1 && t >= 2 && p <= t && t <= 99 ? { parcela: p, parcelas: t } : null;
}
/**
 * Gasto fixo = mesma descrição com o MESMO valor (até 3% de diferença) em 2 ou mais meses:
 * assinaturas, mensalidades, contas de valor certo. Mercado e posto variam e ficam como variáveis.
 */
let cacheFixas = { n: -1, mapa: null };
function gastosPorDescricao() {
  if (cacheFixas.n === S.data.lancamentos.length && cacheFixas.ref === S.data.lancamentos) return cacheFixas.mapa;
  const mapa = new Map();
  for (const l of S.data.lancamentos) {
    if (l.destino !== 'despesa' || l.parcelas || sentidoDe(l) === 'entrada') continue; // estorno não é gasto fixo
    const k = textoBase(l.descricao); if (!k) continue;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push({ mes: String(l.data).slice(0, 7), valor: l.valor });
  }
  cacheFixas = { n: S.data.lancamentos.length, ref: S.data.lancamentos, mapa };
  return mapa;
}
/** Fixa, parcelada ou variável: o que foi marcado, senão o que dá para deduzir. */
function recorrenciaDe(l) {
  if (l.recorrencia) return l.recorrencia;
  if (l.parcelas) return 'parcelada';
  const iguais = (gastosPorDescricao().get(textoBase(l.descricao)) || []).filter((x) => Math.abs(x.valor - l.valor) <= l.valor * 0.03);
  return new Set(iguais.map((x) => x.mes)).size >= 2 ? 'fixa' : 'variavel';
}
const textoParcela = (l) => (l.parcelas ? `${l.parcela}/${l.parcelas}` : '');

/** Texto curto de um lançamento: categoria (ou "sem categoria" / tipo). */
function rotuloLanc(l) {
  const c = classePorId(l.classe_id);
  if (c) return nomeClasse(c);
  return l.destino === 'despesa' ? 'sem categoria' : DESTINOS[l.destino];
}

/* ------------------------------------------------ conferência de erros */
const IGNORADOS_KEY = 'financas-conferencia-ok';
function lerIgnorados() { try { return new Set(JSON.parse(localStorage.getItem(IGNORADOS_KEY)) || []); } catch { return new Set(); } }
function ignorar(chave) {
  const s = lerIgnorados(); s.add(chave);
  try { localStorage.setItem(IGNORADOS_KEY, JSON.stringify([...s])); } catch { /* sem armazenamento */ }
}
const diasEntre = (a, b) => Math.abs((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 86400000);

/**
 * Procura erros comuns nos lançamentos de um mês (ou de todos, sem prefixo).
 * Cada problema: { chave, tipo, titulo, texto, ids, acoes: [{rotulo, fazer}] }
 */
/** Lado da conta/cartão: 'empresa' (subtipo empresa) ou 'pessoal'. */
const ladoDaConta = (id) => (S.data.categorias.find((c) => c.id === id)?.subtipo === 'empresa' ? 'empresa' : 'pessoal');
/* conferir() compara cada lançamento com os outros (pesado com milhares) e roda a cada tela, por causa do contador
   do menu. Guarda o resultado enquanto nada do que ele usa mudou: lançamentos (campos lidos aqui), contas,
   "Está certo" marcados e os seus nomes. A assinatura é uma passada só pelos dados. */
const cacheConferir = { assinatura: null, porPrefixo: new Map() };
function assinaturaConferir() {
  let h = 0;
  const mistura = (txt) => { for (let i = 0; i < txt.length; i++) h = (Math.imul(h, 31) + txt.charCodeAt(i)) | 0; };
  for (const l of S.data.lancamentos) mistura(`${l.id}|${l.data}|${l.valor}|${l.destino}|${l.sentido}|${l.categoria_id}|${l.chave}|${l.conta}|${l.descricao}\n`);
  for (const c of S.data.categorias) mistura(`${c.id}|${c.nome}|${c.tipo}|${c.subtipo}\n`);
  let ign = ''; try { ign = localStorage.getItem(IGNORADOS_KEY) || ''; } catch { /* sem armazenamento */ }
  mistura(ign); mistura(JSON.stringify(prefs().meus_nomes || []));
  return `${S.data.lancamentos.length}:${S.data.categorias.length}:${h}`;
}
function conferir(prefixo = '') {
  const assinatura = assinaturaConferir();
  if (assinatura !== cacheConferir.assinatura) { cacheConferir.assinatura = assinatura; cacheConferir.porPrefixo.clear(); }
  if (!cacheConferir.porPrefixo.has(prefixo)) cacheConferir.porPrefixo.set(prefixo, conferirAgora(prefixo));
  return cacheConferir.porPrefixo.get(prefixo);
}
function conferirAgora(prefixo = '') {
  const doMes = S.data.lancamentos.filter((l) => !prefixo || String(l.data).startsWith(prefixo));
  const ignorados = lerIgnorados();
  const nomes = prefs().meus_nomes || [];
  const problemas = [];
  const usados = new Set();

  // 1) Mesmo valor saindo de uma conta e entrando em outra (até 3 dias): transferência entre as próprias contas
  const saidas = doMes.filter((l) => sentidoDe(l) === 'saida');
  for (const s of saidas) {
    const e = doMes.find((x) => x.id !== s.id && !usados.has(x.id) && sentidoDe(x) === 'entrada' && x.destino !== 'despesa' // estorno não é transferência
      && Math.abs(x.valor - s.valor) < 0.005 && diasEntre(x.data, s.data) <= 3 && contaDe(x) !== contaDe(s));
    if (!e || usados.has(s.id)) continue;
    if (s.destino === 'transferencia' && e.destino === 'transferencia') continue;
    usados.add(s.id); usados.add(e.id);
    problemas.push({
      chave: `par:${s.id}:${e.id}`, tipo: 'transferencia',
      titulo: `Parece transferência entre suas contas: ${fmtBRL(s.valor)}`,
      texto: `Saiu de <b>${esc(contaDe(s) || '?')}</b> em ${fmtDia(s.data)} ("${esc(s.descricao)}") e entrou em <b>${esc(contaDe(e) || '?')}</b> em ${fmtDia(e.data)} ("${esc(e.descricao)}").
        Se for dinheiro passando de uma conta sua para outra, não é gasto nem receita.`,
      ids: [s.id, e.id],
      acoes: [{ rotulo: 'É transferência (não contar)', fazer: () => virarTransferencia([s.id, e.id]) }],
    });
  }

  // 2) Receita/despesa com o nome das próprias contas ou "mesma titularidade"
  for (const l of doMes) {
    if (usados.has(l.id) || l.destino === 'transferencia') continue;
    const t = detectarTransferencia(l.descricao, nomes);
    // só pelo nome (Meus nomes) sem o outro lado: dinheiro de/para conta inativa, fica receita/despesa (o par cai no item 1)
    if (t === 'propria' && detectarTransferencia(l.descricao, [])) {
      problemas.push({
        chave: `propria:${l.id}`, tipo: 'transferencia',
        titulo: `${l.destino === 'receita' ? 'Receita' : DESTINOS[l.destino]} que parece transferência: ${fmtBRL(l.valor)}`,
        texto: `"${esc(l.descricao)}" em ${fmtDia(l.data)} (${esc(contaDe(l))}) parece transferência ou aplicação entre suas contas. Se foi, não conta como ${l.destino === 'receita' ? 'receita' : 'gasto'}.`,
        ids: [l.id],
        acoes: [{ rotulo: 'É transferência (não contar)', fazer: () => virarTransferencia([l.id]) }],
      });
    }
  }

  // 3) Pagamento de fatura do cartão: confere se há compras de cartão do MESMO lado (pessoal/empresa)
  // no mês do pagamento ou no anterior (a fatura fecha num mês e vence no outro) — nunca em todos os meses juntos.
  const ehCartao = (id) => S.data.categorias.find((c) => c.id === id)?.tipo === 'credito';
  const mesesCartao = new Set(S.data.lancamentos.filter((l) => l.destino === 'despesa' && ehCartao(l.categoria_id))
    .map((l) => `${ladoDaConta(l.categoria_id)}|${String(l.data).slice(0, 7)}`));
  const temComprasCartao = (l) => {
    const [a, m] = String(l.data).split('-').map(Number);
    const ant = anterior(a, m);
    return [`${a}-${pad2(m)}`, `${ant.ano}-${pad2(ant.mes)}`].some((k) => mesesCartao.has(`${ladoDaConta(l.categoria_id)}|${k}`));
  };
  for (const l of doMes) {
    if (detectarTransferencia(l.descricao, []) !== 'fatura') continue;
    const comCompras = temComprasCartao(l);
    if (l.destino === 'despesa' && comCompras && !ehCartao(l.categoria_id)) {
      problemas.push({
        chave: `fatura2x:${l.id}`, tipo: 'duplicado',
        titulo: `Fatura contada duas vezes: ${fmtBRL(l.valor)}`,
        texto: `"${esc(l.descricao)}" está como gasto, mas as compras do cartão também foram lançadas neste mês. Assim o mesmo dinheiro conta duas vezes.`,
        ids: [l.id],
        acoes: [{ rotulo: 'Pagamento é transferência', fazer: () => virarTransferencia([l.id]) }],
      });
    } else if (l.destino === 'transferencia' && !comCompras && !ehCartao(l.categoria_id)) { // crédito no próprio cartão não indica compras faltando
      problemas.push({
        chave: `fatura0:${l.id}`, tipo: 'aviso',
        titulo: `Fatura paga sem as compras do cartão: ${fmtBRL(l.valor)}`,
        texto: `O pagamento "${esc(l.descricao)}" (${fmtDia(l.data)}) não está contando como gasto, e as compras do cartão ainda não foram lançadas.
          Importe o extrato do cartão, ou conte o pagamento como um gasto único.`,
        ids: [l.id],
        acoes: [
          { rotulo: 'Contar como gasto (Fatura do cartão)', fazer: () => faturaComoGasto(l.id) },
          { rotulo: 'Vou importar o cartão', link: `#/lancamentos/${l.data.slice(0, 4)}/${Number(l.data.slice(5, 7))}` },
        ],
      });
    }
  }

  // 3b) Estornos no cartão importados antes como transferência: hoje o estorno diminui o gasto do mês
  const estornosAntigos = doMes.filter((l) => l.destino === 'transferencia' && sentidoDe(l) === 'entrada' && ehCartao(l.categoria_id) && !ehPagamentoFatura(l)
    && !/pagamento|pagto|pgto/.test(normDesc(l.descricao || '')));
  if (estornosAntigos.length) {
    const total = estornosAntigos.reduce((t, l) => t + l.valor, 0);
    problemas.push({
      chave: `estornos:${estornosAntigos.map((l) => l.id).sort().join(',')}`, tipo: 'aviso',
      titulo: `${estornosAntigos.length === 1 ? 'Estorno no cartão' : `${estornosAntigos.length} estornos no cartão`} fora das despesas: ${fmtBRL(total)}`,
      texto: `${estornosAntigos.slice(0, 3).map((l) => `"${esc(l.descricao)}" (${fmtDia(l.data)}, ${fmtBRL(l.valor)})`).join(', ')}${estornosAntigos.length > 3 ? '…' : ''}
        entrou como transferência e não diminui o gasto do mês. Conte como estorno: o valor passa a abater as despesas (depois escolha a categoria da compra devolvida em Classificar).`,
      ids: estornosAntigos.map((l) => l.id),
      acoes: [{ rotulo: 'Contar como estorno', fazer: () => virarEstorno(estornosAntigos.map((l) => l.id)) }],
    });
  }

  // 4) Possível repetido: mesmo dia, mesmo valor, mesma loja/pessoa, em lançamentos diferentes
  const vistos = [];
  for (const l of doMes) {
    if (l.destino === 'transferencia') continue;
    const igual = vistos.find((x) => x.data === l.data && Math.abs(x.valor - l.valor) < 0.005 && x.destino === l.destino && sentidoDe(x) === sentidoDe(l)
      && (normDesc(x.descricao) === normDesc(l.descricao) || mesmaLoja(palavrasChave(x.descricao), palavrasChave(l.descricao)))
      && !(x.chave && l.chave && x.chave !== l.chave && contaDe(x) === contaDe(l))); // no mesmo extrato, ids diferentes = compras diferentes
    if (igual) {
      problemas.push({
        chave: `dup:${igual.id}:${l.id}`, tipo: 'duplicado',
        titulo: `Possível lançamento repetido: ${fmtBRL(l.valor)} em ${fmtDia(l.data)}`,
        texto: `"${esc(igual.descricao)}" (${esc(contaDe(igual))}) e "${esc(l.descricao)}" (${esc(contaDe(l))}). Se for o mesmo gasto lançado duas vezes, exclua um.`,
        ids: [igual.id, l.id],
        acoes: [{ rotulo: 'Excluir o segundo', fazer: () => excluirLancamentos([l.id]) }],
      });
    }
    vistos.push(l);
  }
  return problemas.filter((p) => !ignorados.has(p.chave));
}

async function virarTransferencia(ids) {
  const porSentido = { entrada: [], saida: [] };
  for (const id of ids) {
    const l = S.data.lancamentos.find((x) => x.id === id);
    if (l) porSentido[sentidoDe(l)].push(id);
  }
  for (const [sentido, grupo] of Object.entries(porSentido)) {
    if (!grupo.length) continue;
    const salvos = await S.store.atualizarLancamentos(grupo, { destino: 'transferencia', classe_id: null, sentido });
    for (const s of salvos) {
      const i = S.data.lancamentos.findIndex((x) => x.id === s.id);
      if (i >= 0) S.data.lancamentos[i] = { ...S.data.lancamentos[i], ...s };
    }
  }
}
/** Estorno: despesa que entra (diminui o gasto do mês). Sem categoria até a pessoa escolher a da compra devolvida. */
async function virarEstorno(ids) {
  const salvos = await S.store.atualizarLancamentos(ids, { destino: 'despesa', sentido: 'entrada', classe_id: null });
  for (const s of salvos) {
    const i = S.data.lancamentos.findIndex((x) => x.id === s.id);
    if (i >= 0) S.data.lancamentos[i] = { ...S.data.lancamentos[i], ...s };
  }
}
async function faturaComoGasto(id) {
  const l = S.data.lancamentos.find((x) => x.id === id);
  const ativa = (c) => c.ativo !== false && c.tipo !== 'receita';
  let classe = S.data.classes.find((c) => ativa(c) && !c.pai_id && normDesc(c.nome) === 'cartoes de credito') // a do modelo da família
    || S.data.classes.find((c) => ativa(c) && normDesc(c.nome).startsWith('fatura do cartao'));
  if (!classe) {
    classe = await S.store.saveClasse({ perfil_id: S.perfilId, nome: 'Fatura do cartão (sem detalhe)', cor: '#475569', ordem: S.data.classes.length + 1, ativo: true, escopo_padrao: null });
    S.data.classes.push(classe);
  }
  const conta = l.categoria_id || cats().find((c) => c.tipo === 'debito')?.id || cats()[0]?.id;
  const [salvo] = await S.store.atualizarLancamentos([id], { destino: 'despesa', classe_id: classe.id, categoria_id: conta, sentido: 'saida' });
  const i = S.data.lancamentos.findIndex((x) => x.id === id);
  if (i >= 0 && salvo) S.data.lancamentos[i] = { ...S.data.lancamentos[i], ...salvo };
}
async function excluirLancamentos(ids) {
  for (const id of ids) await S.store.deleteLancamento(id);
  S.data.lancamentos = S.data.lancamentos.filter((x) => !ids.includes(x.id));
}

/** Bloco "Conferir antes de classificar" com os problemas e botões de correção. */
function blocoConferencia(problemas) {
  if (!problemas.length) return '';
  const icone = { transferencia: '⇄', duplicado: '⧉', aviso: '!' };
  // Com muitos itens, fica recolhido para não esconder a fila de classificar
  const recolher = problemas.length > 3;
  return `<section class="card conferencia">
    <details ${recolher ? '' : 'open'}><summary class="conf-cab"><h2>Conferir (${problemas.length})</h2>${recolher ? '<span class="sub">ver</span>' : ''}</summary>
    <p class="sub">O site encontrou movimentações que podem distorcer as contas. Confira e corrija com um clique — ou marque "Está certo".</p>
    ${problemas.map((p, i) => `
      <div class="problema ${p.tipo}" data-p="${i}">
        <span class="problema-icone" aria-hidden="true">${icone[p.tipo] || '!'}</span>
        <div class="problema-txt"><b>${p.titulo}</b><p class="sub">${p.texto}</p>
          <div class="acoes">
            ${p.acoes.map((a, j) => a.link ? `<a class="btn" href="${a.link}">${a.rotulo}</a>` : `<button class="btn ${j === 0 ? 'primario' : ''}" data-acao-p="${j}">${a.rotulo}</button>`).join('')}
            <button class="btn fantasma" data-ok>Está certo</button>
          </div>
        </div>
      </div>`).join('')}
    </details>
  </section>`;
}
function bindConferencia(main, problemas) {
  main.querySelectorAll('.problema').forEach((el) => {
    const p = problemas[Number(el.dataset.p)];
    el.querySelectorAll('[data-acao-p]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { await p.acoes[Number(b.dataset.acaoP)].fazer(); toast('Corrigido.'); render(); }
      catch (e) { toast(e.message, 'erro'); b.disabled = false; }
    }));
    el.querySelector('[data-ok]').addEventListener('click', () => { ignorar(p.chave); render(); });
  });
}

/**
 * Cria as categorias do modelo da família (js/classificador.js), com as subcategorias.
 * Não duplica: o que já existe com o mesmo nome (sem acento/maiúscula) é aproveitado. Devolve quantas criou.
 */
async function criarClassesSugeridas(tipo = 'despesa') {
  let criadas = 0;
  let ordem = S.data.classes.length;
  const doTipo = () => S.data.classes.filter((c) => tipoDaClasse(c) === tipo);
  for (const [nome, cor, escopo_padrao, subs, icone] of MODELO_CATEGORIAS[tipo]) {
    let raiz = doTipo().find((c) => !c.pai_id && normDesc(c.nome) === normDesc(nome));
    if (!raiz) {
      raiz = await S.store.saveClasse({ perfil_id: S.perfilId, nome, cor: corLivre(cor), icone, escopo_padrao, tipo, ordem: ++ordem, ativo: true });
      S.data.classes.push(raiz); criadas++;
    } else if (!raiz.icone && icone) {
      // categoria que já existia: ganha o ícone do modelo (a cor dela fica)
      Object.assign(raiz, await S.store.saveClasse({ ...raiz, icone }));
    }
    for (const sub of subs) {
      if (doTipo().some((c) => c.pai_id === raiz.id && normDesc(c.nome) === normDesc(sub))) continue;
      S.data.classes.push(await S.store.saveClasse({ perfil_id: S.perfilId, nome: sub, cor: raiz.cor || cor, escopo_padrao: raiz.escopo_padrao ?? escopo_padrao, tipo, pai_id: raiz.id, ordem: ++ordem, ativo: true }));
      criadas++;
    }
  }
  return criadas;
}

/** Aplica uma categoria (e o lado) a vários lançamentos; se pedido, cria a regra para as próximas vezes. */
/**
 * Aprendizado: depois de cada classificação, o que passou a ter certeza (mesma descrição já classificada,
 * regra nova) entra sozinho em qualquer mês. Devolve quantos lançamentos foram classificados assim.
 */
async function aplicarAprendizado() {
  const grupos = new Map();
  for (const l of S.data.lancamentos) {
    const tipo = !l.classe_id && tipoClasseDe(l.destino);
    if (!tipo) continue;
    const conta = S.data.categorias.find((c) => c.id === l.categoria_id);
    const s = sugerirClasse(l.descricao, tipo, l.escopo || escopoDaConta(conta));
    if (!s.certeza || !s.classe_id) continue;
    const k = `${s.classe_id}|${s.escopo}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(l.id);
  }
  let n = 0;
  for (const [k, ids] of grupos) {
    const [classe_id, escopo] = k.split('|');
    const salvos = await S.store.atualizarLancamentos(ids, { classe_id, escopo });
    for (const x of salvos) {
      const i = S.data.lancamentos.findIndex((y) => y.id === x.id);
      if (i >= 0) S.data.lancamentos[i] = { ...S.data.lancamentos[i], ...x };
    }
    n += ids.length;
  }
  return n;
}
const textoAprendeu = (n) => (n ? ` · +${n} classificados sozinhos (o site aprendeu)` : '');

async function classificar(ids, classeId, ladoEscolhido, textoRegra) {
  const classe = classePorId(classeId);
  const porLado = new Map();
  for (const id of ids) {
    const l = S.data.lancamentos.find((x) => x.id === id);
    const lado = ladoEscolhido || classe?.escopo_padrao || l?.escopo || 'pessoal';
    if (!porLado.has(lado)) porLado.set(lado, []);
    porLado.get(lado).push(id);
  }
  for (const [lado, grupo] of porLado) {
    const salvos = await S.store.atualizarLancamentos(grupo, { classe_id: classeId, escopo: lado });
    for (const s of salvos) {
      const i = S.data.lancamentos.findIndex((x) => x.id === s.id);
      if (i >= 0) S.data.lancamentos[i] = { ...S.data.lancamentos[i], ...s };
    }
  }
  if (textoRegra && textoRegra.length >= 2) {
    const regra = await S.store.saveRegra({ perfil_id: S.perfilId, texto: textoRegra, classe_id: classeId, escopo: ladoEscolhido || null });
    const i = S.data.regras.findIndex((r) => r.texto === regra.texto);
    if (i >= 0) S.data.regras[i] = regra; else S.data.regras.push(regra);
  }
}
/** Meses com os lançamentos já somados (é isso que as telas mostram). */
function efetivos() {
  return aplicarLancamentos(S.data.meses, S.data.lancamentos);
}
/** Percentuais de "Organização finanças" do perfil do usuário. */
function prefs() {
  return { ...PREFS_PADRAO, ...(S.data.prefs[S.perfilId] || {}) };
}

/* Tipos de rendimento criados pela pessoa (fora da receita), além de rendimento, cashback e outras rendas */
const tiposRenda = () => (Array.isArray(prefs().rendas_tipos) ? prefs().rendas_tipos : []);
async function salvarTiposRenda(lista) {
  S.data.prefs[S.perfilId] = await S.store.savePrefs(S.perfilId, { ...prefs(), rendas_tipos: lista });
}
async function criarTipoRenda() {
  const nome = (prompt('Nome do novo tipo de rendimento (ex.: Dividendos, Tesouro, Cashback Nubank):') || '').trim().slice(0, 40);
  if (!nome) return null;
  if (tiposRenda().some((t) => normDesc(t.nome) === normDesc(nome)) || ['rendimento', 'cashback', 'outras rendas'].includes(normDesc(nome))) { toast('Já existe um tipo com esse nome.', 'erro'); return null; }
  const t = { id: crypto.randomUUID().slice(0, 8), nome };
  try { await salvarTiposRenda([...tiposRenda(), t]); toast(`Tipo "${nome}" criado.`); return t; } catch (e) { toast(e.message, 'erro'); return null; }
}

/** Mês mostrado por padrão: o último lançado (até o mês atual) ou o mês atual. */
function mesPadrao() {
  const hoje = new Date();
  const limite = hoje.getFullYear() * 100 + hoje.getMonth() + 1;
  const ult = efetivos().filter(mesTemDados).map((m) => m.ano * 100 + m.mes).filter((n) => n <= limite).sort((a, b) => b - a)[0];
  const n = ult || limite;
  return { ano: Math.floor(n / 100), mes: n % 100 };
}

const LOGO_SVG = `<svg viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="116" fill="#f59e0b"/>
  <path d="M512 150 V396 Q512 512 396 512 H150 Z" fill="#d97706" opacity=".55"/><path d="M196 112 Q256 92 316 112 L292 186 L220 186 Z" fill="#fff"/>
  <path d="M214 190 C 140 232, 92 312, 104 372 C 116 428, 178 448, 256 448 C 334 448, 396 428, 408 372 C 420 312, 372 232, 298 190 Z" fill="#fff"/>
  <rect x="200" y="176" width="112" height="26" rx="13" fill="#92400e"/>
  <text x="256" y="372" text-anchor="middle" font-family="Geist, system-ui, sans-serif" font-weight="750" font-size="108" letter-spacing="-5" fill="#b45309">MQ$</text></svg>`;
/** Logo do Finanças Marques: saco de dinheiro com "MQ$" (ícone de app, desenho próprio).
    Só cores sólidas: o mesmo trecho aparece no menu e no topo, e um degradê com id repetido some no celular. */
const LOGO = (tam = '') => `<i class="logo-mq ${tam}">${LOGO_SVG}</i>`;

function rota() {
  const h = location.hash.replace(/^#\/?/, '').split('#')[0].split('/'); // ignora um "#trecho" extra no fim
  if (h[0] === 'ano') return { view: 'ano', ano: Number(h[1]) || anoAtual(), aba: h[2] === 'planilha' ? 'planilha' : 'resumo' };
  if (h[0] === 'ajustes') return { view: 'ajustes' };
  if (h[0] === 'ajuda') return { view: 'ajuda' };
  if (h[0] === 'relatorios') return { view: 'relatorios' };
  if (h[0] === 'geral') return { view: 'geral' };
  const ano = Number(h[1]), mes = Number(h[2]);
  if (['lancamentos', 'classificar', 'cartoes', 'contas', 'calendario', 'graficos'].includes(h[0])) {
    const aba = h[0] === 'lancamentos' || h[0] === 'graficos' ? h[3] || 'despesas' : undefined; // aba de Transações / Gráficos
    const id = h[0] === 'cartoes' || h[0] === 'contas' ? h[3] || null : null; // página de um cartão / conta
    if (ano && mes >= 1 && mes <= 12) return { view: h[0], ano, mes, aba, id };
    return { view: h[0], ...mesPadrao(), aba, id };
  }
  // Categorias (como no Minhas Finanças): abas Despesas / Receitas / Contas
  if (h[0] === 'categorias') {
    if (ano && mes >= 1 && mes <= 12) return { view: 'categorias', ano, mes, aba: h[3] || 'despesas' };
    return { view: 'categorias', ...mesPadrao(), aba: 'despesas' };
  }
  if (h[0] === 'mes' && ano && mes >= 1 && mes <= 12) return { view: 'mes', ano, mes };
  return { view: 'mes', ...mesPadrao() };
}

function destroyCharts() {
  S.charts.forEach((c) => c.destroy());
  S.charts = [];
}

/* ===================================================== cores visíveis nos gráficos
   Site colorido: as cores vivas das categorias ficam como são. Só a cor que quase some no fundo
   (contraste < 1,5:1, ex.: branco/cinza-claro no tema claro) é puxada até aparecer.
   E numa mesma pizza/ranking, cores iguais ou muito parecidas ganham cores diferentes. */
function corRgb(c) {
  c = String(c || '').trim();
  let m = c.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
  }
  m = c.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]) };
  return null;
}
function luminancia({ r, g, b }) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contraste(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
const _corCache = new Map();
/** Devolve a cor ajustada só quando ela quase some no fundo (ex.: branco no tema claro). Cores com transparência
    (preenchimentos de área) e as cores do próprio fundo (trilho da rosca) ficam como estão. */
function corVisivel(cor) {
  if (typeof cor !== 'string') return cor;
  const fundoTxt = cssVar('--surface'), textoTxt = cssVar('--text');
  const chave = `${cor}|${fundoTxt}`;
  if (_corCache.has(chave)) return _corCache.get(chave);
  let res = cor;
  const c = corRgb(cor), fundo = corRgb(fundoTxt), texto = corRgb(textoTxt);
  const trilho = [cssVar('--surface'), cssVar('--surface-2'), cssVar('--border')].includes(cor.trim());
  if (c && fundo && texto && c.a >= 0.99 && !trilho && contraste(c, fundo) < 1.5) {
    let ajustada = c;
    for (let t = 0.05; t <= 0.9 && contraste(ajustada, fundo) < 1.9; t += 0.05) {
      ajustada = { r: c.r + (texto.r - c.r) * t, g: c.g + (texto.g - c.g) * t, b: c.b + (texto.b - c.b) * t };
    }
    res = `rgb(${Math.round(ajustada.r)}, ${Math.round(ajustada.g)}, ${Math.round(ajustada.b)})`;
  }
  _corCache.set(chave, res);
  return res;
}
const CORES_VIVAS = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#6366f1', '#14b8a6', '#eab308', '#d946ef', '#0ea5e9', '#65a30d', '#e11d48'];
/** Distância entre duas cores (fórmula "redmean": perto do que o olho percebe). */
function distanciaCor(a, b) {
  const rm = (a.r + b.r) / 2, dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}
/** Lista de cores sem repetição visual: a cor igual/parecida com uma anterior troca pela próxima cor viva livre. */
function coresDistintas(cores) {
  const usadas = [];
  return cores.map((cor) => {
    const c = corRgb(cor);
    if (!c) return cor;
    const perto = (x) => usadas.some((u) => distanciaCor(u, x) < 90);
    if (perto(c)) {
      const livre = CORES_VIVAS.find((v) => !perto(corRgb(v)));
      if (livre) { usadas.push(corRgb(livre)); return livre; }
    }
    usadas.push(c);
    return cor;
  });
}
/** Aplica coresDistintas numa lista de fatias {cor} (gráfico e legenda usam a mesma cor). */
function distinguir(lista) {
  const cores = coresDistintas(lista.map((x) => corVisivel(x.cor)));
  return lista.map((x, i) => (cores[i] === x.cor ? x : { ...x, cor: cores[i] }));
}
const FATIA_MINIMA = 0.025; // 2,5% da rosca: a menor fatia ainda aparece entre as bordas de separação
const BARRA_MINIMA = 0.025; // 2,5% da maior barra: valor pequeno não vira barra invisível
/** Troca valores > 0 muito pequenos pelo mínimo visível; guarda os reais em ds._real (para a dica). */
function minimoVisivel(ds, referencia, fracao) {
  if (!ds._real || ds._exibido !== ds.data) ds._real = ds.data.slice();
  const minimo = referencia * fracao;
  ds.data = ds._real.map((x) => { const n = Number(x); return Number.isFinite(n) && n !== 0 && Math.abs(n) < minimo ? Math.sign(n) * minimo : x; });
  ds._exibido = ds.data;
}
/** Plugin global do Chart.js: aplica corVisivel em todo gráfico e garante fatia mínima nas roscas
    (o valor desenhado aumenta só na tela; a dica ao passar o mouse mostra o valor real). */
const pluginCoresVisiveis = {
  id: 'coresVisiveis',
  // Dica (tooltip) sempre com o valor real, não o mínimo desenhado. Feito na configuração
  // original (antes de o Chart.js montar as opções), para não entrar em laço nas atualizações.
  beforeInit(chart) {
    const cfg = chart.config.options || (chart.config.options = {});
    const plugins = cfg.plugins || (cfg.plugins = {});
    const tt = plugins.tooltip || (plugins.tooltip = {});
    const cb = tt.callbacks || (tt.callbacks = {});
    if (cb.label?._real) return;
    const original = typeof cb.label === 'function' ? cb.label : null;
    const rosca = ['doughnut', 'pie'].includes(chart.config.type);
    const horizontal = cfg.indexAxis === 'y';
    const padrao = (ctx) => `${ctx.dataset.label ? `${ctx.dataset.label}: ` : ''}${ctx.formattedValue}`;
    cb.label = function (ctx) {
      const real = ctx.dataset._real?.[ctx.dataIndex];
      let c = ctx;
      if (real !== undefined && real !== ctx.raw) {
        const parsed = rosca ? real : { ...ctx.parsed, [horizontal ? 'x' : 'y']: real };
        c = { ...ctx, raw: real, parsed, formattedValue: Number(real).toLocaleString('pt-BR') };
      }
      return original ? original.call(this, c) : padrao(c);
    };
    cb.label._real = true;
  },
  beforeUpdate(chart) {
    const rosca = ['doughnut', 'pie'].includes(chart.config.type);
    const escalas = Object.values(chart.config.options?.scales || {});
    const empilhado = escalas.some((e) => e && e.stacked);
    const ehBarra = (ds) => (ds.type || chart.config.type) === 'bar';
    // maior barra do gráfico (valores reais), referência para o mínimo visível
    const maiorBarra = Math.max(0, ...chart.data.datasets.filter(ehBarra)
      .flatMap((ds) => (ds._real && ds._exibido === ds.data ? ds._real : ds.data).map((x) => Math.abs(Number(x)) || 0)));
    for (const ds of chart.data.datasets) {
      for (const k of ['backgroundColor', 'borderColor', 'pointBackgroundColor']) {
        if (k === 'borderColor' && rosca) continue; // a borda da rosca é a cor do fundo (separação)
        const v = ds[k];
        // mesmaCor: barras de tempo (mês a mês) usam de propósito a mesma cor em todas
        if (Array.isArray(v)) ds[k] = k === 'backgroundColor' && !ds.mesmaCor ? coresDistintas(v.map(corVisivel)) : v.map(corVisivel);
        else if (typeof v === 'string') ds[k] = corVisivel(v);
      }
      if (!Array.isArray(ds.data) || ds.data.some((x) => x !== null && typeof x === 'object')) continue;
      if (rosca) {
        const base = (ds._real && ds._exibido === ds.data ? ds._real : ds.data);
        minimoVisivel(ds, base.reduce((a, x) => a + Math.max(0, Number(x) || 0), 0), FATIA_MINIMA);
      } else if (ehBarra(ds) && !empilhado && maiorBarra > 0) {
        minimoVisivel(ds, maiorBarra, BARRA_MINIMA);
      }
    }

  },
};
function prepararGraficos() {
  if (!window.Chart || window.Chart._coresVisiveis) return;
  window.Chart.register(pluginCoresVisiveis);
  // Números dos eixos sempre no formato brasileiro (1.500.000), qualquer que seja o idioma do navegador
  window.Chart.defaults.locale = 'pt-BR';
  window.Chart._coresVisiveis = true;
}

function cssVar(n) {
  return getComputedStyle(document.documentElement).getPropertyValue(n).trim();
}

function grafico(canvas, linhas) {
  if (!window.Chart || !canvas) return;
  const labels = linhas.map((r) => `${MESES_CURTO[r.mes - 1]}/${String(r.ano).slice(2)}`);
  const grid = cssVar('--border');
  const text = cssVar('--muted');
  const chart = new Chart(canvas, {
    data: {
      labels,
      datasets: [
        { type: 'bar', label: 'Receita', data: linhas.map((r) => r.receita), backgroundColor: cssVar('--c-receita'), borderRadius: 4, maxBarThickness: 28 },
        { type: 'bar', label: 'Despesas', data: linhas.map((r) => r.totalDesp), backgroundColor: cssVar('--c-despesa'), borderRadius: 4, maxBarThickness: 28 },
        { type: 'line', label: 'Saldo do mês', data: linhas.map((r) => r.saldoMes), borderColor: cssVar('--c-saldo'), backgroundColor: cssVar('--c-saldo'), tension: 0.3, pointRadius: 3, spanGaps: true },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: text, boxWidth: 12, usePointStyle: true } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: text } },
        y: { grid: { color: grid }, ticks: { color: text, callback: (v) => v.toLocaleString('pt-BR') } },
      },
    },
  });
  S.charts.push(chart);
}

/* ================================================================== boot */
/* Aviso de versão nova: o GitHub guarda a página por alguns minutos (e o atalho do celular, mais ainda).
   O site confere a versão publicada ao abrir e ao voltar para a aba; se mudou, oferece atualizar. */
const VERSAO_ATUAL = (new URL(import.meta.url).searchParams.get('v')) || '';
async function conferirVersao() {
  if (!VERSAO_ATUAL || /^(localhost|127\.)/.test(location.hostname) || document.querySelector('.aviso-versao')) return;
  try {
    const html = await (await fetch(`${location.pathname}?nv=${Date.now()}`, { cache: 'no-store' })).text();
    const v = (html.match(/app\.js\?v=(\d+)/) || [])[1];
    if (!v || v === VERSAO_ATUAL) return;
    const aviso = document.createElement('div');
    aviso.className = 'aviso-versao';
    aviso.setAttribute('role', 'status');
    aviso.innerHTML = `${mi('sync')}<span>Há uma versão nova do site.</span><button type="button" class="btn primario">Atualizar</button>`;
    aviso.querySelector('button').addEventListener('click', () => location.reload());
    document.body.appendChild(aviso);
  } catch { /* sem internet: tenta de novo depois */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') conferirVersao(); });

/* Carregamento visível: enquanto houver pedido aberto à nuvem (Supabase), aparece a barrinha no topo
   e o botão de salvar que a pessoa acabou de clicar mostra que está trabalhando (e não aceita 2º clique). */
function instalarIndicadorRede() {
  if (window.__indicadorRede) return;
  window.__indicadorRede = true;
  let abertos = 0, botao = null, marcado = null, quando = 0, t, tFim;
  const barra = document.createElement('div');
  barra.className = 'carregando-topo';
  barra.setAttribute('aria-hidden', 'true');
  document.body.appendChild(barra);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[type="submit"], .btn.primario, [data-a="sincronizar"]');
    if (b) { botao = b; quando = Date.now(); }
  }, true);
  const ligar = () => {
    clearTimeout(t); clearTimeout(tFim);
    t = setTimeout(() => {
      if (abertos <= 0) return;
      barra.classList.add('on');
      // botão já ocupado = a própria ação (ex.: gravação em lote) cuida dele
      if (!marcado && botao?.isConnected && !botao.classList.contains('ocupado') && Date.now() - quando < 3000) { marcado = botao; marcado.classList.add('ocupado'); }
    }, 120);
  };
  // Espera um pouco antes de apagar: em ações que gravam item por item, o próximo pedido sai logo em seguida
  // e o botão continua ocupado até o fim. Só tira o "ocupado" que este indicador pôs (outros botões cuidam do seu).
  const desligar = () => {
    if (abertos > 0) return;
    clearTimeout(tFim);
    tFim = setTimeout(() => {
      if (abertos > 0) return;
      clearTimeout(t);
      barra.classList.remove('on');
      marcado?.classList.remove('ocupado');
      marcado = null; botao = null;
    }, 300);
  };
  const original = window.fetch.bind(window);
  window.fetch = (...args) => {
    // a conferência de versão nova roda sozinha em segundo plano: não mostra carregando nem trava botão
    if (String(args[0]?.url || args[0]).includes('?nv=')) return original(...args);
    abertos += 1; ligar();
    return original(...args).finally(() => { abertos -= 1; desligar(); });
  };
}

async function boot() {
  instalarIndicadorRede();
  setTimeout(conferirVersao, 3000);
  S.filtro = lerFiltro();
  try {
    S.store = await createStore();
  } catch (e) {
    app.innerHTML = `<div class="boot erro">Não foi possível conectar: ${esc(e.message)}</div>`;
    return;
  }
  S.user = await S.store.getUser();
  // Acabou de trocar de conta e a conta salva não abriu (acesso vencido): avisa e pede a senha
  const trocaOk = S.store.conferirTroca(S.user);
  if (!trocaOk) setTimeout(() => toast('O acesso salvo daquela conta expirou. Entre com o e-mail e a senha dela.', 'erro'), 400);
  S.store.onAuthChange(async (u) => {
    const mudou = (u?.id || null) !== (S.user?.id || null);
    S.user = u;
    if (mudou) { if (u) await carregar(); render(); }
  });
  if (S.user) await carregar();
  window.addEventListener('hashchange', render);
  // Ao girar a tela / mudar a largura: o Início troca entre ordem de celular e duas colunas
  window.matchMedia('(max-width: 900px)').addEventListener?.('change', () => { if (S.user && rota().view === 'mes') render(); });
  render();
}

async function carregar() {
  try {
    S.autorizado = await S.store.autorizado();
    if (!S.autorizado) { S.data = dadosVazios(); return; }
    S.data = await S.store.load();
    // Cada login tem um perfil interno (o banco suporta mais de um, a tela não mostra).
    if (!S.data.perfis.length) S.data.perfis.push(await S.store.savePerfil({ nome: 'Pessoal', tipo: 'pessoal', ordem: 1 }));
    S.perfilId = S.data.perfis[0].id;
    return true;
  } catch (e) {
    toast('Erro ao carregar dados: ' + e.message, 'erro');
    return false;
  }
}

/* ================================================================ render */
function render() {
  destroyCharts();
  prepararGraficos();
  herdarDaPrincipal();
  if (!S.user) return renderLogin();
  if (S.autorizado === false) return renderSemAcesso();
  const r = rota();
  app.innerHTML = shell(r);
  const main = app.querySelector('main');
  // Troca de tela com uma entrada suave (só quando muda a tela/aba, não a cada atualização da mesma)
  const chaveTela = `${r.view}|${r.aba || ''}|${r.id || ''}`;
  if (S.ultimaTela && S.ultimaTela !== chaveTela) main.classList.add('entrando');
  S.ultimaTela = chaveTela;
  if (r.view === 'mes') (ehControle() ? renderResumo : renderMes)(main, r.ano, r.mes);
  else if (r.view === 'contas') (r.id ? renderConta(main, r.ano, r.mes, r.id) : renderContas(main, r.ano, r.mes));
  else if (r.view === 'cartoes') (r.id && ehControle() ? renderCartao(main, r.ano, r.mes, r.id) : renderCartoes(main, r.ano, r.mes));
  else if (r.view === 'lancamentos') renderLancamentos(main, r.ano, r.mes, r.aba);
  else if (r.view === 'calendario') renderCalendario(main, r.ano, r.mes);
  else if (r.view === 'graficos') renderGraficos(main, r.ano, r.mes, r.aba);
  else if (r.view === 'classificar') renderClassificar(main, r.ano, r.mes);
  else if (r.view === 'categorias') renderCategorias(main, r.ano, r.mes, r.aba);
  else if (r.view === 'geral') renderGeral(main);
  else if (r.view === 'ano') renderAno(main, r.ano, r.aba);
  else if (r.view === 'ajuda') renderAjuda(main);
  else if (r.view === 'relatorios') renderRelatorios(main);
  else renderAjustes(main);
  bindShell(r);
}

/** Cor de cada tela no menu (site colorido): o ícone leva a cor; a tela aberta ganha o fundo dela. */
const TOM_MENU = { mes: 'azul', lancamentos: 'verde', contas: 'ciano', cartoes: 'roxo', classificar: 'laranja', graficos: 'rosa', relatorios: 'laranja',
  categorias: 'amarelo', calendario: 'vermelho', ano: 'azul', geral: 'verde', ajustes: 'cinza', ajuda: 'ciano' };

function shell(r) {
  const tom = (view) => `style="--tom:var(--cor-${TOM_MENU[view] || 'azul'})"`;
  const item = (href, view, label, icon, extra = '', classe = '') =>
    `<a href="${href}" class="${r.view === view ? 'ativo' : ''} ${classe}" ${tom(view)} ${r.view === view ? 'aria-current="page"' : ''}>${icon}<span>${label}</span>${extra}</a>`;
  const ano = r.ano || anoAtual();
  // Telas por mês mantêm o mês aberto ao trocar de tela
  const sufixoMes = r.ano && r.mes ? `/${r.ano}/${r.mes}` : '';
  const controle = ehControle();
  // Contador do menu (modo controle): gastos sem categoria + itens para conferir
  const pendentes = controle && S.user && S.autorizado !== false ? semClasse(S.data.lancamentos).length + conferir().length : 0;
  const email = S.user?.email || '';
  const marca = `<div class="marca"><button type="button" class="menu-alternar" data-a="menu-compacto" aria-label="Recolher ou abrir o menu" title="Recolher menu">${ICON.menu}</button>${LOGO()}
    <span>Finanças Marques<small>Modo ${MODOS[modo()].nome.toLowerCase()}</small></span></div>`;
  // Menu (redesign 2026-12): dia a dia em cima, "Relatórios" no meio, utilidades embaixo.
  // No celular a barra inferior mostra só 4 telas + "Mais" (folha com o menu inteiro).
  const badge = pendentes ? `<b class="badge">${pendentes > 99 ? '99+' : pendentes}</b>` : '';
  const menu = controle
    ? `${item(`#/mes${sufixoMes}`, 'mes', 'Início', ICON.mes)}
        ${item(`#/lancamentos${sufixoMes}`, 'lancamentos', 'Transações', ICON.lista)}
        ${item(`#/contas${sufixoMes}`, 'contas', 'Contas', ICON.banco, '', 'so-desktop')}
        ${item(`#/cartoes${sufixoMes}`, 'cartoes', 'Cartões', ICON.cartao)}
        ${item(`#/classificar${sufixoMes}`, 'classificar', 'Classificar', ICON.classificar, badge, 'so-desktop')}
        <span class="nav-titulo nav-sep">Relatórios</span>
        ${item('#/relatorios', 'relatorios', 'Buscar e relatórios', ICON.relatorio, '', 'so-desktop')}
        ${item(`#/graficos${sufixoMes}`, 'graficos', 'Gráficos', ICON.grafico)}
        ${item(`#/categorias${sufixoMes}`, 'categorias', 'Categorias', ICON.categorias, '', 'so-desktop')}
        ${item(`#/calendario${sufixoMes}`, 'calendario', 'Calendário', ICON.calendario, '', 'so-desktop')}
        ${item(`#/ano/${ano}`, 'ano', 'Ano', ICON.ano, '', 'so-desktop')}
        ${item('#/geral', 'geral', 'Todos os anos', ICON.geral, '', 'so-desktop')}
        <span class="nav-titulo nav-sep so-desktop">Sistema</span>
        ${item('#/ajustes', 'ajustes', 'Ajustes', ICON.ajustes, '', 'so-desktop')}
        ${item('#/ajuda', 'ajuda', 'Ajuda', ICON.ajuda, '', 'so-desktop')}
        <button type="button" class="nav-botao so-desktop" data-a="sincronizar">${mi('sync')}<span>Sincronizar</span></button>`
    : `${item(`#/mes${sufixoMes}`, 'mes', 'Visão do mês', ICON.mes)}
        ${item(`#/cartoes${sufixoMes}`, 'cartoes', 'Cartões', ICON.cartao)}
        <span class="nav-titulo nav-sep">Relatórios</span>
        ${S.data.lancamentos.length ? item('#/relatorios', 'relatorios', 'Buscar e relatórios', ICON.relatorio, '', 'so-desktop') : ''}
        ${item(`#/graficos${sufixoMes}`, 'graficos', 'Gráficos', ICON.grafico)}
        ${item(`#/ano/${ano}`, 'ano', 'Ano', ICON.ano)}
        ${item('#/geral', 'geral', 'Todos os anos', ICON.geral, '', 'so-desktop')}
        <span class="nav-titulo nav-sep so-desktop">Sistema</span>
        ${item('#/ajustes', 'ajustes', 'Ajustes', ICON.ajustes, '', 'so-desktop')}
        ${item('#/ajuda', 'ajuda', 'Ajuda', ICON.ajuda, '', 'so-desktop')}`;
  // Folha "Mais" do celular: todas as telas, em lista, com o tema
  const link = (href, view, label, icon, extra = '') =>
    `<a href="${href}" class="${r.view === view ? 'ativo' : ''}" ${tom(view)}>${icon}<span>${label}</span>${extra}</a>`;
  const maisLinks = controle
    ? [link('#/relatorios', 'relatorios', 'Buscar e relatórios', ICON.relatorio), link(`#/contas${sufixoMes}`, 'contas', 'Contas', ICON.banco), link(`#/classificar${sufixoMes}`, 'classificar', 'Classificar', ICON.classificar, badge),
      link(`#/categorias${sufixoMes}`, 'categorias', 'Categorias', ICON.categorias), link(`#/calendario${sufixoMes}`, 'calendario', 'Calendário', ICON.calendario),
      link(`#/ano/${ano}`, 'ano', 'Ano', ICON.ano), link('#/geral', 'geral', 'Todos os anos', ICON.geral),
      link('#/ajustes', 'ajustes', 'Ajustes', ICON.ajustes), link('#/ajuda', 'ajuda', 'Ajuda', ICON.ajuda)]
    : [...(S.data.lancamentos.length ? [link('#/relatorios', 'relatorios', 'Buscar e relatórios', ICON.relatorio)] : []), link('#/geral', 'geral', 'Todos os anos', ICON.geral), link('#/ajustes', 'ajustes', 'Ajustes', ICON.ajustes), link('#/ajuda', 'ajuda', 'Ajuda', ICON.ajuda)];
  const maisAtivo = !['mes', 'lancamentos', 'cartoes', 'graficos'].concat(controle ? [] : ['ano']).includes(r.view);
  const mais = `<button type="button" class="nav-mais so-celular ${maisAtivo ? 'ativo' : ''}" data-a="menu-mais" aria-expanded="false" aria-controls="folha-mais">${mi('menu')}<span>Mais</span>${controle && pendentes ? '<i class="ponto" aria-hidden="true"></i>' : ''}</button>`;
  const folha = `<div class="folha-mais" id="folha-mais" hidden>
      <div class="folha-fundo" data-a="fechar-mais"></div>
      <div class="folha-corpo" role="dialog" aria-modal="true" aria-label="Mais opções">
        <div class="folha-alca" aria-hidden="true"></div>
        <nav class="folha-lista" aria-label="Outras telas">${maisLinks.join('')}</nav>
        ${seletorTema()}
      </div>
    </div>`;
  let compacto = false;
  try { compacto = localStorage.getItem('financas-menu') === 'compacto'; } catch { /* sem armazenamento */ }
  return `
  <div class="layout ${compacto ? 'compacto' : ''}">
    <aside class="lateral">
      ${marca}
      <nav class="nav" aria-label="Menu">${menu}${mais}</nav>
      ${seletorTema()}
      <div class="contas-ancora">
        <button type="button" class="lateral-pe" data-a="contas-menu" aria-haspopup="true" aria-expanded="false" title="Trocar de conta">
          <span class="avatar">${esc(iniciais(email))}</span>
          <div><b>${esc(nomeConta(email))}</b><small>${S.store.mode === 'local' ? 'modo local' : 'Trocar de conta'}</small></div>
          <i class="pe-trocar">${ICON.trocar}</i>
        </button>
        ${menuContas('cima')}
      </div>
    </aside>
    <div class="conteudo">
      <header class="topo">${marca}
        <div class="contas-ancora so-celular">
          <button type="button" class="topo-conta" data-a="contas-menu" aria-haspopup="true" aria-expanded="false" title="Trocar de conta">
            <span class="avatar">${esc(iniciais(email))}</span><span class="topo-conta-nome">${esc(nomeConta(email))}</span>${ICON.trocar}
          </button>
          ${menuContas('baixo')}
        </div>
      </header>
      ${S.store.mode === 'local' ? '<div class="aviso">Modo local: os dados ficam só neste navegador.</div>' : ''}
      <main></main>
    </div>
    ${folha}
  </div>`;
}

/* ===================================================== trocar de conta */
// "iogo.marques" → "Iogo Marques": nome curto a partir do e-mail
function nomeConta(email) {
  const base = String(email || '').split('@')[0].replace(/\d+$/, '').replace(/[._-]+/g, ' ').trim();
  if (!base) return 'Conta';
  return base.split(' ').map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}
// Duas letras no círculo ("Iogo Marques" → "IM", "ivonei" → "IV"): contas com a mesma inicial ficam diferentes
function iniciais(email) {
  const partes = nomeConta(email).split(' ').filter(Boolean);
  const txt = partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] || '?').slice(0, 2);
  return txt.toUpperCase();
}

function contasOutras() {
  return (S.store?.contasSalvas?.() || []).filter((c) => c.id !== S.user?.id);
}

/** Lista de contas salvas (usada no menu, no login e em Ajustes). */
function listaContas(contas, comAtual) {
  const atual = comAtual && S.user ? [{ id: S.user.id, email: S.user.email || '', atual: true }] : [];
  return [...atual, ...contas].map((c) => `<div class="conta-op ${c.atual ? 'atual' : ''}">
      <button type="button" class="conta-op-entrar" ${c.atual ? 'disabled' : `data-trocar="${c.id}"`} title="${c.atual ? 'Conta aberta agora' : `Entrar como ${esc(c.email)}`}">
        <span class="avatar">${esc(iniciais(c.email))}</span>
        <span class="conta-op-txt"><b>${esc(nomeConta(c.email))}</b><small>${esc(c.email)}</small></span>
        ${c.atual ? `<i class="conta-op-ok" aria-label="aberta agora">${ICON.check}</i>` : ''}
      </button>
      ${c.atual ? '' : `<button type="button" class="conta-op-tirar" data-esquecer="${c.id}" title="Tirar esta conta da lista deste aparelho" aria-label="Tirar da lista">${ICON.fechar}</button>`}
    </div>`).join('');
}

function menuContas(lado) {
  if (S.store?.mode !== 'supabase') return '';
  return `<div class="contas-pop ${lado}" role="menu" hidden>
    <p class="contas-pop-tit">Contas neste aparelho</p>
    ${listaContas(contasOutras(), true)}
    <div class="contas-pop-acoes">
      <button type="button" class="btn" data-a="add-conta">${ICON.mais}<span>Entrar em outra conta</span></button>
      <button type="button" class="btn perigo" data-a="sair-conta">${ICON.sair}<span>Sair desta conta</span></button>
    </div>
  </div>`;
}

async function trocarPara(id) {
  try {
    await S.store.trocarConta(id);
    // recomeça do Resumo: endereços com contas/cartões da conta anterior não existem na nova
    history.replaceState(null, '', location.pathname + location.search + '#/mes');
    location.reload();
  } catch (e) { toast(e.message, 'erro'); render(); }
}

function voltarAoLogin() {
  S.user = null;
  S.data = dadosVazios();
  S.perfilId = null;
  S.autorizado = undefined;
  history.replaceState(null, '', location.pathname + location.search);
  render();
}

/** Liga os botões de troca de conta dentro de `raiz` (menu, login ou Ajustes). */
function bindContas(raiz) {
  raiz.querySelectorAll('[data-trocar]').forEach((b) => b.addEventListener('click', () => trocarPara(b.dataset.trocar)));
  raiz.querySelectorAll('[data-esquecer]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    S.store.esquecerConta(b.dataset.esquecer);
    b.closest('.conta-op')?.remove();
    toast('Conta tirada da lista deste aparelho.');
  }));
  raiz.querySelectorAll('[data-a="add-conta"]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await S.store.adicionarConta();
      history.replaceState(null, '', location.pathname + location.search);
      location.reload(); // abre na tela de login
    } catch (e) { toast(e.message, 'erro'); }
  }));
  raiz.querySelectorAll('[data-a="sair-conta"]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Sair desta conta neste aparelho? Para voltar será preciso digitar a senha.')) return;
    await S.store.signOut();
    voltarAoLogin();
  }));
}

function fecharMenusConta() {
  document.querySelectorAll('.contas-pop').forEach((p) => { p.hidden = true; });
  document.querySelectorAll('[data-a="contas-menu"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

function bindShell(r) {
  app.querySelectorAll('[data-tema]').forEach((b) => b.addEventListener('click', () => definirTema(b.dataset.tema)));
  // Menu de contas (rodapé do menu lateral no computador, canto do topo no celular)
  app.querySelectorAll('[data-a="contas-menu"]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = b.parentElement.querySelector('.contas-pop');
    if (!pop) return;
    const abrir = pop.hidden;
    fecharMenusConta();
    if (!abrir) return;
    // posição fixa junto do botão (o menu lateral tem rolagem e cortaria o quadro)
    const r = b.getBoundingClientRect();
    Object.assign(pop.style, pop.classList.contains('cima')
      ? { left: `${Math.max(8, r.left)}px`, bottom: `${window.innerHeight - r.top + 8}px`, top: 'auto', right: 'auto' }
      : { right: `${Math.max(8, window.innerWidth - r.right)}px`, top: `${r.bottom + 8}px`, left: 'auto', bottom: 'auto' });
    pop.hidden = false;
    b.setAttribute('aria-expanded', 'true');
    pop.querySelector('button:not(:disabled)')?.focus();
  }));
  app.querySelectorAll('.contas-pop').forEach((p) => {
    p.addEventListener('click', (e) => e.stopPropagation());
    p.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMenusConta(); });
    bindContas(p);
  });
  // Folha "Mais" (celular)
  const folhaMais = app.querySelector('.folha-mais');
  const botaoMais = app.querySelector('[data-a="menu-mais"]');
  const fecharMais = () => { if (!folhaMais || folhaMais.hidden) return; folhaMais.hidden = true; botaoMais?.setAttribute('aria-expanded', 'false'); botaoMais?.focus(); };
  botaoMais?.addEventListener('click', () => {
    if (!folhaMais.hidden) return fecharMais();
    folhaMais.hidden = false; botaoMais.setAttribute('aria-expanded', 'true');
    folhaMais.querySelector('a, button')?.focus();
  });
  folhaMais?.querySelector('[data-a="fechar-mais"]')?.addEventListener('click', fecharMais);
  folhaMais?.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharMais(); });
  // Recolher / abrir o menu lateral (fica lembrado neste navegador)
  app.querySelector('.lateral [data-a="menu-compacto"]')?.addEventListener('click', () => {
    const lay = app.querySelector('.layout');
    lay.classList.toggle('compacto');
    try { localStorage.setItem('financas-menu', lay.classList.contains('compacto') ? 'compacto' : 'aberto'); } catch { /* sem armazenamento */ }
  });
  // Escolha do modo de uso
  app.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await definirModo(b.dataset.modo);
      toast(`Modo ${MODOS[b.dataset.modo].nome} ativado.`);
      render();
    } catch (e) { toast(e.message, 'erro'); }
  }));
  // Sincronizar: busca de novo os dados (o que foi lançado em outro aparelho aparece)
  app.querySelector('[data-a="sincronizar"]')?.addEventListener('click', async (e) => {
    e.currentTarget.classList.add('girando');
    const ok = await carregar();
    render();
    if (ok) toast('Dados atualizados.');
  });
  // Botão + da barra do mês (como no Minhas Finanças): nova transação
  app.querySelectorAll('[data-a="novo-rapido"]').forEach((b) => b.addEventListener('click', () => abrirLancamento(null, { ano: r.ano || anoAtual(), mes: r.mes || new Date().getMonth() + 1 })));
  // Importar extrato a partir da Visão do mês (modo controle)
  app.querySelectorAll('[data-a="importar-mes"]').forEach((b) => b.addEventListener('click', () => importarExtratos({ ano: r.ano || anoAtual(), mes: r.mes || new Date().getMonth() + 1 })));
  // Seletor de mês (popover)
  const btn = app.querySelector('.titulo-mes');
  const pop = app.querySelector('.seletor-mes .popover');
  if (btn && pop) {
    const fechar = () => { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      pop.hidden = !pop.hidden;
      btn.setAttribute('aria-expanded', String(!pop.hidden));
    });
    pop.addEventListener('click', (e) => e.stopPropagation());
    btn.addEventListener('keydown', (e) => { if (e.key === 'Escape') fechar(); });
  }
}
// Clique fora fecha o seletor de mês (um único ouvinte para o site todo)
document.addEventListener('click', () => {
  fecharMenusConta();
  document.querySelectorAll('.mf-menu-pop').forEach((p) => { p.hidden = true; });
  const pop = document.querySelector('.seletor-mes .popover');
  if (pop && !pop.hidden) {
    pop.hidden = true;
    document.querySelector('.titulo-mes')?.setAttribute('aria-expanded', 'false');
  }
});

/* =========================================================== login view */
function renderLogin(modo = 'entrar') {
  const titulo = { entrar: 'Entrar', criar: 'Criar conta', senha: 'Recuperar senha' }[modo];
  app.innerHTML = `
  <div class="login">
    <form class="card login-card">
      <div class="marca grande">${LOGO('grande')}<span>Finanças Marques</span></div>
      ${modo === 'entrar' && contasOutras().length ? `<div class="login-contas">
        <p class="sub">Entrar com uma conta já usada neste aparelho:</p>
        ${listaContas(contasOutras(), false)}
        <p class="login-ou"><span>ou digite o e-mail e a senha</span></p>
      </div>` : ''}
      <h1>${titulo}</h1>
      <label>E-mail<input type="email" name="email" autocomplete="email" required></label>
      ${modo !== 'senha' ? `<label>Senha<input type="password" name="senha" autocomplete="${modo === 'criar' ? 'new-password' : 'current-password'}" minlength="6" required></label>` : ''}
      <button class="btn primario" type="submit">${titulo}</button>
      <p class="erro-msg" hidden></p>
      <div class="login-links">
        ${modo !== 'entrar' ? '<a href="#" data-m="entrar">Já tenho conta</a>' : '<a href="#" data-m="criar">Criar conta</a>'}
        ${modo !== 'senha' ? '<a href="#" data-m="senha">Esqueci a senha</a>' : ''}
      </div>
    </form>
  </div>`;
  app.querySelectorAll('[data-m]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); renderLogin(a.dataset.m); }));
  bindContas(app);
  const form = app.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    const err = form.querySelector('.erro-msg');
    btn.disabled = true;
    err.hidden = true;
    try {
      const email = form.email.value.trim();
      if (modo === 'entrar') {
        S.user = await S.store.signIn(email, form.senha.value);
        await carregar();
        render();
      } else if (modo === 'criar') {
        const u = await S.store.signUp(email, form.senha.value);
        const logado = await S.store.getUser();
        if (logado) { S.user = logado; await carregar(); render(); }
        else { toast('Conta criada! Confirme pelo link enviado ao seu e-mail.'); renderLogin('entrar'); }
        void u;
      } else {
        await S.store.resetPassword(email);
        toast('Enviamos um link de recuperação para o seu e-mail.');
        renderLogin('entrar');
      }
    } catch (ex) {
      err.textContent = traduzErro(ex.message);
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

function renderSemAcesso() {
  app.innerHTML = `
  <div class="login">
    <div class="card login-card">
      <div class="marca grande">${LOGO('grande')}<span>Finanças Marques</span></div>
      <h1>Conta sem acesso</h1>
      <p class="sub">Você entrou como <b>${esc(S.user.email || '')}</b>, mas esta conta ainda não foi liberada para o site de finanças.</p>
      <p class="sub">Código da conta (para liberar o acesso):</p>
      <code class="codigo">${esc(S.user.id)}</code>
      <button class="btn" data-a="recarregar">Já foi liberada — tentar de novo</button>
      <button class="btn perigo" data-a="sair">Sair</button>
    </div>
  </div>`;
  app.querySelector('[data-a="recarregar"]').addEventListener('click', async () => { await carregar(); render(); });
  app.querySelector('[data-a="sair"]').addEventListener('click', async () => {
    await S.store.signOut();
    S.user = null;
    S.autorizado = undefined;
    render();
  });
}

function traduzErro(m) {
  if (/invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(m)) return 'Confirme seu e-mail pelo link enviado antes de entrar.';
  if (/already registered/i.test(m)) return 'Este e-mail já tem conta.';
  if (/signups not allowed/i.test(m)) return 'Novos cadastros estão desativados.';
  return m;
}

/* ========================================================== visão geral */
/* ================================================================ mês */
// Cores das categorias (mesma ordem das categorias do usuário)
const PALETA = ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#06b6d4', '#ec4899', '#84cc16'];
/** Cor de um cartão/conta nos gráficos e bolinhas: a do modelo escolhido (sempre visível no claro e no escuro); sem modelo, uma da paleta. */
const corCat = (cat) => (cat?.estilo && ESTILOS[cat.estilo]?.cor) || PALETA[Math.max(0, cats().findIndex((c) => c.id === cat.id)) % PALETA.length];
const anterior = (ano, mes) => (mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 });
const seguinte = (ano, mes) => (mes === 12 ? { ano: ano + 1, mes: 1 } : { ano, mes: mes + 1 });

/** "↑ 12% vs out" — menorMelhor: para despesas, subir é ruim (vermelho). */
function delta(v, ref, rotulo, menorMelhor = false) {
  if (v === null || v === undefined || ref === null || ref === undefined || ref === 0) return '';
  const p = (v - ref) / Math.abs(ref);
  if (Math.abs(p) < 0.005) return `<span class="delta">= ${rotulo}</span>`;
  const bom = menorMelhor ? p < 0 : p > 0;
  return `<span class="delta ${bom ? 'pos' : 'neg'}">${p > 0 ? '↑' : '↓'} ${Math.round(Math.abs(p) * 100)}% ${rotulo}</span>`;
}

/* Ganhos com o dinheiro: tudo o que entrou por guardar ou gastar dinheiro (rendimento, cashback,
   outras rendas e os tipos criados pela pessoa). Nada disso entra na receita. */
function tiposGanho() {
  return [
    { nome: 'Rendimento dos investimentos', v: (l) => l.rendimento },
    { nome: 'Cashback', v: (l) => l.cashback },
    { nome: 'Outras rendas', v: (l) => l.outrasRendas },
    ...tiposRenda().map((t) => ({ nome: t.nome, v: (l) => l.rendas?.[t.id] ?? null })),
  ];
}
/** Quadro com cada tipo: no mês (se `l`), no ano e a média por mês; e o total de todos. */
function blocoGanhos(linhasAno, ano, l = null) {
  const tipos = tiposGanho();
  const somaAno = (t) => linhasAno.reduce((s, x) => s + (t.v(x) ?? 0), 0);
  const mesesCom = (t) => linhasAno.filter((x) => (t.v(x) ?? null) !== null).length;
  const linhas = tipos.map((t) => ({ t, mes: l ? t.v(l) : null, ano: somaAno(t), media: mesesCom(t) ? somaAno(t) / mesesCom(t) : null }))
    .filter((x) => x.ano || x.mes || tipos.indexOf(x.t) < 2);
  const totMes = l ? tipos.reduce((s, t) => s + (t.v(l) ?? 0), 0) : null;
  const totAno = tipos.reduce((s, t) => s + somaAno(t), 0);
  return `<section class="card ganhos">
    <div class="mf-cab"><div><h2>Ganhos com o dinheiro</h2><p class="sub">Rendimento, cashback e outras rendas. Não entram na receita.</p></div>
      <a class="mf-cab-ic" href="#/ajustes" title="Criar tipo de rendimento" aria-label="Criar tipo de rendimento">${ICON.mais}</a></div>
    <div class="tabela-wrap"><table class="tabela tabela-leve ganhos-tab">
      <thead><tr><th>Tipo</th>${l ? `<th class="num">${MESES_CURTO[l.mes - 1]}</th>` : ''}<th class="num">${ano}</th><th class="num">Média/mês</th></tr></thead>
      <tbody>${linhas.map((x) => `<tr><th>${esc(x.t.nome)}</th>${l ? `<td class="num">${fmtBRL(x.mes ?? 0)}</td>` : ''}<td class="num">${fmtBRL(x.ano)}</td><td class="num sub">${x.media === null ? '—' : fmtBRL(x.media)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th>Total</th>${l ? `<td class="num pos">${fmtBRL(totMes)}</td>` : ''}<td class="num pos">${fmtBRL(totAno)}</td><td></td></tr></tfoot>
    </table></div>
  </section>`;
}

function renderMes(main, ano, mes) {
  const c = cats();
  const map = indexMeses(efetivos());
  const l = linhaMes(ano, mes, map, c);
  const pa = anterior(ano, mes), px = seguinte(ano, mes);
  const ant = linhaMes(pa.ano, pa.mes, map, c);
  const st = estatisticas(linhasDoAno(ano, map, c), c, prefs());
  const p = prefs();
  const vsAnt = `vs ${MESES_CURTO[pa.mes - 1].toLowerCase()}`;

  const topo = `
    ${cabecalhoMes(ano, mes, '#/mes', ehControle()
      ? `<a class="btn" href="#/lancamentos/${ano}/${mes}">${ICON.lista}<span>Transações</span></a>
         <button class="btn primario" data-a="importar-mes">${ICON.upload}<span>Importar extratos</span></button>`
      : `<button class="btn primario" data-a="editar">${l.temDados ? ICON.editar : ICON.mais}<span>${l.temDados ? 'Editar mês' : 'Lançar mês'}</span></button>`)}
    ${!prefs().modo ? escolhaModo() : ''}`;

  if (!efetivos().some(mesTemDados)) {
    // Conta nova: guia de primeiros passos
    const temCats = S.data.categorias.length > 0;
    const passo = (ok, titulo, texto, acao) => `
      <li class="${ok ? 'feito' : ''}">
        <span class="check" aria-hidden="true">${ok ? '✓' : ''}</span>
        <div><b>${titulo}</b><p class="sub">${texto}</p>${acao || ''}</div>
      </li>`;
    main.innerHTML = `${topo}
      <section class="card primeiros">
        <h2>Primeiros passos</h2>
        <p class="sub">Dúvidas sobre algum termo? Veja a <a href="#/ajuda">Ajuda</a>.</p>
        <ol class="checklist">
          ${ehControle() ? `
            ${passo(temCats, 'Cadastrar as contas e cartões', 'Ex.: "Santander pessoal", "Santander Empresas", "Cartão Santander".', '<a class="btn" href="#/ajustes">Abrir Ajustes</a>')}
            ${passo(S.data.classes.length > 0, 'Criar as categorias de gasto', 'Funcionários, Fornecedores, Mercado… Comece pelas sugeridas.', '<a class="btn" href="#/categorias">Categorias</a>')}
            ${passo(false, 'Importar os extratos', 'Os PDFs do extrato ou da fatura (ou OFX/CSV) — pode mandar vários de uma vez. Depois é só confirmar as categorias.', '<button class="btn primario" data-a="importar-mes">Importar extratos</button>')}`
          : `
            ${passo(temCats, 'Cadastrar contas e cartões', 'Um item para cada cartão de crédito e um para o débito (as colunas da sua planilha).', '<a class="btn" href="#/ajustes">Abrir Ajustes</a>')}
            ${passo(false, 'Trazer o histórico (opcional)', 'Se existir a planilha FINANÇAS GERAIS.xlsx, importe em Ajustes e todos os meses aparecem aqui.', '<a class="btn" href="#/ajustes">Importar planilha</a>')}
            ${passo(false, `Lançar ${MESES[mes - 1].toLowerCase()} de ${ano}`, 'Receita, débito, fatura de cada cartão, investimento e o saldo do dia 1º.', '<button class="btn primario" data-a="editar">Lançar este mês</button>')}`}
        </ol>
      </section>`;
    main.querySelectorAll('[data-a="editar"]').forEach((b) => b.addEventListener('click', () => abrirEditor(ano, mes)));
    return;
  }

  if (!l.temDados) {
    main.innerHTML = `${topo}
      <section class="card vazio">
        <h2>${MESES[mes - 1]} de ${ano} ainda não tem dados</h2>
        ${ehControle()
          ? `<p>Importe os extratos das contas e cartões deste mês.</p>
             <div class="acoes"><button class="btn primario" data-a="importar-mes">Importar extratos</button>
             <a class="btn" href="#/lancamentos/${ano}/${mes}">Lançar à mão</a></div>`
          : `<p>Lance a receita, os gastos no débito e nos cartões, o investimento e o saldo do dia 1º.</p>
             <div class="acoes"><button class="btn primario" data-a="editar">Lançar ${MESES[mes - 1]}</button></div>`}
      </section>`;
    main.querySelectorAll('[data-a="editar"]').forEach((b) => b.addEventListener('click', () => abrirEditor(ano, mes)));
    return;
  }

  // Para onde foi a receita: uma faixa por categoria + a sobra
  const receita = l.receita ?? 0;
  const gastos = c.filter((cat) => (l.desp[cat.id] ?? 0) > 0).map((cat) => ({ nome: cat.nome, valor: l.desp[cat.id], cor: corCat(cat) }));
  const sobra = l.saldoMes ?? 0;
  const base = Math.max(receita, l.totalDesp ?? 0) || 1;
  const partes = [...gastos, ...(sobra > 0 ? [{ nome: 'Sobra', valor: sobra, cor: 'var(--sobra)' }] : [])];
  const pctReceita = (v) => (receita > 0 ? ` <small>${Math.round((v / receita) * 100)}%</small>` : '');

  const linhaCat = (cat) => {
    const v = l.desp[cat.id];
    const media = st.porCategoria.find((x) => x.cat.id === cat.id)?.media;
    return `<div class="linha-cat">
      <span class="dot" style="background:${corCat(cat)}"></span>
      <div class="nome">${esc(cat.nome)}<small>média ${ano}: ${fmtBRL(media || 0)}</small></div>
      <div class="val"><strong>${v === null || v === undefined ? '—' : fmtBRL(v)}</strong>${delta(v, ant.desp[cat.id], vsAnt, true)}</div>
    </div>`;
  };
  const doTipo = (tipo) => c.filter((cat) => cat.tipo === tipo && (cat.ativo !== false || l.desp[cat.id] !== null));
  const creditos = doTipo('credito');
  const debitos = doTipo('debito');

  const metaInvest = receita * p.pct_investir;
  const pctMeta = metaInvest > 0 ? Math.min(100, ((l.investimento ?? 0) / metaInvest) * 100) : 0;
  const prox = seguinte(ano, mes);

  // Estrutura do Minhas Finanças: principal à esquerda (saldo, gráfico, visão geral, cartões e contas)
  // e lateral à direita (para onde foi o dinheiro, divisão da receita, ano)
  const saldoPrev = l.saldoFin ?? (l.saldoIni !== null && l.saldoIni !== undefined ? l.saldoIni + sobra : null);
  const itemCat = (cat) => {
    const v = l.desp[cat.id];
    const media = st.porCategoria.find((x) => x.cat.id === cat.id)?.media;
    return `<a class="mf-item" href="#/cartoes/${ano}/${mes}" data-sel-cartao="${cat.id}">${avatarConta(cat)}
      <span class="mf-item-txt"><b>${esc(cat.banco || cat.nome)}${cat.banco && cat.nome ? ` <span class="sub">${esc(cat.nome)}</span>` : ''}</b><small>Média de ${ano}: ${fmtBRL(media || 0)}</small></span>
      <span class="mf-item-val"><b>${v === null || v === undefined ? '—' : fmtBRL(v)}</b>${chipVariacao(v, ant.desp[cat.id], true)}</span></a>`;
  };
  main.innerHTML = `${topo}
    <div class="mf-grid">
      <div class="mf-principal">
        <div class="mf-topo">
          <div class="card mf-saldo mf-saldo-org">
            <div class="mf-passo"><span class="mf-bolinha feita">${ICON.check}</span><div><strong>${fmtBRL(l.saldoIni)}</strong><span>Saldo no dia 1º</span></div></div>
            <div class="mf-passo atual"><span class="mf-bolinha"></span><div><strong class="mf-saldo-valor ${sobra < 0 ? 'neg' : 'pos'}">${fmtBRL(sobra)}</strong><span>Sobra do mês</span></div></div>
            <div class="mf-passo"><span class="mf-bolinha prev">${ICON.relogio}</span><div><strong>${fmtBRL(saldoPrev)}</strong><span>${l.saldoFin === null || l.saldoFin === undefined ? 'Previsto' : `Saldo em 1º de ${MESES_CURTO[prox.mes - 1].toLowerCase()}`}</span></div></div>
          </div>
          <section class="card mf-evol">
            <div class="mf-cab"><div><h2>Últimos 6 meses</h2><p class="sub">Receita, despesas e sobra</p></div><a class="mf-cab-ic" href="#/graficos/${ano}/${mes}" title="Abrir em Gráficos" aria-label="Abrir em Gráficos">${ICON.abrir}</a></div>
            <div class="canvas-box mf-evol-box"><canvas id="g-mes"></canvas></div>
          </section>
        </div>

        <section class="visao-geral">
          <h2 class="secao">Visão geral</h2>
          <div class="vg-grade">
            <a class="card vg" href="#/ano/${ano}" title="Ver o ano"><span class="vg-icone verde">${ICON.receita}</span><div><strong class="pos">${fmtBRL(l.receita)}</strong><span>Total recebido</span>${chipVariacao(l.receita, ant.receita)}</div><i class="vg-seta" aria-hidden="true">›</i></a>
            <a class="card vg" href="#/cartoes/${ano}/${mes}" title="Ver os cartões"><span class="vg-icone vermelho">${ICON.despesa}</span><div><strong class="neg">${fmtBRL(l.totalDesp)}</strong><span>Total gasto</span>${chipVariacao(l.totalDesp, ant.totalDesp, true)}</div><i class="vg-seta" aria-hidden="true">›</i></a>
            <a class="card vg" href="#/graficos/${ano}/${mes}" title="Ver os gráficos"><span class="vg-icone amarelo">${ICON.balanco}</span><div><strong class="${cls(sobra)}">${fmtBRL(sobra)}</strong><span>Balanço (sobra)</span>${chipVariacao(sobra, ant.saldoMes)}</div><i class="vg-seta" aria-hidden="true">›</i></a>
            <a class="card vg" href="#/ano/${ano}" title="Ver o ano"><span class="vg-icone azul">${ICON.investir}</span><div><strong>${fmtBRL(l.investimento)}</strong><span>Investido no mês</span>${chipVariacao(l.investimento, ant.investimento)}</div><i class="vg-seta" aria-hidden="true">›</i></a>
          </div>
        </section>

        ${creditos.length ? `<section class="card">
          <div class="mf-cab"><h2>Cartões de crédito</h2><a class="mf-cab-ic" href="#/cartoes/${ano}/${mes}" title="Abrir Cartões" aria-label="Abrir Cartões">${ICON.abrir}</a></div>
          <div class="mf-lista">${creditos.map(itemCat).join('')}
            <div class="mf-total"><span><b>Total no crédito</b><small>${MESES[mes - 1]}</small></span><span class="mf-item-val"><b>${fmtBRL(l.credito)}</b>${chipVariacao(l.credito, ant.credito, true)}</span></div></div>
        </section>` : ''}

        ${debitos.length ? `<section class="card">
          <div class="mf-cab"><h2>Débito e contas</h2></div>
          <div class="mf-lista">${debitos.map(itemCat).join('')}
            <div class="mf-total"><span><b>Total no débito</b><small>Pix, boleto, débito</small></span><span class="mf-item-val"><b>${fmtBRL(l.debito)}</b>${chipVariacao(l.debito, ant.debito, true)}</span></div></div>
        </section>` : ''}

        <div class="graf-duplo">
          <section class="card">
            <div class="mf-cab"><h2>Investimento</h2></div>
            <dl class="lista">
              ${l.investirSobra ? `<div><dt>Investimento direto</dt><dd>${fmtBRL(l.investimentoDireto ?? 0)}</dd></div>
              <div><dt>Sobra investida</dt><dd>${fmtBRL(l.investimentoSobra)}</dd></div>` : ''}
              <div${l.investirSobra ? ' class="destaque"' : ''}><dt>Investido no mês</dt><dd>${fmtBRL(l.investimento)}</dd></div>
              <div><dt>Meta (${fmtPct(p.pct_investir)} da receita)</dt><dd>${fmtBRL(metaInvest)}</dd></div>
            </dl>
            <div class="mf-uso"><span style="width:${pctMeta}%"></span></div>
            <dl class="lista">
              <div><dt>Total investido em ${ano}</dt><dd>${fmtBRL(st.totalInvestido)}</dd></div>
            </dl>
          </section>
          ${blocoGanhos(linhasDoAno(ano, map, c), ano, l)}
          <section class="card">
            <div class="mf-cab"><h2>Comparado à média de ${ano}</h2></div>
            <dl class="lista">
              <div><dt>Receita</dt><dd>${fmtBRL(l.receita)} ${delta(l.receita, st.mediaReceita, 'vs média')}</dd></div>
              <div><dt>Despesas</dt><dd>${fmtBRL(l.totalDesp)} ${delta(l.totalDesp, st.mediaDespesas, 'vs média', true)}</dd></div>
              <div><dt>Máximo para gastar (${fmtPct(p.pct_max_gasto)})</dt><dd>${fmtBRL(receita * p.pct_max_gasto)}</dd></div>
            </dl>
            ${l.totalDesp !== null && receita > 0 && l.totalDesp > receita * p.pct_max_gasto
              ? `<p class="hint neg">Despesas acima do máximo de ${fmtPct(p.pct_max_gasto)} da receita.</p>`
              : receita > 0 ? `<p class="hint pos">Despesas dentro do máximo de ${fmtPct(p.pct_max_gasto)} da receita.</p>` : ''}
          </section>
        </div>
        ${l.rec?.observacao ? `<section class="card"><div class="mf-cab"><h2>Observação</h2></div><p>${esc(l.rec.observacao)}</p></section>` : ''}
      </div>

      <aside class="mf-lateral">
        <section class="card mf-rosca-card">
          <div class="mf-cab"><h2>Para onde foi o dinheiro</h2><a class="mf-cab-ic" href="#/graficos/${ano}/${mes}" title="Abrir em Gráficos" aria-label="Abrir em Gráficos">${ICON.abrir}</a></div>
          ${gastos.length ? `<div class="rosca mf-rosca"><canvas id="g-mes-rosca"></canvas><div class="rosca-centro"><strong>${fmtBRL(l.totalDesp ?? 0)}</strong><span>Total</span></div></div>
            <div class="mf-lado-lista">${[...gastos].sort((a, b) => b.valor - a.valor).map((x) => `<div class="mf-lado-item"><i class="ponto" style="background:${x.cor}"></i><span>${esc(x.nome)}</span><b>${fmtBRL(x.valor)}</b><small>${l.totalDesp ? Math.round((x.valor / l.totalDesp) * 100) : 0}%</small></div>`).join('')}</div>`
            : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>Nenhum gasto lançado neste mês.</span></div>`}
        </section>
        <section class="card">
          <div class="mf-cab"><h2>Divisão da receita</h2></div>
          <div class="barra-empilhada" role="img" aria-label="Divisão da receita">
            ${partes.map((x) => `<span style="width:${(x.valor / base) * 100}%;background:${corVisivel(x.cor)}" title="${esc(x.nome)}: ${fmtBRL(x.valor)}"></span>`).join('')}
          </div>
          <p class="sub">${receita > 0
            ? sobra >= 0 ? `${Math.round((sobra / receita) * 100)}% da receita ficou com você.`
              : `Gastou ${fmtBRL(-sobra)} além da receita.`
            : 'Sem receita lançada.'}</p>
        </section>
        <section class="card">
          <div class="mf-cab"><h2>${ano} até agora</h2><a class="mf-cab-ic" href="#/ano/${ano}" title="Abrir o ano" aria-label="Abrir o ano">${ICON.abrir}</a></div>
          <dl class="lista">
            <div><dt>Receita no ano</dt><dd class="pos">${fmtBRL(st.receitaTotal)}</dd></div>
            <div><dt>Despesas no ano</dt><dd>${fmtBRL(st.gastoTotal)}</dd></div>
            <div class="destaque"><dt>Sobra acumulada</dt><dd class="${cls(st.saldoTotal)}">${fmtBRL(st.saldoTotal)}</dd></div>
            <div><dt>Investido no ano</dt><dd>${fmtBRL(st.totalInvestido)}</dd></div>
            <div><dt>Meses no vermelho</dt><dd class="${st.mesesNegativos ? 'neg' : 'pos'}">${st.mesesNegativos}</dd></div>
          </dl>
          ${st.reservaEsperada > 0 && st.ultimoSaldo !== null ? `
            <p class="sub">Reserva de emergência: ${fmtBRL(st.ultimoSaldo)} de ${fmtBRL(st.reservaEsperada)} (${p.meses_reserva}× a receita média)</p>
            <div class="mf-uso"><span style="width:${Math.max(0, Math.min(100, (st.ultimoSaldo / st.reservaEsperada) * 100))}%"></span></div>` : ''}
        </section>
      </aside>
    </div>`;
  main.querySelectorAll('[data-sel-cartao]').forEach((a) => a.addEventListener('click', () => { S.cartaoSel = a.dataset.selCartao; }));

  main.querySelectorAll('[data-a="editar"]').forEach((b) => b.addEventListener('click', () => abrirEditor(ano, mes)));
  const ult6 = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(ano, mes - 1 - i, 1);
    ult6.push(linhaMes(d.getFullYear(), d.getMonth() + 1, map, c));
  }
  grafico(main.querySelector('#g-mes'), ult6);
  const rosca = main.querySelector('#g-mes-rosca');
  if (rosca && window.Chart) {
    S.charts.push(new Chart(rosca, {
      type: 'doughnut',
      data: { labels: gastos.map((x) => x.nome), datasets: [{ data: gastos.map((x) => x.valor), backgroundColor: gastos.map((x) => x.cor), borderWidth: 2, borderColor: cssVar('--surface'), hoverOffset: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` } } } },
    }));
  }
}

/* ===================================================== lançamentos */
const DESTINOS = {
  despesa: 'Despesa', receita: 'Receita', rendimento: 'Rendimento / outras', investimento: 'Investimento',
  transferencia: 'Transferência entre contas',
};
/** Sentido do dinheiro na conta (transferência não diz pelo tipo). */
const sentidoDe = (l) => l.sentido || (l.destino === 'receita' || l.destino === 'rendimento' ? 'entrada' : 'saida');
/** Valor para somar: estorno (despesa que ENTRA, ex.: compra devolvida no cartão) diminui o gasto; o resto vale o próprio valor. */
const valorLiq = (l) => (l.destino === 'despesa' && sentidoDe(l) === 'entrada' ? -l.valor : l.valor);
/** Nome da conta/cartão do lançamento. */
const contaDe = (l) => S.data.categorias.find((c) => c.id === l.categoria_id)?.nome || l.conta || '';
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const pad2 = (n) => String(n).padStart(2, '0');
const isoHoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtDia = (iso) => { const [a, m, d] = iso.split('-').map(Number); return `${pad2(d)}/${pad2(m)}`; };
const campoDe = (l) => (l.destino === 'despesa' ? 'cat:' + l.categoria_id : l.destino);
function nomeCampo(campo) {
  if (campo.startsWith('cat:')) return S.data.categorias.find((c) => c.id === campo.slice(4))?.nome || 'categoria';
  return DESTINOS[campo] || campo;
}
/** Valor que já foi digitado como total do mês para um campo (ignorado quando há lançamentos). */
function totalDigitado(ano, mes, campo) {
  const rec = S.data.meses.find((x) => x.ano === ano && x.mes === mes);
  if (!rec) return null;
  const v = campo.startsWith('cat:') ? rec.despesas?.[campo.slice(4)] : rec[campo];
  return v === undefined ? null : v;
}

/**
 * Barra do topo das telas por mês (como na referência): ‹ › e o nome do mês à esquerda;
 * clicar no nome abre um seletor com os 12 meses; ações à direita.
 */
function cabecalhoMes(ano, mes, base, acoes = '', sufixo = '') {
  const pa = anterior(ano, mes), px = seguinte(ano, mes);
  const u = (a, m) => `${base}/${a}/${m}${sufixo}`; // mantém a aba aberta ao trocar de mês
  const map = indexMeses(efetivos());
  const hoje = new Date();
  const ehHoje = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes;
  return `
    <div class="barra-pagina">
      <div class="barra-esq">
        <div class="mes-pilula">
        <a class="mp-seta" href="${u(pa.ano, pa.mes)}" aria-label="Mês anterior">${mi('chevron_left')}</a>
        <div class="seletor-mes">
          <button type="button" class="titulo-mes" aria-haspopup="true" aria-expanded="false">
            ${MESES[mes - 1]} <span>${ano}</span></button>
          <div class="popover" hidden>
            <div class="pop-ano">
              <a class="btn icone discreto" href="${u(ano - 1, mes)}" aria-label="Ano anterior">‹</a>
              <b>${ano}</b>
              <a class="btn icone discreto" href="${u(ano + 1, mes)}" aria-label="Próximo ano">›</a>
            </div>
            <div class="pop-grid">
              ${MESES_CURTO.map((m, i) => {
                const tem = mesTemDados(map.get(ano * 100 + i + 1));
                return `<a href="${u(ano, i + 1)}" class="${i + 1 === mes ? 'ativo' : ''} ${tem ? 'com-dados' : ''}"
                  title="${MESES[i]}: ${tem ? 'com dados' : 'sem dados'}">${m}<i aria-hidden="true"></i></a>`;
              }).join('')}
            </div>
            ${ehHoje ? '' : `<a class="pop-hoje" href="${u(hoje.getFullYear(), hoje.getMonth() + 1)}">Ir para o mês atual</a>`}
          </div>
        </div>
        <a class="mp-seta" href="${u(px.ano, px.mes)}" aria-label="Próximo mês">${mi('chevron_right')}</a>
        </div>
        ${ehControle() ? `<button type="button" class="btn-redondo" data-a="novo-rapido" title="Nova transação" aria-label="Nova transação">${mi('add')}</button>` : ''}
      </div>
      <div class="barra-dir">${acoes}</div>
    </div>`;
}

/** Barra simples para telas que não são por mês. */
function cabecalhoSimples(titulo, acoes = '') {
  return `<div class="barra-pagina"><div class="barra-esq"><h1>${titulo}</h1></div><div class="barra-dir">${acoes}</div></div>`;
}

/* ========================================================= transações */
// Abas como no Minhas Finanças: Despesas | Receitas | Transferências | Extrato (tudo do mês)
const ABAS_TRANS = { despesas: 'Despesas', receitas: 'Receitas', transferencias: 'Transferências', extrato: 'Extrato' };
const fmtData = (iso) => { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; };
const contaPorId = (id) => S.data.categorias.find((c) => c.id === id);

/** Junta as duas pontas de cada transferência (saiu de uma conta, entrou em outra, mesmo valor, até 3 dias). */
function paresTransferencia(lista) {
  const usados = new Set();
  const pares = [];
  const saidas = lista.filter((l) => sentidoDe(l) === 'saida');
  for (const s of saidas) {
    const e = lista.find((x) => !usados.has(x.id) && x.id !== s.id && sentidoDe(x) === 'entrada'
      && Math.abs(x.valor - s.valor) < 0.005 && diasEntre(x.data, s.data) <= 3 && x.categoria_id !== s.categoria_id);
    usados.add(s.id);
    if (e) usados.add(e.id);
    pares.push({ saida: s, entrada: e || null, data: s.data, valor: s.valor });
  }
  for (const e of lista.filter((l) => sentidoDe(l) === 'entrada' && !usados.has(l.id))) pares.push({ saida: null, entrada: e, data: e.data, valor: e.valor });
  return pares.sort((a, b) => b.data.localeCompare(a.data));
}

function renderLancamentos(main, ano, mes, aba = 'despesas') {
  if (!ABAS_TRANS[aba]) aba = 'despesas';
  const pre = `${ano}-${pad2(mes)}`;
  const doMes = S.data.lancamentos.filter((l) => String(l.data).startsWith(pre));
  const ft = S.filtroTrans || (S.filtroTrans = { busca: '', conta: '', escopo: 'todos', classe: '' });
  // filtro de categoria só vale na aba do mesmo tipo (gasto x receita); escolher a principal inclui as subcategorias
  const tipoAba = aba === 'despesas' ? 'despesa' : aba === 'receitas' ? 'receita' : null;
  const classeFiltro = tipoAba && ft.classe && (ft.classe === 'sem' || tipoDaClasse(classePorId(ft.classe)) === tipoAba) ? ft.classe : '';
  const comForma = aba === 'despesas' || aba === 'extrato'; // débito × crédito é sobre gastos
  const forma = comForma ? ft.forma || 'todas' : 'todas';
  const passa = (l) => (!ft.conta || l.categoria_id === ft.conta)
    && (forma === 'todas' || formaDe(l) === forma)
    && (ft.escopo === 'todos' || l.destino === 'transferencia' || l.escopo === ft.escopo)
    && (!ft.busca || normDesc(l.descricao).includes(normDesc(ft.busca)))
    && (!classeFiltro || (classeFiltro === 'sem' ? !l.classe_id : l.classe_id === classeFiltro || classePorId(l.classe_id)?.pai_id === classeFiltro));
  const soma = (arr) => arr.reduce((s, l) => s + valorLiq(l), 0);
  const desp = doMes.filter((l) => l.destino === 'despesa');
  const rec = doMes.filter((l) => l.destino === 'receita' || l.destino === 'rendimento');
  const transf = doMes.filter((l) => l.destino === 'transferencia');
  const contagem = { despesas: [desp.length, soma(desp)], receitas: [rec.length, soma(rec)], transferencias: [paresTransferencia(transf).length, null], extrato: [doMes.length, null] };

  const chipClasse = (l) => {
    const c = classePorId(l.classe_id);
    if (c) {
      // como no Minhas Finanças: a categoria principal e a subcategoria em etiquetas separadas
      const pai = c.pai_id && classePorId(c.pai_id);
      return `<span class="chips-cat">${pai ? `<span class="chip-cat" style="--cor:${pai.cor}">${esc(pai.nome)} ›</span>` : ''}<span class="chip-cat" style="--cor:${c.cor}">${esc(c.nome)}${pai ? '' : ' ›'}</span></span>`;
    }
    if (l.destino !== 'despesa') return `<span class="chip-cat ${l.destino === 'receita' ? 'sem' : ''}" style="--cor:${l.destino === 'rendimento' ? '#0ea5e9' : '#10b981'}">${l.destino === 'receita' ? 'receita sem categoria' : DESTINOS[l.destino]}</span>`;
    return '<span class="chip-cat sem">sem categoria</span>';
  };
  const chipLado = (l) => (l.destino === 'transferencia' ? '' : `<span class="tag ${l.escopo === 'empresa' ? 'empresa' : ''}">${LADO[l.escopo] || 'Pessoal'}</span>`);
  // conta pelo nome (não só o banco, que é igual nas quatro) + se é débito ou crédito
  const celConta = (c, comForma = false) => (c ? `<span class="conta-nome">${avatarConta(c)}<span>${esc(c.nome)}${comForma ? `<small><span class="tag-forma mini ${c.tipo === 'credito' ? 'credito' : 'debito'}">${c.tipo === 'credito' ? 'Crédito' : 'Débito'}</span></small>` : ''}</span></span>` : '—');
  const linhaTabela = (l) => {
    const entrada = sentidoDe(l) === 'entrada';
    const c = contaPorId(l.categoria_id);
    const efetivada = l.data <= isoHoje();
    return `<tr class="clicavel" data-id="${l.id}" tabindex="0">
      <td class="t-sit"><span class="sit ${efetivada ? 'ok' : 'pend'}" title="${efetivada ? 'Efetivada' : 'Pendente (data futura)'}">${efetivada ? ICON.check : ICON.relogio}</span></td>
      <td class="t-desc"><div class="t-desc-in">${l.destino === 'transferencia' ? `<span class="ic-cat transf" aria-hidden="true">${mi('swap_horiz')}</span>` : iconeCat(classePorId(l.classe_id))}<div><b>${esc(l.descricao)}</b>${l.parcelas ? ` <span class="tag parcela">${textoParcela(l)}</span>` : ''}${l.portador ? ` <span class="tag">${esc(l.portador)}</span>` : ''}<small class="t-meta">${c && l.destino === 'despesa' ? `<span class="tag-forma mini ${formaDe(l)}">${FORMAS[formaDe(l)]}</span>` : ''}${fmtDia(l.data)} · ${esc(c?.nome || c?.banco || l.conta || '')}</small></div></div></td>
      <td class="t-cat">${chipClasse(l)} ${chipLado(l)}</td>
      <td class="t-conta">${celConta(c, l.destino === 'despesa')}</td>
      <td class="t-data">${fmtData(l.data)}</td>
      <td class="t-valor ${entrada ? 'pos' : l.destino === 'despesa' ? 'neg' : ''}">${entrada ? '+' : '−'} ${fmtBRL(l.valor)}</td>
      <td class="t-acoes"><span class="mf-ic" aria-hidden="true">${ICON.lapis}</span></td>
    </tr>`;
  };
  const tabela = (lista, vazio) => (lista.length ? `<div class="tabela-wrap"><table class="tabela tabela-trans">
      <thead><tr><th class="t-sit">Situação</th><th>Descrição</th><th class="t-cat">Categoria</th><th class="t-conta">Conta</th><th class="t-data">Efetivação</th><th class="t-valor">Valor</th><th class="t-acoes">Ações</th></tr></thead>
      <tbody>${lista.sort((a, b) => b.data.localeCompare(a.data) || a.descricao.localeCompare(b.descricao)).map(linhaTabela).join('')}</tbody>
    </table></div>` : `<div class="vazio-lanc"><p class="sub">${vazio}</p></div>`);

  // Barra de filtros (busca, conta, categoria, pessoal/empresa)
  const filtros = `<div class="filtros-lanc">
    <input type="search" data-f="busca" placeholder="Buscar descrição…" value="${esc(ft.busca)}" aria-label="Buscar">
    <select data-f="conta" aria-label="Conta"><option value="">Todas as contas e cartões (${cats().length})</option>
      ${[['Contas · débito', (c) => c.tipo !== 'credito' && !ehEmprestimo(c)], ['Cartões · crédito', (c) => c.tipo === 'credito'], ['Empréstimos', ehEmprestimo]].map(([t, ok]) => {
        const l = cats().filter(ok);
        return l.length ? `<optgroup label="${t}">${l.map((c) => `<option value="${c.id}" ${ft.conta === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</optgroup>` : '';
      }).join('')}</select>
    ${tipoAba ? `<select data-f="classe" aria-label="Categoria">${opcoesClasses(tipoAba, classeFiltro, 'Todas as categorias').replace('<option value="">Todas as categorias</option>', `<option value="">Todas as categorias</option><option value="sem" ${classeFiltro === 'sem' ? 'selected' : ''}>Sem categoria</option>`)}</select>` : ''}
    ${comForma ? `<div class="seg" role="group" aria-label="Débito ou crédito">
      ${[['todas', 'Tudo'], ['debito', 'Débito'], ['credito', 'Crédito']].map(([v, t]) =>
        `<button data-forma="${v}" class="${forma === v ? 'ativo' : ''}" aria-pressed="${forma === v}">${t}</button>`).join('')}</div>` : ''}
    ${aba !== 'transferencias' ? `<div class="seg" role="group" aria-label="Pessoal ou empresa">
      ${[['todos', 'Todos'], ['pessoal', 'Pessoal'], ['empresa', 'Empresa']].map(([v, t]) =>
        `<button data-escopo="${v}" class="${ft.escopo === v ? 'ativo' : ''}" aria-pressed="${ft.escopo === v}">${t}</button>`).join('')}</div>` : ''}
  </div>`;

  let corpo = '';
  if (aba === 'despesas' || aba === 'receitas') {
    const base = aba === 'despesas' ? desp : rec;
    const lista = base.filter(passa);
    const pes = soma(lista.filter((l) => l.escopo !== 'empresa')), emp = soma(lista.filter((l) => l.escopo === 'empresa'));
    const deb = soma(lista.filter((l) => formaDe(l) === 'debito')), cred = soma(lista.filter((l) => formaDe(l) === 'credito'));
    corpo = `<section class="card">
      ${filtros}
      ${tabela(lista, base.length ? 'Nada com esse filtro.' : `Nenhuma ${aba === 'despesas' ? 'despesa' : 'receita'} em ${MESES[mes - 1].toLowerCase()}. Importe o extrato ou lance à mão.`)}
    </section>
    <div class="mf-rodape">
      <span>${lista.length} ${aba === 'despesas' ? (lista.length === 1 ? 'despesa' : 'despesas') : (lista.length === 1 ? 'receita' : 'receitas')}</span>
      ${aba === 'despesas' ? `<span><span class="tag-forma mini debito">Débito</span><b>${fmtBRL(deb)}</b></span><span><span class="tag-forma mini credito">Crédito</span><b>${fmtBRL(cred)}</b></span>` : ''}
      <span class="rod-extra">Pessoal <b>${fmtBRL(pes)}</b></span><span class="rod-extra">Empresa <b>${fmtBRL(emp)}</b></span>
      <span class="rod-extra">${ICON.check} Efetivadas: <b>${fmtBRL(soma(lista.filter((x) => x.data <= isoHoje())))}</b></span>
      <span class="rod-extra">${ICON.relogio} Pendentes: <b>${fmtBRL(soma(lista.filter((x) => x.data > isoHoje())))}</b></span>
      <span class="total">Total: <b class="${aba === 'despesas' ? 'neg' : 'pos'}">${fmtBRL(soma(lista))}</b></span>
    </div>`;
  } else if (aba === 'transferencias') {
    const pares = paresTransferencia(transf.filter(passa));
    corpo = `<section class="card">
      ${tituloCard('Transferências entre as suas contas', 'Dinheiro que só mudou de conta (ou pagamento de fatura). Não conta como receita nem despesa.')}
      ${filtros}
      ${pares.length ? `<div class="tabela-wrap"><table class="tabela tabela-trans">
        <thead><tr><th>Descrição</th><th>De → para</th><th class="t-data">Data</th><th class="t-valor">Valor</th></tr></thead>
        <tbody>${pares.map((p) => {
          const l = p.saida || p.entrada;
          return `<tr class="clicavel" data-id="${l.id}" tabindex="0">
            <td class="t-desc"><b>${esc(l.descricao)}</b><small class="t-meta">${fmtDia(p.data)}</small>${!p.saida || !p.entrada ? '<small class="aviso-txt">só uma das pontas foi lançada</small>' : ''}</td>
            <td class="t-rota"><span>${p.saida ? celConta(contaPorId(p.saida.categoria_id)) : '<span class="sub">—</span>'}</span><span class="seta-transf" aria-hidden="true">→</span><span>${p.entrada ? celConta(contaPorId(p.entrada.categoria_id)) : '<span class="sub">—</span>'}</span></td>
            <td class="t-data">${fmtData(p.data)}</td>
            <td class="t-valor">${fmtBRL(p.valor)}</td></tr>`;
        }).join('')}</tbody></table></div>` : '<div class="vazio-lanc"><p class="sub">Nenhuma transferência neste mês.</p></div>'}
      <div class="rodape-trans"><span>${pares.length} ${pares.length === 1 ? 'transferência' : 'transferências'}</span>
        <span class="total">Total movimentado <b>${fmtBRL(pares.reduce((s, p) => s + p.valor, 0))}</b></span></div>
    </section>`;
  } else {
    // Extrato (como no Minhas Finanças): à esquerda o mês dia a dia com o saldo no fim de cada dia;
    // à direita os gráficos de entradas e de saídas por dia
    const lista = doMes.filter(passa);
    const contasSaldo = ft.conta ? cats().filter((c) => c.id === ft.conta && c.tipo === 'debito') : contasBancarias();
    const saldoEm = (iso) => contasSaldo.reduce((s2, c) => s2 + saldoConta(c, iso), 0);
    const pa = anterior(ano, mes);
    const hojeIso = isoHoje();
    const fimMes = isoFim(ano, mes);
    const ini = contasSaldo.reduce((s2, c) => s2 + saldoConta(c, isoFim(pa.ano, pa.mes), true), 0);
    const atual = saldoEm(hojeIso.startsWith(pre) ? hojeIso : fimMes);
    const prev = saldoEm(fimMes);
    const porDia = new Map();
    for (const l of [...lista].sort((x, y) => y.data.localeCompare(x.data))) {
      if (!porDia.has(l.data)) porDia.set(l.data, []);
      porDia.get(l.data).push(l);
    }
    corpo = `<div class="mf-extrato">
      <section class="card mf-ext-lista">
        <div class="mf-ext-saldos"><div><small>Inicial</small><b>${fmtBRL(ini)}</b></div><div><small>Saldo atual</small><b>${fmtBRL(atual)}</b></div><div><small>Previsto</small><b>${fmtBRL(prev)}</b></div></div>
        ${filtros}
        ${!lista.length ? `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>Nenhuma movimentação neste mês.</span></div>`
          : [...porDia.entries()].map(([dia, ls]) => {
            const d = new Date(dia + 'T12:00:00');
            return `<div class="mf-dia"><div class="mf-dia-cab">${pad2(d.getDate())} • ${DIAS_LONGO[d.getDay()]}</div>
              ${ls.map((l) => {
                const entrada = sentidoDe(l) === 'entrada';
                const t = l.destino === 'transferencia';
                const c = contaPorId(l.categoria_id);
                return `<button class="mf-ult" data-id="${l.id}">
                  ${t ? `<span class="ic-cat transf" aria-hidden="true">${mi('swap_horiz')}</span>` : iconeCat(classePorId(l.classe_id))}
                  <span class="mf-ult-txt"><b title="${esc(l.descricao)}">${esc(l.descricao)}</b><small>${esc(c?.banco || c?.nome || l.conta || '')}</small></span>
                  <span class="mf-ult-lado"><b class="${t ? '' : entrada ? 'pos' : 'neg'}">${entrada ? '' : '-'}${fmtNum(l.valor)}</b></span>
                </button>`;
              }).join('')}
              ${contasSaldo.length ? `<div class="mf-dia-saldo"><span class="ponto azul"></span><span>${dia > hojeIso ? 'Saldo previsto' : 'Saldo'}</span><b>${fmtNum(saldoEm(dia))}</b></div>` : ''}
            </div>`;
          }).join('')}
      </section>
      <section class="card mf-ext-graf">
        <div class="mf-cab"><h2>Entradas e saídas por dia</h2></div>
        <h3 class="sub-secao">Entradas</h3><div class="canvas-box pequeno"><canvas id="g-ext-ent"></canvas></div>
        <h3 class="sub-secao">Saídas</h3><div class="canvas-box pequeno"><canvas id="g-ext-sai"></canvas></div>
        <dl class="mf-ext-tot"><div><dt>Entradas</dt><dd class="pos">${fmtBRL(soma(lista.filter((l) => l.destino === 'receita' || l.destino === 'rendimento')))}</dd></div>
          <div><dt>Saídas</dt><dd class="neg">${fmtBRL(soma(lista.filter((l) => l.destino === 'despesa')))}</dd></div>
          <div><dt>Transferências</dt><dd>${fmtBRL(soma(lista.filter((l) => l.destino === 'transferencia' && sentidoDe(l) === 'saida')))}</dd></div></dl>
      </section>
    </div>`;
  }

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/lancamentos', `
      <button class="btn" data-a="importar">${ICON.upload}<span>Importar extratos</span></button>
      <button class="btn primario" data-a="novo">${ICON.mais}<span>Novo</span></button>`, `/${aba}`)}
    <nav class="abas-trans" role="tablist">
      ${Object.entries(ABAS_TRANS).map(([k, nome]) => `<a role="tab" href="#/lancamentos/${ano}/${mes}/${k}" class="${aba === k ? 'ativo' : ''} ${k}" aria-selected="${aba === k}">
        <span>${nome}</span><small>${contagem[k][0]}${contagem[k][1] !== null ? `<span class="ab-total"> · ${fmtBRL(contagem[k][1])}</span>` : ''}</small></a>`).join('')}
    </nav>
    ${corpo}`;

  main.querySelector('[data-a="novo"]').addEventListener('click', () => abrirLancamento(null, { ano, mes }, { destino: aba === 'receitas' ? 'receita' : aba === 'transferencias' ? 'transferencia' : 'despesa' }));
  main.querySelector('[data-a="importar"]').addEventListener('click', () => importarExtratos({ ano, mes }));
  main.querySelectorAll('[data-id]').forEach((el) => {
    const abrir = () => abrirLancamento(S.data.lancamentos.find((l) => l.id === el.dataset.id), { ano, mes });
    el.addEventListener('click', abrir);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrir(); });
  });
  main.querySelectorAll('[data-escopo]').forEach((b) => b.addEventListener('click', () => { ft.escopo = b.dataset.escopo; render(); }));
  main.querySelectorAll('[data-forma]').forEach((b) => b.addEventListener('click', () => { ft.forma = b.dataset.forma; render(); }));
  main.querySelectorAll('select[data-f]').forEach((s) => s.addEventListener('change', () => { ft[s.dataset.f] = s.value; render(); }));
  const busca = main.querySelector('[data-f="busca"]');
  busca?.addEventListener('input', () => {
    clearTimeout(renderLancamentos._t);
    renderLancamentos._t = setTimeout(() => {
      ft.busca = busca.value; render();
      const b2 = app.querySelector('[data-f="busca"]');
      if (b2) { b2.focus(); b2.setSelectionRange(b2.value.length, b2.value.length); }
    }, 250);
  });
  // Gráficos do extrato: entradas e saídas de cada dia, em linhas preenchidas
  if (main.querySelector('#g-ext-ent') && window.Chart) {
    const dias = new Date(ano, mes, 0).getDate();
    const ent = Array(dias).fill(0), sai = Array(dias).fill(0);
    for (const l of doMes.filter(passa)) {
      const d = Number(l.data.slice(8, 10)) - 1;
      if (l.destino === 'receita' || l.destino === 'rendimento') ent[d] += valorLiq(l);
      else if (l.destino === 'despesa') sai[d] += valorLiq(l);
    }
    const linha = (id, dados, cor, rotulo) => S.charts.push(new Chart(main.querySelector('#' + id), {
      type: 'line',
      data: { labels: Array.from({ length: dias }, (_, i) => pad2(i + 1)), datasets: [{ label: rotulo, data: dados, borderColor: cor, backgroundColor: cor + '33', fill: true, tension: 0.4, borderWidth: 2, pointRadius: 2 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${rotulo}: ${fmtBRL(c.parsed.y)}` } } },
        scales: { x: { grid: { display: false }, ticks: { color: cssVar('--muted'), maxRotation: 0, autoSkip: true } }, y: { grid: { color: cssVar('--border') }, border: { display: false }, ticks: { color: cssVar('--muted'), callback: (v) => (v >= 1000 ? `${(v / 1000).toLocaleString('pt-BR')} mil` : v) } } },
      },
    }));
    linha('g-ext-ent', ent, cssVar('--pos'), 'Entradas');
    linha('g-ext-sai', sai, cssVar('--neg'), 'Saídas');
  }
}

/* ========================================================== calendário */
// Cores como no Minhas Finanças: verde = receitas, vermelho = despesas na conta,
// azul = compras no cartão, amarelo = transferências / investimento.
const TIPOS_CAL = {
  receita: { nome: 'Receitas', cor: '#10b981' },
  conta: { nome: 'Despesas na conta', cor: '#ef4444' },
  cartao: { nome: 'Compras no cartão', cor: '#3b82f6' },
  transf: { nome: 'Transferências', cor: '#f59e0b' },
};
/** Valor curto para caber no quadradinho do dia: 18.000 / 320,50 */
const valorCurto = (v) => (v >= 1000 ? Math.round(v).toLocaleString('pt-BR') : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
function tipoCal(l) {
  if (l.destino === 'receita' || l.destino === 'rendimento') return 'receita';
  if (l.destino === 'transferencia' || l.destino === 'investimento') return 'transf';
  return contaPorId(l.categoria_id)?.tipo === 'credito' ? 'cartao' : 'conta';
}

function renderCalendario(main, ano, mes) {
  const hoje = isoHoje();
  const primeiro = new Date(ano, mes - 1, 1);
  const diasMes = new Date(ano, mes, 0).getDate();
  const inicio = primeiro.getDay(); // domingo = 0
  const totalCelulas = Math.ceil((inicio + diasMes) / 7) * 7;
  const agrupar = S.calAgrupar !== false;
  const porDia = new Map();
  for (const l of S.data.lancamentos) {
    if (!porDia.has(l.data)) porDia.set(l.data, []);
    porDia.get(l.data).push(l);
  }
  // Datas da fatura dos cartões (fechamento e vencimento) neste mês
  const marcas = new Map();
  const marcar = (dia, txt) => {
    if (!dia || dia > diasMes) return;
    const k = `${ano}-${pad2(mes)}-${pad2(dia)}`;
    if (!marcas.has(k)) marcas.set(k, []);
    marcas.get(k).push(txt);
  };
  for (const c of cartoesCredito()) {
    marcar(c.dia_fechamento, `Fecha a fatura ${c.banco || c.nome}`);
    marcar(c.dia_vencimento, `Vence a fatura ${c.banco || c.nome}`);
  }
  const doMesIso = `${ano}-${pad2(mes)}`;
  let sel = S.calDia && S.calDia.startsWith(doMesIso) ? S.calDia : hoje.startsWith(doMesIso) ? hoje
    : ([...porDia.keys()].filter((k) => k.startsWith(doMesIso)).sort()[0] || `${doMesIso}-01`);
  S.calDia = sel;

  const celula = (i) => {
    const d = new Date(ano, mes - 1, 1 - inicio + i);
    const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const fora = d.getMonth() !== mes - 1;
    const ls = porDia.get(iso) || [];
    let barras = '';
    if (agrupar) {
      const tot = {};
      for (const l of ls) { const t = tipoCal(l); tot[t] = (tot[t] || 0) + valorLiq(l); }
      barras = Object.keys(TIPOS_CAL).filter((t) => tot[t]).map((t) =>
        `<span class="cal-barra" style="--cor:${TIPOS_CAL[t].cor}" title="${TIPOS_CAL[t].nome}: ${fmtBRL(tot[t])}">${valorCurto(tot[t])}</span>`).join('');
    } else {
      barras = ls.slice(0, 3).map((l) => `<span class="cal-barra" style="--cor:${TIPOS_CAL[tipoCal(l)].cor}" title="${esc(l.descricao)}: ${fmtBRL(l.valor)}">${esc(l.descricao)}</span>`).join('')
        + (ls.length > 3 ? `<span class="cal-mais">+${ls.length - 3}</span>` : '');
    }
    const mk = (marcas.get(iso) || []).map((t) => `<span class="cal-marca" title="${esc(t)}">${mi(t.startsWith('Vence') ? 'schedule' : 'lock', 'mi-txt')} ${esc(t.replace(/^(Fecha a fatura|Vence a fatura) /, ''))}</span>`).join('');
    const pontos = Object.keys(TIPOS_CAL).filter((t) => ls.some((l) => tipoCal(l) === t)).map((t) => `<i style="background:${TIPOS_CAL[t].cor}"></i>`).join('') + (marcas.has(iso) ? '<i class="marca"></i>' : '');
    return `<button class="cal-dia ${fora ? 'fora' : ''} ${iso === hoje ? 'hoje' : ''} ${iso === sel ? 'sel' : ''}" data-dia="${iso}" ${fora ? 'tabindex="-1"' : ''}>
      <span class="cal-num">${d.getDate()}</span>
      <span class="cal-barras">${mk}${barras}</span>
      <span class="cal-pontos" aria-hidden="true">${pontos}</span>
    </button>`;
  };

  // do maior para o menor: o gasto alto do dia aparece primeiro
  const lsSel = [...(porDia.get(sel) || [])].sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  const dSel = new Date(sel + 'T12:00:00');
  const semCatSel = lsSel.filter((l) => l.destino === 'despesa' && !l.classe_id).length;
  const entSel = lsSel.filter((l) => tipoCal(l) === 'receita').reduce((s, l) => s + valorLiq(l), 0);
  const saiSel = lsSel.filter((l) => tipoCal(l) === 'conta' || tipoCal(l) === 'cartao').reduce((s, l) => s + valorLiq(l), 0);

  // Resumo do mês: dia que mais gastou, dias sem gasto, média por dia e maior gasto
  const gastoDia = new Map();
  let maiorGasto = null;
  for (const l of S.data.lancamentos) {
    if (l.destino !== 'despesa' || !String(l.data).startsWith(doMesIso)) continue;
    gastoDia.set(l.data, (gastoDia.get(l.data) || 0) + valorLiq(l));
    if (valorLiq(l) > 0 && (!maiorGasto || l.valor > maiorGasto.valor)) maiorGasto = l; // estorno não é "maior gasto"
  }
  const hojeOuFim = hoje.startsWith(doMesIso) ? Number(hoje.slice(8, 10)) : diasMes; // no mês atual conta só até hoje
  const diaTop = [...gastoDia.entries()].sort((a, b) => b[1] - a[1])[0];
  const totalGasto = [...gastoDia.values()].reduce((s, v) => s + v, 0);
  const diasSemGasto = Math.max(0, hojeOuFim - [...gastoDia.keys()].filter((k) => Number(k.slice(8, 10)) <= hojeOuFim).length);

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/calendario', `
      <label class="check-linha alternar"><input type="checkbox" data-a="agrupar" ${agrupar ? 'checked' : ''}> Agrupar por dia</label>`)}
    <section class="kpis-linha">
      <${diaTop ? `button type="button" data-ir-dia="${diaTop[0]}" title="Ver os gastos deste dia"` : 'div'} class="kpi-pill card ${diaTop ? 'kpi-link' : ''}"><span class="kpi-ic" style="--cor:var(--cor-vermelho)">${mi('trending_up')}</span><div><small>Dia que mais gastou</small><strong>${diaTop ? `${fmtDia(diaTop[0])} · ${fmtBRL(diaTop[1])}` : '—'}</strong>${diaTop ? '<small class="kpi-sub">ver os gastos ›</small>' : ''}</div></${diaTop ? 'button' : 'div'}>
      <div class="kpi-pill card"><span class="kpi-ic" style="--cor:var(--cor-verde)">${mi('check_circle')}</span><div><small>Dias sem gastos</small><strong>${diasSemGasto} de ${hojeOuFim}</strong></div></div>
      <div class="kpi-pill card"><span class="kpi-ic" style="--cor:var(--cor-amarelo)">${mi('calendar_month')}</span><div><small>Média por dia</small><strong>${fmtBRL(hojeOuFim ? totalGasto / hojeOuFim : 0)}</strong></div></div>
      <${maiorGasto ? `button type="button" data-ir-dia="${maiorGasto.data}" title="Ver o dia deste gasto"` : 'div'} class="kpi-pill card ${maiorGasto ? 'kpi-link' : ''}"><span class="kpi-ic" style="--cor:var(--cor-roxo)">${mi('receipt_long')}</span><div><small>Maior gasto</small><strong>${maiorGasto ? fmtBRL(maiorGasto.valor) : '—'}</strong>${maiorGasto ? `<small class="kpi-sub">${esc(maiorGasto.descricao)} · ${fmtDia(maiorGasto.data)}</small>` : ''}</div></${maiorGasto ? 'button' : 'div'}>
    </section>
    <div class="cal-legenda">${Object.values(TIPOS_CAL).map((t) => `<span><i style="background:${t.cor}"></i>${t.nome}</span>`).join('')}
      <span>${mi('schedule', 'mi-txt')} vencimento · ${mi('lock', 'mi-txt')} fechamento da fatura</span></div>
    <div class="cal-layout">
    <section class="card cal-card">
      <div class="cal-semana">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="cal-grade">${Array.from({ length: totalCelulas }, (_, i) => celula(i)).join('')}</div>
      <p class="hint cal-dica">${mi('info', 'mi-txt')} Clique num dia para ver cada gasto e editar ou categorizar.</p>
    </section>
    <section class="card cal-dia-painel" id="cal-dia-painel">
      ${tituloCard(`${['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][dSel.getDay()]}, ${dSel.getDate()} de ${MESES[dSel.getMonth()].toLowerCase()}`,
        lsSel.length ? `${lsSel.length} ${lsSel.length === 1 ? 'movimentação' : 'movimentações'} · entrou ${fmtBRL(entSel)} · saiu ${fmtBRL(saiSel)}` : 'Nada neste dia.', 'calendario')}
      ${(marcas.get(sel) || []).map((t) => `<p class="hint">${mi(t.startsWith('Vence') ? 'schedule' : 'lock', 'mi-txt')} ${esc(t)}</p>`).join('')}
      ${semCatSel ? `<p class="cal-aviso-cat">${mi('sell', 'mi-txt')} ${semCatSel} ${semCatSel === 1 ? 'gasto sem categoria' : 'gastos sem categoria'} neste dia — clique para categorizar.</p>` : ''}
      <div class="cal-dia-lista">
      ${lsSel.map((l) => {
        const entrada = sentidoDe(l) === 'entrada';
        const c = contaPorId(l.categoria_id);
        const cl = classePorId(l.classe_id);
        const semCat = !cl && l.destino === 'despesa';
        const cat = cl ? `<span class="chip-cat" style="--cor:${(raizClasse(cl) || cl).cor || '#94a3b8'}" title="${esc(nomeClasse(cl))}">${esc(cl.nome)}</span>`
          : semCat ? '<span class="chip-cat sem">sem categoria</span>' : `<span class="chip-cat" style="--cor:#64748b">${esc(DESTINOS[l.destino] || '')}</span>`;
        return `<button class="lanc cal-lanc ${semCat ? 'sem-cat' : ''}" data-id="${l.id}" title="Editar este lançamento">
          <span class="lanc-icone" style="--cor:${TIPOS_CAL[tipoCal(l)].cor}">${tipoCal(l) === 'transf' ? '⇄' : entrada ? '↓' : '↑'}</span>
          <span class="lanc-txt"><b>${esc(l.descricao)}</b>
            <small class="cal-lanc-meta">${cat}${l.destino === 'despesa' ? `<span class="tag-forma mini ${formaDe(l)}">${FORMAS[formaDe(l)]}</span>` : ''}<span>${esc(c?.nome || c?.banco || l.conta || '')}</span></small></span>
          <span class="cal-lanc-dir"><span class="lanc-valor ${entrada ? 'pos' : ''}">${entrada ? '+' : '−'} ${fmtBRL(l.valor)}</span>
            <span class="cal-lanc-acao">${mi(semCat ? 'sell' : 'edit')}${semCat ? 'Categorizar' : 'Editar'}</span></span></button>`;      }).join('')}
      </div>
    </section>
    </div>`;

  main.querySelector('[data-a="agrupar"]').addEventListener('change', (e) => { S.calAgrupar = e.target.checked; render(); });
  const irDia = (iso) => {
    S.calDia = iso; S.calRolar = true;
    const [a, m] = iso.split('-').map(Number);
    if (a !== ano || m !== mes) location.hash = `#/calendario/${a}/${m}`; else render();
  };
  main.querySelectorAll('[data-dia]').forEach((b) => b.addEventListener('click', () => irDia(b.dataset.dia)));
  main.querySelectorAll('[data-ir-dia]').forEach((b) => b.addEventListener('click', () => irDia(b.dataset.irDia)));
  // depois de escolher um dia, leva até a lista quando ela está fora da tela (celular, ou painel abaixo do calendário)
  if (S.calRolar) {
    S.calRolar = false;
    const p = main.querySelector('#cal-dia-painel'), r = p?.getBoundingClientRect();
    if (r && (r.top > innerHeight - 120 || r.bottom < 0)) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  main.querySelectorAll('.lanc[data-id]').forEach((b) => b.addEventListener('click', () => {
    abrirLancamento(S.data.lancamentos.find((l) => l.id === b.dataset.id), { ano, mes });
  }));
}

/** Sugere a categoria pelo histórico: a última usada com a mesma descrição. */
function categoriaPorHistorico(descricao) {
  const n = normDesc(descricao);
  if (!n) return null;
  const achado = [...S.data.lancamentos].reverse().find((l) => l.destino === 'despesa' && normDesc(l.descricao) === n);
  return achado?.categoria_id || null;
}

function abrirLancamento(existente, { ano, mes }, { destino: destinoNovo = 'despesa', categoria_id: contaNova = null } = {}) {
  const c = cats().filter((x) => x.ativo !== false || x.id === existente?.categoria_id);
  if (!c.length) { toast('Cadastre um cartão ou categoria em Ajustes primeiro.', 'erro'); location.hash = '#/ajustes'; return; }
  const hoje = new Date();
  const noMes = hoje.getFullYear() === ano && hoje.getMonth() + 1 === mes;
  const dataPadrao = existente?.data || (noMes ? isoHoje() : `${ano}-${pad2(mes)}-01`);
  const descricoes = [...new Set(S.data.lancamentos.map((l) => l.descricao))].slice(-300);

  const dlg = document.createElement('dialog');
  dlg.className = 'editor';
  dlg.innerHTML = `
    <form>
      <header><h2>${existente ? 'Editar lançamento' : 'Novo lançamento'}</h2></header>
      <div class="corpo">
        <div class="seg largo" role="radiogroup" aria-label="Tipo">
          ${Object.entries(DESTINOS).map(([v, t]) => `<label><input type="radio" name="destino" value="${v}" ${(existente?.destino || destinoNovo) === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}
        </div>
        <div class="campos-2">
          <label class="campo"><span>Data</span><input type="date" name="data" value="${dataPadrao}" required></label>
          <label class="campo"><span>Valor</span><input name="valor" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${existente ? esc(String(existente.valor).replace('.', ',')) : ''}" required><small class="calc-preview"></small></label>
        </div>
        <label class="campo"><span>Descrição</span><input name="descricao" list="lista-descricoes" maxlength="200" autocomplete="off" placeholder="Ex.: Mercado, Pix João (salário), Fatura..." value="${esc(existente?.descricao || '')}" required></label>
        <datalist id="lista-descricoes">${descricoes.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>
        <div class="campos-2">
          <label class="campo"><span>Conta / cartão</span>
            <select name="categoria_id">${c.map((x) => `<option value="${x.id}" ${(existente?.categoria_id || contaNova) === x.id ? 'selected' : ''}>${esc(x.nome)} (${x.tipo === 'debito' ? 'débito' : 'crédito'})</option>`).join('')}</select>
          </label>
          <label class="campo" data-com-classe><span data-rotulo-classe>Categoria</span>
            <select name="classe_id"></select>
          </label>
          <div class="campo" data-so-transf><span>Nesta conta, o dinheiro</span>
            <div class="seg" role="radiogroup" aria-label="Sentido">
              ${[['saida', 'Saiu'], ['entrada', 'Entrou']].map(([v, t]) => `<label><input type="radio" name="sentido" value="${v}" ${(existente ? sentidoDe(existente) : 'saida') === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}
            </div>
          </div>
        </div>
        <label class="check-linha" data-com-classe><input type="checkbox" name="lembrar"> Criar regra: classificar sempre assim quando a descrição tiver
          <input class="regra-texto" name="texto_regra" value="${esc(regraPadrao(existente?.descricao || ''))}" aria-label="Texto da regra"></label>
        <p class="hint" data-so-transf>Transferência entre as suas contas (ou pagamento da fatura do cartão) fica registrada, mas não conta como receita nem gasto.</p>
        <div class="campos-2" data-so-despesa>
          <div class="campo"><span>Recorrência</span>
            <select name="recorrencia">
              <option value="">Automática${existente && !existente.recorrencia ? ` (${RECORRENCIAS[recorrenciaDe(existente)].toLowerCase()})` : ''}</option>
              ${Object.entries(RECORRENCIAS).map(([v, t]) => `<option value="${v}" ${existente?.recorrencia === v ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
          </div>
          <div class="campo" data-so-parcela><span>Parcela</span>
            <div class="parcela-campos"><input name="parcela" type="number" min="1" max="99" inputmode="numeric" value="${existente?.parcela || ''}" aria-label="Parcela">
              <span>de</span><input name="parcelas" type="number" min="2" max="99" inputmode="numeric" value="${existente?.parcelas || ''}" aria-label="Total de parcelas"></div>
          </div>
        </div>
        <div class="campo" data-nao-transf><span>Este lançamento é</span>
          <div class="seg" role="radiogroup" aria-label="Pessoal ou empresa">
            ${[['pessoal', 'Pessoal'], ['empresa', 'Da empresa']].map(([v, t]) => `<label><input type="radio" name="escopo" value="${v}" ${(existente?.escopo || 'pessoal') === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}
          </div>
        </div>
        ${existente?.origem === 'extrato' ? `<p class="hint">Veio do extrato${existente.conta ? ` (${esc(existente.conta)})` : ''}. Se importar o mesmo extrato de novo, ele não será repetido.</p>` : ''}
      </div>
      <footer>
        ${existente ? btnSegurar('Excluir', 'data-a="excluir"') : '<span></span>'}
        <div class="direita">
          <button type="button" class="btn" data-a="cancelar">Cancelar</button>
          ${existente ? '' : '<button type="button" class="btn" data-a="mais">Salvar e lançar outro</button>'}
          <button type="submit" class="btn primario">Salvar</button>
        </div>
      </footer>
    </form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form');
  const fechar = () => { dlg.close(); dlg.remove(); };
  let tipoAtual = null;
  const atualizarTipo = () => {
    const d = form.destino.value;
    // Categoria: de gasto para despesa, de receita para receita/rendimento, nenhuma para transferência
    const tipo = tipoClasseDe(d);
    dlg.querySelectorAll('[data-com-classe]').forEach((x) => { x.hidden = !tipo; });
    if (tipo && tipo !== tipoAtual) {
      const atual = form.classe_id.value || (tipoAtual === null ? existente?.classe_id : null);
      const valido = atual && tipoDaClasse(classePorId(atual)) === tipo ? atual : null;
      form.classe_id.innerHTML = opcoesClasses(tipo, valido);
      dlg.querySelector('[data-rotulo-classe]').textContent = tipo === 'receita' ? 'Categoria de receita' : 'Categoria de gasto';
    }
    tipoAtual = tipo || tipoAtual;
    dlg.querySelectorAll('[data-so-transf]').forEach((x) => { x.hidden = d !== 'transferencia'; });
    dlg.querySelectorAll('[data-nao-transf]').forEach((x) => { x.hidden = d === 'transferencia'; });
    // Recorrência só para gasto; parcela só quando parcelada (ou quando já tem número de parcela)
    dlg.querySelectorAll('[data-so-despesa]').forEach((x) => { x.hidden = d !== 'despesa'; });
    dlg.querySelector('[data-so-parcela]').hidden = form.recorrencia.value !== 'parcelada' && !(form.recorrencia.value === '' && form.parcelas.value);
  };
  form.addEventListener('change', atualizarTipo);
  atualizarTipo();
  // Escolher a categoria já ajusta o lado (ex.: Funcionários → Empresa)
  form.classe_id.addEventListener('change', () => {
    const lado = classePorId(form.classe_id.value)?.escopo_padrao;
    if (lado) form.querySelector(`[name="escopo"][value="${lado}"]`).checked = true;
  });
  form.valor.addEventListener('input', () => {
    const prev = form.valor.parentElement.querySelector('.calc-preview');
    try { const r = parseExpr(form.valor.value); prev.textContent = r.formula ? `= ${fmtBRL(r.value)}` : ''; form.valor.classList.remove('invalido'); }
    catch (e) { prev.textContent = e.message; form.valor.classList.add('invalido'); }
  });
  // Ao digitar uma descrição conhecida, sugere conta, categoria e lado (pelas regras ou pela última vez)
  form.descricao.addEventListener('change', () => {
    form.texto_regra.value = regraPadrao(form.descricao.value);
    // "PARC 03/10" na descrição já preenche a parcela
    const parc = detectarParcela(form.descricao.value, { cartao: S.data.categorias.find((c) => c.id === form.categoria_id.value)?.tipo === 'credito' });
    if (parc && !form.parcelas.value) { form.recorrencia.value = 'parcelada'; form.parcela.value = parc.parcela; form.parcelas.value = parc.parcelas; atualizarTipo(); }
    if (existente) return;
    const conta = categoriaPorHistorico(form.descricao.value);
    if (conta && form.categoria_id.querySelector(`option[value="${conta}"]`)) form.categoria_id.value = conta;
    const tipo = tipoClasseDe(form.destino.value);
    if (!tipo) return;
    const sug = sugerirClasse(form.descricao.value, tipo, form.escopo.value);
    if (sug.classe_id && form.classe_id.querySelector(`option[value="${sug.classe_id}"]`)) {
      form.classe_id.value = sug.classe_id;
      form.querySelector(`[name="escopo"][value="${sug.escopo}"]`).checked = true;
    }
  });

  async function salvar() {
    let valor;
    try { valor = parseExpr(form.valor.value).value; } catch (e) { toast(e.message, 'erro'); return false; }
    const destino = form.destino.value;
    const l = {
      ...(existente || {}),
      perfil_id: S.perfilId,
      data: form.data.value,
      descricao: form.descricao.value.trim(),
      valor,
      destino,
      categoria_id: form.categoria_id.value || null,
      classe_id: tipoClasseDe(destino) && tipoDaClasse(classePorId(form.classe_id.value)) === tipoClasseDe(destino) ? form.classe_id.value || null : null,
      sentido: destino === 'transferencia' ? form.sentido.value : destino === 'receita' || destino === 'rendimento' ? 'entrada'
        : destino === 'despesa' && existente?.destino === 'despesa' && sentidoDe(existente) === 'entrada' ? 'entrada' : 'saida', // estorno continua estorno
      escopo: form.escopo.value,
      origem: existente?.origem || 'manual',
    };
    // Recorrência e parcela (só para gasto)
    const pTot = Number(form.parcelas.value) || null, pAtual = Number(form.parcela.value) || null;
    const ehParcelada = destino === 'despesa' && (form.recorrencia.value === 'parcelada' || (form.recorrencia.value === '' && pTot));
    l.recorrencia = destino === 'despesa' ? form.recorrencia.value || null : null;
    l.parcelas = ehParcelada && pTot && pTot >= 2 ? pTot : null;
    l.parcela = l.parcelas ? Math.min(pAtual || 1, l.parcelas) : null;
    if (!l.data || !l.descricao || !(l.valor > 0)) { toast('Preencha data, descrição e um valor maior que zero.', 'erro'); return false; }
    // 1) Mesmo lançamento já existe?
    const dup = S.data.lancamentos.find((x) => x.id !== l.id && x.data === l.data && Math.abs(x.valor - l.valor) < 0.005 && sentidoDe(x) === sentidoDe(l) && normDesc(x.descricao) === normDesc(l.descricao));
    if (dup && !confirm(`Já existe um lançamento igual em ${fmtDia(dup.data)}:\n"${dup.descricao}" — ${fmtBRL(dup.valor)}\n\nSalvar mesmo assim? (só se for outro gasto igual)`)) return false;
    // 2) O mês já tinha um total digitado para esse campo?
    const [a, m] = l.data.split('-').map(Number);
    const campo = campoDe(l);
    const jaTem = S.data.lancamentos.some((x) => x.id !== l.id && x.data.startsWith(`${a}-${pad2(m)}`) && campoDe(x) === campo);
    const digitado = totalDigitado(a, m, campo);
    if (!jaTem && digitado !== null && !confirm(`${MESES[m - 1]} de ${a} já tem um total digitado em "${nomeCampo(campo)}" (${fmtBRL(digitado)}).\n\nCom lançamentos, esse campo passa a ser a SOMA dos lançamentos e o total digitado deixa de contar (para não somar duas vezes).\n\nContinuar?`)) return false;
    try {
      const salvo = await S.store.saveLancamento(l);
      const i = S.data.lancamentos.findIndex((x) => x.id === salvo.id);
      if (i >= 0) S.data.lancamentos[i] = salvo; else S.data.lancamentos.push(salvo);
      const texto = normDesc(form.texto_regra.value).trim();
      if (form.lembrar.checked && l.classe_id && texto.length >= 2) {
        const regra = await S.store.saveRegra({ perfil_id: S.perfilId, texto, classe_id: l.classe_id, escopo: l.escopo });
        const j = S.data.regras.findIndex((r) => r.texto === regra.texto);
        if (j >= 0) S.data.regras[j] = regra; else S.data.regras.push(regra);
      }
      toast('Lançamento salvo.');
      return true;
    } catch (e) { toast('Erro ao salvar: ' + e.message, 'erro'); return false; }
  }

  form.addEventListener('submit', async (e) => { e.preventDefault(); if (await salvar()) { fechar(); render(); } });
  dlg.querySelector('[data-a="mais"]')?.addEventListener('click', async () => {
    if (!form.reportValidity()) return;
    if (await salvar()) {
      render();
      form.descricao.value = ''; form.valor.value = '';
      form.valor.parentElement.querySelector('.calc-preview').textContent = '';
      form.descricao.focus();
    }
  });
  dlg.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  const btnExcluir = dlg.querySelector('[data-a="excluir"]');
  if (btnExcluir) segurarParaConfirmar(btnExcluir, async () => {
    try {
      await S.store.deleteLancamento(existente.id);
      S.data.lancamentos = S.data.lancamentos.filter((x) => x.id !== existente.id);
      toast('Lançamento excluído.');
      fechar(); render();
    } catch (e) { toast(e.message, 'erro'); }
  });
  dlg.showModal();
  (existente ? form.valor : form.descricao).focus();
}

/* ------------------------------------------------- importar extrato */
/** Importar extratos: vários arquivos de uma vez (js/importar.js). */
function importarExtratos({ ano, mes } = {}) {
  abrirImportacaoLote({
    S, mi, esc, fmtBRL, toast, render, MESES_CURTO, sentidoDe, prefs, detectarTransferencia, tipoClasseDe,
    sugerirClasse, detectarParcela, virarTransferencia, semClasse, receitasSemClasse,
    // relê tudo do banco (usado na conferência da importação); o perfil aberto continua o mesmo
    recarregar: async () => { const d = await S.store.load(); if (!d.perfis.some((p) => p.id === S.perfilId)) throw new Error('Perfil não encontrado ao recarregar.'); S.data = d; },
    salvarMeusNomes: async (nomes) => { S.data.prefs[S.perfilId] = await S.store.savePrefs(S.perfilId, { ...prefs(), meus_nomes: nomes }); },
  }, { ano, mes });
}

/* ===================================================== contas e saldos */
// Modo Controle: o saldo de cada conta vem do saldo inicial + entradas − saídas dos lançamentos
// (inclusive transferências entre as próprias contas). Cartões de crédito não entram no "saldo nas contas".
const SUBTIPOS = { corrente: 'Conta corrente', empresa: 'Conta empresa', investimento: 'Investimento', poupanca: 'Poupança', emprestimo: 'Empréstimo / financiamento', outra: 'Outra conta' };
// Empréstimo/financiamento é uma conta de DÍVIDA: o dinheiro liberado sai dela (transferência para a conta corrente),
// cada prestação volta para ela (transferência que abate a dívida) e os juros entram como despesa nela. O saldo fica
// negativo (= quanto ainda deve) e não entra no "saldo nas contas".
const ehEmprestimo = (c) => c?.subtipo === 'emprestimo';
const contasBancarias = () => cats().filter((c) => c.tipo === 'debito' && c.ativo !== false && !ehEmprestimo(c));
const contasEmprestimo = () => cats().filter((c) => c.tipo === 'debito' && c.ativo !== false && ehEmprestimo(c));
// Contrato (guardado na própria conta, coluna "contrato"): { valor, taxa (% ao mês), prazo (meses), parcela,
// primeiro (1º vencimento AAAA-MM-DD), sistema ('price' = parcela fixa | 'sac' = amortização fixa), conta (id da conta que paga) }
const RE_PRESTACAO = /\bprestacao hab\b|\bdeb(ito)? prestacao (hab|emp|fin)|prestacao (de |do )?(emprestimo|financiamento)|parcela (de |do )?(emprestimo|financiamento)/;
const RE_LIBERACAO = /\bcred(ito)? hab\b|liberacao (de |do )?(credito|emprestimo|financiamento)/;
const r2 = (v) => Math.round(v * 100) / 100;
/** Tabela de evolução do contrato: para cada parcela, vencimento, juros, amortização e saldo devedor depois dela. */
function tabelaEmprestimo(ct) {
  if (!ct || !(Number(ct.valor) > 0) || !(Number(ct.prazo) > 0) || !ct.primeiro) return [];
  const r = Number(ct.taxa || 0) / 100, n = Math.round(Number(ct.prazo)), valor = Number(ct.valor);
  const pmt = Number(ct.parcela) || (r ? valor * r / (1 - (1 + r) ** -n) : valor / n);
  const [a0, m0, d0] = ct.primeiro.split('-').map(Number);
  const linhas = [];
  let saldo = valor;
  for (let k = 1; k <= n; k++) {
    const juros = r2(saldo * r);
    let amort = ct.sistema === 'sac' ? r2(valor / n) : r2(pmt - juros);
    if (k === n || amort > saldo) amort = r2(saldo);
    saldo = r2(saldo - amort);
    const mi = m0 - 1 + k - 1, ano = a0 + Math.floor(mi / 12), mes = (mi % 12) + 1;
    const venc = `${ano}-${pad2(mes)}-${pad2(Math.min(d0, new Date(ano, mes, 0).getDate()))}`;
    linhas.push({ n: k, venc, juros, amort, parcela: r2(juros + amort), saldo });
  }
  return linhas;
}
/** Prestações já debitadas na conta que paga o empréstimo (pelo nome no extrato), em ordem de data. */
function prestacoesPagas(c, ate = '9999-12-31') {
  const pag = c.contrato?.conta && contaPorId(c.contrato.conta);
  if (!pag) return [];
  return S.data.lancamentos.filter((l) => l.categoria_id === pag.id && l.data >= (c.saldo_desde || '0000-00-00') && l.data <= ate
    && sentidoDe(l) === 'saida' && RE_PRESTACAO.test(normDesc(l.descricao))).sort((a, b) => a.data.localeCompare(b.data));
}
/** Lançamentos que faltam na conta do empréstimo para espelhar o extrato da conta que paga: a liberação do dinheiro
    e, para cada prestação, o abatimento (transferência) e os juros do mês pela tabela do contrato (despesa). */
function pendentesEmprestimo(c) {
  const ct = c.contrato, pag = ct?.conta && contaPorId(ct.conta);
  if (!pag) return [];
  const doEmp = new Set(S.data.lancamentos.filter((l) => l.categoria_id === c.id).map((l) => l.chave));
  const base = { perfil_id: c.perfil_id, categoria_id: c.id, conta: c.nome, escopo: 'pessoal', origem: 'manual', recorrencia: null, parcela: null, parcelas: null, portador: null, classe_id: null };
  const novos = [];
  const lib = S.data.lancamentos.find((l) => l.categoria_id === pag.id && l.data >= (c.saldo_desde || '0000-00-00') && sentidoDe(l) === 'entrada' && RE_LIBERACAO.test(normDesc(l.descricao)));
  const chLib = `emp:${c.id}:lib`;
  if (lib && !doEmp.has(chLib) && !(Number(c.saldo_inicial) < 0)) novos.push({ ...base, data: lib.data, descricao: 'Liberação do empréstimo', valor: lib.valor, destino: 'transferencia', sentido: 'saida', chave: chLib });
  const tab = tabelaEmprestimo(ct);
  const juros = S.data.classes.find((x) => normDesc(x.nome).trim() === 'juros' && x.tipo !== 'receita' && x.ativo !== false);
  prestacoesPagas(c).forEach((l, i) => {
    const k = i + 1, row = tab[i], de = tab.length ? `${k}/${tab.length}` : `${k}`;
    if (!doEmp.has(`emp:${c.id}:p${k}`)) novos.push({ ...base, data: l.data, descricao: `Prestação ${de}`, valor: l.valor, destino: 'transferencia', sentido: 'entrada', chave: `emp:${c.id}:p${k}` });
    // juros da tabela + o que foi pago a mais (multa/mora): assim o abatimento fica igual ao da tabela
    const j = row ? r2(row.juros + Math.max(0, l.valor - row.parcela)) : 0;
    if (j > 0 && !doEmp.has(`emp:${c.id}:j${k}`)) novos.push({ ...base, data: l.data, descricao: `Juros da prestação ${de}`, valor: j, destino: 'despesa', sentido: 'saida', classe_id: juros?.id || null, chave: `emp:${c.id}:j${k}` });
  });
  return novos;
}
/** Parcelas do contrato que vencem até `ate` e ainda não apareceram no extrato da conta que paga (para o saldo previsto). */
function parcelasPrevistas(conta, ate) {
  if (ate < isoHoje()) return 0;
  let s = 0;
  for (const c of contasEmprestimo()) {
    if (c.contrato?.conta !== conta.id) continue;
    const pagas = prestacoesPagas(c).length;
    for (const row of tabelaEmprestimo(c.contrato).slice(pagas)) { if (row.venc <= ate) s += row.parcela; else break; }
  }
  return r2(s);
}
const saldoPrevisto = (c, ate) => r2(saldoConta(c, ate) - parcelasPrevistas(c, ate));
/** Diferença entre o balanço normal e o "balanço do dia a dia" entre `de` e `ate` (AAAA-MM-DD): soma de volta os gastos
    pagos com o dinheiro do empréstimo (categoria marcada no contrato, até o valor emprestado) e tira o abatimento das
    prestações (os juros já são despesa) — como se o empréstimo não existisse e a parcela inteira fosse um gasto do mês.
    Só uma leitura: os lançamentos não mudam. */
function ajusteDiaADia(de, ate) {
  let aj = 0;
  const antes = (iso) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  for (const c of contasEmprestimo()) {
    const ct = c.contrato || {}, desde = c.saldo_desde || '0000-00-00';
    if (ct.classe) {
      const ids = new Set([ct.classe, ...S.data.classes.filter((x) => x.pai_id === ct.classe).map((x) => x.id)]);
      const teto = Math.max(Number(ct.valor) || 0, resumoEmprestimo(c, ate).liberado);
      const gasto = (fim) => Math.min(teto, S.data.lancamentos.reduce((s2, l) => s2 + (l.destino === 'despesa' && ids.has(l.classe_id) && l.data >= desde && l.data <= fim ? valorLiq(l) : 0), 0));
      aj += gasto(ate) - gasto(antes(de));
    }
    for (const l of S.data.lancamentos) {
      if (l.categoria_id !== c.id || l.data < de || l.data > ate || l.data < desde) continue;
      if (l.destino === 'despesa') aj += valorLiq(l); // juros: devolvidos aqui e tirados de novo na prestação inteira
      else if (l.destino === 'transferencia' && sentidoDe(l) === 'entrada') aj -= l.valor;
    }
  }
  return r2(aj);
}
/** Resumo de um empréstimo até a data `ate`: quanto foi liberado, pago (amortizado), juros e quanto falta. */
function resumoEmprestimo(c, ate) {
  const r = { liberado: Math.max(0, -Number(c.saldo_inicial || 0)), amortizado: 0, juros: 0, pagoMes: 0 };
  const mesAte = ate.slice(0, 7), desde = c.saldo_desde || '0000-00-00';
  for (const l of S.data.lancamentos) {
    if (l.categoria_id !== c.id || l.data < desde || l.data > ate) continue;
    if (l.destino === 'despesa') r.juros += valorLiq(l);
    else if (sentidoDe(l) === 'saida') r.liberado += l.valor;
    else { r.amortizado += l.valor; if (String(l.data).startsWith(mesAte)) r.pagoMes += l.valor; }
  }
  // abatido de verdade = prestações − juros (os juros são pagos dentro da prestação)
  r.abatido = Math.max(0, r.amortizado - r.juros);
  r.devedor = Math.max(0, -saldoConta(c, ate));
  r.quitado = r.liberado > 0 ? Math.min(1, r.abatido / r.liberado) : 0;
  r.tabela = tabelaEmprestimo(c.contrato);
  r.pagas = c.contrato ? prestacoesPagas(c, ate).length : null;
  if (r.tabela.length) {
    r.proxima = r.tabela[r.pagas] || null;
    r.fim = r.tabela[r.tabela.length - 1].venc;
    r.jurosFalta = r2(r.tabela.slice(r.pagas).reduce((s2, x) => s2 + x.juros, 0));
  }
  r.pendentes = c.contrato ? pendentesEmprestimo(c).length : 0;
  return r;
}
const cartoesCredito = () => cats().filter((c) => c.tipo === 'credito' && c.ativo !== false);
const isoFim = (ano, mes) => `${ano}-${pad2(mes)}-${pad2(new Date(ano, mes, 0).getDate())}`;
const comSinal = (l) => (sentidoDe(l) === 'entrada' ? l.valor : -l.valor);

/** Saldo da conta no fim do dia `ate` (AAAA-MM-DD). O saldo inicial vale a partir de `saldo_desde`. */
function saldoConta(cat, ate, abertura = false) {
  const desde = cat.saldo_desde || '0000-00-00';
  // Antes do mês do saldo inicial a conta ainda não tem histórico no site: saldo 0, em vez de repetir o
  // saldo inicial em todos os meses passados (ex.: o saldo de 02/01/2026 aparecia em 2025 inteiro).
  // abertura = "saldo com que o mês seguinte abre": o fim do mês anterior ao saldo inicial devolve o
  // saldo inicial (é o "saldo anterior" do primeiro extrato), para o 1º mês abrir com o valor certo.
  if (cat.saldo_desde) {
    const inicioMes = `${desde.slice(0, 7)}-01`;
    if (ate < inicioMes) {
      const [a, m] = desde.split('-').map(Number), pa = anterior(a, m);
      if (!(abertura && ate >= isoFim(pa.ano, pa.mes))) return 0;
    }
  }
  let s = Number(cat.saldo_inicial || 0);
  for (const l of S.data.lancamentos) {
    if (l.categoria_id === cat.id && l.data >= desde && l.data <= ate) s += comSinal(l);
  }
  return Math.round(s * 100) / 100 || 0; // || 0: sem "-R$ 0,00" quando a conta zera
}

/** Movimento de uma conta no mês: receitas, despesas, transferências e saldos. */
function movimentoConta(cat, ano, mes) {
  const pre = `${ano}-${pad2(mes)}`;
  const r = { receitas: 0, despesas: 0, transfEntrada: 0, transfSaida: 0, qtd: 0 };
  for (const l of S.data.lancamentos) {
    if (l.categoria_id !== cat.id || !String(l.data).startsWith(pre)) continue;
    r.qtd += 1;
    if (l.destino === 'transferencia') {
      if (sentidoDe(l) === 'entrada') r.transfEntrada += l.valor; else r.transfSaida += l.valor;
    } else if (l.destino === 'despesa') r.despesas += valorLiq(l); // estorno diminui as despesas
    else if (sentidoDe(l) === 'entrada') r.receitas += l.valor;
    else r.despesas += l.valor;
  }
  const pa = anterior(ano, mes);
  r.saldoInicio = saldoConta(cat, isoFim(pa.ano, pa.mes), true);
  r.saldoFim = saldoConta(cat, isoFim(ano, mes));
  return r;
}

/** Totais do mês a partir dos lançamentos (modo Controle). */
function totaisControle(ano, mes) {
  const pre = `${ano}-${pad2(mes)}`;
  const doMes = S.data.lancamentos.filter((l) => String(l.data).startsWith(pre));
  const receitas = doMes.filter((l) => l.destino === 'receita' || l.destino === 'rendimento').reduce((s, l) => s + valorLiq(l), 0);
  const despesas = doMes.filter((l) => l.destino === 'despesa').reduce((s, l) => s + valorLiq(l), 0);
  const saldo = contasBancarias().reduce((s, c) => s + saldoConta(c, isoFim(ano, mes)), 0);
  return { receitas, despesas, balanco: receitas - despesas, saldo, doMes };
}

/** Bolinha colorida da conta (cor do cartão escolhida em Ajustes). */
/* Logos dos bancos (como no Minhas Finanças). Logos coloridos do conjunto "theSVG" (licença MIT,
   https://github.com/glincker/thesvg), guardados em icons/bancos. Bancos sem logo livre ganham um selo
   com as cores e as letras do banco. O banco é reconhecido pelo campo "Banco" (ou pelo nome) da conta. */
const BANCOS = [
  [/santander/, { id: 'santander', logo: 'santander' }],
  [/bradesco/, { id: 'bradesco', logo: 'bradesco' }],
  [/ita[uú]/, { id: 'itau', logo: 'itau' }],
  [/nubank|\bnu\b|nu pagamentos/, { id: 'nubank', logo: 'nubank' }],
  [/mercado ?pago/, { id: 'mercadopago', logo: 'mercado-pago' }],
  [/picpay/, { id: 'picpay', logo: 'picpay' }],
  [/pagbank|pagseguro/, { id: 'pagbank', logo: 'pagseguro' }],
  [/\bneon\b/, { id: 'neon', logo: 'neon' }],
  [/\bwise\b/, { id: 'wise', logo: 'wise' }],
  [/paypal/, { id: 'paypal', logo: 'paypal' }],
  [/\bc6\b|c6 ?bank/, { id: 'c6', selo: 'C6', bg: '#121212', tx: '#ffffff' }],
  [/\binter\b|banco inter/, { id: 'inter', selo: 'inter', bg: '#ff7a00', tx: '#ffffff', pequeno: true }],
  [/banco do brasil|\bbb\b/, { id: 'bb', selo: 'BB', bg: '#fcfc30', tx: '#465eff' }],
  [/caixa/, { id: 'caixa', selo: 'CX', bg: '#005ca9', tx: '#f39200' }],
  [/\bbtg\b/, { id: 'btg', selo: 'btg', bg: '#0b2341', tx: '#ffffff', pequeno: true }],
  [/\bxp\b/, { id: 'xp', selo: 'XP', bg: '#000000', tx: '#ffe000' }],
  [/sicredi/, { selo: 'S', bg: '#3fa110', tx: '#ffffff' }],
  [/sicoob/, { selo: 'S', bg: '#003641', tx: '#00ae9d' }],
  [/banrisul/, { selo: 'B', bg: '#004b8d', tx: '#ffffff' }],
  [/safra/, { selo: 'S', bg: '#0d2240', tx: '#c9a961' }],
  [/original/, { selo: 'O', bg: '#00a868', tx: '#ffffff' }],
];
const bancoDe = (cat) => {
  const n = normDesc(`${cat.banco || ''} ${cat.nome || ''}`);
  return (BANCOS.find(([re]) => re.test(n)) || [])[1] || null;
};
/** Bandeira do cartão pelo nome ("Visa", "Master"), para o selinho no canto do logo. */
const bandeiraDe = (cat) => {
  if (cat.tipo !== 'credito') return null;
  const n = normDesc(`${cat.nome || ''} ${cat.titular || ''} ${cat.banco || ''}`);
  return /\bvisa\b/.test(n) ? 'visa' : /master/.test(n) ? 'mastercard' : null;
};

/** Círculo da conta: logo do banco (ou selo), senão a inicial com a cor escolhida em Ajustes. */
function avatarConta(cat) {
  const b = bancoDe(cat);
  const band = bandeiraDe(cat);
  const selinho = band ? `<img class="av-bandeira" src="icons/bancos/${band}.svg" alt="" loading="lazy">` : '';
  if (b?.logo) return `<span class="avatar-conta logo" title="${esc(cat.banco || cat.nome)}"><img src="icons/bancos/${b.logo}.svg" alt="" loading="lazy">${selinho}</span>`;
  if (b?.selo) return `<span class="avatar-conta selo ${b.pequeno ? 'pequeno' : ''}" style="--cv-bg:${b.bg};--cv-tx:${b.tx}" title="${esc(cat.banco || cat.nome)}">${b.selo}${selinho}</span>`;
  const e = ESTILOS[estiloDe(cat)];
  return `<span class="avatar-conta" style="--cv-bg:${e.bg};--cv-tx:${e.tx}">${esc((cat.banco || cat.nome || '?').trim()[0].toUpperCase())}${selinho}</span>`;
}

/** "↑ 12% vs mês anterior" em forma de etiqueta. */
function chipVariacao(v, ref, menorMelhor = false) {
  if (ref === null || ref === undefined || ref === 0 || v === null || v === undefined) return '<span class="chip-var neutro">— vs mês anterior</span>';
  const p = (v - ref) / Math.abs(ref);
  const bom = menorMelhor ? p <= 0 : p >= 0;
  return `<span class="chip-var ${bom ? 'bom' : 'ruim'}">${p >= 0 ? '↗' : '↘'} ${Math.abs(Math.round(p * 100))}% vs mês anterior</span>`;
}

/* ===================================================== avisos do mês
   Em vez de só mostrar números, diz o que eles significam e o que fazer
   (princípio "informação sem contexto é ruído" — Revenue-Centric Design, Richard @richardrx). */
function avisosDoMes(ano, mes, t, tAnt) {
  const avisos = [];
  const pa = anterior(ano, mes);
  const nomeMesAnt = MESES[pa.mes - 1].toLowerCase();
  const hoje = isoHoje();
  const ehMesAtual = hoje.startsWith(`${ano}-${pad2(mes)}`);
  const sm = `/${ano}/${mes}`;

  // 1) Fatura do cartão: vencendo logo, ou vencida sem pagamento encontrado
  for (const c of cartoesCredito()) {
    const f = faturaDoMes(c, ano, mes);
    if (!f || f.total <= 0) continue;
    const nome = esc(c.banco ? `${c.banco}${c.nome && c.nome !== c.banco ? ` (${c.nome})` : ''}` : c.nome);
    const dias = Math.round((new Date(`${f.venc}T12:00`) - new Date(`${hoje}T12:00`)) / 864e5);
    if (f.status === 'vencida') {
      avisos.push({ tom: 'alerta', img: 'cartoes', ordem: 0, link: `#/cartoes${sm}/${c.id}`,
        txt: `<b>Fatura do ${nome} sem pagamento encontrado.</b> Venceu dia ${fmtDia(f.venc)}: ${fmtBRL(f.total)}. Se já pagou, importe o extrato da conta que pagou ou abra a fatura e toque em "Marcar como paga".` });
    } else if (f.status === 'parcial' && dias < 0) {
      avisos.push({ tom: 'alerta', img: 'cartoes', ordem: 0, link: `#/cartoes${sm}/${c.id}`,
        txt: `<b>Fatura do ${nome} paga em parte.</b> Venceu dia ${fmtDia(f.venc)}: pagos ${fmtBRL(f.valorPago)} de ${fmtBRL(f.total)}. Se pagou o resto, importe o extrato da conta que pagou ou abra a fatura e toque em "Marcar como paga".` });
    } else if (f.status !== 'paga' && dias >= 0 && dias <= 10) {
      avisos.push({ tom: dias <= 3 ? 'alerta' : 'info', img: 'cartoes', ordem: 1, link: `#/cartoes${sm}/${c.id}`,
        txt: `<b>Fatura do ${nome} vence ${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`}</b> (dia ${fmtDia(f.venc)}): ${fmtBRL(f.total)}.` });
    }
  }

  // 2) Sobrou ou faltou no mês
  if (t.receitas > 0 || t.despesas > 0) {
    if (t.balanco < 0) {
      avisos.push({ tom: 'alerta', img: 'saiu', ordem: 2, link: `#/lancamentos${sm}/despesas`,
        txt: `<b>Saiu ${fmtBRL(-t.balanco)} a mais do que entrou</b> neste mês. Veja quais gastos pesaram mais.` });
    } else if (t.receitas > 0) {
      const pct = Math.round((t.balanco / t.receitas) * 100);
      avisos.push({ tom: 'bom', img: 'cofrinho', ordem: 5, link: `#/graficos${sm}`,
        txt: `<b>Sobraram ${fmtBRL(t.balanco)}</b>: ${pct}% do que entrou ${ehMesAtual ? 'até agora' : 'no mês'}.` });
    }
  }

  // 3) Gastos em relação ao mês anterior, com a categoria que mais mudou
  if (tAnt.despesas > 0 && t.despesas > 0) {
    const p = (t.despesas - tAnt.despesas) / tAnt.despesas;
    if (Math.abs(p) >= 0.05) {
      const porClasse = (lista) => lista.filter((l) => l.destino === 'despesa').reduce((m, l) => {
        const k = raizClasse(classePorId(l.classe_id))?.id || '';
        m.set(k, (m.get(k) || 0) + valorLiq(l)); return m;
      }, new Map());
      const agora = porClasse(t.doMes), antes = porClasse(tAnt.doMes);
      let maior = null;
      for (const [k, v] of agora) {
        const d = v - (antes.get(k) || 0);
        if (k && (!maior || (p > 0 ? d > maior.d : d < maior.d))) maior = { k, d };
      }
      const detalhe = maior && Math.abs(maior.d) >= 1
        ? ` O que mais ${p > 0 ? 'subiu' : 'caiu'}: ${esc(classePorId(maior.k)?.nome || '')} (${p > 0 ? '+' : '−'}${fmtBRL(Math.abs(maior.d))}).` : '';
      avisos.push(p > 0
        ? { tom: p >= 0.2 ? 'alerta' : 'info', img: 'grafico', ordem: 3, link: `#/graficos${sm}`, txt: `<b>Os gastos subiram ${Math.round(p * 100)}%</b> em relação a ${nomeMesAnt}.${detalhe}` }
        : { tom: 'bom', img: 'grafico', ordem: 4, link: `#/graficos${sm}`, txt: `<b>Os gastos caíram ${Math.round(-p * 100)}%</b> em relação a ${nomeMesAnt}.${detalhe}` });
    }
  }

  // 4) Parcelas que terminam neste mês: quanto fica livre a partir do próximo
  const ultimas = t.doMes.filter((l) => l.destino === 'despesa' && l.parcelas && l.parcela === l.parcelas);
  if (ultimas.length) {
    const livre = ultimas.reduce((s, l) => s + valorLiq(l), 0);
    const prox = MESES[mes % 12].toLowerCase();
    const nomes = ultimas.slice(0, 2).map((l) => esc(l.descricao.replace(/\s*(PARC(ELA)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, '').trim())).join(', ');
    avisos.push({ tom: 'bom', img: 'calendario', ordem: 6, link: `#/cartoes${sm}`,
      txt: `<b>${ultimas.length === 1 ? 'Uma parcela termina' : `${ultimas.length} parcelas terminam`} este mês</b> (${nomes}${ultimas.length > 2 ? '…' : ''}). A partir de ${prox}, ${fmtBRL(livre)} a menos por mês.` });
  }

  return avisos.sort((a, b) => a.ordem - b.ordem).slice(0, 4);
}

function blocoAvisos(avisos) {
  if (!avisos.length) return '';
  return `<section class="card avisos-mes" aria-label="Avisos do mês">
    ${tituloCard('O que mudou neste mês', 'Os números do mês, explicados. Clique para ver os detalhes.')}
    <div class="avisos-grade">
      ${avisos.map((a) => `<a class="aviso-item ${a.tom}" href="${a.link}">
        <span class="aviso-ic">${mi({ cartoes: 'credit_card', saiu: 'payments', cofrinho: 'savings', grafico: 'trending_up', calendario: 'calendar_month' }[a.img] || 'trending_up')}</span>
        <span class="aviso-frase">${a.txt}</span>
        <i class="vg-seta" aria-hidden="true">›</i>
      </a>`).join('')}
    </div>
  </section>`;
}

/* Conta nova no modo controle: em vez de um painel vazio, um caminho curto com progresso
   (o 1º passo já vem feito: a barra começa andando — "Never ship a blank dashboard"). */
function blocoPrimeirosPassos() {
  const temContas = contasBancarias().length > 0;
  const temCartoes = cartoesCredito().length > 0;
  const temClasses = S.data.classes.length > 0;
  const temLanc = S.data.lancamentos.length > 0;
  if (temLanc) return '';
  const passos = [
    [true, 'Entrar no site', 'Feito! Sua conta já está pronta.', ''],
    [temContas, 'Cadastrar as contas do banco', 'Ex.: "Santander pessoal" e "Santander Empresas".', '<a class="btn" href="#/ajustes">Cadastrar contas</a>'],
    [temCartoes, 'Cadastrar os cartões de crédito', 'Com o dia de fechamento e de vencimento da fatura.', '<a class="btn" href="#/ajustes">Cadastrar cartões</a>'],
    [temClasses, 'Escolher as categorias de gasto', 'Comece pelas sugeridas; dá para mudar depois.', '<a class="btn" href="#/categorias">Categorias</a>'],
    [false, 'Importar o primeiro extrato', 'O PDF do extrato da conta ou da fatura do cartão. O site lê e organiza.', '<button class="btn primario" data-a="importar-mes">Importar extratos</button>'],
  ];
  const feitos = passos.filter((p) => p[0]).length;
  const pct = Math.round((feitos / passos.length) * 100);
  const proximo = passos.findIndex((p) => !p[0]);
  return `<section class="card primeiros destaque-acao">
    <div class="progresso-topo"><h2>Primeiros passos</h2><span class="pct">${pct}%</span></div>
    <div class="barra-passos" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
    <ol class="checklist">
      ${passos.map(([ok, titulo, texto, acao], i) => `<li class="${ok ? 'feito' : ''} ${i === proximo ? 'proximo' : ''}">
        <span class="check" aria-hidden="true">${ok ? '✓' : i + 1}</span>
        <div><b>${titulo}</b><p class="sub">${texto}</p>${!ok && i === proximo ? acao : ''}</div>
      </li>`).join('')}
    </ol>
  </section>`;
}

/* ============================================================== resumo */
/* ===================================================== configurar resumo
   Cada pessoa escolhe quais quadros aparecem no Resumo / Visão do mês e em que ordem
   (como o "Configurar resumo" do Minhas Finanças). Fica salvo na conta: vale em todo aparelho. */
const RESUMO_OCULTOS_PADRAO = { controle: ['doze', 'recorrencia', 'saude'], organizacao: [] };
function cfgResumo(modo) {
  const r = prefs().resumo?.[modo] || {};
  return { ordem: Array.isArray(r.ordem) ? r.ordem : [], ocultos: Array.isArray(r.ocultos) ? r.ocultos : RESUMO_OCULTOS_PADRAO[modo] || [], qtd: r.qtd || {} };
}
async function salvarCfgResumo(modo, cfg) {
  const atual = prefs().resumo || {};
  S.data.prefs[S.perfilId] = await S.store.savePrefs(S.perfilId, { ...prefs(), resumo: { ...atual, [modo]: cfg } });
}
function ordenarBlocos(defs, cfg) {
  const ids = defs.map((d) => d.id);
  const ordem = [...cfg.ordem.filter((i) => ids.includes(i)), ...ids.filter((i) => !cfg.ordem.includes(i))];
  return ordem.map((i) => defs.find((d) => d.id === i));
}
/** Monta as duas colunas com os quadros visíveis; saldo + gráfico lado a lado quando ficam juntos. */
// Celular (uma coluna só): os números do mês primeiro, listas e gráficos depois.
// Vale enquanto a pessoa não escolhe a própria ordem em "Configurar resumo".
const ORDEM_CELULAR = ['visao', 'saldo', 'avisos', 'ultDesp', 'cartoes', 'contas', 'catDesp', 'evolucao', 'ultRec', 'catRec', 'busca', 'doze', 'recorrencia', 'saude'];
const ehCelular = () => window.matchMedia('(max-width: 900px)').matches;
function montarColunas(defs, cfg, celular = false) {
  if (celular && !cfg.ordem.length) {
    const pos = (id) => { const i = ORDEM_CELULAR.indexOf(id); return i < 0 ? 99 : i; };
    const vis = defs.filter((d) => !cfg.ocultos.includes(d.id)).sort((a, b) => pos(a.id) - pos(b.id));
    return { principal: vis.map((d) => d.html()).join(''), lateral: '' };
  }
  const vis = ordenarBlocos(defs, cfg).filter((d) => !cfg.ocultos.includes(d.id));
  const col = (nome) => {
    const lista = vis.filter((d) => d.col === nome);
    let html = '';
    for (let i = 0; i < lista.length; i++) {
      const d = lista[i], prox = lista[i + 1];
      if (d.par && prox && prox.id === d.par) { html += `<div class="mf-topo">${d.html()}${prox.html()}</div>`; i++; }
      else html += d.html();
    }
    return html;
  };
  return { principal: col('principal'), lateral: col('lateral') };
}
/** Menu "…" de um quadro: opções do quadro + esconder. */
function menuQuadro(id, itens = '') {
  return `<div class="mf-menu"><button type="button" class="mf-cab-ic" data-menu aria-haspopup="true" aria-label="Opções do quadro">${ICON.pontos}</button>
    <div class="mf-menu-pop" hidden>${itens}<button type="button" data-esconder="${id}">${ICON.esconder}<span>Esconder este quadro</span></button></div></div>`;
}
function bindQuadros(main, modo, defs) {
  main.querySelectorAll('[data-menu]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = b.nextElementSibling;
    const abrir = pop.hidden;
    document.querySelectorAll('.mf-menu-pop').forEach((p) => { p.hidden = true; });
    pop.hidden = !abrir;
  }));
  main.querySelectorAll('.mf-menu-pop').forEach((p) => p.addEventListener('click', (e) => e.stopPropagation()));
  main.querySelectorAll('[data-esconder]').forEach((b) => b.addEventListener('click', async () => {
    const cfg = cfgResumo(modo);
    try { await salvarCfgResumo(modo, { ...cfg, ocultos: [...new Set([...cfg.ocultos, b.dataset.esconder])] }); } catch (e) { toast(e.message, 'erro'); return; }
    toast('Quadro escondido. Para mostrar de novo: Configurar resumo, no fim da tela.');
    render();
  }));
  main.querySelectorAll('[data-qtd]').forEach((b) => b.addEventListener('click', async () => {
    const [id, n] = b.dataset.qtd.split(':');
    const cfg = cfgResumo(modo);
    try { await salvarCfgResumo(modo, { ...cfg, qtd: { ...cfg.qtd, [id]: Number(n) } }); } catch (e) { toast(e.message, 'erro'); return; }
    render();
  }));
  main.querySelectorAll('[data-expandir]').forEach((b) => b.addEventListener('click', () => {
    S.resumoAberto = S.resumoAberto || new Set();
    const id = b.dataset.expandir;
    if (S.resumoAberto.has(id)) S.resumoAberto.delete(id); else S.resumoAberto.add(id);
    render();
  }));
  main.querySelector('[data-a="config-resumo"]')?.addEventListener('click', () => abrirConfigResumo(modo, defs));
}
function abrirConfigResumo(modo, defs) {
  let cfg = cfgResumo(modo);
  let ordem = ordenarBlocos(defs, cfg).map((d) => d.id);
  let ocultos = new Set(cfg.ocultos);
  const dlg = document.createElement('dialog');
  dlg.className = 'editor mf-config-dlg';
  const desenhar = () => {
    const lista = (col, titulo) => {
      const ids = ordem.filter((i) => defs.find((d) => d.id === i).col === col);
      return `<h3 class="sub-secao">${titulo}</h3><ul class="mf-config-lista">${ids.map((i, k) => {
        const d = defs.find((x) => x.id === i);
        return `<li class="${ocultos.has(i) ? 'oculto' : ''}">
          <label><input type="checkbox" data-ver="${i}" ${ocultos.has(i) ? '' : 'checked'}><span><b>${d.nome}</b>${d.desc ? `<small>${d.desc}</small>` : ''}</span></label>
          <button type="button" class="mf-ic" data-sobe="${i}" ${k === 0 ? 'disabled' : ''} aria-label="Subir ${d.nome}">${ICON.cima}</button>
          <button type="button" class="mf-ic" data-desce="${i}" ${k === ids.length - 1 ? 'disabled' : ''} aria-label="Descer ${d.nome}">${ICON.baixo}</button>
        </li>`;
      }).join('')}</ul>`;
    };
    dlg.innerHTML = `<form method="dialog">
      <header><h2>Configurar resumo</h2></header>
      <div class="corpo">
        <p class="sub">Marque os quadros que quer ver e use as setas para mudar a ordem. Fica salvo na sua conta, em todos os aparelhos.</p>
        ${lista('principal', 'Coluna principal')}
        ${lista('lateral', 'Coluna da direita (no celular, vem depois)')}
      </div>
      <footer><button type="button" class="btn" data-a="padrao">${mi('restart_alt')}<span>Voltar ao padrão</span></button>
        <div class="direita"><button type="button" class="btn" data-a="cancelar">Cancelar</button><button type="submit" class="btn primario">Salvar</button></div></footer>
    </form>`;
    dlg.querySelectorAll('[data-ver]').forEach((c) => c.addEventListener('change', () => { if (c.checked) ocultos.delete(c.dataset.ver); else ocultos.add(c.dataset.ver); desenhar(); }));
    const mover = (id, d) => {
      const col = defs.find((x) => x.id === id).col;
      const ids = ordem.filter((i) => defs.find((x) => x.id === i).col === col);
      const k = ids.indexOf(id), j = k + d;
      if (j < 0 || j >= ids.length) return;
      const a = ordem.indexOf(ids[k]), b = ordem.indexOf(ids[j]);
      [ordem[a], ordem[b]] = [ordem[b], ordem[a]];
      desenhar();
    };
    dlg.querySelectorAll('[data-sobe]').forEach((b) => b.addEventListener('click', () => mover(b.dataset.sobe, -1)));
    dlg.querySelectorAll('[data-desce]').forEach((b) => b.addEventListener('click', () => mover(b.dataset.desce, 1)));
    dlg.querySelector('[data-a="cancelar"]').addEventListener('click', () => { dlg.close(); dlg.remove(); });
    dlg.querySelector('[data-a="padrao"]').addEventListener('click', () => { ordem = defs.map((d) => d.id); ocultos = new Set(RESUMO_OCULTOS_PADRAO[modo] || []); desenhar(); });
    dlg.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        // ordem igual à padrão = sem ordem própria (o celular volta a usar ORDEM_CELULAR)
        const ordemSalva = ordem.join() === defs.map((d) => d.id).join() ? [] : ordem;
        await salvarCfgResumo(modo, { ...cfg, ordem: ordemSalva, ocultos: [...ocultos] });
        dlg.close(); dlg.remove();
        toast('Resumo atualizado.');
        render();
      } catch (ex) { toast(ex.message, 'erro'); }
    });
  };
  document.body.appendChild(dlg);
  desenhar();
  dlg.addEventListener('cancel', () => dlg.remove());
  dlg.showModal();
}
const botaoConfigResumo = () => `<div class="mf-config-pe"><button type="button" class="mf-config-btn" data-a="config-resumo">${mi('dashboard_customize')}<span>Configurar resumo</span></button></div>`;

/* ===================================================== busca inteligente
   Entende perguntas comuns em português, sem IA externa (roda no próprio navegador):
   "quanto gastei com mercado em outubro", "maiores despesas do ano", "pix família", "saldo"… */
const MESES_NORM = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const PALAVRAS_VAZIAS = new Set(('quanto quantos quantas qual quais que eu gastei gasto gastos gastou gasta com de do da dos das no na nos nas em este esse essa esta neste nesse nessa nesta mes ano passado passada ' +
  'ultimos ultimas ultimo meses o a os as e me meu minha meus minhas foi foram tive tenho por para pra pro um uma ver mostrar mostra mostre lista listar todas todos total soma ' +
  'valor valores despesa despesas receita receitas recebi recebido recebidos entrou entrada entradas paguei pago pagos compras compra comprei maior maiores menor menores mais menos ' +
  'acima abaixo ate hoje ontem semana r reais gastamos foi sao qto qtos onde como teve tem houve lancamento lancamentos transacao transacoes saidas saida saiu caro caros barato baratos').split(' '));

function buscarInteligente(texto, anoSel, mesSel) {
  let t = ` ${normDesc(texto).replace(/[?!.;]/g, ' ')} `;
  const hoje = isoHoje();
  const anoHoje = Number(hoje.slice(0, 4)), mesHoje = Number(hoje.slice(5, 7));
  const usadas = new Set();
  const marca = (palavras) => palavras.split(' ').forEach((p) => usadas.add(p));
  // ---- período
  let ini = null, fim = null, nomePer = '';
  const mesNome = MESES_NORM.findIndex((m) => new RegExp(`\\b${m}\\b`).test(t));
  const anoTxt = (t.match(/\b(20\d{2})\b/) || [])[1];
  const ult = t.match(/\bultim[oa]s?\s+(\d{1,2})\s+mes(es)?\b/);
  if (mesNome >= 0) {
    const a = anoTxt ? Number(anoTxt) : anoSel;
    ini = `${a}-${pad2(mesNome + 1)}-01`; fim = isoFim(a, mesNome + 1); nomePer = `em ${MESES[mesNome].toLowerCase()} de ${a}`;
    marca(MESES_NORM[mesNome]); if (anoTxt) usadas.add(anoTxt);
  } else if (/\bmes passado\b/.test(t)) {
    const p = anterior(anoHoje, mesHoje); ini = `${p.ano}-${pad2(p.mes)}-01`; fim = isoFim(p.ano, p.mes); nomePer = `em ${MESES[p.mes - 1].toLowerCase()} de ${p.ano}`;
  } else if (ult) {
    const n = Math.min(24, Math.max(1, Number(ult[1])));
    const d = new Date(anoHoje, mesHoje - n, 1); ini = isoDe(d); fim = hoje; nomePer = `nos últimos ${n} meses`; usadas.add(ult[1]);
  } else if (/\bano passado\b/.test(t)) {
    ini = `${anoHoje - 1}-01-01`; fim = `${anoHoje - 1}-12-31`; nomePer = `em ${anoHoje - 1}`;
  } else if (anoTxt) {
    ini = `${anoTxt}-01-01`; fim = `${anoTxt}-12-31`; nomePer = `em ${anoTxt}`; usadas.add(anoTxt);
  } else if (/\b(este|esse|neste|nesse|no|do) ano\b/.test(t)) {
    ini = `${anoSel}-01-01`; fim = `${anoSel}-12-31`; nomePer = `em ${anoSel}`;
  } else if (/\bhoje\b/.test(t)) {
    ini = fim = hoje; nomePer = 'hoje';
  } else if (/\bontem\b/.test(t)) {
    const d = new Date(`${hoje}T12:00`); d.setDate(d.getDate() - 1); ini = fim = isoDe(d); nomePer = 'ontem';
  } else if (/\bsemana\b/.test(t)) {
    const d = new Date(`${hoje}T12:00`); d.setDate(d.getDate() - 6); ini = isoDe(d); fim = hoje; nomePer = 'nos últimos 7 dias';
  } else {
    ini = `${anoSel}-${pad2(mesSel)}-01`; fim = isoFim(anoSel, mesSel); nomePer = `em ${MESES[mesSel - 1].toLowerCase()} de ${anoSel}`;
  }
  // ---- conta / cartão (nome mais longo primeiro: "mercado pago" antes de "mercado")
  const contasNomes = cats().flatMap((c) => [c.banco && c.nome ? `${c.banco} ${c.nome}` : null, c.nome, c.banco].filter(Boolean).map((n) => ({ c, n: normDesc(n) })))
    .filter((x) => x.n.length >= 3).sort((a, b) => b.n.length - a.n.length);
  const conta = contasNomes.find((x) => new RegExp(`\\b${x.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t));
  if (conta) { t = t.replace(conta.n, ' '); marca(conta.n); }
  // ---- categoria
  const catNomes = classes().map((c) => ({ c, n: normDesc(c.nome) })).filter((x) => x.n.length >= 3).sort((a, b) => b.n.length - a.n.length);
  const cat = catNomes.find((x) => new RegExp(`\\b${x.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t));
  if (cat) { t = t.replace(cat.n, ' '); marca(cat.n); }
  // ---- tipo, lado, valor, ordem
  const querDesp = /\b(gast\w*|despes\w*|pagu\w*|pago|compr\w*|saiu|saida\w*|custo\w*)\b/.test(t);
  const querRec = /\b(receb\w*|receit\w*|entrou|entrad\w*|ganh\w*|rendim\w*)\b/.test(t);
  const querTransf = /\btransfer\w*\b/.test(t);
  const escopo = /\bempresa\b/.test(t) ? 'empresa' : /\bpessoal\b/.test(t) ? 'pessoal' : null;
  if (escopo) usadas.add(escopo);
  const num = (s) => Number(String(s).replace(/\./g, '').replace(',', '.'));
  const mMin = t.match(/\b(acima de|mais de|maior que|maiores que|superior a)\s*r?\s*\$?\s*([\d.]+(?:,\d+)?)/);
  const mMax = t.match(/\b(abaixo de|menos de|menor que|menores que|inferior a|ate)\s*r?\s*\$?\s*([\d.]+(?:,\d+)?)/);
  const vMin = mMin ? num(mMin[2]) : null, vMax = mMax ? num(mMax[2]) : null;
  if (mMin) usadas.add(mMin[2].replace(/[.,]/g, '')); if (mMax) usadas.add(mMax[2].replace(/[.,]/g, ''));
  const ordem = !mMin && /\b(maior|maiores|mais caro|mais caros)\b/.test(t) ? 'desc' : !mMax && /\b(menor|menores|mais barato|mais baratos)\b/.test(t) ? 'asc' : null;
  // ---- pedidos especiais: saldo e fatura
  const palavrasRestantes = () => t.split(/\s+/).filter((p) => p.length >= 3 && !PALAVRAS_VAZIAS.has(p) && !usadas.has(p) && !MESES_NORM.includes(p) && !/^\d+$/.test(p));
  if (/\bsaldos?\b/.test(t) && !querDesp && !querRec) {
    const lista = (conta && conta.c.tipo === 'debito' ? [conta.c] : contasBancarias());
    const ate = fim > hoje ? hoje : fim;
    const total = lista.reduce((s, c) => s + saldoConta(c, ate), 0);
    return { titulo: `Saldo ${lista.length === 1 ? `de ${esc(lista[0].nome)}` : 'nas contas'} em ${fmtDia(ate)}: <b>${fmtBRL(total)}</b>`,
      itens: [], linhas: lista.map((c) => `<a class="mf-item" href="#/contas/${anoSel}/${mesSel}/${c.id}">${avatarConta(c)}<span class="mf-item-txt"><b>${esc(c.nome)}</b><small>${esc(SUBTIPOS[c.subtipo] || 'Conta')}</small></span><span class="mf-item-val"><b>${fmtBRL(saldoConta(c, ate))}</b></span></a>`).join('') };
  }
  if (/\bfaturas?\b/.test(t) && !querDesp) {
    const lista = conta && conta.c.tipo === 'credito' ? [conta.c] : cartoesCredito();
    const a = Number(ini.slice(0, 4)), m = Number(ini.slice(5, 7));
    const fats = lista.map((c) => ({ c, f: faturaDoMes(c, a, m) })).filter((x) => x.f);
    return { titulo: `Faturas que vencem em ${MESES[m - 1].toLowerCase()} de ${a}: <b>${fmtBRL(fats.reduce((s, x) => s + x.f.total, 0))}</b>`,
      itens: [], linhas: fats.map(({ c, f }) => `<a class="mf-item" href="#/cartoes/${a}/${m}/${c.id}">${avatarConta(c)}<span class="mf-item-txt"><b>${esc(c.banco || c.nome)}</b><small>vence ${fmtDia(f.venc)} · ${STATUS_FATURA[f.status].nome}</small></span><span class="mf-item-val"><b>${fmtBRL(f.total)}</b></span></a>`).join('') || '<p class="sub">Nenhum cartão com fechamento e vencimento informados.</p>' };
  }
  // ---- filtra as transações
  const palavras = palavrasRestantes();
  const tipoOk = (l) => {
    if (!querDesp && !querRec && !querTransf) return l.destino !== 'transferencia' || !!conta;
    return (querDesp && l.destino === 'despesa') || (querRec && (l.destino === 'receita' || l.destino === 'rendimento')) || (querTransf && l.destino === 'transferencia');
  };
  const base = S.data.lancamentos.filter((l) => l.data >= ini && l.data <= fim && tipoOk(l)
    && (!conta || l.categoria_id === conta.c.id)
    && (!cat || l.classe_id === cat.c.id || classePorId(l.classe_id)?.pai_id === cat.c.id)
    && (!escopo || l.escopo === escopo)
    && (vMin === null || l.valor > vMin) && (vMax === null || l.valor <= vMax));
  const itens = palavras.length ? base.filter((l) => { const d = normDesc(l.descricao); return palavras.every((p) => d.includes(p)); }) : base;
  if (ordem) itens.sort((a, b) => (ordem === 'desc' ? valorLiq(b) - valorLiq(a) : valorLiq(a) - valorLiq(b))); // estorno vai para o fim, não para o topo
  else itens.sort((a, b) => b.data.localeCompare(a.data));
  const desp = itens.filter((l) => l.destino === 'despesa').reduce((s, l) => s + valorLiq(l), 0);
  const rec = itens.filter((l) => l.destino === 'receita' || l.destino === 'rendimento').reduce((s, l) => s + valorLiq(l), 0);
  const sobre = [cat ? `com <b>${esc(cat.c.nome)}</b>` : '', conta ? `em <b>${esc(conta.c.banco && conta.c.nome ? `${conta.c.banco} ${conta.c.nome}` : conta.c.nome)}</b>` : '',
    palavras.length ? `com “${esc(palavras.join(' '))}”` : '', escopo ? `(${escopo})` : ''].filter(Boolean).join(' ');
  let titulo;
  if (!itens.length) titulo = `Não encontrei nada ${sobre} ${nomePer}.${palavras.length && base.length ? ' Tente sem a palavra ou com outro período.' : ''}`;
  else if (ordem) titulo = `${ordem === 'desc' ? 'Maiores' : 'Menores'} ${querRec && !querDesp ? 'receitas' : querDesp ? 'despesas' : 'lançamentos'} ${sobre} ${nomePer}`;
  else if (querRec && !querDesp) titulo = `Você recebeu <b>${fmtBRL(rec)}</b> ${sobre} ${nomePer} · ${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}`;
  else if (querDesp || (!querRec && desp && !rec)) titulo = `Você gastou <b>${fmtBRL(desp)}</b> ${sobre} ${nomePer} · ${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}`;
  else titulo = `${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'} ${sobre} ${nomePer}: entrou <b class="pos">${fmtBRL(rec)}</b>, saiu <b class="neg">${fmtBRL(desp)}</b>`;
  const maior = !ordem && itens.length > 1 ? [...itens].filter((l) => valorLiq(l) > 0).sort((a, b) => b.valor - a.valor)[0] || null : null; // estorno não conta
  const umMes = ini.slice(0, 7) === fim.slice(0, 7);
  return {
    titulo: titulo.replace(/\s+/g, ' '),
    sub: maior ? `O maior foi ${esc(maior.descricao)}: ${fmtBRL(maior.valor)} em ${fmtDia(maior.data)}.` : '',
    itens: itens.slice(0, 8),
    mais: itens.length > 8 ? itens.length - 8 : 0,
    filtro: umMes ? { ano: Number(ini.slice(0, 4)), mes: Number(ini.slice(5, 7)), aba: querRec && !querDesp ? 'receitas' : querTransf ? 'transferencias' : 'despesas',
      ft: { busca: palavras.join(' '), conta: conta?.c.id || '', escopo: escopo || 'todos', classe: cat?.c.id || '' } } : null,
  };
}
const SUGESTOES_BUSCA = ['Quanto gastei com mercado este mês?', 'Maiores despesas do ano', 'Quanto recebi no mês passado?', 'Saldo das contas', 'Faturas deste mês', 'Gastos acima de 500 nos últimos 3 meses'];
function blocoBusca() {
  return `<section class="card mf-busca">
    <form class="mf-busca-form" role="search">
      ${LOGO('mini')}
      <input type="search" name="q" placeholder="Pesquisar no Finanças Marques" autocomplete="off" aria-label="Pesquisar" value="${esc(S.buscaTxt || '')}">
      <button type="submit" class="mf-ic mf-brilho" aria-label="Pesquisar">${ICON.brilho}</button>
    </form>
    <div class="mf-busca-sug">${SUGESTOES_BUSCA.map((s) => `<button type="button" class="chip-sug" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <div class="mf-busca-res" aria-live="polite"></div>
  </section>`;
}
function bindBusca(main, ano, mes) {
  const form = main.querySelector('.mf-busca-form');
  if (!form) return;
  const res = main.querySelector('.mf-busca-res');
  const responder = (txt) => {
    S.buscaTxt = txt;
    if (!txt.trim()) { res.innerHTML = ''; return; }
    const r = buscarInteligente(txt, ano, mes);
    res.innerHTML = `<div class="mf-resp"><p class="mf-resp-tit">${ICON.brilho}<span>${r.titulo}</span></p>${r.sub ? `<p class="sub">${r.sub}</p>` : ''}
      ${r.linhas ? `<div class="mf-lista">${r.linhas}</div>` : r.itens.map((x) => {
        const entrada = sentidoDe(x) === 'entrada';
        const c = contaPorId(x.categoria_id);
        return `<button class="mf-ult" data-id="${x.id}">${x.destino === 'transferencia' ? `<span class="ic-cat transf" aria-hidden="true">${mi('swap_horiz')}</span>` : iconeCat(classePorId(x.classe_id))}
          <span class="mf-ult-txt"><b>${esc(x.descricao)}</b><small>${esc(c?.banco || c?.nome || '')}</small></span>
          <span class="mf-ult-lado"><b class="${entrada ? 'pos' : ''}">${fmtBRL(x.valor)}</b><small>${fmtDia(x.data)}</small></span></button>`;
      }).join('')}
      <div class="mf-resp-pe">${r.mais ? `<span class="sub">e mais ${r.mais}</span>` : '<span></span>'}${r.filtro ? '<button type="button" class="btn" data-a="ver-trans">Ver em Transações</button>' : ''}<button type="button" class="btn" data-a="limpar-busca">Limpar</button></div></div>`;
    res.querySelectorAll('.mf-ult[data-id]').forEach((b) => b.addEventListener('click', () => abrirLancamento(S.data.lancamentos.find((x) => x.id === b.dataset.id), { ano, mes })));
    res.querySelector('[data-a="ver-trans"]')?.addEventListener('click', () => {
      S.filtroTrans = r.filtro.ft;
      location.hash = `#/lancamentos/${r.filtro.ano}/${r.filtro.mes}/${r.filtro.aba}`;
    });
    res.querySelector('[data-a="limpar-busca"]').addEventListener('click', () => { form.q.value = ''; responder(''); form.q.focus(); });
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); responder(form.q.value); });
  main.querySelectorAll('[data-sug]').forEach((b) => b.addEventListener('click', () => { form.q.value = b.dataset.sug; responder(b.dataset.sug); }));
  if (S.buscaTxt) responder(S.buscaTxt);
}

function renderResumo(main, ano, mes) {
  const pa = anterior(ano, mes);
  const t = totaisControle(ano, mes);
  const tAnt = totaisControle(pa.ano, pa.mes);
  const hojeIso = isoHoje();
  const ehMesAtual = hojeIso.startsWith(`${ano}-${pad2(mes)}`);
  const fimMes = isoFim(ano, mes);
  const contas = contasBancarias();
  const cartoes = cartoesCredito();
  const semSaldoInicial = contas.filter((c) => c.saldo_inicial === null || c.saldo_inicial === undefined);
  const pend = semClasse(t.doMes).length;
  const nConf = conferir(`${ano}-${pad2(mes)}`).length;
  // Saldo como no Minhas Finanças: inicial (fim do mês anterior) → atual (hoje) → previsto (fim do mês)
  const somaSaldo = (ate) => contas.reduce((s, c) => s + saldoConta(c, ate), 0);
  const sIni = contas.reduce((s, c) => s + saldoConta(c, isoFim(pa.ano, pa.mes), true), 0);
  const sAtual = ehMesAtual ? somaSaldo(hojeIso) : somaSaldo(fimMes);
  const sPrev = contas.reduce((s, c) => s + saldoPrevisto(c, fimMes), 0); // já tira as parcelas de empréstimo a vencer

  const despesas = t.doMes.filter((x) => x.destino === 'despesa').sort((a, b) => b.data.localeCompare(a.data));
  const receitas = t.doMes.filter((x) => x.destino === 'receita' || x.destino === 'rendimento').sort((a, b) => b.data.localeCompare(a.data));
  const fatD = fatiasPorCategoria(despesas);
  const fatR = fatiasPorCategoria(receitas);

  const itemUltima = (x) => {
    const entrada = sentidoDe(x) === 'entrada';
    const classe = classePorId(x.classe_id);
    const conta = contaPorId(x.categoria_id);
    return `<button class="mf-ult" data-id="${x.id}">
      ${iconeCat(classe)}
      <span class="mf-ult-txt"><b title="${esc(x.descricao)}">${esc(x.descricao)}</b><small>${conta && x.destino === 'despesa' ? `<span class="tag-forma mini ${formaDe(x)}">${FORMAS[formaDe(x)]}</span>` : ''}${esc(conta?.nome || conta?.banco || x.conta || '')}${x.parcelas ? ` · ${textoParcela(x)}` : ''}</small></span>
      <span class="mf-ult-lado"><b class="${entrada ? 'pos' : ''}">${fmtBRL(x.valor)}</b><small>${fmtDia(x.data)}</small></span>
    </button>`;
  };
  const roscaMf = (id, titulo, fatias, link, vazio) => {
    const total = fatias.reduce((s, f) => s + f.v, 0);
    return `<section class="card mf-rosca-card">
      <div class="mf-cab"><h2>${titulo}</h2><a class="mf-cab-ic" href="${link}" title="Abrir em Gráficos" aria-label="Abrir em Gráficos">${ICON.abrir}</a></div>
      ${fatias.length ? `<div class="rosca mf-rosca"><canvas id="${id}"></canvas><div class="rosca-centro"><strong>${fmtBRL(total)}</strong><span>Total</span></div></div>
        <ul class="mf-leg-cat">${fatias.slice(0, 6).map((f) => `<li title="${esc(f.nome)}: ${fmtBRL(f.v)}">${iconeCat(f.c, 'mini', f.cor)}<span>${esc(f.nome)}</span></li>`).join('')}</ul>`
        : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>${vazio}</span></div>`}
    </section>`;
  };

  const cfg = cfgResumo('controle');
  const qtd = (id) => cfg.qtd[id] || 5;
  const aberto = (id) => S.resumoAberto?.has(id);
  const qtdItens = (id) => [5, 10, 15].map((n) => `<button type="button" data-qtd="${id}:${n}" class="${qtd(id) === n ? 'ativo' : ''}">${qtd(id) === n ? ICON.check : mi('check', 'vazio')}<span>Últimos ${n} lançamentos</span></button>`).join('');
  const ultimas = (id, titulo, lista, aba, vazio) => `<section class="card">
    <div class="mf-cab"><h2>${titulo}</h2><div class="mf-cab-acoes"><a class="mf-cab-ic" href="#/lancamentos/${ano}/${mes}/${aba}" title="Ver todas" aria-label="Ver todas">${ICON.abrir}</a>${menuQuadro(id, qtdItens(id))}</div></div>
    ${lista.length ? lista.slice(0, qtd(id)).map(itemUltima).join('') : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>${vazio}</span></div>`}
  </section>`;
  const roscaQuadro = (id, canvas, titulo, fatias, link, vazio) => {
    const total = fatias.reduce((s, x) => s + x.v, 0);
    return `<section class="card mf-rosca-card">
      <div class="mf-cab"><h2>${titulo}</h2><div class="mf-cab-acoes">${fatias.length ? `<button type="button" class="mf-cab-ic" data-expandir="${id}" aria-label="${aberto(id) ? 'Fechar a lista' : 'Abrir a lista'}">${mi(aberto(id) ? 'expand_less' : 'expand_more')}</button>` : ''}<a class="mf-cab-ic" href="${link}" title="Abrir em Gráficos" aria-label="Abrir em Gráficos">${ICON.abrir}</a>${menuQuadro(id)}</div></div>
      ${fatias.length ? `<div class="rosca mf-rosca"><canvas id="${canvas}"></canvas><div class="rosca-centro"><strong>${fmtBRL(total)}</strong><span>Total</span></div></div>
        ${aberto(id) ? `<div class="mf-cat-lista">${fatias.map((x) => `<a class="mf-cat-linha" href="#/categorias/${ano}/${mes}/${id === 'catRec' ? 'receitas' : 'despesas'}" ${x.c ? `data-cat="${x.c.id}"` : ''}>${iconeCat(x.c)}<span><b>${esc(x.nome)}</b><small>${total ? Math.round((x.v / total) * 100) : 0}% do total</small></span><b>${fmtBRL(x.v)}</b></a>`).join('')}</div>`
          : `<ul class="mf-leg-cat">${fatias.slice(0, 6).map((x) => `<li title="${esc(x.nome)}: ${fmtBRL(x.v)}">${iconeCat(x.c, 'mini', x.cor)}<span>${esc(x.nome)}</span></li>`).join('')}</ul>`}`
        : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>${vazio}</span></div>`}
    </section>`;
  };
  const recs = dadosRecorrencia(despesas).filter((x) => x.v > 0);
  const gastoForma = { debito: 0, credito: 0 };
  for (const x of despesas) gastoForma[formaDe(x)] += valorLiq(x);
  const totDesp = despesas.reduce((s, x) => s + valorLiq(x), 0);
  const defs = [
    { id: 'saldo', col: 'principal', nome: 'Saldo (inicial, atual e previsto)', par: 'evolucao', html: () => `<a class="card mf-saldo" href="#/contas/${ano}/${mes}" title="Ver as contas">
            <div class="mf-passo"><span class="mf-bolinha feita">${ICON.check}</span><div><strong>${fmtBRL(sIni)}</strong><span>Inicial</span></div></div>
            <div class="mf-passo atual"><span class="mf-bolinha"></span><div><strong class="mf-saldo-valor ${sAtual < 0 ? 'neg' : ''}">${fmtBRL(sAtual)}</strong><span>${ehMesAtual ? 'Saldo atual' : `Saldo em ${fmtDia(fimMes)}`}</span></div></div>
            <div class="mf-passo"><span class="mf-bolinha prev">${ICON.relogio}</span><div><strong>${fmtBRL(sPrev)}</strong><span>Previsto</span></div></div>
            ${semSaldoInicial.length && contas.length ? `<p class="hint aviso-txt">Falta o saldo inicial de ${semSaldoInicial.length === 1 ? 'uma conta' : `${semSaldoInicial.length} contas`}.</p>` : ''}
          </a>` },
    { id: 'evolucao', col: 'principal', nome: 'Evolução das despesas', desc: 'Últimos 7 dias', html: () => `<section class="card mf-evol">
            <div class="mf-cab"><div><h2>Evolução das despesas</h2><p class="sub">Últimos 7 dias</p></div><div class="mf-cab-acoes"><a class="mf-cab-ic" href="#/graficos/${ano}/${mes}" title="Abrir em Gráficos" aria-label="Abrir em Gráficos">${ICON.abrir}</a>${menuQuadro('evolucao')}</div></div>
            <div class="canvas-box mf-evol-box"><canvas id="g-evol7"></canvas></div>
            <div class="mf-evol-leg"><span class="neg">Gasto diário</span><span class="azul">Acumulado no mês</span></div>
          </section>` },
    { id: 'busca', col: 'principal', nome: 'Pesquisar', desc: 'Busca por perguntas: “quanto gastei com mercado”', html: blocoBusca },
    { id: 'visao', col: 'principal', nome: 'Visão geral', desc: 'Saldo, recebido, gasto e balanço', html: () => `<section class="visao-geral">
          <div class="mf-cab mf-cab-secao"><h2 class="secao">Visão geral</h2>${menuQuadro('visao')}</div>
          <div class="vg-grade">
            <a class="card vg" href="#/contas/${ano}/${mes}" title="Ver as contas"><span class="vg-icone azul">${ICON.banco}</span><div><strong>${fmtBRL(t.saldo)}</strong><span>Saldo nas contas</span>${chipVariacao(t.saldo, tAnt.saldo)}${(() => { const ls = contasEmprestimo(); if (!ls.length) return ''; const d = ls.reduce((s2, c) => s2 + resumoEmprestimo(c, fimMes).devedor, 0); return d > 0 ? `<small class="vg-divida">Empréstimos: falta pagar ${fmtBRL(d)}</small>` : ''; })()}</div><i class="vg-seta" aria-hidden="true">›</i></a>
            <a class="card vg" href="#/lancamentos/${ano}/${mes}/receitas" title="Ver as receitas"><span class="vg-icone verde">${ICON.receita}</span><div><strong class="pos">${fmtBRL(t.receitas)}</strong><span>Total recebido</span>${chipVariacao(t.receitas, tAnt.receitas)}</div><i class="vg-seta" aria-hidden="true">›</i></a>
            <a class="card vg" href="#/lancamentos/${ano}/${mes}/despesas" title="Ver as despesas"><span class="vg-icone vermelho">${ICON.despesa}</span><div><strong class="neg">${fmtBRL(t.despesas)}</strong><span>Total gasto</span>${chipVariacao(t.despesas, tAnt.despesas, true)}
              <small class="vg-formas"><span class="tag-forma mini debito">Débito ${fmtBRL(gastoForma.debito)}</span><span class="tag-forma mini credito">Crédito ${fmtBRL(gastoForma.credito)}</span></small></div><i class="vg-seta" aria-hidden="true">›</i></a>
            <a class="card vg" href="#/graficos/${ano}/${mes}" title="Ver os gráficos"><span class="vg-icone amarelo">${ICON.balanco}</span><div><strong class="${cls(t.balanco)}">${fmtBRL(t.balanco)}</strong><span>Balanço</span>${chipVariacao(t.balanco, tAnt.balanco)}${(() => { const aj = contasEmprestimo().length ? ajusteDiaADia(`${ano}-${pad2(mes)}-01`, fimMes) : 0; return aj ? `<small class="vg-divida" title="Sem os gastos pagos com o empréstimo e contando a parcela inteira. Os lançamentos não mudam.">Dia a dia (sem o empréstimo): <b class="${cls(t.balanco + aj)}">${fmtBRL(t.balanco + aj)}</b></small>` : ''; })()}</div><i class="vg-seta" aria-hidden="true">›</i></a>
          </div>
        </section>` },
    { id: 'avisos', col: 'principal', nome: 'O que mudou neste mês', desc: 'Avisos de fatura, gastos e parcelas', html: () => blocoAvisos(avisosDoMes(ano, mes, t, tAnt)) },
    { id: 'contas', col: 'principal', nome: 'Resumo das contas', html: () => `<section class="card">
          <div class="mf-cab"><h2>Resumo das contas</h2><div class="mf-cab-acoes"><a class="mf-cab-ic" href="#/contas/${ano}/${mes}" title="Abrir Contas" aria-label="Abrir Contas">${ICON.abrir}</a>${menuQuadro('contas')}</div></div>
          ${contas.length ? `<div class="mf-lista">
            ${contas.map((c) => {
              const atual = ehMesAtual ? saldoConta(c, hojeIso) : saldoConta(c, fimMes);
              const prev = saldoPrevisto(c, fimMes);
              return `<a class="mf-item" href="#/contas/${ano}/${mes}/${c.id}">${avatarConta(c)}
                <span class="mf-item-txt"><b>${esc(c.nome)}</b><small>${esc(SUBTIPOS[c.subtipo] || 'Conta')} · Saldo previsto</small></span>
                <span class="mf-item-val"><b class="${cls(atual) === 'neg' ? 'neg' : ''}">${fmtBRL(atual)}</b><small>${fmtBRL(prev)}</small></span></a>`;
            }).join('')}
            <div class="mf-total"><span><b>Total</b><small>Saldo previsto</small></span><span class="mf-item-val"><b>${fmtBRL(sAtual)}</b><small>${fmtBRL(sPrev)}</small></span></div>
          </div>` : '<div class="mf-vazio">' + ICON.nuvem + '<b>Nenhuma conta</b><span><a href="#/ajustes">Cadastrar contas →</a></span></div>'}
        </section>` },
    { id: 'cartoes', col: 'principal', nome: 'Cartões de crédito', html: () => `<section class="card">
          <div class="mf-cab"><h2>Cartões de crédito</h2><div class="mf-cab-acoes"><a class="mf-cab-ic" href="#/cartoes/${ano}/${mes}" title="Abrir Cartões" aria-label="Abrir Cartões">${ICON.abrir}</a>${menuQuadro('cartoes')}</div></div>
          ${cartoes.length ? `<div class="mf-lista">
            ${cartoes.map((c) => {
              const f = faturaDoMes(c, ano, mes);
              const prox = proxFatura(c, ano, mes);
              const st = f ? STATUS_FATURA[f.status] : null;
              const ok = f && (f.status === 'paga' || f.status === 'vazia');
              return `<a class="mf-item" href="#/cartoes/${ano}/${mes}/${c.id}">${avatarConta(c)}
                <span class="mf-item-txt"><b>${esc(c.banco || c.nome)}${c.banco && c.nome ? ` <span class="sub">${esc(c.nome)}</span>` : ''}</b><small>Fechamento</small><small>Próxima</small></span>
                <span class="mf-item-val"><b>${fmtBRL(f ? f.total : 0)} ${f ? `<i class="mf-st ${ok ? 'ok' : f.status === 'vencida' ? 'ruim' : ''}" title="${st.nome}">${ok ? ICON.check : ''}</i>` : ''}</b>
                  <small class="${f?.status === 'vencida' ? 'neg' : ''}">${f ? `${fmtDia(f.fim)}, ${DIAS[new Date(f.fim + 'T12:00').getDay()]}` : '—'}</small><small>${prox !== null ? fmtBRL(prox) : '—'}</small></span></a>`;
            }).join('')}
            <div class="mf-total"><span><b>Total</b><small>Próxima</small></span><span class="mf-item-val"><b>${fmtBRL(cartoes.reduce((s, c) => s + (faturaDoMes(c, ano, mes)?.total || 0), 0))}</b><small>${fmtBRL(cartoes.reduce((s, c) => s + (proxFatura(c, ano, mes) || 0), 0))}</small></span></div>
          </div>` : `<div class="vazio-cartao"><p class="sub">Esta conta ainda não tem nenhum cartão de crédito cadastrado.</p>
            <a class="btn primario" href="#/ajustes">${ICON.cartao}<span>Cadastrar um cartão</span></a></div>`}
        </section>` },
    { id: 'doze', col: 'principal', nome: 'Últimos 12 meses', desc: 'Receitas e despesas de cada mês', html: () => `<section class="card"><div class="mf-cab"><h2>Últimos 12 meses</h2><div class="mf-cab-acoes"><a class="mf-cab-ic" href="#/graficos/${ano}/${mes}" aria-label="Abrir em Gráficos">${ICON.abrir}</a>${menuQuadro('doze')}</div></div><div class="canvas-box mf-evol-box"><canvas id="g-doze"></canvas></div></section>` },
    { id: 'ultDesp', col: 'lateral', nome: 'Últimas despesas', html: () => ultimas('ultDesp', 'Últimas despesas', despesas, 'despesas', 'Nenhuma despesa neste mês') },
    { id: 'ultRec', col: 'lateral', nome: 'Últimas receitas', html: () => ultimas('ultRec', 'Últimas receitas', receitas, 'receitas', 'Nenhuma receita neste mês') },
    { id: 'catDesp', col: 'lateral', nome: 'Despesas por categoria', html: () => roscaQuadro('catDesp', 'g-rd', 'Despesas por categoria', fatD, `#/graficos/${ano}/${mes}/despesas`, 'Nenhuma despesa neste mês') },
    { id: 'catRec', col: 'lateral', nome: 'Receitas por categoria', html: () => roscaQuadro('catRec', 'g-rr', 'Receitas por categoria', fatR, `#/graficos/${ano}/${mes}/receitas`, 'Nenhuma receita neste mês') },
    { id: 'recorrencia', col: 'lateral', nome: 'Despesas por recorrência', desc: 'Fixas, parceladas e variáveis', html: () => `<section class="card"><div class="mf-cab"><h2>Despesas por recorrência</h2>${menuQuadro('recorrencia')}</div>${recs.length ? `<div class="mf-lado-lista">${recs.map((x) => `<div class="mf-lado-item"><i class="ponto" style="background:${x.cor}"></i><span>${x.nome}</span><b>${fmtBRL(x.v)}</b><small>${totDesp ? Math.round((x.v / totDesp) * 100) : 0}%</small></div>`).join('')}</div>` : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b></div>`}</section>` },
    { id: 'saude', col: 'lateral', nome: 'Saúde financeira', desc: 'Nota de 0 a 100 dos últimos 3 meses', html: () => { const sd = saudeFinanceira(ano, mes); return `<section class="card"><div class="mf-cab"><h2>Saúde financeira</h2><div class="mf-cab-acoes"><a class="mf-cab-ic" href="#/graficos/${ano}/${mes}/outros" aria-label="Abrir em Gráficos">${ICON.abrir}</a>${menuQuadro('saude')}</div></div><div class="mf-saude-topo"><div class="mf-nota ${sd.cls}"><strong>${sd.nota}</strong><small>de 100</small></div><div><span class="mf-tag ${sd.cls === 'boa' ? 'ok' : 'ruim'}">${sd.rotulo}</span><p class="sub">${sd.destaque.texto}</p></div></div></section>`; } },
  ];
  const colunas = montarColunas(defs, cfg, ehCelular());

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/mes', `
      <a class="btn" href="#/calendario/${ano}/${mes}">${ICON.calendario}<span>Calendário</span></a>
      <button class="btn primario" data-a="importar-mes">${ICON.upload}<span>Importar extratos</span></button>`)}

    ${pend || nConf ? `<div class="faixa-aviso">${ICON.classificar}
      <span>${[pend ? `${pend} ${pend === 1 ? 'gasto' : 'gastos'} sem categoria` : '', nConf ? `${nConf} ${nConf === 1 ? 'item' : 'itens'} para conferir` : ''].filter(Boolean).join(' · ')}</span>
      <a class="btn" href="#/classificar/${ano}/${mes}">Resolver agora</a></div>` : ''}

    ${blocoPrimeirosPassos()}

    <div class="mf-grid">
      <div class="mf-principal">${colunas.principal}</div>
      ${colunas.lateral ? `<aside class="mf-lateral">${colunas.lateral}</aside>` : ''}
    </div>
    ${botaoConfigResumo()}`;

  bindQuadros(main, 'controle', defs);
  bindBusca(main, ano, mes);
  main.querySelectorAll('.mf-ult[data-id]').forEach((b) => b.addEventListener('click', () => {
    abrirLancamento(S.data.lancamentos.find((x) => x.id === b.dataset.id), { ano, mes });
  }));
  main.querySelectorAll('a.mf-item[href*="/cartoes/"]').forEach((a) => a.addEventListener('click', () => { S.cartaoSel = a.href.split('/').pop(); }));
  main.querySelectorAll('[data-cat]').forEach((a) => a.addEventListener('click', () => { S.catSel = a.dataset.cat; }));
  if (!window.Chart) return;

  // Evolução das despesas: barras do gasto de cada dia + linha do acumulado do mês
  const ultimoDia = ehMesAtual ? new Date(`${hojeIso}T12:00`) : new Date(`${fimMes}T12:00`);
  const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(ultimoDia); d.setDate(d.getDate() - 6 + i); return isoDe(d); });
  const gastoDia = (iso) => S.data.lancamentos.filter((x) => x.destino === 'despesa' && x.data === iso).reduce((s, x) => s + valorLiq(x), 0);
  const acumulado = (iso) => S.data.lancamentos.filter((x) => x.destino === 'despesa' && x.data.slice(0, 7) === iso.slice(0, 7) && x.data <= iso).reduce((s, x) => s + valorLiq(x), 0);
  const muted = cssVar('--muted'), borda = cssVar('--border');
  const el = main.querySelector('#g-evol7');
  if (el) S.charts.push(new Chart(el, {
    data: {
      labels: dias.map(fmtDia),
      datasets: [
        { type: 'bar', label: 'Gasto no dia', data: dias.map(gastoDia), backgroundColor: cssVar('--c-despesa'), borderRadius: 6, maxBarThickness: 22, yAxisID: 'y' },
        { type: 'line', label: 'Acumulado no mês', data: dias.map(acumulado), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), borderWidth: 2, pointRadius: 3, tension: 0.35, yAxisID: 'y2' },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: muted } },
        y: { position: 'left', grid: { color: borda }, border: { display: false }, ticks: { color: cssVar('--c-despesa'), callback: (v) => `R$ ${v.toLocaleString('pt-BR')}` } },
        y2: { position: 'right', grid: { display: false }, border: { display: false }, ticks: { color: cssVar('--accent'), maxTicksLimit: 5, callback: (v) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${v}`) } },
      },
    },
  }));
  const rosca = (id, fatias) => {
    const c = main.querySelector('#' + id);
    if (!c) return;
    S.charts.push(new Chart(c, {
      type: 'doughnut',
      data: { labels: fatias.map((f) => f.nome), datasets: [{ data: fatias.map((f) => f.v), backgroundColor: fatias.map((f) => f.cor), borderWidth: 2, borderColor: cssVar('--surface'), hoverOffset: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (x) => `${x.label}: ${fmtBRL(x.parsed)}` } } } },
    }));
  };
  const g12 = main.querySelector('#g-doze');
  if (g12) {
    const m12 = mesesDoPeriodo(ano, mes, '12m');
    const tt = m12.map((p) => totaisControle(p.ano, p.mes));
    S.charts.push(new Chart(g12, { type: 'bar', data: { labels: m12.map(rotuloMesCurto), datasets: [
      { label: 'Receitas', data: tt.map((x) => x.receitas), backgroundColor: cssVar('--c-receita'), borderRadius: 999, maxBarThickness: 10 },
      { label: 'Despesas', data: tt.map((x) => x.despesas), backgroundColor: cssVar('--c-despesa'), borderRadius: 999, maxBarThickness: 10 } ] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } } },
        scales: { x: { grid: { display: false }, ticks: { color: muted } }, y: { grid: { color: borda }, border: { display: false }, ticks: { color: muted } } } } }));
  }
  rosca('g-rd', fatD);
  rosca('g-rr', fatR);
}


/** Valor da próxima fatura (a do mês seguinte), para mostrar "Próxima" como no Minhas Finanças. */
function proxFatura(c, ano, mes) {
  const d = new Date(ano, mes, 1);
  const f = faturaDoMes(c, d.getFullYear(), d.getMonth() + 1);
  return f ? f.total : null;
}

/* =============================================================== contas */
function renderContas(main, ano, mes) {
  const contas = contasBancarias();
  const hojeIso = isoHoje();
  const ehMesAtual = hojeIso.startsWith(`${ano}-${pad2(mes)}`);
  const fimMes = isoFim(ano, mes);
  const pa = anterior(ano, mes);
  // Como no Minhas Finanças: saldo no início do mês, saldo de hoje e o previsto para o fim do mês
  const linhas = contas.map((c) => ({ c, m: movimentoConta(c, ano, mes), ini: saldoConta(c, isoFim(pa.ano, pa.mes), true), atual: saldoConta(c, ehMesAtual ? hojeIso : fimMes), prev: saldoPrevisto(c, fimMes) }));
  const soma = (f) => linhas.reduce((s, x) => s + f(x), 0);
  const recEf = soma((x) => x.m.receitas), despEf = soma((x) => x.m.despesas);

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/contas', `<a class="btn primario" href="#/ajustes">${ICON.mais}<span>Nova conta</span></a>`)}
    ${!contas.length ? `<section class="card"><div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>Cadastre a conta corrente, a conta da empresa, a de investimento…</span>
      <a class="btn primario" href="#/ajustes">Cadastrar contas</a></div></section>` : `
    <section class="card mf-tabela-card">
      <div class="tabela-wrap"><table class="tabela mf-tabela">
        <thead><tr><th>Descrição</th><th class="num">Saldo inicial</th><th class="num">Saldo</th><th class="num">Previsto</th><th class="acoes-col">Ações</th></tr></thead>
        <tbody>${linhas.map(({ c, ini, atual, prev }) => `<tr class="clicavel" data-conta="${c.id}" tabindex="0">
          <td><span class="conta-nome">${avatarConta(c)}<span>${esc(c.nome)}<small>${esc(c.banco ? `${c.banco} · ` : '')}${esc(SUBTIPOS[c.subtipo] || 'Conta')}${c.saldo_inicial === null || c.saldo_inicial === undefined ? ' · <span class="aviso-txt">sem saldo inicial</span>' : ''}</small></span></span></td>
          <td class="num sub">${fmtBRL(ini)}</td>
          <td class="num"><b class="${atual < 0 ? 'neg' : ''}">${fmtBRL(atual)}</b></td>
          <td class="num sub">${fmtBRL(prev)}</td>
          <td class="acoes-col"><button type="button" class="mf-ic" data-ajustar="${c.id}" title="Ajustar tipo e saldo inicial" aria-label="Ajustar ${esc(c.nome)}">${ICON.pontos}</button></td></tr>`).join('')}</tbody>
      </table></div>
      <p class="hint">Clique numa conta para ver o extrato dela. Transferências entre as suas contas não contam como receita nem despesa.</p>
    </section>
    ${blocoEmprestimos(ano, mes, soma((x) => x.atual))}
    <div class="mf-rodape">
      <span><i class="ponto pos"></i> Receitas: <b>${fmtBRL(recEf)}</b></span>
      <span><i class="ponto neg"></i> Despesas: <b>${fmtBRL(despEf)}</b></span>
      <span><i class="ponto azul"></i> Saldo: <b>${fmtBRL(soma((x) => x.atual))}</b></span>
      <span class="total">${ICON.relogio} Previsto: <b>${fmtBRL(soma((x) => x.prev))}</b></span>
    </div>`}`;

  main.querySelectorAll('tr[data-conta]').forEach((tr) => {
    const abrir = () => { location.hash = `#/contas/${ano}/${mes}/${tr.dataset.conta}`; };
    tr.addEventListener('click', (e) => { if (!e.target.closest('button')) abrir(); });
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === tr) abrir(); });
  });
  main.querySelectorAll('[data-ajustar]').forEach((b) => b.addEventListener('click', () => abrirConta(contaPorId(b.dataset.ajustar))));
  main.querySelectorAll('[data-emp-lancar]').forEach((b) => b.addEventListener('click', async () => {
    const c = contaPorId(b.dataset.empLancar);
    const lista = pendentesEmprestimo(c);
    b.disabled = true;
    try {
      const novos = await S.store.importarLancamentos(lista);
      S.data.lancamentos.push(...novos);
      toast(`${novos.length} movimento(s) lançado(s) no empréstimo.`);
      render();
    } catch (e) { toast('Erro ao lançar: ' + e.message, 'erro'); b.disabled = false; }
  }));
  main.querySelectorAll('[data-emprestimo]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    location.hash = `#/contas/${ano}/${mes}/${el.dataset.emprestimo}`;
  }));
}

/** Tela Contas: empréstimos e financiamentos (dívidas), separados do saldo das contas. */
function blocoEmprestimos(ano, mes, saldoContas) {
  const lista = contasEmprestimo();
  if (!lista.length) return '';
  const ate = isoHoje().startsWith(`${ano}-${pad2(mes)}`) ? isoHoje() : isoFim(ano, mes);
  const itens = lista.map((c) => ({ c, r: resumoEmprestimo(c, ate) }));
  const divida = itens.reduce((s2, x) => s2 + x.r.devedor, 0);
  return `<section class="card emp-card">
      ${tituloCard('Empréstimos e financiamentos', 'Quanto ainda deve. Não entra no saldo das contas.', 'cofre')}
      ${itens.map(({ c, r }) => `<div class="emp-item clicavel" data-emprestimo="${c.id}" tabindex="0">
        <div class="emp-topo">${avatarConta(c)}<span class="emp-nome"><b>${esc(c.nome)}</b><small>${esc(c.banco ? `${c.banco} · ` : '')}Empréstimo</small></span>
          <span class="emp-devedor"><small>Falta pagar</small><b class="neg">${fmtBRL(r.devedor)}</b></span>
          <button type="button" class="mf-ic" data-ajustar="${c.id}" title="Ajustar" aria-label="Ajustar ${esc(c.nome)}">${ICON.pontos}</button></div>
        <div class="emp-barra" role="img" aria-label="${Math.round(r.quitado * 100)}% pago"><i style="width:${(r.quitado * 100).toFixed(1)}%"></i></div>
        <dl class="emp-nums">
          <div><dt>Pegou</dt><dd>${fmtBRL(r.liberado)}</dd></div>
          <div><dt>Prestações pagas</dt><dd>${fmtBRL(r.amortizado)}${r.tabela.length ? ` <small>(${r.pagas} de ${r.tabela.length})</small>` : ''}</dd></div>
          <div><dt>Abateu da dívida</dt><dd>${fmtBRL(r.abatido)} <small>(${Math.round(r.quitado * 100)}%)</small></dd></div>
          <div><dt>Juros pagos</dt><dd>${fmtBRL(r.juros)}${r.jurosFalta !== undefined ? ` <small>· faltam ${fmtBRL(r.jurosFalta)}</small>` : ''}</dd></div>
        </dl>
        ${r.tabela.length ? `<p class="emp-prox">${r.proxima ? `Próxima: <b>parcela ${r.proxima.n} de ${r.tabela.length}</b> em ${fmtDia(r.proxima.venc)}/${r.proxima.venc.slice(0, 4)} · <b>${fmtBRL(r.proxima.parcela)}</b> (${fmtBRL(r.proxima.juros)} de juros) · ` : 'Contrato quitado · '}última em ${MESES_CURTO[Number(r.fim.slice(5, 7)) - 1].toLowerCase()}/${r.fim.slice(0, 4)}</p>`
          : '<p class="emp-prox">Preencha os dados do contrato (⋯) para o site dividir cada prestação em juros e abatimento.</p>'}
        ${r.pendentes ? `<button type="button" class="btn primario emp-lancar" data-emp-lancar="${c.id}">Lançar ${r.pendentes === 1 ? '1 movimento' : `${r.pendentes} movimentos`} do extrato no empréstimo</button>` : ''}
        </div>`).join('')}
      <div class="emp-patrimonio"><span>Saldo nas contas <b>${fmtBRL(saldoContas)}</b></span><span>− Empréstimos <b class="neg">${fmtBRL(divida)}</b></span>
        <span class="total">= Patrimônio líquido <b class="${saldoContas - divida < 0 ? 'neg' : ''}">${fmtBRL(saldoContas - divida)}</b></span></div>
      <p class="hint">O dinheiro liberado é uma <b>transferência</b> do empréstimo para a conta; cada prestação volta para o empréstimo e a parte de <b>juros</b> (pela tabela do contrato) entra como despesa. Assim o gasto feito com o empréstimo não é contado duas vezes e o "falta pagar" fica igual ao do banco.</p>
    </section>`;
}

/** Opções de modelo do cartão: os cartões de verdade do banco primeiro, depois os de outros bancos,
   os desenhados e as cores. `sel` é o modelo marcado. Usado em Ajustes e na janela "Modelo do cartão". */
function seletorModelos(cat, sel = estiloDe(cat)) {
  const b = bancoDe(cat);
  const doBanco = Object.entries(ESTILOS).filter(([, e]) => e.real && b && e.banco === b.id);
  const outros = Object.entries(ESTILOS).filter(([, e]) => e.real && !(b && e.banco === b.id));
  const botao = ([k, e]) => `<button type="button" class="modelo-real ${sel === k ? 'ativo' : ''}" data-estilo="${k}" aria-pressed="${sel === k}" title="${e.nome}">
    <span class="mini-cartao ${e.logoBranco ? 'logo-branco' : ''}" style="--cv-bg:${e.bg};--cv-tx:${e.tx}">${marcaBanco(e.banco, 'mini')}</span><small>${e.nome}</small></button>`;
  const cor = ([k, e]) => `<button type="button" class="cor-op ${e.modelo ? 'modelo' : ''} ${sel === k ? 'ativo' : ''}" data-estilo="${k}" style="--cv-bg:${e.bg}" title="${e.nome}" aria-label="${e.nome}" aria-pressed="${sel === k}"></button>`;
  return `<div class="campo"><span>${doBanco.length ? `Cartões ${esc(cat.banco || '')}` : 'Cartões dos bancos'}</span>
      <div class="modelos-reais">${(doBanco.length ? doBanco : outros).map(botao).join('')}</div>
      ${doBanco.length ? `<details class="mais-modelos"><summary>Cartões de outros bancos</summary><div class="modelos-reais">${outros.map(botao).join('')}</div></details>` : ''}
    </div>
    <div class="campo"><span>Modelo desenhado</span><div class="cores modelos">${Object.entries(ESTILOS).filter(([, e]) => e.modelo && !e.real).map(cor).join('')}</div></div>
    <div class="campo"><span>Ou só uma cor</span><div class="cores">${Object.entries(ESTILOS).filter(([, e]) => !e.modelo).map(cor).join('')}</div></div>`;
}

/** Janela "Modelo do cartão": escolhe o modelo vendo o cartão mudar na hora; salva ao confirmar. */
function abrirModeloCartao(cat) {
  let escolhido = estiloDe(cat);
  const dlg = document.createElement('dialog');
  dlg.className = 'editor mf-modelo-dlg';
  const desenhar = () => {
    dlg.innerHTML = `<form>
      <header><h2>Modelo do cartão</h2></header>
      <div class="corpo">
        <div class="mf-modelo-previa">${cartaoVisual({ ...cat, estilo: escolhido }, { valor: 1234.56, rotulo: 'Exemplo', classe: 'previa' })}</div>
        <label class="campo"><span>Banco (define o logo e os cartões sugeridos)</span><input name="banco" maxlength="40" placeholder="Ex.: Santander, Nubank, Itaú" value="${esc(cat.banco || '')}"></label>
        ${seletorModelos(cat, escolhido)}
      </div>
      <footer><span></span><div class="direita"><button type="button" class="btn" data-a="cancelar">Cancelar</button><button type="submit" class="btn primario">Salvar</button></div></footer>
    </form>`;
    const form = dlg.querySelector('form');
    dlg.querySelectorAll('[data-estilo]').forEach((b) => b.addEventListener('click', () => { escolhido = b.dataset.estilo; desenhar(); }));
    form.banco.addEventListener('change', () => { cat = { ...cat, banco: form.banco.value.trim() || null }; desenhar(); });
    dlg.querySelector('[data-a="cancelar"]').addEventListener('click', () => { dlg.close(); dlg.remove(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const original = S.data.categorias.find((c) => c.id === cat.id);
        const salvo = await S.store.saveCategoria({ ...original, banco: form.banco.value.trim() || null, estilo: escolhido });
        Object.assign(original, salvo);
        dlg.close(); dlg.remove();
        toast('Modelo do cartão salvo.');
        render();
      } catch (ex) { toast(ex.message, 'erro'); }
    });
  };
  document.body.appendChild(dlg);
  desenhar();
  dlg.addEventListener('cancel', () => dlg.remove());
  dlg.showModal();
}

/** Ajustar uma conta: tipo e saldo inicial (contas) ou limite e datas da fatura (cartões). */
function abrirConta(cat) {
  const credito = cat.tipo === 'credito';
  const ct = cat.contrato || {};
  const primeiroLanc = S.data.lancamentos.filter((l) => l.categoria_id === cat.id).map((l) => l.data).sort()[0];
  const dlg = document.createElement('dialog');
  dlg.className = 'editor';
  dlg.innerHTML = `
    <form>
      <header><h2>${esc(cat.banco || cat.nome)}</h2></header>
      <div class="corpo">
        <label class="campo"><span>Nome</span><input name="nome" value="${esc(cat.nome)}" required maxlength="60"></label>
        ${credito ? `
          <label class="campo"><span>Limite do cartão</span><input name="limite" inputmode="decimal" placeholder="0,00" value="${cat.limite ? fmtNum(Number(cat.limite)) : ''}"></label>
          <div class="campos-2">
            <label class="campo"><span>Dia do fechamento</span><input name="dia_fechamento" type="number" min="1" max="31" value="${cat.dia_fechamento || ''}"></label>
            <label class="campo"><span>Dia do vencimento</span><input name="dia_vencimento" type="number" min="1" max="31" value="${cat.dia_vencimento || ''}"></label>
          </div>` : `
          <label class="campo"><span>Tipo de conta</span><select name="subtipo">
            ${Object.entries(SUBTIPOS).map(([k, v]) => `<option value="${k}" ${(cat.subtipo || 'corrente') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <div class="campos-2">
            <label class="campo"><span>Saldo inicial</span><input name="saldo_inicial" inputmode="decimal" placeholder="0,00" value="${cat.saldo_inicial !== null && cat.saldo_inicial !== undefined ? fmtNum(Number(cat.saldo_inicial)) : ''}"></label>
            <label class="campo"><span>Na data</span><input name="saldo_desde" type="date" value="${cat.saldo_desde || primeiroLanc || isoHoje()}"></label>
          </div>
          <p class="hint">Quanto havia nesta conta no começo do dia escolhido. A partir daí o site soma as entradas e tira as saídas sozinho.</p>
          <fieldset class="emp-contrato" ${ehEmprestimo(cat) ? '' : 'hidden'}><legend>Contrato do empréstimo</legend>
            <div class="campos-2">
              <label class="campo"><span>Valor emprestado</span><input name="ct_valor" inputmode="decimal" placeholder="0,00" value="${ct.valor ? fmtNum(Number(ct.valor)) : ''}"></label>
              <label class="campo"><span>Juros ao mês (%)</span><input name="ct_taxa" inputmode="decimal" placeholder="0,99" value="${ct.taxa !== undefined && ct.taxa !== null ? fmtNum(Number(ct.taxa)) : ''}"></label>
              <label class="campo"><span>Prazo (meses)</span><input name="ct_prazo" type="number" min="1" max="600" value="${ct.prazo || ''}"></label>
              <label class="campo"><span>Valor da parcela</span><input name="ct_parcela" inputmode="decimal" placeholder="0,00" value="${ct.parcela ? fmtNum(Number(ct.parcela)) : ''}"></label>
              <label class="campo"><span>1º vencimento</span><input name="ct_primeiro" type="date" value="${ct.primeiro || ''}"></label>
              <label class="campo"><span>Sistema</span><select name="ct_sistema"><option value="price" ${ct.sistema !== 'sac' ? 'selected' : ''}>Price (parcela fixa)</option><option value="sac" ${ct.sistema === 'sac' ? 'selected' : ''}>SAC (parcela diminui)</option></select></label>
            </div>
            <label class="campo"><span>Gastos pagos com o empréstimo (categoria)</span><select name="ct_classe"><option value="">— nenhum —</option>${S.data.classes.filter((x) => x.tipo !== 'receita' && x.ativo !== false).map((x) => ({ x, nome: (x.pai_id ? `${S.data.classes.find((p) => p.id === x.pai_id)?.nome || ''} › ` : '') + x.nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(({ x, nome }) => `<option value="${x.id}" ${ct.classe === x.id ? 'selected' : ''}>${esc(nome)}</option>`).join('')}</select></label>
            <label class="campo"><span>Conta que paga as parcelas</span><select name="ct_conta"><option value="">—</option>${contasBancarias().map((x) => `<option value="${x.id}" ${ct.conta === x.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
            <p class="hint">Juros ao ano ÷ 12 (ex.: 11,88% ao ano = 0,99% ao mês). Com esses dados o site divide cada prestação em juros e abatimento, mostra a próxima parcela e tira as parcelas a vencer do saldo previsto. A categoria dos gastos pagos com o empréstimo é usada só no "balanço do dia a dia".</p>
          </fieldset>`}
      </div>
      <footer><span></span><div class="direita">
        <button type="button" class="btn" data-a="cancelar">Cancelar</button>
        <button type="submit" class="btn primario">Salvar</button>
      </div></footer>
    </form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form');
  const fechar = () => { dlg.close(); dlg.remove(); };
  form.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  form.subtipo?.addEventListener('change', () => { form.querySelector('.emp-contrato').hidden = form.subtipo.value !== 'emprestimo'; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const num = (n) => (form[n]?.value.trim() ? parseExpr(form[n].value).value : null);
      const mud = { nome: form.nome.value.trim() || cat.nome };
      if (credito) {
        Object.assign(mud, { limite: num('limite'), dia_fechamento: Number(form.dia_fechamento.value) || null, dia_vencimento: Number(form.dia_vencimento.value) || null });
      } else {
        Object.assign(mud, { subtipo: form.subtipo.value, saldo_inicial: num('saldo_inicial'), saldo_desde: form.saldo_desde.value || null });
        mud.contrato = form.subtipo.value === 'emprestimo' ? { valor: num('ct_valor'), taxa: num('ct_taxa'), prazo: Number(form.ct_prazo.value) || null,
          parcela: num('ct_parcela'), primeiro: form.ct_primeiro.value || null, sistema: form.ct_sistema.value, conta: form.ct_conta.value || null, classe: form.ct_classe.value || null } : null;
      }
      const salvo = await S.store.saveCategoria({ ...cat, ...mud });
      Object.assign(cat, salvo);
      toast('Conta atualizada.');
      fechar();
      render();
    } catch (ex) { toast(ex.message, 'erro'); }
  });
  dlg.showModal();
}

/* ============================================================ cartões */
// Cores dos cartões desenhados (nomes genéricos; o nome do banco é escrito pelo usuário)
const ESTILOS = {
  // Modelos parecidos com cartões de verdade (desenhados, sem logotipo; o nome vem do campo "Banco")
  letreiro: { nome: 'Modelo: preto com o nome grande', bg: 'linear-gradient(135deg,#18212a,#11181f)', tx: '#ffffff', modelo: true, chip: 'prata', cor: '#38bdf8' },
  metal: { nome: 'Modelo: preto metal escovado', bg: 'repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px),linear-gradient(135deg,#53575d,#2e3034 50%,#1c1e21)', tx: '#f1f5f9', modelo: true, chip: 'prata', cor: '#a1a8b3' },
  'vermelho-liso': { nome: 'Modelo: vermelho liso', bg: 'linear-gradient(135deg,#ec3a2f,#d8211a)', tx: '#ffffff', modelo: true, chip: 'prata', cor: '#ef4444' },
  'dourado-escamas': { nome: 'Modelo: dourado com escamas', bg: 'radial-gradient(circle at 50% 100%,transparent 8px,rgba(255,255,255,.22) 9px,transparent 10.5px) 0 0/18px 11px,linear-gradient(135deg,#dcb873,#bf9248 55%,#a97c35)', tx: '#ffffff', modelo: true, chip: 'prata', cor: '#d4a24c' },
  preto: { nome: 'Preto', bg: 'linear-gradient(135deg,#3a3f47 0%,#16181c 55%,#0b0c0e 100%)', tx: '#f8fafc', cor: '#7c8696' },
  grafite: { nome: 'Grafite', bg: 'linear-gradient(135deg,#64748b,#334155)', tx: '#f8fafc', cor: '#94a3b8' },
  azul: { nome: 'Azul', bg: 'linear-gradient(135deg,#38bdf8,#0284c7 60%,#075985)', tx: '#ffffff', cor: '#0ea5e9' },
  marinho: { nome: 'Azul-marinho', bg: 'linear-gradient(135deg,#1e40af,#172554)', tx: '#f8fafc', cor: '#4f6bed' },
  roxo: { nome: 'Roxo', bg: 'linear-gradient(135deg,#a855f7,#7e22ce 60%,#581c87)', tx: '#ffffff', cor: '#a855f7' },
  vermelho: { nome: 'Vermelho', bg: 'linear-gradient(135deg,#f43f5e,#be123c 60%,#881337)', tx: '#ffffff', cor: '#f43f5e' },
  laranja: { nome: 'Laranja', bg: 'linear-gradient(135deg,#fb923c,#ea580c 60%,#9a3412)', tx: '#ffffff', cor: '#f97316' },
  amarelo: { nome: 'Amarelo', bg: 'linear-gradient(135deg,#fde047,#facc15 55%,#eab308)', tx: '#1f2937', cor: '#eab308' },
  verde: { nome: 'Verde', bg: 'linear-gradient(135deg,#34d399,#059669 60%,#065f46)', tx: '#ffffff', cor: '#10b981' },
  dourado: { nome: 'Dourado', bg: 'linear-gradient(135deg,#fde68a,#d97706 70%,#92400e)', tx: '#1f2937', cor: '#d97706' },
  prata: { nome: 'Prata', bg: 'linear-gradient(135deg,#f1f5f9,#cbd5e1 55%,#94a3b8)', tx: '#1e293b', cor: '#a8b3c2' },
};
/* Cartões de crédito de verdade de cada banco (cores e nomes dos produtos, desenhados aqui com o logo do
   banco; não são as imagens oficiais). O modelo é reconhecido pelo nome do cartão (ex.: "Santander SX",
   "Nubank Ultravioleta") ou escolhido em Ajustes → Aparência do cartão. Chave com até 20 letras (limite do banco). */
const CARTOES_REAIS = {
  // Santander
  'santander-sx': { banco: 'santander', nome: 'Santander SX', produto: 'SX', bg: 'linear-gradient(135deg,#f0141e,#c4000d 60%,#9b000a)', tx: '#ffffff', logoBranco: true, re: /\bsx\b/, padrao: true },
  'santander-free': { banco: 'santander', nome: 'Santander Free', produto: 'free', bg: 'linear-gradient(135deg,#ff5a5f,#ec0000)', tx: '#ffffff', logoBranco: true, re: /\bfree\b/ },
  'santander-elite': { banco: 'santander', nome: 'Santander Elite Platinum', produto: 'Elite', bg: 'linear-gradient(135deg,#585e66,#2d3036 55%,#1b1d21)', tx: '#ffffff', logoBranco: true, chip: 'prata', re: /\belite\b/ },
  'santander-platinum': { banco: 'santander', nome: 'Santander Platinum', produto: 'Platinum', bg: 'linear-gradient(135deg,#eceff3,#b9c0c9 55%,#8f98a3)', tx: '#1f2937', chip: 'prata', re: /\bplatinum\b/ },
  'santander-unique': { banco: 'santander', nome: 'Santander Unique', produto: 'Unique', bg: 'repeating-linear-gradient(0deg,rgba(255,255,255,.03) 0 1px,transparent 1px 3px),linear-gradient(135deg,#2b2b2e,#0c0c0d)', tx: '#e3c27a', logoBranco: true, re: /\bunique\b/ },
  'santander-infinite': { banco: 'santander', nome: 'Santander Infinite', produto: 'Infinite', bg: 'linear-gradient(135deg,#1d1f24,#050506)', tx: '#ffffff', logoBranco: true, re: /\binfinite\b/ },
  // Nubank
  'nubank': { banco: 'nubank', nome: 'Nubank', produto: '', bg: 'linear-gradient(135deg,#a43ff0,#820ad1 55%,#5c0899)', tx: '#ffffff', logoBranco: true, padrao: true },
  'nubank-ultravioleta': { banco: 'nubank', nome: 'Nubank Ultravioleta', produto: 'Ultravioleta', bg: 'radial-gradient(120% 90% at 100% 0%,rgba(162,89,255,.35),transparent 55%),linear-gradient(135deg,#25172f,#0c0711)', tx: '#e9d5ff', logoBranco: true, chip: 'prata', re: /ultravioleta|\buv\b/ },
  // Itaú
  'itau-click': { banco: 'itau', nome: 'Itaú Click', produto: 'Click', bg: 'linear-gradient(135deg,#ff9a1f,#ec7000 60%,#c95b00)', tx: '#ffffff', re: /\bclick\b/, padrao: true },
  'itau-uniclass': { banco: 'itau', nome: 'Itaú Uniclass', produto: 'Uniclass', bg: 'linear-gradient(135deg,#2a4a78,#13294b 60%,#0b1a33)', tx: '#ffffff', re: /uniclass/ },
  'itau-personnalite': { banco: 'itau', nome: 'Itaú Personnalité', produto: 'Personnalité', bg: 'linear-gradient(135deg,#34302b,#121110)', tx: '#d9b46c', re: /personnalit|\bblack\b|infinite/ },
  // Bradesco
  'bradesco': { banco: 'bradesco', nome: 'Bradesco', produto: '', bg: 'linear-gradient(135deg,#e8304f,#cc092f 55%,#9d0624)', tx: '#ffffff', logoBranco: true, padrao: true },
  'bradesco-neo': { banco: 'bradesco', nome: 'Bradesco Neo', produto: 'Neo', bg: 'linear-gradient(135deg,#2f3a8f,#151d5a)', tx: '#ffffff', logoBranco: true, re: /\bneo\b/ },
  'bradesco-prime': { banco: 'bradesco', nome: 'Bradesco Prime', produto: 'Prime', bg: 'linear-gradient(135deg,#2c3e57,#111c2b)', tx: '#ffffff', logoBranco: true, chip: 'prata', re: /\bprime\b/ },
  'bradesco-aeternum': { banco: 'bradesco', nome: 'Bradesco Aeternum', produto: 'Aeternum', bg: 'repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px),linear-gradient(135deg,#3a3a3c,#0d0d0e)', tx: '#ffffff', logoBranco: true, re: /aeternum/ },
  // C6 Bank
  'c6-card': { banco: 'c6', nome: 'C6 Card', produto: '', bg: 'linear-gradient(135deg,#2b2b2b,#0a0a0a)', tx: '#ffffff', padrao: true },
  'c6-carbon': { banco: 'c6', nome: 'C6 Carbon', produto: 'Carbon', bg: 'repeating-linear-gradient(45deg,#1a1a1a 0 4px,#232323 4px 8px)', tx: '#ffffff', chip: 'prata', re: /carbon/ },
  'c6-graphene': { banco: 'c6', nome: 'C6 Graphene', produto: 'Graphene', bg: 'linear-gradient(135deg,#5b5e63,#2a2c30)', tx: '#ffffff', chip: 'prata', re: /graphene/ },
  // Inter
  'inter-gold': { banco: 'inter', nome: 'Inter Gold', produto: 'Gold', bg: 'linear-gradient(135deg,#ff9b3d,#ff7a00 60%,#e86500)', tx: '#ffffff', re: /\bgold\b/, padrao: true },
  'inter-platinum': { banco: 'inter', nome: 'Inter Platinum', produto: 'Platinum', bg: 'linear-gradient(135deg,#e5e7eb,#a8aeb6)', tx: '#1f2937', chip: 'prata', re: /platinum/ },
  'inter-black': { banco: 'inter', nome: 'Inter Black', produto: 'Black', bg: 'linear-gradient(135deg,#262626,#050505)', tx: '#ff7a00', re: /\bblack\b|\bwin\b/ },
  // Mercado Pago (o preto com o nome grande, como o cartão de verdade)
  'mercadopago': { banco: 'mercadopago', nome: 'Cartão Mercado Pago', produto: '', bg: 'linear-gradient(135deg,#18212a,#0b1015)', tx: '#ffffff', letreiro: 'mercado pago', padrao: true },
  // Banco do Brasil
  'bb-ourocard': { banco: 'bb', nome: 'Ourocard', produto: 'Ourocard', bg: 'linear-gradient(135deg,#fdf651,#fcd200)', tx: '#2b3fbf', padrao: true },
  'bb-infinite': { banco: 'bb', nome: 'Ourocard Infinite', produto: 'Infinite', bg: 'linear-gradient(135deg,#1e2a5a,#070b1f)', tx: '#fcfc30', re: /infinite|\bblack\b/ },
  // Caixa
  'caixa': { banco: 'caixa', nome: 'Cartão Caixa', produto: '', bg: 'linear-gradient(135deg,#1a74c4,#005ca9 55%,#003e74)', tx: '#ffffff', padrao: true },
  // XP e BTG
  'xp-infinite': { banco: 'xp', nome: 'XP Visa Infinite', produto: 'Infinite', bg: 'linear-gradient(135deg,#1b1b1b,#000000)', tx: '#ffe000', padrao: true },
  'btg-black': { banco: 'btg', nome: 'BTG Pactual Black', produto: 'Black', bg: 'linear-gradient(135deg,#16305a,#071327)', tx: '#ffffff', padrao: true },
  // PicPay e PagBank
  'picpay': { banco: 'picpay', nome: 'PicPay Card', produto: '', bg: 'linear-gradient(135deg,#3ad374,#11c76f 55%,#0a9a55)', tx: '#ffffff', logoBranco: true, padrao: true },
  'pagbank': { banco: 'pagbank', nome: 'PagBank', produto: '', bg: 'linear-gradient(135deg,#2b2b2b,#0f0f0f)', tx: '#f5c518', padrao: true },
};
for (const [k, e] of Object.entries(CARTOES_REAIS)) ESTILOS[k] = { ...e, real: true, modelo: true, cor: e.cor || (e.tx === '#ffffff' ? e.bg.match(/#[0-9a-f]{6}/i)?.[0] : e.tx) };

/** Modelo de verdade do cartão pelo banco e pelo nome ("Santander Elite Platinum" → Elite). */
function modeloRealDe(cat) {
  if (cat.tipo !== 'credito') return null;
  const b = bancoDe(cat);
  if (!b?.id) return null;
  const n = normDesc(`${cat.nome || ''} ${cat.titular || ''}`);
  const doBanco = Object.entries(CARTOES_REAIS).filter(([, e]) => e.banco === b.id);
  const hit = doBanco.find(([, e]) => e.re && e.re.test(n)) || doBanco.find(([, e]) => e.padrao);
  return hit ? hit[0] : null;
}
const BANCO_POR_ID = () => Object.fromEntries(BANCOS.map(([, b]) => [b.id, b]).filter(([id]) => id));
/** Logo (ou selo) do banco para ir em cima do cartão desenhado. */
function marcaBanco(id, tam = '') {
  const b = BANCO_POR_ID()[id];
  if (!b) return '';
  if (b.logo) return `<img class="cv-logo ${tam}" src="icons/bancos/${b.logo}.svg" alt="" loading="lazy">`;
  return `<span class="cv-selo ${tam}">${b.selo}</span>`;
}
/** Cartão de verdade desenhado: logo do banco, nome do produto, chip, bandeira e o valor. */
function cartaoReal(cat, k, e, { valor, rotulo, classe, atributos }) {
  const band = bandeiraDe(cat);
  const letreiro = e.letreiro ? `<span class="cv-letreiro" aria-hidden="true">${e.letreiro.split(' ').map((p) => `<span>${p}</span>`).join('')}</span>` : '';
  return `<div class="cartao-vis real modelo-${k} ${e.logoBranco ? 'logo-branco' : ''} ${classe}" style="--cv-bg:${e.bg};--cv-tx:${e.tx}" ${atributos} title="${e.nome}">
    ${letreiro}
    <div class="cv-topo"><span class="cv-marca-banco">${marcaBanco(e.banco)}${e.produto ? `<b class="cv-produto">${e.produto}</b>` : ''}</span><span class="cv-tipo">${cat.tipo === 'credito' ? 'Crédito' : 'Débito'}</span></div>
    <div class="cv-meio">${e.chip === 'prata' ? CHIP_PRATA : CHIP}${SEM_CONTATO}</div>
    <div class="cv-pe">
      <div class="cv-dono"><small>${esc(cat.nome || '')}</small><span>${esc(cat.titular || '')}</span></div>
      ${valor !== undefined ? `<div class="cv-valor"><small>${rotulo}</small><strong>${valor === null ? '—' : grande(valor)}</strong></div>` : ''}
      ${band ? `<img class="cv-bandeira" src="icons/bancos/${band}.svg" alt="${band}">` : ''}
    </div>
  </div>`;
}
/** Miniatura do cartão (no quadro de cada cartão). Sem modelo, fica o círculo com o logo. */
function miniCartao(cat) {
  const k = estiloDe(cat);
  const e = ESTILOS[k];
  if (!e?.modelo) return avatarConta(cat);
  const marca = e.real ? marcaBanco(e.banco, 'mini') : `<b class="mini-letra">${esc((cat.banco || cat.nome || '?').trim()[0].toUpperCase())}</b>`;
  return `<span class="mini-cartao ${e.logoBranco ? 'logo-branco' : ''}" style="--cv-bg:${e.bg};--cv-tx:${e.tx}" title="${esc(e.nome)}">${marca}</span>`;
}

const ORDEM_ESTILOS_CREDITO = ['preto', 'azul', 'roxo', 'vermelho', 'laranja', 'verde', 'marinho', 'dourado'];
/** Cor do cartão: a escolhida em Ajustes, ou uma padrão pela ordem. */
function estiloDe(cat) {
  if (cat.estilo && ESTILOS[cat.estilo]) return cat.estilo;
  if (cat.tipo === 'debito') return 'grafite';
  const real = modeloRealDe(cat); // cartão de banco conhecido: o modelo de verdade, pelo nome
  if (real) return real;
  const i = cats().filter((c) => c.tipo === 'credito').findIndex((c) => c.id === cat.id);
  return ORDEM_ESTILOS_CREDITO[Math.max(0, i) % ORDEM_ESTILOS_CREDITO.length];
}

const CHIP = `<svg class="cv-chip" viewBox="0 0 40 30" aria-hidden="true"><rect x="1" y="1" width="38" height="28" rx="5" fill="#e9c46a" stroke="#c99a2e"/>
  <path d="M1 11h12M1 19h12M27 11h12M27 19h12M13 1v28M27 1v28M13 15h14" stroke="#b9862a" stroke-width="1.4" fill="none"/></svg>`;
const CHIP_PRATA = `<svg class="cv-chip" viewBox="0 0 40 30" aria-hidden="true"><defs><linearGradient id="chip-prata" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1f5f9"/><stop offset=".5" stop-color="#b8bec7"/><stop offset="1" stop-color="#e2e8f0"/></linearGradient></defs>
  <rect x="1" y="1" width="38" height="28" rx="5" fill="url(#chip-prata)" stroke="#8b929c"/>
  <path d="M1 11h12M1 19h12M27 11h12M27 19h12M13 1v28M27 1v28M13 15h14" stroke="#7c838d" stroke-width="1.4" fill="none"/></svg>`;
const SEM_CONTATO = `<svg class="cv-nfc" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
  <path d="M8.5 7.5a6 6 0 0 1 0 9M12 5a9.5 9.5 0 0 1 0 14M15.5 2.5a13 13 0 0 1 0 19"/></svg>`;

/** Cartão desenhado. */
function cartaoVisual(cat, { valor = null, rotulo = 'Fatura do mês', classe = '', atributos = '' } = {}) {
  const k = estiloDe(cat);
  const e = ESTILOS[k];
  // enfeites dos modelos: o nome grande no fundo (preto com letreiro) ou a marca d'água redonda (vermelho)
  const palavras = (cat.banco || cat.nome || '').trim().split(' ').filter(Boolean).slice(0, 3);
  const enfeite = k === 'letreiro' ? `<span class="cv-letreiro" aria-hidden="true">${palavras.map((p) => `<span>${esc(p)}</span>`).join('')}</span>`
    : k === 'vermelho-liso' ? '<span class="cv-marca" aria-hidden="true"></span>' : '';
  if (e.real) return cartaoReal(cat, k, e, { valor, rotulo, classe, atributos });
  return `<div class="cartao-vis modelo-${k} ${classe}" style="--cv-bg:${e.bg};--cv-tx:${e.tx}" ${atributos}>
    ${enfeite}
    <div class="cv-topo"><b class="cv-banco">${esc(cat.banco || cat.nome)}</b><span class="cv-tipo">${cat.tipo === 'credito' ? 'Crédito' : 'Débito'}</span></div>
    <div class="cv-meio">${e.chip === 'prata' ? CHIP_PRATA : CHIP}${SEM_CONTATO}</div>
    <div class="cv-pe">
      <div class="cv-dono"><small>${esc(cat.banco ? cat.nome : 'Titular')}</small><span>${esc(cat.titular || (cat.banco ? '' : '—'))}</span></div>
      ${valor !== undefined ? `<div class="cv-valor"><small>${rotulo}</small><strong>${valor === null ? '—' : grande(valor)}</strong></div>` : ''}
    </div>
  </div>`;
}

/** Título de quadro com subtítulo curto e ilustração (deixa claro o que o quadro mostra). */
function tituloCard(titulo, sub = '', ilustra = '') {
  return `<div class="card-cab">
    <div><h2>${titulo}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div>
    ${ilustra && ILUSTRA[ilustra] ? `<div class="ilustra">${ILUSTRA[ilustra]}</div>` : ''}
  </div>`;
}

/* ------------------------------------------------ fatura do cartão (ciclo) */
const isoDe = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
/** Dia d no mês (ano, mes), sem passar do último dia (ex.: dia 31 em fevereiro = 28/29). */
const diaNoMes = (ano, mes, d) => new Date(ano, mes - 1, Math.min(d, new Date(ano, mes, 0).getDate()));
const somaValores = (ls) => ls.reduce((s, l) => s + l.valor, 0);
/** Lançamento que é o pagamento da fatura do cartão ("PAGAMENTO DE FATURA", "DEB AUTOM DE FATURA",
    "PAGAMENTO CARTAO CREDITO", "DEBITO AUT. FAT.CARTAO") e não um estorno de compra. */
const ehPagamentoFatura = (l) => /(pagamento|pagto|pgto|deb\.? ?autom?\.?|debito aut\.?) ?(de |da )?(fatura|fat\.? ?cartao|cartao)|pagamento recebido|pagamento cartao/.test(normDesc(l.descricao || ''))
  || detectarTransferencia(l.descricao || '', []) === 'fatura'; // mesmas grafias que a importação trata como fatura ("PAG FAT", "FATURA DO CARTAO")
const STATUS_FATURA = {
  aberta: { nome: 'Aberta', cls: '' },
  fechada: { nome: 'Fechada · a pagar', cls: 'aviso' },
  paga: { nome: 'Paga', cls: 'pos' },
  parcial: { nome: 'Paga em parte', cls: 'aviso' },
  vencida: { nome: 'Pagamento não encontrado', cls: 'aviso' },
  vazia: { nome: 'Sem compras', cls: '' },
};

/**
 * Fatura do cartão que VENCE no mês (ano, mes), pelo dia de fechamento e vencimento.
 * Compras do dia seguinte ao fechamento anterior até o fechamento. null se o cartão não tem os dois dias.
 */
function faturaDoMes(cat, ano, mes) {
  const F = Number(cat.dia_fechamento), V = Number(cat.dia_vencimento);
  if (!F || !V) return null;
  const venc = diaNoMes(ano, mes, V);
  // fecha antes de vencer: no mesmo mês se o fechamento vem antes do vencimento; senão, no mês anterior
  const fm = V > F ? { ano, mes } : anterior(ano, mes);
  const fech = diaNoMes(fm.ano, fm.mes, F);
  const pf = anterior(fm.ano, fm.mes);
  const de = diaNoMes(pf.ano, pf.mes, F);
  de.setDate(de.getDate() + 1);
  const ini = isoDe(de), fim = isoDe(fech), vencIso = isoDe(venc);
  const doCartao = S.data.lancamentos.filter((l) => l.categoria_id === cat.id && l.data >= ini && l.data <= fim);
  const compras = doCartao.filter((l) => l.destino === 'despesa' && sentidoDe(l) === 'saida').sort((a, b) => b.data.localeCompare(a.data));
  // Estornos e créditos no cartão abatem a fatura (os novos entram como despesa de entrada; os antigos, como transferência);
  // o pagamento dela não.
  const estornos = doCartao.filter((l) => sentidoDe(l) === 'entrada' && !ehPagamentoFatura(l));
  const total = round2(somaValores(compras) - somaValores(estornos));
  // Pagamento: pagamentos de fatura depois do fechamento e até o próximo fechamento
  // (o banco fecha em dia útil e às vezes se paga em duas vezes ou com atraso). Só fica "Paga" quando a soma cobre o total.
  const pm = seguinte(fm.ano, fm.mes);
  const pf2 = diaNoMes(pm.ano, pm.mes, F);
  const janIni = fim, janFim = isoDe(pf2);
  const naJanela = (l) => l.data > janIni && l.data <= janFim;
  // pagamento saindo da conta: só de conta do mesmo lado (conta empresa paga cartão empresa)
  const empresa = (c) => c?.subtipo === 'empresa';
  const mesmoLado = (l) => empresa(S.data.categorias.find((c) => c.id === l.categoria_id)) === empresa(cat);
  const pagtosCartao = S.data.lancamentos.filter((l) => naJanela(l) && l.categoria_id === cat.id && sentidoDe(l) === 'entrada' && ehPagamentoFatura(l));
  // Com outro cartão do mesmo lado, o pagamento de cada um é separado: aí só vale o pagamento com o valor desta fatura.
  const outroDoLado = S.data.categorias.some((c) => c.id !== cat.id && c.tipo === 'credito' && c.ativo !== false && empresa(c) === empresa(cat));
  const tolerancia = Math.max(1, total * 0.005);
  const valorDaFatura = (l) => total > 0 && Math.abs(l.valor - total) <= tolerancia;
  const pagtosConta = S.data.lancamentos.filter((l) => naJanela(l) && l.categoria_id !== cat.id && sentidoDe(l) === 'saida' && l.destino === 'transferencia'
    && ((!outroDoLado && ehPagamentoFatura(l) && mesmoLado(l)) || valorDaFatura(l)));
  const valorPago = round2(somaValores(pagtosCartao.length ? pagtosCartao : pagtosConta));
  const manual = (cat.faturas_pagas || []).includes(`${ano}-${pad2(mes)}`);
  const pago = total > 0 && (manual || valorPago >= total - tolerancia); // pagamento parcial não é fatura paga
  const hoje = isoHoje();
  const status = hoje <= fim ? 'aberta' : total <= 0 ? 'vazia' : pago ? 'paga' : valorPago > 0 ? 'parcial' : hoje <= vencIso ? 'fechada' : 'vencida';
  // despesas = compras + estornos lançados como despesa (para ranking/recorrência somarem igual ao total da fatura)
  const despesas = doCartao.filter((l) => l.destino === 'despesa').sort((a, b) => b.data.localeCompare(a.data));
  return { ini, fim, venc: vencIso, compras, estornos, despesas, total, pago, valorPago, manual, status, ano, mes };
}

/** A fatura em que caem as compras de hoje (a "aberta"), procurando nos próximos meses. */
function faturaAberta(cat) {
  const h = new Date();
  for (let i = 0; i < 3; i++) {
    const d = new Date(h.getFullYear(), h.getMonth() + i, 1);
    const f = faturaDoMes(cat, d.getFullYear(), d.getMonth() + 1);
    if (!f) return null;
    if (isoHoje() <= f.fim && isoHoje() >= f.ini) return f;
  }
  return null;
}

/** Limite: usado = fatura aberta + faturas fechadas ainda sem pagamento (até 2 anteriores). */
function limiteCartao(cat) {
  const limite = Number(cat.limite) || 0;
  const aberta = faturaAberta(cat);
  if (!limite || !aberta) return null;
  let usado = Math.max(0, aberta.total);
  let { ano, mes } = aberta;
  for (let i = 0; i < 2; i++) {
    ({ ano, mes } = anterior(ano, mes));
    const f = faturaDoMes(cat, ano, mes);
    if (f && !f.pago && f.total > 0) usado += Math.max(0, f.total - f.valorPago); // paga em parte: só o que falta
  }
  usado = round2(usado);
  return { limite, usado, disponivel: round2(limite - usado), pct: Math.min(100, (usado / limite) * 100), aberta };
}

/** Valor da fatura do mês: pelo ciclo (modo controle, com os dias informados) ou o total do mês. */
function valorFatura(cat, ano, mes, linha) {
  const f = ehControle() && cat.tipo === 'credito' ? faturaDoMes(cat, ano, mes) : null;
  return f ? f.total : linha.desp[cat.id];
}

function barraLimite(lim) {
  if (!lim) return '';
  return `<div class="limite" title="Usado ${fmtBRL(lim.usado)} de ${fmtBRL(lim.limite)}">
    <div class="limite-barra"><span style="width:${lim.pct}%" class="${lim.pct > 90 ? 'alto' : lim.pct > 70 ? 'medio' : ''}"></span></div>
    <div class="limite-leg"><span>Disponível <b>${fmtBRL(lim.disponivel)}</b></span><span>de ${fmtBRL(lim.limite)}</span></div>
  </div>`;
}

/* Cartões no estilo do Minhas Finanças: um quadro por cartão com limite, em aberto,
   barra de uso, fechamento/vencimento e a situação da fatura; rodapé com os totais. */
function tileCartao({ c, f, lim }, ano, mes, { detalhe = false } = {}) {
  const nomeMes = MESES[mes - 1].toLowerCase();
  const dataCurta = (iso) => `${iso.slice(8, 10)}/${MESES_CURTO[Number(iso.slice(5, 7)) - 1].toUpperCase()}.`;
    const limite = Number(c.limite) || 0;
    const emAberto = lim ? lim.usado : f ? f.total : 0;
    const disp = limite ? limite - emAberto : null;
    const pct = limite ? Math.min(100, Math.round((emAberto / limite) * 100)) : 0;
    const st = f ? f.status : null;
    const tag = { paga: ['ok', `${ICON.check} Paga`], fechada: ['ruim', `${ICON.cadeado} Fechada`], vencida: ['ruim', `${ICON.pendente} Não paga`], parcial: ['ruim', `${ICON.pendente} Paga em parte`], aberta: ['', 'Aberta'], vazia: ['', 'Sem compras'] }[st] || ['', ''];
    return `<article class="card mf-cartao ${detalhe ? 'detalhe' : ''}" ${detalhe ? '' : `data-cartao="${c.id}" tabindex="0" role="link" aria-label="Abrir ${esc(c.banco || c.nome)}"`}>
      <header class="mf-cartao-cab">${miniCartao(c)}
        <div class="mf-cartao-nome"><b>${esc(c.banco || c.nome)}${c.banco && c.nome ? ` ${esc(c.nome)}` : ''}</b><small>${c.titular ? esc(c.titular) : 'Cartão de crédito'}</small></div>
        <div class="mf-cartao-acoes">
          <button type="button" class="mf-ic" data-novo="${c.id}" title="Nova despesa neste cartão" aria-label="Nova despesa neste cartão">${ICON.mais}</button>
          <button type="button" class="mf-ic" data-modelo="${c.id}" title="Modelo do cartão" aria-label="Modelo do cartão">${mi('palette')}</button><button type="button" class="mf-ic" data-editar="${c.id}" title="Limite e datas" aria-label="Limite e datas">${ICON.pontos}</button>
        </div>
      </header>
      <div class="mf-tres"><div><small>Limite</small><b>${limite ? fmtBRL(limite) : '—'}</b></div><div><small>Em aberto</small><b>${fmtBRL(emAberto)}</b></div><div><small>Limite disp.</small><b>${disp !== null ? fmtBRL(disp) : '—'}</b></div></div>
      <div class="mf-uso"><span style="width:${pct}%" class="${pct > 90 ? 'alto' : pct > 70 ? 'medio' : ''}"></span></div>
      <div class="mf-uso-pct">${limite ? `${pct}%` : 'Sem limite informado'}</div>
      <div class="mf-tres mf-tres-b"><div><small>Fatura de</small><b>${nomeMes}</b></div><div><small>Fechamento</small><b>${f ? dataCurta(f.fim) : c.dia_fechamento ? `dia ${c.dia_fechamento}` : '—'}</b></div><div><small>Vencimento</small><b>${f ? dataCurta(f.venc) : c.dia_vencimento ? `dia ${c.dia_vencimento}` : '—'}</b></div></div>
      <div class="mf-fatura" ${f ? `data-fatura="${c.id}" role="button" tabindex="0" title="Ver a fatura"` : ''}><span>${st === 'paga' ? 'Fatura paga' : 'Fatura'}</span><strong class="${st === 'paga' ? 'pos' : ''}">${st === 'paga' ? `<i class="mf-st ok">${ICON.check}</i> ` : ''}${fmtBRL(f ? f.total : 0)}</strong></div>
      <div class="mf-cartao-pe">${tag[1] ? `<span class="mf-tag ${tag[0]}">${tag[1]}</span>` : ''}${!f ? '<span class="sub">Informe fechamento e vencimento</span>' : `<span class="sub">compras de ${fmtDia(f.ini)} a ${fmtDia(f.fim)}</span>`}</div>
    </article>`;
  }

function renderCartoesMF(main, ano, mes) {
  const cartoes = cartoesCredito();
  // "Faturas atuais" (como no app): mostra a fatura aberta de cada cartão em vez da que vence no mês escolhido
  const atuais = !!S.faturasAtuais;
  const faturas = cartoes.map((c) => { const f = atuais ? (faturaAberta(c) || faturaDoMes(c, ano, mes)) : faturaDoMes(c, ano, mes); return { c, f, lim: limiteCartao(c) }; });
  // paga em parte: o que já foi pago sai de "Pendentes"
  const pagas = faturas.reduce((s, x) => s + (x.f?.status === 'paga' ? x.f.total : x.f?.status === 'parcial' ? Math.min(x.f.valorPago, x.f.total) : 0), 0);
  const total = faturas.reduce((s, x) => s + (x.f?.total || 0), 0);
  const tile = (x) => tileCartao(x, ano, mes);
  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/cartoes', `<label class="mf-chave" title="Mostra a fatura aberta agora de cada cartão"><span>Faturas atuais</span><input type="checkbox" data-a="faturas-atuais" ${atuais ? 'checked' : ''}><i aria-hidden="true"></i></label>
      <button class="btn primario" data-a="importar-mes">${ICON.upload}<span>Importar fatura</span></button>`)}
    ${cartoes.length ? `<div class="mf-cartoes">${faturas.map(({ c, f, lim }) => tileCartao({ c, f, lim }, f ? f.ano : ano, f ? f.mes : mes)).join('')}</div>
      <div class="mf-rodape"><span>${ICON.check} Pagas: <b>${fmtBRL(pagas)}</b></span><span>${ICON.relogio} Pendentes: <b>${fmtBRL(total - pagas)}</b></span>
        <span class="total">Total faturas: <b>${fmtBRL(total)}</b></span></div>`
      : `<section class="card"><div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>Nenhum cartão de crédito cadastrado.</span><a class="btn primario" href="#/ajustes">Cadastrar um cartão</a></div></section>`}`;
  main.querySelectorAll('[data-cartao]').forEach((el) => {
    // abre a fatura mostrada no card (com "Faturas atuais" ligada, pode ser de outro mês)
    const f = faturas.find((x) => x.c.id === el.dataset.cartao)?.f;
    const abrir = () => { S.cartaoSel = el.dataset.cartao; location.hash = `#/cartoes/${f ? f.ano : ano}/${f ? f.mes : mes}/${el.dataset.cartao}`; };
    el.addEventListener('click', (e) => { if (!e.target.closest('button')) abrir(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === el) abrir(); });
  });
  main.querySelectorAll('[data-novo]').forEach((b) => b.addEventListener('click', () => abrirLancamento(null, { ano, mes }, { destino: 'despesa', categoria_id: b.dataset.novo })));
  main.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => abrirConta(contaPorId(b.dataset.editar))));
  main.querySelectorAll('[data-modelo]').forEach((b) => b.addEventListener('click', () => abrirModeloCartao(contaPorId(b.dataset.modelo))));
  main.querySelector('[data-a="faturas-atuais"]')?.addEventListener('change', (e) => { S.faturasAtuais = e.target.checked; render(); });
}

function renderCartoes(main, ano, mes) {
  const todas = cats();
  const controle = ehControle();
  if (controle) return renderCartoesMF(main, ano, mes);
  const acoes = controle
    ? `<button class="btn primario" data-a="importar-mes">${ICON.upload}<span>Importar extratos</span></button>`
    : `<button class="btn primario" data-a="editar">${ICON.editar}<span>Lançar / editar mês</span></button>`;
  if (!todas.length) {
    main.innerHTML = `${cabecalhoMes(ano, mes, '#/cartoes', '')}
      <section class="card vazio">${tituloCard('Nenhum cartão cadastrado', 'Cadastre seus cartões e contas em Ajustes para vê-los aqui.', 'cartoes')}
        <div class="acoes"><a class="btn primario" href="#/ajustes">Cadastrar cartões</a></div></section>`;
    return;
  }
  const map = indexMeses(efetivos());
  const pa = anterior(ano, mes);
  const l = linhaMes(ano, mes, map, todas);
  const ant = linhaMes(pa.ano, pa.mes, map, todas);
  const creditos = todas.filter((c) => c.tipo === 'credito' && (c.ativo !== false || l.desp[c.id] !== null));
  const debitos = todas.filter((c) => c.tipo === 'debito' && (c.ativo !== false || l.desp[c.id] !== null));
  // Valor de cada cartão no mês: a fatura que vence no mês (se tiver os dias) ou o gasto do mês
  const valor = (c, a = ano, m = mes, linha = l) => (c.tipo === 'credito' ? valorFatura(c, a, m, linha) : linha.desp[c.id]);
  const totCred = creditos.reduce((s, c) => s + (valor(c) ?? 0), 0);
  const totCredAnt = creditos.reduce((s, c) => s + (valor(c, pa.ano, pa.mes, ant) ?? 0), 0);
  const totDeb = debitos.reduce((s, c) => s + (l.desp[c.id] ?? 0), 0);
  const limites = controle ? creditos.map((c) => limiteCartao(c)).filter(Boolean) : [];
  const dispTotal = limites.reduce((s, x) => s + x.disponivel, 0);
  const sel = todas.find((c) => c.id === S.cartaoSel) || creditos[0] || debitos[0] || todas[0]; // todas arquivadas: não quebra a tela
  S.cartaoSel = sel?.id;

  // Detalhes do cartão escolhido (por fatura quando o cartão tem os dias)
  const fat = controle && sel.tipo === 'credito' ? faturaDoMes(sel, ano, mes) : null;
  const lim = controle && sel.tipo === 'credito' ? limiteCartao(sel) : null;
  const doAno = Array.from({ length: 12 }, (_, i) => {
    const linha = linhaMes(ano, i + 1, map, todas);
    return { mes: i + 1, v: valor(sel, ano, i + 1, linha) };
  });
  const vals = doAno.map((x) => x.v).filter((v) => v !== null && v !== undefined && v !== 0);
  const media = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const maior = doAno.filter((x) => x.v).sort((a, b) => b.v - a.v)[0];
  const totalAno = vals.reduce((a, b) => a + b, 0);
  const compras = !controle ? []
    : fat ? fat.compras
    : S.data.lancamentos.filter((x) => x.categoria_id === sel.id && x.destino === 'despesa' && String(x.data).startsWith(`${ano}-${pad2(mes)}`))
      .sort((a, b) => b.data.localeCompare(a.data));
  const semDias = controle && sel.tipo === 'credito' && (!sel.dia_fechamento || !sel.dia_vencimento);
  const rotuloMes = (c) => (c.tipo === 'credito' ? `Fatura de ${MESES_CURTO[mes - 1].toLowerCase()}` : `Gastos em ${MESES_CURTO[mes - 1].toLowerCase()}`);

  const infoCartao = (c) => {
    if (!controle || c.tipo !== 'credito') return '';
    const f = faturaDoMes(c, ano, mes);
    const lc = limiteCartao(c);
    if (!f) return '<div class="cartao-info"><span class="sub">Informe fechamento e vencimento para ver a fatura certa.</span></div>';
    const st = STATUS_FATURA[f.status];
    return `<div class="cartao-info">
      <div class="cartao-info-linha"><span class="tag ${st.cls}">${st.nome}</span><span class="sub">vence ${fmtDia(f.venc)}</span></div>
      ${barraLimite(lc)}
    </div>`;
  };
  const grade = (lista) => `<div class="cartoes-grade">${lista.map((c) => `<div class="cartao-item">${cartaoVisual(c, {
    valor: valor(c), rotulo: rotuloMes(c),
    classe: `clicavel ${c.id === sel.id ? 'selecionado' : ''}`, atributos: `data-cartao="${c.id}" tabindex="0" role="button" aria-pressed="${c.id === sel.id}"`,
  })}${infoCartao(c)}</div>`).join('')}</div>`;

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/cartoes', acoes)}

    <section class="card resumo-cartoes">
      ${tituloCard(`Cartões em ${MESES[mes - 1].toLowerCase()}`, controle ? 'Faturas que vencem neste mês e o limite que ainda está livre.' : 'Quanto foi gasto em cada cartão e conta neste mês.', 'cartoes')}
      <div class="resumo-cartoes-nums">
        <div><span>${controle ? 'Faturas que vencem no mês' : 'Total nos cartões de crédito'}</span><strong>${grande(totCred)}</strong>${delta(totCred, totCredAnt, `vs ${MESES_CURTO[pa.mes - 1].toLowerCase()}`, true)}</div>
        ${limites.length ? `<div><span>Limite disponível agora</span><strong>${grande(dispTotal)}</strong><small class="sub">de ${fmtBRL(limites.reduce((s, x) => s + x.limite, 0))}</small></div>`
          : `<div><span>Total no débito / contas</span><strong>${grande(totDeb)}</strong></div>`}
        <div><span>Cartões e contas</span><strong>${creditos.length + debitos.length}</strong></div>
      </div>
    </section>

    ${creditos.length ? `<section><h2 class="secao">Cartões de crédito</h2>${grade(creditos)}</section>` : ''}
    ${debitos.length ? `<section><h2 class="secao">Contas e débito</h2>${grade(debitos)}</section>` : ''}

    <section class="card detalhe-cartao">
      <div class="detalhe-grid">
        <div class="detalhe-vis">${cartaoVisual(sel, { valor: valor(sel), rotulo: sel.tipo === 'credito' ? 'Fatura do mês' : 'Gastos do mês', classe: 'grande' })}
          ${lim ? barraLimite(lim) : ''}</div>
        <div>
          ${tituloCard(esc(sel.banco || sel.nome), `${sel.banco ? esc(sel.nome) + ' · ' : ''}${sel.tipo === 'credito' ? 'cartão de crédito' : 'conta / débito'}${sel.titular ? ' · ' + esc(sel.titular) : ''}`)}
          ${semDias ? `<p class="hint aviso-txt">Informe o dia de <b>fechamento</b> e de <b>vencimento</b> deste cartão para o site separar as compras de cada fatura e calcular o limite disponível. <button class="btn" data-a="editar-cartao">Informar agora</button></p>` : ''}
          <dl class="lista">
            ${fat ? `
              <div><dt>Fatura que vence em ${fmtDia(fat.venc)}</dt><dd>${fmtBRL(fat.total)} <span class="tag ${STATUS_FATURA[fat.status].cls}">${STATUS_FATURA[fat.status].nome}</span></dd></div>
              <div><dt>Compras de</dt><dd>${fmtDia(fat.ini)} a ${fmtDia(fat.fim)}<small>fecha em ${fmtDia(fat.fim)}</small></dd></div>
              ${lim ? `<div><dt>Limite</dt><dd>${fmtBRL(lim.limite)}<small>usado ${fmtBRL(lim.usado)} · livre ${fmtBRL(lim.disponivel)}</small></dd></div>
                <div><dt>Fatura aberta agora</dt><dd>${fmtBRL(lim.aberta.total)}<small>fecha em ${fmtDia(lim.aberta.fim)} · vence ${fmtDia(lim.aberta.venc)}</small></dd></div>` : ''}`
            : `<div><dt>${sel.tipo === 'credito' ? 'Fatura' : 'Gastos'} de ${MESES[mes - 1].toLowerCase()}</dt><dd>${fmtBRL(l.desp[sel.id])}${delta(l.desp[sel.id], ant.desp[sel.id], `vs ${MESES_CURTO[pa.mes - 1].toLowerCase()}`, true)}</dd></div>
              <div><dt>${MESES[pa.mes - 1]}</dt><dd>${fmtBRL(ant.desp[sel.id])}</dd></div>`}
            <div><dt>Média por mês em ${ano}</dt><dd>${fmtBRL(media)}</dd></div>
            <div><dt>Maior do ano</dt><dd>${maior ? `${fmtBRL(maior.v)}<small>${MESES[maior.mes - 1]}</small>` : '—'}</dd></div>
            <div class="destaque"><dt>Total em ${ano}</dt><dd>${fmtBRL(totalAno)}</dd></div>
          </dl>
          <div class="acoes"><button class="btn" data-a="modelo-cartao">${mi('palette')}<span>Modelo do cartão</span></button>${controle ? `<button class="btn" data-a="editar-cartao">${ICON.editar}<span>Limite e datas</span></button>` : ''}</div>
        </div>
      </div>
      <h3 class="sub-secao">Últimos 12 meses</h3>
      <div class="canvas-box pequeno"><canvas id="g-cartao"></canvas></div>
      ${controle ? `<h3 class="sub-secao">${fat ? `Compras desta fatura (${fmtDia(fat.ini)} a ${fmtDia(fat.fim)})` : `Compras de ${MESES[mes - 1].toLowerCase()}`}</h3>
        ${compras.length ? compras.map((x) => `<button class="lanc" data-id="${x.id}">
          ${iconeCat(classePorId(x.classe_id))}
          <span class="lanc-txt"><b>${esc(x.descricao)}</b><small>${fmtDia(x.data)} · ${esc(rotuloLanc(x))} · ${LADO[x.escopo] || ''}</small></span>
          <span class="lanc-valor neg">− ${fmtBRL(x.valor)}</span></button>`).join('')
          : '<p class="sub">Nenhuma compra lançada neste período. Importe o extrato do cartão em Transações.</p>'}` : ''}
    </section>`;

  main.querySelectorAll('[data-cartao]').forEach((el) => {
    const escolher = () => { if (ehControle()) { location.hash = `#/cartoes/${ano}/${mes}/${el.dataset.cartao}`; return; } S.cartaoSel = el.dataset.cartao; render(); app.querySelector('.detalhe-cartao')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    el.addEventListener('click', escolher);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); escolher(); } });
  });
  main.querySelectorAll('[data-a="editar"]').forEach((b) => b.addEventListener('click', () => abrirEditor(ano, mes)));
  main.querySelectorAll('[data-a="editar-cartao"]').forEach((b) => b.addEventListener('click', () => abrirConta(sel)));
  main.querySelectorAll('[data-a="modelo-cartao"]').forEach((b) => b.addEventListener('click', () => abrirModeloCartao(sel)));
  main.querySelectorAll('.detalhe-cartao .lanc').forEach((b) => b.addEventListener('click', () => {
    abrirLancamento(S.data.lancamentos.find((x) => x.id === b.dataset.id), { ano, mes });
  }));
  // Gráfico dos últimos 12 meses do cartão escolhido
  const canvas = main.querySelector('#g-cartao');
  if (canvas && window.Chart) {
    const meses12 = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(ano, mes - 1 - i, 1);
      const x = linhaMes(d.getFullYear(), d.getMonth() + 1, map, todas);
      meses12.push({ rotulo: `${MESES_CURTO[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`, v: valor(sel, d.getFullYear(), d.getMonth() + 1, x) });
    }
    const cor = corCat(sel);
    S.charts.push(new Chart(canvas, {
      type: 'bar',
      data: { labels: meses12.map((x) => x.rotulo), datasets: [{ label: sel.banco || sel.nome, data: meses12.map((x) => x.v), backgroundColor: meses12.map((_, i) => (i === 11 ? cor : cor + '88')), borderRadius: 6, maxBarThickness: 34 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtBRL(c.parsed.y) } } },
        scales: { x: { grid: { display: false }, ticks: { color: cssVar('--muted') } }, y: { grid: { color: cssVar('--border') }, ticks: { color: cssVar('--muted'), callback: (v) => v.toLocaleString('pt-BR') } } },
      },
    }));
  }
}

/* ========================================================== categorias
   Como no Minhas Finanças: abas Despesas / Receitas / Contas; à esquerda as categorias
   com o total do mês, à direita as subcategorias da escolhida; "Detalhes da categoria" em janela. */
const ABAS_CAT = { despesas: 'Despesas', receitas: 'Receitas', contas: 'Contas' };
function renderCategorias(main, ano, mes, aba = 'despesas') {
  if (!ABAS_CAT[aba]) aba = 'despesas';
  const pre = `${ano}-${pad2(mes)}`;
  const tipo = aba === 'receitas' ? 'receita' : 'despesa';
  const doTipo = (l) => (tipo === 'receita' ? l.destino === 'receita' || l.destino === 'rendimento' : l.destino === 'despesa');
  const doMes = S.data.lancamentos.filter((l) => String(l.data).startsWith(pre) && doTipo(l));
  const totalDe = (c, ls = doMes) => ls.filter((l) => l.classe_id === c.id || classePorId(l.classe_id)?.pai_id === c.id).reduce((s, l) => s + valorLiq(l), 0);
  const verArq = !!S.verArquivadas;
  const visivel = (c) => verArq || c.ativo !== false;
  const raizes = classes().filter((c) => tipoDaClasse(c) === tipo && !c.pai_id && visivel(c)).sort((a, b) => a.nome.localeCompare(b.nome));
  const nArq = S.data.classes.filter((c) => tipoDaClasse(c) === tipo && c.ativo === false).length;
  const sel = raizes.find((c) => c.id === S.catSel) || raizes[0];
  const subs = sel ? classes().filter((c) => c.pai_id === sel.id && visivel(c)).sort((a, b) => a.nome.localeCompare(b.nome)) : [];
  const total = doMes.reduce((s, l) => s + valorLiq(l), 0);
  const acoes = (c) => `<span class="mf-acoes">
      <button type="button" class="mf-ic" data-ver="${c.id}" title="Ver as transações" aria-label="Ver as transações de ${esc(c.nome)}">${ICON.lista}</button>
      <button type="button" class="mf-ic" data-det="${c.id}" title="Detalhes da categoria" aria-label="Detalhes de ${esc(c.nome)}">${ICON.grafico}</button>
      <button type="button" class="mf-ic" data-editar="${c.id}" title="Editar: nome, ícone, cor, lado" aria-label="Editar ${esc(c.nome)}">${ICON.pontos}</button></span>`;

  let corpo;
  if (aba === 'contas') {
    const contas = contasBancarias();
    const grupos = Object.entries(SUBTIPOS).map(([k, nome]) => ({ k, nome, contas: contas.filter((c) => (c.subtipo || 'corrente') === k) })).filter((g) => g.contas.length);
    const saldo = (c) => saldoConta(c, isoFim(ano, mes));
    corpo = `<section class="card mf-tabela-card">
      <div class="tabela-wrap"><table class="tabela mf-tabela">
        <thead><tr><th>Nome</th><th class="num">Contas</th><th class="num">Saldo</th></tr></thead>
        <tbody>${grupos.map((g) => `<tr><td><span class="conta-nome"><span class="ic-cat" style="--cor:var(--accent)">${ICON.banco}</span><span>${esc(g.nome)}<small>${g.contas.map((c) => esc(c.nome)).join(', ')}</small></span></span></td>
          <td class="num">${g.contas.length}</td><td class="num"><b>${fmtBRL(g.contas.reduce((s, c) => s + saldo(c), 0))}</b></td></tr>`).join('')}</tbody>
      </table></div>
      ${!grupos.length ? `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>Nenhuma conta cadastrada.</span></div>` : ''}
    </section>
    <div class="mf-rodape"><span>Tipos de conta (${grupos.length})</span><span class="total">Total: <b>${fmtBRL(contas.reduce((s, c) => s + saldo(c), 0))}</b></span></div>`;
  } else {
    corpo = `<div class="mf-cat-grid">
      <section class="card mf-tabela-card">
        <div class="tabela-wrap"><table class="tabela mf-tabela">
          <thead><tr><th>Nome</th><th class="num">Total</th><th class="acoes-col">Ações</th></tr></thead>
          <tbody>${raizes.map((c) => `<tr class="clicavel ${c.id === sel?.id ? 'selecionada' : ''}" data-sel="${c.id}" tabindex="0">
            <td><span class="conta-nome">${iconeCat(c)}<span>${esc(c.nome)}${c.ativo === false ? ' <span class="tag">arquivada</span>' : ''}</span></span></td>
            <td class="num">${fmtBRL(totalDe(c))}</td><td class="acoes-col">${acoes(c)}</td></tr>`).join('')}</tbody>
        </table></div>
        ${!raizes.length ? `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>Nenhuma categoria de ${tipo === 'receita' ? 'receita' : 'gasto'}.</span><button type="button" class="btn primario" data-a="sugeridas" data-tipo="${tipo}">${mi('auto_awesome')}<span>Usar o modelo da família</span></button></div>` : ''}
        <div class="mf-tab-pe"><span>Categorias (${raizes.length})${nArq ? ` · <button type="button" class="link-btn" data-a="ver-arq">${verArq ? 'esconder arquivadas' : `ver arquivadas (${nArq})`}</button>` : ''}</span><span>Total: <b>${fmtBRL(total)}</b></span></div>
      </section>
      <section class="card mf-tabela-card">
        <div class="mf-cab"><h2>${sel ? `Subcategorias de ${esc(sel.nome)}` : 'Subcategorias'}</h2>
          ${sel ? `<button type="button" class="btn mf-btn-sub" data-a="nova-sub">${ICON.mais}<span>Nova subcategoria</span></button>` : ''}</div>
        ${subs.length ? `<div class="tabela-wrap"><table class="tabela mf-tabela">
          <thead><tr><th>Nome</th><th class="num">Total</th><th class="acoes-col">Ações</th></tr></thead>
          <tbody>${subs.map((c) => `<tr><td><span class="conta-nome">${iconeCat(c)}<span>${esc(c.nome)}${c.ativo === false ? ' <span class="tag">arquivada</span>' : ''}</span></span></td>
            <td class="num">${fmtBRL(doMes.filter((l) => l.classe_id === c.id).reduce((s, l) => s + valorLiq(l), 0))}</td><td class="acoes-col">${acoes(c)}</td></tr>`).join('')}</tbody>
        </table></div>` : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>${sel ? 'Esta categoria não tem subcategorias.' : 'Escolha uma categoria.'}</span></div>`}
        <div class="mf-tab-pe"><span>Subcategorias (${subs.length})</span><span>Total: <b>${fmtBRL(sel ? subs.reduce((s, c) => s + doMes.filter((l) => l.classe_id === c.id).reduce((x, l) => x + valorLiq(l), 0), 0) : 0)}</b></span></div>
      </section>
    </div>`;
  }

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/categorias', `${aba !== 'contas' ? `<button type="button" class="btn" data-a="sugeridas" data-tipo="${tipo}" title="Cria o que faltar do modelo da família; não duplica nem apaga nada">${mi('auto_awesome')}<span>Completar com o modelo</span></button>` : ''}${aba !== 'contas' ? `<button type="button" class="btn primario" data-a="nova-cat">${ICON.mais}<span>Nova categoria</span></button>` : '<a class="btn primario" href="#/contas">Ver contas</a>'}`, `/${aba}`)}
    <nav class="mf-abas" role="tablist">${Object.entries(ABAS_CAT).map(([k, n]) => `<a role="tab" href="#/categorias/${ano}/${mes}/${k}" class="${aba === k ? 'ativo' : ''} ${k === 'contas' ? 'outros' : k}" aria-selected="${aba === k}">${n}</a>`).join('')}</nav>
    ${corpo}`;

  bindSemClasses(main);
  main.querySelectorAll('tr[data-sel]').forEach((tr) => {
    const escolher = () => { S.catSel = tr.dataset.sel; render(); };
    tr.addEventListener('click', (e) => { if (!e.target.closest('button, a')) escolher(); });
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === tr) escolher(); });
  });
  main.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => {
    S.filtroTrans = { ...(S.filtroTrans || { busca: '', conta: '', escopo: 'todos' }), classe: b.dataset.ver };
    location.hash = `#/lancamentos/${ano}/${mes}/${tipo === 'receita' ? 'receitas' : 'despesas'}`;
  }));
  main.querySelectorAll('[data-det]').forEach((b) => b.addEventListener('click', () => abrirDetalhesCategoria(classePorId(b.dataset.det), ano, mes)));
  main.querySelector('[data-a="nova-sub"]')?.addEventListener('click', () => editarCategoria({ tipo, paiId: sel.id }));
  main.querySelector('[data-a="nova-cat"]')?.addEventListener('click', () => editarCategoria({ tipo }));
  main.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => editarCategoria({ classe: classePorId(b.dataset.editar) })));
  main.querySelector('[data-a="ver-arq"]')?.addEventListener('click', () => { S.verArquivadas = !S.verArquivadas; render(); });
}

/** Janela "Detalhes da categoria": números do mês, do ano e a evolução dos últimos 6 meses. */
function abrirDetalhesCategoria(c, ano, mes) {
  if (!c) return;
  const tipo = tipoDaClasse(c);
  const daCat = (l) => (tipo === 'receita' ? l.destino === 'receita' || l.destino === 'rendimento' : l.destino === 'despesa')
    && (l.classe_id === c.id || classePorId(l.classe_id)?.pai_id === c.id);
  const dlg = document.createElement('dialog');
  dlg.className = 'editor mf-det';
  const desenhar = () => {
    const pre = `${ano}-${pad2(mes)}`;
    const hoje = isoHoje();
    const doMes = S.data.lancamentos.filter((l) => daCat(l) && l.data.startsWith(pre));
    const realizado = doMes.filter((l) => l.data <= hoje).reduce((s, l) => s + valorLiq(l), 0);
    const pendente = doMes.filter((l) => l.data > hoje).reduce((s, l) => s + valorLiq(l), 0);
    const noAno = S.data.lancamentos.filter((l) => daCat(l) && l.data.startsWith(`${ano}-`) && l.data <= hoje).reduce((s, l) => s + valorLiq(l), 0);
    const diasMes = new Date(ano, mes, 0).getDate();
    const ehAtual = hoje.startsWith(pre);
    const diasCorridos = ehAtual ? Number(hoje.slice(8, 10)) : hoje > pre ? diasMes : 0;
    const mediaDia = diasCorridos ? realizado / diasCorridos : 0;
    const projecao = ehAtual ? mediaDia * diasMes : realizado;
    const maior = [...doMes].filter((l) => valorLiq(l) > 0).sort((a, b) => b.valor - a.valor)[0]; // estorno não é "maior despesa"
    const seis = Array.from({ length: 6 }, (_, i) => { const d = new Date(ano, mes - 6 + i, 1); const p = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; return S.data.lancamentos.filter((l) => daCat(l) && l.data.startsWith(p)).reduce((s, l) => s + valorLiq(l), 0); });
    const total6 = seis.reduce((s, v) => s + v, 0);
    const item = (ic, titulo, valor, texto) => `<div class="mf-det-item"><span class="mf-det-ic">${ic}</span><div><small>${titulo}</small><b>${valor}</b><p>${texto}</p></div></div>`;
    dlg.innerHTML = `<form method="dialog">
      <header class="mf-det-cab"><button type="button" class="mf-ic" data-a="fechar" aria-label="Fechar">${ICON.fechar}</button><h2>Detalhes da categoria</h2><span></span></header>
      <div class="corpo">
        <div class="mf-det-mes"><button type="button" class="mf-ic" data-mes="-1" aria-label="Mês anterior">‹</button><b>${MESES[mes - 1]} ${ano}</b><button type="button" class="mf-ic" data-mes="1" aria-label="Próximo mês">›</button></div>
        <div class="mf-det-nome">${iconeCat(c)}<b>${esc(nomeClasse(c))}</b></div>
        <div class="mf-det-grade">
          ${item(ICON.check, 'Total realizado no mês', fmtBRL(realizado), 'Valor já efetivado nesta categoria no mês.')}
          ${item(ICON.relogio, 'Valores pendentes no mês', fmtBRL(pendente), 'Lançamentos com data futura neste mês.')}
          ${item(ICON.calendario, 'Total realizado no ano', fmtBRL(noAno), `De janeiro até hoje, em ${ano}.`)}
          ${item(ICON.ano, 'Média diária realizada', fmtBRL(mediaDia), diasCorridos ? `Total dividido pelos ${diasCorridos} dias corridos do mês.` : 'O mês ainda não começou.')}
          ${item(ICON.grafico, 'Projeção até o fim do mês', fmtBRL(projecao), ehAtual ? 'Pela média diária até hoje; pode mudar ao longo do mês.' : 'Mês já fechado: igual ao realizado.')}
          ${item(ICON.lista, `Maior ${tipo === 'receita' ? 'receita' : 'despesa'} do mês`, maior ? fmtBRL(maior.valor) : '—', maior ? `${esc(maior.descricao)} · ${fmtDia(maior.data)}` : 'Nada lançado neste mês.')}
        </div>
        <div class="mf-det-evol"><b>Evolução dos valores realizados</b>
          <div class="mf-det-evol-n"><div><small>Últimos 6 meses</small><strong>${fmtBRL(total6)}</strong></div><div><small>Média mensal</small><strong>${fmtBRL(total6 / 6)}</strong></div></div>
          <div class="canvas-box pequeno"><canvas id="g-det-cat"></canvas></div>
        </div>
      </div>
    </form>`;
    dlg.querySelector('[data-a="fechar"]').addEventListener('click', () => { dlg.close(); dlg.remove(); });
    dlg.querySelectorAll('[data-mes]').forEach((b) => b.addEventListener('click', () => {
      const d = new Date(ano, mes - 1 + Number(b.dataset.mes), 1);
      ano = d.getFullYear(); mes = d.getMonth() + 1;
      grafico?.destroy();
      desenhar();
    }));
    let grafico = null;
    if (window.Chart) {
      const rot = Array.from({ length: 6 }, (_, i) => { const d = new Date(ano, mes - 6 + i, 1); return `${MESES_CURTO[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`; });
      grafico = new Chart(dlg.querySelector('#g-det-cat'), {
        type: 'bar',
        data: { labels: rot, datasets: [{ data: seis, backgroundColor: c.cor || cssVar('--accent'), borderRadius: 999, borderSkipped: false, maxBarThickness: 18 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (x) => fmtBRL(x.parsed.y) } } },
          scales: { x: { grid: { display: false }, ticks: { color: cssVar('--muted') } }, y: { grid: { color: cssVar('--border') }, border: { display: false }, ticks: { color: cssVar('--muted') } } } },
      });
    }
    dlg.addEventListener('close', () => grafico?.destroy(), { once: true });
  };
  document.body.appendChild(dlg);
  desenhar();
  dlg.addEventListener('cancel', () => dlg.remove());
  dlg.showModal();
}

/* =========================================================== gráficos */
const PERIODOS_GRAF = { mes: 'Mês', '12m': '12 meses', ano: 'Ano' };
const COR_PESSOAL = '#14b8a6', COR_EMPRESA = '#6366f1';

/** Meses do período escolhido: o mês, os 12 até ele, ou o ano inteiro. */
function mesesDoPeriodo(ano, mes, per) {
  if (per === 'mes') return [{ ano, mes }];
  if (per === 'ano') return Array.from({ length: 12 }, (_, i) => ({ ano, mes: i + 1 }));
  return Array.from({ length: 12 }, (_, i) => { const d = new Date(ano, mes - 12 + i, 1); return { ano: d.getFullYear(), mes: d.getMonth() + 1 }; });
}
const rotuloMesCurto = (p) => `${MESES_CURTO[p.mes - 1]}/${String(p.ano).slice(2)}`;

/** Agrupa valores por categoria principal; acima de 8 fatias, o resto vira "Outras". */
function fatiasPorCategoria(lancs) {
  const m = new Map();
  for (const l of lancs) {
    const c = raizClasse(classePorId(l.classe_id));
    const k = c?.id || '';
    const x = m.get(k) || { c, nome: c?.nome || 'Sem categoria', cor: c?.cor || '#94a3b8', v: 0 };
    x.v += valorLiq(l);
    m.set(k, x);
  }
  // categoria que fechou em zero ou negativa (só estorno no período) não vira fatia da rosca
  const lista = [...m.values()].filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  if (lista.length <= 8) return distinguir(lista);
  const resto = lista.slice(7);
  return distinguir([...lista.slice(0, 7), { nome: `Outras (${resto.length})`, cor: '#64748b', v: resto.reduce((s, x) => s + x.v, 0) }]);
}

/** Lista "Por categoria" dos Gráficos: cada categoria abre as subcategorias e as transações. */
function blocoPorCategoria(lancPer, periodo, per) {
  const tipo = S.grafTipo === 'receita' ? 'receita' : 'despesa';
  const esc0 = S.grafEscopo || 'todos';
  const forma0 = tipo === 'despesa' ? S.grafForma || 'todas' : 'todas'; // débito × crédito é sobre gastos
  const ehDoTipo = (l) => (tipo === 'receita' ? l.destino === 'receita' || l.destino === 'rendimento' : l.destino === 'despesa');
  const lista = lancPer.filter(ehDoTipo).filter((l) => esc0 === 'todos' || l.escopo === esc0).filter((l) => forma0 === 'todas' || formaDe(l) === forma0);
  const total = lista.reduce((s, l) => s + valorLiq(l), 0);
  const palavra = (n) => (tipo === 'receita' ? (n === 1 ? 'receita' : 'receitas') : (n === 1 ? 'gasto' : 'gastos'));
  const grupos = new Map();
  for (const l of lista) {
    const k = raizClasse(classePorId(l.classe_id))?.id || '';
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(l);
  }
  const linhas = [...grupos.entries()].map(([id, ls]) => {
    const c = classePorId(id);
    const subs = new Map();
    for (const l of ls) {
      const sc = classePorId(l.classe_id);
      const sk = sc && sc.pai_id ? sc.id : '';
      subs.set(sk, (subs.get(sk) || 0) + valorLiq(l));
    }
    const subLista = [...subs.entries()].filter(() => subs.size > 1 || !subs.has(''))
      .map(([sid, v]) => ({ sub: !!sid, nome: sid ? classePorId(sid).nome : `${c?.nome || ''} (geral)`, cor: sid ? classePorId(sid).cor : c?.cor, v }))
      .sort((a, b) => b.v - a.v);
    return { id, nome: c?.nome || 'Sem categoria', cor: c?.cor || '#cbd5e1', ls, subLista, total: ls.reduce((s, l) => s + valorLiq(l), 0) };
  }).sort((a, b) => (a.id === '') - (b.id === '') || b.total - a.total);
  const maior = Math.max(1, ...linhas.map((x) => x.total));
  const catPorId = new Map(S.data.categorias.map((c) => [c.id, c]));
  const semCat = lista.filter((l) => !l.classe_id).length;
  const temClasses = S.data.classes.some((c) => tipoDaClasse(c) === tipo);
  const ultimo = periodo[periodo.length - 1];

  const tabela = per !== 'mes' && linhas.length ? `
    <details class="ver-numeros"><summary>Ver mês a mês</summary>
      <div class="tabela-wrap"><table class="tabela">
        <thead><tr><th>Categoria</th>${periodo.map((p) => `<th>${rotuloMesCurto(p)}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${linhas.map((x) => `<tr><th><span class="dot" style="background:${x.cor}"></span> ${esc(x.nome)}</th>
          ${periodo.map((p) => { const v = x.ls.filter((l) => l.data.startsWith(`${p.ano}-${pad2(p.mes)}`)).reduce((s, l) => s + valorLiq(l), 0); return `<td>${v ? fmtNum(v) : ''}</td>`; }).join('')}
          <td><b>${fmtNum(x.total)}</b></td></tr>`).join('')}</tbody>
      </table></div>
    </details>` : '';

  return `<section class="card por-categoria">
    <div class="card-cab"><div><h2>Por categoria</h2><p class="sub">Toque numa categoria para ver as subcategorias e cada transação.</p></div></div>
    <div class="filtros-lanc">
      <div class="seg" role="group" aria-label="Gastos ou receitas">${Object.entries(TIPOS_CLASSE).map(([k, t]) =>
        `<button data-graf-tipo="${k}" class="${tipo === k ? 'ativo' : ''}" aria-pressed="${tipo === k}">${t}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Pessoal ou empresa">${[['todos', 'Tudo'], ['pessoal', 'Pessoal'], ['empresa', 'Empresa']].map(([v, t]) =>
        `<button data-graf-escopo="${v}" class="${esc0 === v ? 'ativo' : ''}" aria-pressed="${esc0 === v}">${t}</button>`).join('')}</div>
      ${tipo === 'despesa' ? `<div class="seg" role="group" aria-label="Débito ou crédito">${[['todas', 'Débito e crédito'], ['debito', 'Débito'], ['credito', 'Crédito']].map(([v, t]) =>
        `<button data-graf-forma="${v}" class="${forma0 === v ? 'ativo' : ''}" aria-pressed="${forma0 === v}">${t}</button>`).join('')}</div>` : ''}
      <span class="sub">Total <b>${fmtBRL(total)}</b>${semCat ? ` · <a href="#/classificar/${ultimo.ano}/${ultimo.mes}" data-ir-classificar="${tipo}">${semCat} sem categoria — classificar</a>` : ''}</span>
    </div>
    ${!temClasses ? cardSemClasses(tipo) : ''}
    ${!linhas.length ? `<p class="sub">Nenhum${tipo === 'receita' ? 'a receita' : ' gasto'} no período.</p>` : linhas.map((x) => `
      <details class="cat-item">
        <summary>
          <span class="dot" style="background:${x.cor}"></span>
          <span class="cat-nome">${esc(x.nome)}<small>${x.ls.length} ${palavra(x.ls.length)}${(() => { const n = x.subLista.filter((s) => s.sub).length; return n ? ` · ${n} ${n === 1 ? 'subcategoria' : 'subcategorias'}` : ''; })()}</small></span>
          <span class="cat-barra"><i style="width:${pctBarra(x.total, maior)}%;background:${x.cor}"></i></span>
          <span class="cat-valor"><b>${fmtBRL(x.total)}</b><small>${pctTexto(x.total, linhas.reduce((t, y) => t + Math.max(0, y.total), 0))}</small></span>
        </summary>
        ${x.subLista.length ? `<div class="subcats">${x.subLista.map((s) => `<div class="subcat"><span class="dot" style="background:${s.cor}"></span><span>${esc(s.nome)}</span>
          <span class="cat-barra"><i style="width:${pctBarra(s.v, x.total)}%;background:${s.cor}"></i></span><b>${fmtBRL(s.v)}</b></div>`).join('')}</div>` : ''}
        <div class="cat-lista">
          ${[...x.ls].sort((a, b) => b.data.localeCompare(a.data)).map((l) => `
            <button class="lanc" data-lanc="${l.id}">
              <span class="lanc-txt"><b>${esc(l.descricao)}</b>
                <small>${tipo === 'despesa' ? `<span class="tag-forma mini ${formaDe(l)}">${FORMAS[formaDe(l)]}</span>` : ''}${fmtDia(l.data)} · ${classePorId(l.classe_id)?.pai_id ? esc(classePorId(l.classe_id).nome) + ' · ' : ''}${esc(catPorId.get(l.categoria_id)?.nome || l.conta || '')} · <span class="tag ${l.escopo === 'empresa' ? 'empresa' : ''}">${LADO[l.escopo] || 'Pessoal'}</span></small></span>
              <span class="lanc-valor ${valorLiq(l) < 0 ? 'pos' : ''}">${valorLiq(l) < 0 ? '+ ' : ''}${fmtBRL(l.valor)}</span>
            </button>`).join('')}
        </div>
      </details>`).join('')}
    ${tabela}
  </section>`;
}

function bindPorCategoria(main) {
  bindSemClasses(main);
  main.querySelectorAll('[data-graf-tipo]').forEach((b) => b.addEventListener('click', () => { S.grafTipo = b.dataset.grafTipo; render(); }));
  main.querySelectorAll('[data-graf-escopo]').forEach((b) => b.addEventListener('click', () => { S.grafEscopo = b.dataset.grafEscopo; render(); }));
  main.querySelectorAll('[data-graf-forma]').forEach((b) => b.addEventListener('click', () => { S.grafForma = b.dataset.grafForma; render(); }));
  main.querySelector('[data-ir-classificar]')?.addEventListener('click', (e) => { S.classTipo = e.currentTarget.dataset.irClassificar; });
  main.querySelectorAll('.por-categoria [data-lanc]').forEach((b) => b.addEventListener('click', () => {
    const l = S.data.lancamentos.find((x) => x.id === b.dataset.lanc);
    const [a, m] = l.data.split('-').map(Number);
    abrirLancamento(l, { ano: a, mes: m });
  }));
}

/* Gráficos no estilo do Minhas Finanças (modo controle): abas Despesas, Receitas e Outros */
const ABAS_GRAF = { despesas: 'Despesas', receitas: 'Receitas', outros: 'Outros' };
function renderGraficosMF(main, ano, mes, aba = 'despesas') {
  if (!ABAS_GRAF[aba]) aba = 'despesas';
  S.grafTipo = aba === 'receitas' ? 'receita' : 'despesa'; // o detalhe por categoria segue a aba
  const per = PERIODOS_GRAF[S.grafPer] ? S.grafPer : 'mes';
  const periodo = mesesDoPeriodo(ano, mes, per);
  const meses12 = mesesDoPeriodo(ano, mes, per === 'ano' ? 'ano' : '12m');
  const chaves = new Set(periodo.map((p) => `${p.ano}-${pad2(p.mes)}`));
  const lancPer = S.data.lancamentos.filter((l) => chaves.has(String(l.data).slice(0, 7)));
  const nomePer = per === 'mes' ? MESES[mes - 1].toLowerCase() : per === 'ano' ? String(ano) : 'últimos 12 meses';
  const ehRec = (l) => l.destino === 'receita' || l.destino === 'rendimento';
  const desp = lancPer.filter((l) => l.destino === 'despesa');
  const rec = lancPer.filter(ehRec);
  const soma = (ls) => ls.reduce((s, l) => s + valorLiq(l), 0);
  const cab = (titulo, sub = '') => `<div class="mf-cab"><div><h2>${titulo}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`;
  const vazio = (txt) => `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>${txt}</span></div>`;
  const legIcones = (fatias) => `<ul class="mf-leg-cat">${fatias.slice(0, 8).map((f) => `<li title="${esc(f.nome)}: ${fmtBRL(f.v)}">${iconeCat(f.c, 'mini', f.cor)}<span>${esc(f.nome)}</span></li>`).join('')}</ul>`;
  const listaLado = (itens, total) => `<div class="mf-lado-lista">${itens.map((x) => `<div class="mf-lado-item"><i class="ponto" style="background:${x.cor}"></i><span>${x.nome}</span><b>${fmtBRL(x.v)}</b><small>${pctTexto(x.v, total)}</small></div>`).join('')}</div>`;
  const doisLados = (ls) => {
    const cartao = soma(ls.filter((l) => contaPorId(l.categoria_id)?.tipo === 'credito'));
    return [{ nome: 'Débito (contas)', cor: cssVar('--cor-azul'), v: soma(ls) - cartao }, { nome: 'Crédito (cartões)', cor: cssVar('--cor-roxo'), v: cartao }].filter((x) => x.v > 0);
  };

  // abas Despesas e Receitas
  const blocosTipo = (ls, tipo) => {
    const fat = fatiasPorCategoria(ls);
    const total = soma(ls);
    const rotulo = tipo === 'despesa' ? 'Despesas' : 'Receitas';
    const top = fat.slice(0, 5);
    const somaTop = top.reduce((s, f) => s + f.v, 0);
    const recs = dadosRecorrencia(ls).filter((x) => x.v > 0);
    const dc = doisLados(ls);
    // % sobre as fatias positivas: um estorno isolado noutra categoria não leva o % acima de 100
    const somaPos = (d) => d.reduce((s, x) => s + Math.max(0, x.v), 0);
    const nada = `Nenhuma ${tipo} no período.`;
    const roscaCard = (id, titulo, sub, dados, extra) => `<section class="card">${cab(titulo, sub)}
      ${dados.length ? `<div class="rosca mf-rosca"><canvas id="${id}"></canvas><div class="rosca-centro"><strong>${fmtBRL(total)}</strong><span>Total</span></div></div>${extra}` : vazio(nada)}</section>`;
    return `<div class="graf-duplo">
      <section class="card">${cab('Ranking categorias', `${rotulo} · ${esc(nomePer)}`)}
        ${top.length ? `<div class="canvas-box" style="height:${Math.max(150, top.length * 42 + 30)}px"><canvas id="g-rank"></canvas></div>
          <p class="hint">Essas categorias somam ${fmtBRL(somaTop)}: ${pctTexto(somaTop, somaPos(fat))} do total de ${fmtBRL(total)}.</p>` : vazio(nada)}
      </section>
      ${roscaCard('g-cat', `${rotulo} por categoria`, esc(nomePer), fat, legIcones(fat))}
      ${roscaCard('g-recor', `${rotulo} por recorrência`, 'Fixas, parceladas e variáveis', recs, listaLado(recs, somaPos(recs)))}
      ${roscaCard('g-dc', `${rotulo} débito × crédito`, 'Direto da conta ou no cartão', dc, listaLado(dc, somaPos(dc)))}
      <section class="card">${cab(`Evolução das ${rotulo.toLowerCase()}`, 'Últimos 7 dias')}
        <div class="canvas-box mf-evol-box"><canvas id="g-7d"></canvas></div>
        <div class="mf-evol-leg"><span class="${tipo === 'despesa' ? 'neg' : 'pos'}">Diário</span><span class="azul">Acumulado no mês</span></div>
      </section>
      <section class="card">${cab('Últimos 12 meses', `${per === 'ano' ? `Cada mês de ${ano}` : ''}${tipo === 'despesa' ? `${per === 'ano' ? ' · ' : ''}débito e crédito empilhados` : ''}`)}
        <div class="canvas-box mf-evol-box"><canvas id="g-12m"></canvas></div>
        ${tipo === 'despesa' ? '<div class="mf-evol-leg"><span class="tag-forma mini debito">Débito (contas)</span><span class="tag-forma mini credito">Crédito (cartões)</span></div>' : ''}
      </section>
    </div>
    <section class="card">${cab(`Detalhe das ${rotulo.toLowerCase()} por categoria`, 'Clique numa categoria para abrir as subcategorias e as transações.')}
      ${blocoPorCategoria(lancPer, periodo, per)}</section>`;
  };

  // aba Outros: saúde financeira, fluxo de caixa, contas, pessoal × empresa
  const contas = contasBancarias();
  const p0 = periodo[0], pN = periodo[periodo.length - 1];
  const antIni = anterior(p0.ano, p0.mes);
  const sIni = contas.reduce((s, c) => s + saldoConta(c, isoFim(antIni.ano, antIni.mes), true), 0);
  const sFim = contas.reduce((s, c) => s + saldoConta(c, isoFim(pN.ano, pN.mes)), 0);
  const totRec = soma(rec), totDesp = soma(desp);
  const saude = aba === 'outros' ? saudeFinanceira(ano, mes) : null;
  const blocosOutros = () => `<div class="graf-duplo">
      <section class="card">${cab('Saúde financeira', 'Últimos 3 meses')}
        <div class="mf-saude-topo"><div class="mf-nota ${saude.cls}"><strong>${saude.nota}</strong><small>de 100</small></div>
          <div><span class="mf-tag ${saude.cls === 'boa' ? 'ok' : 'ruim'}">${saude.rotulo}</span><p class="sub">${saude.resumo}</p></div></div>
        <div class="canvas-box" style="height:250px"><canvas id="g-saude"></canvas></div>
        <div class="mf-destaque"><span class="mf-destaque-ic">${ICON.grafico}</span><div><small>Destaque</small><b>${saude.destaque.titulo}</b><p>${saude.destaque.texto}</p></div></div>
      </section>
      <section class="card">${cab('Fluxo de caixa', esc(nomePer))}
        <div class="canvas-box" style="height:230px"><canvas id="g-fluxo"></canvas></div>
        <dl class="mf-fluxo-tab">
          <div><dt><i class="ponto azul"></i> Saldo inicial</dt><dd>${fmtBRL(sIni)}</dd></div>
          <div><dt><i class="ponto pos"></i> Entradas</dt><dd>${fmtBRL(totRec)}</dd></div>
          <div><dt><i class="ponto neg"></i> Saídas</dt><dd>${fmtBRL(totDesp)}</dd></div>
          <div class="destaque"><dt>Saldo no fim</dt><dd>${fmtBRL(sFim)}</dd></div>
        </dl>
      </section>
      <section class="card">${cab('Ranking das contas', 'Saldo de cada conta no fim do período')}
        ${contas.length ? `<div class="canvas-box" style="height:${Math.max(150, contas.length * 46 + 30)}px"><canvas id="g-contas-rank"></canvas></div>` : vazio('Nenhuma conta cadastrada.')}
      </section>
      <section class="card">${cab('Pessoal e empresa', 'Despesas de cada mês, separadas pelo lado')}
        <div class="canvas-box mf-evol-box"><canvas id="g-lado"></canvas></div></section>
    </div>`;

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/graficos', `<div class="seg" role="group" aria-label="Período">${Object.entries(PERIODOS_GRAF).map(([k, t]) =>
      `<button data-per="${k}" class="${per === k ? 'ativo' : ''}" aria-pressed="${per === k}">${t}</button>`).join('')}</div>`, `/${aba}`)}
    <nav class="mf-abas" role="tablist">${Object.entries(ABAS_GRAF).map(([k, n]) => `<a role="tab" href="#/graficos/${ano}/${mes}/${k}" class="${aba === k ? 'ativo' : ''} ${k}" aria-selected="${aba === k}">${n}</a>`).join('')}</nav>
    ${aba === 'outros' ? blocosOutros() : blocosTipo(aba === 'receitas' ? rec : desp, aba === 'receitas' ? 'receita' : 'despesa')}`;

  main.querySelectorAll('[data-per]').forEach((b) => b.addEventListener('click', () => { S.grafPer = b.dataset.per; render(); }));
  // as abas já escolhem despesas ou receitas: o seletor interno do detalhe fica sobrando
  main.querySelectorAll('[data-graf-tipo]').forEach((b) => b.closest('.seg')?.remove());
  if (aba !== 'outros') bindPorCategoria(main);
  if (!window.Chart) return;

  const muted = cssVar('--muted'), borda = cssVar('--border'), sup = cssVar('--surface');
  const novo = (id, cfg) => { const el = main.querySelector('#' + id); if (el) S.charts.push(new Chart(el, cfg)); };
  const curto = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : v.toLocaleString('pt-BR'));
  const eixoY = { grid: { color: borda }, border: { display: false }, ticks: { color: muted, callback: curto } };
  const eixoX = { grid: { display: false }, ticks: { color: muted } };
  const tip = { callbacks: { label: (c) => `${c.dataset.label ? c.dataset.label + ': ' : ''}${fmtBRL(c.parsed.y ?? c.parsed.x ?? c.parsed)}` } };
  const rosca = (id, fatias) => novo(id, {
    type: 'doughnut',
    data: { labels: fatias.map((f) => f.nome), datasets: [{ data: fatias.map((f) => f.v), backgroundColor: fatias.map((f) => f.cor), borderWidth: 2, borderColor: sup, hoverOffset: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` } } } },
  });

  if (aba !== 'outros') {
    const tipo = aba === 'receitas' ? 'receita' : 'despesa';
    const ls = tipo === 'receita' ? rec : desp;
    const fat = fatiasPorCategoria(ls);
    const top = fat.slice(0, 5);
    const total = fat.reduce((s, f) => s + Math.max(0, f.v), 0); // base do %: fatias positivas
    novo('g-rank', {
      type: 'bar',
      data: { labels: top.map((f) => f.nome), datasets: [{ data: top.map((f) => f.v), backgroundColor: top.map((f) => f.cor), borderRadius: 999, borderSkipped: false, maxBarThickness: 26 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${fmtBRL(c.parsed.x)} (${total ? Math.round((c.parsed.x / total) * 100) : 0}%)` } } },
        scales: { x: eixoY, y: { grid: { display: false }, ticks: { color: muted } } } },
    });
    rosca('g-cat', fat);
    rosca('g-recor', dadosRecorrencia(ls).filter((x) => x.v > 0));
    rosca('g-dc', doisLados(ls));
    const hojeIso = isoHoje();
    const ult = new Date(`${hojeIso.startsWith(`${ano}-${pad2(mes)}`) ? hojeIso : isoFim(ano, mes)}T12:00`);
    const dias = Array.from({ length: 7 }, (_, i) => { const d = new Date(ult); d.setDate(d.getDate() - 6 + i); return isoDe(d); });
    const doTipo = (l) => (tipo === 'receita' ? ehRec(l) : l.destino === 'despesa');
    const noDia = (iso) => S.data.lancamentos.filter((l) => doTipo(l) && l.data === iso).reduce((s, l) => s + valorLiq(l), 0);
    const acum = (iso) => S.data.lancamentos.filter((l) => doTipo(l) && l.data.slice(0, 7) === iso.slice(0, 7) && l.data <= iso).reduce((s, l) => s + valorLiq(l), 0);
    const cor = tipo === 'receita' ? cssVar('--c-receita') : cssVar('--c-despesa');
    novo('g-7d', {
      data: { labels: dias.map(fmtDia), datasets: [
        { type: 'bar', label: 'No dia', data: dias.map(noDia), backgroundColor: cor, borderRadius: 6, maxBarThickness: 22, yAxisID: 'y' },
        { type: 'line', label: 'Acumulado', data: dias.map(acum), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), borderWidth: 2, pointRadius: 3, tension: 0.35, yAxisID: 'y2' },
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, tooltip: tip },
        scales: { x: eixoX, y: { ...eixoY, position: 'left' }, y2: { position: 'right', grid: { display: false }, border: { display: false }, ticks: { color: cssVar('--accent'), maxTicksLimit: 5, callback: curto } } } },
    });
    if (tipo === 'despesa') {
      // despesas: débito e crédito empilhados (a soma das duas é o total do mês)
      const porMes = (fm) => meses12.map((p) => { const pre = `${p.ano}-${pad2(p.mes)}`; return S.data.lancamentos.filter((l) => l.destino === 'despesa' && String(l.data).startsWith(pre) && formaDe(l) === fm).reduce((s, l) => s + valorLiq(l), 0); });
      const atual = (p) => p.ano === ano && p.mes === mes;
      const cD = cssVar('--cor-azul'), cC = cssVar('--cor-roxo');
      novo('g-12m', {
        type: 'bar',
        data: { labels: meses12.map(rotuloMesCurto), datasets: [
          { label: 'Débito', data: porMes('debito'), backgroundColor: meses12.map((p) => (atual(p) ? cD : cD + '99')), mesmaCor: true, stack: 'f', maxBarThickness: 18, borderRadius: 4 },
          { label: 'Crédito', data: porMes('credito'), backgroundColor: meses12.map((p) => (atual(p) ? cC : cC + '99')), mesmaCor: true, stack: 'f', maxBarThickness: 18, borderRadius: 4 },
        ] },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, tooltip: tip },
          scales: { x: { ...eixoX, stacked: true }, y: { ...eixoY, stacked: true } } },
      });
    } else {
      novo('g-12m', {
        type: 'bar',
        data: { labels: meses12.map(rotuloMesCurto), datasets: [{ label: 'Receitas', data: meses12.map((p) => totaisControle(p.ano, p.mes).receitas),
          backgroundColor: meses12.map((p) => (p.ano === ano && p.mes === mes ? cor : cor + '99')), mesmaCor: true, borderRadius: 999, borderSkipped: false, maxBarThickness: 16 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: tip }, scales: { x: eixoX, y: eixoY } },
      });
    }
  } else {
    novo('g-saude', {
      type: 'radar',
      data: { labels: saude.dims.map((d) => d.nome), datasets: [{ label: 'Nota', data: saude.dims.map((d) => d.nota), borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent-soft'), pointBackgroundColor: cssVar('--accent'), borderWidth: 2 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${c.parsed.r} de 100` } } },
        scales: { r: { min: 0, max: 100, ticks: { display: false, stepSize: 25 }, grid: { color: borda }, angleLines: { color: borda }, pointLabels: { color: muted, font: { size: 12 } } } } },
    });
    novo('g-fluxo', {
      type: 'bar',
      data: { labels: ['Entradas', 'Saídas', 'Saldo no fim'], datasets: [
        { label: 'Saldo inicial', data: [sIni, 0, 0], backgroundColor: '#2dd4bf77', borderRadius: 6, stack: 's' },
        { label: 'Valor', data: [totRec, totDesp, sFim], backgroundColor: [cssVar('--c-receita'), cssVar('--c-despesa'), cssVar('--accent')], borderRadius: 6, stack: 's' },
      ] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: tip }, scales: { x: { ...eixoX, stacked: true }, y: { ...eixoY, stacked: true } } },
    });
    const ranking = contas.map((c) => ({ c, v: saldoConta(c, isoFim(pN.ano, pN.mes)) })).sort((a, b) => b.v - a.v);
    novo('g-contas-rank', {
      type: 'bar',
      data: { labels: ranking.map((x) => x.c.nome), datasets: [{ data: ranking.map((x) => x.v), backgroundColor: ranking.map((x) => corCat(x.c)), borderRadius: 999, borderSkipped: false, maxBarThickness: 26 }] },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtBRL(c.parsed.x) } } },
        scales: { x: eixoY, y: { grid: { display: false }, ticks: { color: muted } } } },
    });
    const lado = (p, e) => S.data.lancamentos.filter((l) => l.destino === 'despesa' && String(l.data).startsWith(`${p.ano}-${pad2(p.mes)}`) && (e ? l.escopo === 'empresa' : l.escopo !== 'empresa')).reduce((s, l) => s + valorLiq(l), 0);
    novo('g-lado', {
      type: 'bar',
      data: { labels: meses12.map(rotuloMesCurto), datasets: [
        { label: 'Pessoal', data: meses12.map((p) => lado(p, false)), backgroundColor: COR_PESSOAL, borderRadius: 4 },
        { label: 'Empresa', data: meses12.map((p) => lado(p, true)), backgroundColor: COR_EMPRESA, borderRadius: 4 },
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: muted, boxWidth: 10, usePointStyle: true } }, tooltip: tip }, scales: { x: { ...eixoX, stacked: true }, y: { ...eixoY, stacked: true } } },
    });
  }
}

/* Saúde financeira (ideia do Minhas Finanças, com regras simples):
   Economia = quanto da receita sobrou; Planejamento = quanto dos gastos tem categoria;
   Comprometimento = fixas + parcelas sobre a receita; Reserva = meses de gastos que o saldo cobre;
   Crédito = uso do limite dos cartões. Base: os últimos 3 meses (incluindo o escolhido). */
function saudeFinanceira(ano, mes) {
  const meses = [0, 1, 2].map((i) => { const d = new Date(ano, mes - 1 - i, 1); return { ano: d.getFullYear(), mes: d.getMonth() + 1 }; });
  const tot = meses.map((p) => totaisControle(p.ano, p.mes));
  const rec = tot.reduce((s, t) => s + t.receitas, 0), desp = tot.reduce((s, t) => s + t.despesas, 0);
  const lancs = tot.flatMap((t) => t.doMes).filter((l) => l.destino === 'despesa');
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const sobra = rec ? (rec - desp) / rec : 0;
  const comprom = rec ? lancs.filter((l) => ['fixa', 'parcelada'].includes(recorrenciaDe(l))).reduce((s, l) => s + valorLiq(l), 0) / rec : 1;
  const classif = lancs.length ? lancs.filter((l) => l.classe_id).length / lancs.length : 0;
  const saldo = contasBancarias().reduce((s, c) => s + saldoConta(c, isoFim(ano, mes)), 0);
  const mediaDesp = desp / 3 || 0;
  const reservaMeses = mediaDesp ? saldo / mediaDesp : 0;
  const limites = cartoesCredito().map((c) => limiteCartao(c)).filter(Boolean);
  const usoCred = limites.length ? limites.reduce((s, x) => s + x.usado, 0) / limites.reduce((s, x) => s + x.limite, 0) : 0;
  const dims = [
    { nome: 'Economia', nota: clamp(sobra * 250), dica: `sobrou ${Math.round(sobra * 100)}% da receita` },
    { nome: 'Planejamento', nota: clamp(classif * 100), dica: `${Math.round(classif * 100)}% dos gastos estão com categoria` },
    { nome: 'Comprometimento', nota: clamp((1 - comprom / 0.6) * 100), dica: `gastos fixos e parcelas foram ${Math.round(comprom * 100)}% da receita` },
    { nome: 'Reserva', nota: clamp((reservaMeses / 6) * 100), dica: `o saldo das contas cobre ${Math.max(0, reservaMeses).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} meses de gastos` },
    { nome: 'Crédito', nota: clamp((1 - usoCred / 0.8) * 100), dica: limites.length ? `${Math.round(usoCred * 100)}% do limite dos cartões está em uso` : 'nenhum cartão tem limite informado' },
  ];
  const nota = clamp(dims.reduce((s, d) => s + d.nota, 0) / dims.length);
  const pior = [...dims].sort((a, b) => a.nota - b.nota)[0];
  const ruins = dims.filter((d) => d.nota < 50).length;
  return {
    dims, nota,
    rotulo: nota >= 70 ? 'Boa' : nota >= 45 ? 'Precisa de atenção' : 'Precisa melhorar',
    cls: nota >= 70 ? 'boa' : nota >= 45 ? 'media' : 'ruim',
    resumo: ruins ? `${ruins} de ${dims.length} pontos precisam melhorar.` : 'Todos os pontos estão bem.',
    destaque: { titulo: `${pior.nome}: ${pior.nota}/100`, texto: `Nos últimos 3 meses, ${pior.dica}.` },
  };
}

function renderGraficos(main, ano, mes, aba) {
  if (ehControle()) return renderGraficosMF(main, ano, mes, aba);
  const per = PERIODOS_GRAF[S.grafPer] ? S.grafPer : '12m';
  const controle = ehControle();
  const periodo = mesesDoPeriodo(ano, mes, per);
  const meses12 = mesesDoPeriodo(ano, mes, per === 'ano' ? 'ano' : '12m'); // gráficos de evolução: 12 meses ou o ano
  const chaves = new Set(periodo.map((p) => `${p.ano}-${pad2(p.mes)}`));
  const lancPer = S.data.lancamentos.filter((l) => chaves.has(String(l.data).slice(0, 7)));
  const map = indexMeses(efetivos());
  const todas = cats();
  // Receita e despesa de um mês (modo controle: pelas transações; organização: pelos totais do mês)
  const resMes = (p) => {
    if (controle) { const t = totaisControle(p.ano, p.mes); return { r: t.receitas, d: t.despesas }; }
    const l = linhaMes(p.ano, p.mes, map, todas);
    return { r: l.receita ?? 0, d: l.totalDesp ?? 0 };
  };
  const evol = meses12.map((p) => ({ ...p, ...resMes(p) }));
  const totR = periodo.reduce((s, p) => s + resMes(p).r, 0);
  const totD = periodo.reduce((s, p) => s + resMes(p).d, 0);
  const nomePer = per === 'mes' ? MESES[mes - 1].toLowerCase() : per === 'ano' ? String(ano) : `${rotuloMesCurto(periodo[0])} a ${rotuloMesCurto(periodo[11])}`;

  const fatiasD = controle ? fatiasPorCategoria(lancPer.filter((l) => l.destino === 'despesa')) : [];
  const fatiasR = controle ? fatiasPorCategoria(lancPer.filter((l) => l.destino === 'receita' || l.destino === 'rendimento')) : [];
  // Gastos por conta/cartão no período
  const porConta = todas.map((c) => ({ c, v: periodo.reduce((s, p) => s + (linhaMes(p.ano, p.mes, map, todas).desp[c.id] ?? 0), 0) }))
    .filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  // Saldo nas contas no fim de cada mês (só contas com saldo inicial, e só depois da data dele)
  const contasSaldo = controle ? contasBancarias().filter((c) => c.saldo_inicial !== null && c.saldo_inicial !== undefined) : [];
  const temPesEmp = controle && S.data.lancamentos.some((l) => l.destino === 'despesa');

  const legendaRosca = (fatias, total) => `<ul class="leg-rosca">${fatias.map((f) => `<li><i style="background:${f.cor}"></i><span>${esc(f.nome)}</span>
      <b>${fmtBRL(f.v)}</b><small>${total ? Math.round((f.v / total) * 100) : 0}%</small></li>`).join('')}</ul>`;
  const blocoRosca = (id, titulo, sub, fatias, vazio) => {
    const total = fatias.reduce((s, f) => s + f.v, 0);
    return `<section class="card">
      ${tituloCard(titulo, sub)}
      ${fatias.length ? `<div class="graf-rosca"><div class="rosca"><canvas id="${id}"></canvas><div class="rosca-centro"><span>Total</span><strong>${grande(total)}</strong></div></div>
        ${legendaRosca(fatias, total)}</div>` : `<p class="sub">${vazio}</p>`}
    </section>`;
  };

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/graficos', `<div class="seg" role="group" aria-label="Período">${Object.entries(PERIODOS_GRAF).map(([k, t]) =>
      `<button data-per="${k}" class="${per === k ? 'ativo' : ''}" aria-pressed="${per === k}">${t}</button>`).join('')}</div>`)}

    <section class="mini-kpis">
      <div class="card"><span>Receitas · ${esc(nomePer)}</span><strong class="pos">${fmtBRL(totR)}</strong></div>
      <div class="card"><span>Despesas · ${esc(nomePer)}</span><strong class="neg">${fmtBRL(totD)}</strong></div>
      <div class="card"><span>Resultado</span><strong class="${cls(totR - totD)}">${fmtBRL(totR - totD)}</strong></div>
      <div class="card"><span>Gasto / receita</span><strong>${totR ? fmtPct(totD / totR) : '—'}</strong></div>
    </section>

    <section class="card grafico">
      ${tituloCard('Receitas e despesas', `${per === 'ano' ? `Cada mês de ${ano}` : 'Os últimos 12 meses'}. Passe o mouse (ou toque) numa barra para ver os valores.`, 'grafico')}
      <div class="canvas-box"><canvas id="g-evol"></canvas></div>
      <details class="ver-numeros"><summary>Ver os números</summary>
        <div class="tabela-wrap"><table class="tabela">
          <thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Resultado</th></tr></thead>
          <tbody>${evol.map((x) => `<tr><th>${rotuloMesCurto(x)}</th><td>${fmtNum(x.r)}</td><td>${fmtNum(x.d)}</td><td class="${cls(x.r - x.d)}">${fmtNum(x.r - x.d)}</td></tr>`).join('')}</tbody>
        </table></div>
      </details>
    </section>

    ${controle ? `<div class="graf-duplo">
      ${blocoRosca('g-desp', 'Despesas por categoria', `Para onde foi o dinheiro · ${esc(nomePer)}`, fatiasD, 'Nenhuma despesa no período.')}
      ${blocoRosca('g-rec', 'Receitas por categoria', `De onde veio o dinheiro · ${esc(nomePer)}`, fatiasR, 'Nenhuma receita no período.')}
    </div>` : ''}

    ${controle ? blocoPorCategoria(lancPer, periodo, per) : ''}

    <div class="graf-duplo">
      ${temPesEmp ? `<section class="card grafico">
        ${tituloCard('Pessoal e empresa', 'Despesas de cada mês, separadas pelo lado.')}
        <div class="canvas-box"><canvas id="g-lado"></canvas></div>
      </section>` : ''}
      <section class="card grafico">
        ${tituloCard('Débito e crédito', 'Quanto saiu direto da conta e quanto foi no cartão, mês a mês.')}
        <div class="canvas-box"><canvas id="g-debcred"></canvas></div>
      </section>
    </div>

    <div class="graf-duplo">
      ${controle ? `<section class="card">
        ${tituloCard('Por recorrência', `Gastos fixos, parcelados e variáveis · ${esc(nomePer)}`)}
        ${blocoRecorrencia(lancPer.filter((l) => l.destino === 'despesa'), 'g-recorrencia')}
      </section>` : ''}
      <section class="card grafico">
        ${tituloCard('Gastos por conta e cartão', `De onde saiu o dinheiro · ${esc(nomePer)}`)}
        ${porConta.length ? `<div class="canvas-box" style="height:${Math.max(160, porConta.length * 44 + 40)}px"><canvas id="g-contas"></canvas></div>` : '<p class="sub">Nenhum gasto no período.</p>'}
      </section>
    </div>

    ${contasSaldo.length ? `<section class="card grafico">
      ${tituloCard('Saldo nas contas', 'Quanto havia em cada conta no fim de cada mês (contas com saldo inicial informado).', 'cofre')}
      <div class="canvas-box"><canvas id="g-saldo"></canvas></div>
    </section>` : controle ? `<section class="card"><p class="sub">Para ver a evolução do saldo, informe o saldo inicial das contas na tela <a href="#/contas/${ano}/${mes}">Contas</a>.</p></section>` : ''}

    ${!controle ? `<section class="card grafico">
      ${tituloCard('Investimento por mês', 'Quanto foi guardado em cada mês.', 'cofrinho')}
      <div class="canvas-box pequeno"><canvas id="g-invest"></canvas></div>
    </section>` : ''}`;

  main.querySelectorAll('[data-per]').forEach((b) => b.addEventListener('click', () => { S.grafPer = b.dataset.per; render(); }));
  if (controle) bindPorCategoria(main);
  if (!window.Chart) return;

  // Estilo comum: grade discreta, um só eixo, valores em reais no tooltip
  const muted = cssVar('--muted'), borda = cssVar('--border'), sup = cssVar('--surface');
  const eixoY = { grid: { color: borda }, border: { display: false }, ticks: { color: muted, callback: (v) => v.toLocaleString('pt-BR') } };
  const eixoX = { grid: { display: false }, ticks: { color: muted } };
  const legenda = { labels: { color: muted, boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'rectRounded' } };
  const tip = { callbacks: { label: (c) => `${c.dataset.label ? c.dataset.label + ': ' : ''}${fmtBRL(c.parsed.y ?? c.parsed.x ?? c.parsed)}` } };
  const barra = { borderRadius: 4, borderSkipped: 'start', maxBarThickness: 28, borderColor: sup, borderWidth: { left: 1, right: 1 } };
  const novo = (id, cfg) => { const el = main.querySelector('#' + id); if (el) S.charts.push(new Chart(el, cfg)); };

  novo('g-evol', {
    type: 'bar',
    data: {
      labels: evol.map(rotuloMesCurto),
      datasets: [
        { label: 'Receitas', data: evol.map((x) => x.r), backgroundColor: cssVar('--c-receita'), ...barra },
        { label: 'Despesas', data: evol.map((x) => x.d), backgroundColor: cssVar('--c-despesa'), ...barra },
        { type: 'line', label: 'Resultado', data: evol.map((x) => x.r - x.d), borderColor: cssVar('--c-saldo'), backgroundColor: cssVar('--c-saldo'),
          borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: sup, tension: 0.3 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: legenda, tooltip: tip }, scales: { x: eixoX, y: eixoY } },
  });

  const rosca = (id, fatias) => novo(id, {
    type: 'doughnut',
    data: { labels: fatias.map((f) => f.nome), datasets: [{ data: fatias.map((f) => f.v), backgroundColor: fatias.map((f) => f.cor), borderWidth: 2, borderColor: sup, hoverOffset: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` } } } },
  });
  rosca('g-desp', fatiasD);
  rosca('g-rec', fatiasR);

  if (temPesEmp) {
    const lado = (p, e) => S.data.lancamentos.filter((l) => l.destino === 'despesa' && String(l.data).startsWith(`${p.ano}-${pad2(p.mes)}`) && (e ? l.escopo === 'empresa' : l.escopo !== 'empresa')).reduce((s, l) => s + valorLiq(l), 0);
    novo('g-lado', {
      type: 'bar',
      data: {
        labels: meses12.map(rotuloMesCurto),
        datasets: [
          { label: 'Pessoal', data: meses12.map((p) => lado(p, false)), backgroundColor: COR_PESSOAL, ...barra, borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 4 },
          { label: 'Empresa', data: meses12.map((p) => lado(p, true)), backgroundColor: COR_EMPRESA, ...barra, borderWidth: { top: 2 }, borderSkipped: false, borderRadius: 4 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: legenda, tooltip: tip }, scales: { x: { ...eixoX, stacked: true }, y: { ...eixoY, stacked: true } } },
    });
  }

  const corConta = (c) => corCat(c);
  // Débito × crédito por mês (vale nos dois modos: vem dos totais do mês)
  {
    const dc = meses12.map((p) => { const x = linhaMes(p.ano, p.mes, map, todas); return { deb: x.debito ?? 0, cred: x.credito ?? 0 }; });
    novo('g-debcred', {
      type: 'bar',
      data: { labels: meses12.map(rotuloMesCurto), datasets: [
        { label: 'Débito / conta', data: dc.map((x) => x.deb), backgroundColor: '#2dd4bf', ...barra },
        { label: 'Crédito / cartão', data: dc.map((x) => x.cred), backgroundColor: '#818cf8', ...barra },
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: legenda, tooltip: tip }, scales: { x: eixoX, y: eixoY } },
    });
  }
  if (controle) roscaRecorrencia(main, 'g-recorrencia', lancPer.filter((l) => l.destino === 'despesa'));
  novo('g-contas', {
    type: 'bar',
    data: { labels: porConta.map((x) => x.c.banco ? `${x.c.banco} · ${x.c.nome}` : x.c.nome), datasets: [{ data: porConta.map((x) => x.v), backgroundColor: porConta.map((x) => corConta(x.c)), borderRadius: 4, borderSkipped: 'start', maxBarThickness: 22 }] },
    options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtBRL(c.parsed.x) } } },
      scales: { x: { ...eixoY, grid: { color: borda } }, y: { grid: { display: false }, ticks: { color: muted } } } },
  });

  if (contasSaldo.length) {
    const fimDe = (p) => isoFim(p.ano, p.mes);
    const valorSaldo = (c, p) => (fimDe(p) < (c.saldo_desde || '0000-00-00') ? null : saldoConta(c, fimDe(p)));
    const series = contasSaldo.map((c) => ({ label: c.banco ? `${c.banco} · ${c.nome}` : c.nome, data: meses12.map((p) => valorSaldo(c, p)),
      borderColor: corConta(c), backgroundColor: corConta(c), borderWidth: 2, pointRadius: 3, pointHoverRadius: 6, tension: 0.25, spanGaps: false }));
    novo('g-saldo', {
      type: 'line',
      data: { labels: meses12.map(rotuloMesCurto), datasets: series },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        plugins: { legend: legenda, tooltip: tip }, scales: { x: eixoX, y: eixoY } },
    });
  }

  if (!controle) {
    novo('g-invest', {
      type: 'bar',
      data: { labels: meses12.map(rotuloMesCurto), datasets: [{ label: 'Investimento', data: meses12.map((p) => linhaMes(p.ano, p.mes, map, todas).investimento ?? 0), backgroundColor: cssVar('--accent'), ...barra }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: tip }, scales: { x: eixoX, y: eixoY } },
    });
  }
}

/* ================================================= ícones de categoria */
// Ícone redondo e colorido para cada categoria, escolhido pelo nome (sem precisar configurar)
const ICONES_CAT = [
  [/mercad|hortifr|supermerc|compra/, 'shopping_cart'],
  [/aliment|restaur|lanche|comida|refei|ifood|padar/, 'restaurant'],
  [/familia|mesada|filho|filha|esposa|marido/, 'family_restroom'],
  [/combust|posto|gasolina/, 'local_gas_station'],
  [/transport|uber|carro|ve[ií]cul|estacion|ped[aá]gio/, 'directions_car'],
  [/sa[uú]de|farm[aá]c|m[eé]dic|hospital|dent/, 'medical_services'],
  [/educa|escola|curso|faculd|livro/, 'school'],
  [/jogo|game/, 'sports_esports'],
  [/esporte|futebol|academia|fut/, 'sports_soccer'],
  [/lazer|divers|cinema/, 'attractions'],
  [/viage|passage|hotel/, 'flight'],
  [/assinat|stream|netflix|spotify/, 'subscriptions'],
  [/telef|internet|celular/, 'wifi'],
  [/luz|[aá]gua|g[aá]s|energia/, 'bolt'],
  [/aluguel|casa|moradia|condom/, 'home'],
  [/roupa|vestu|camisa|cal[cç]ado/, 'checkroom'],
  [/presente/, 'redeem'],
  [/pet|animal|ra[cç][aã]o/, 'pets'],
  [/funcion|sal[aá]rio|pr[oó]-?labore|retirada/, 'badge'],
  [/imposto|taxa|tarifa|simples|das/, 'receipt_long'],
  [/fornecedor|estoque|mercadoria/, 'inventory_2'],
  [/venda|cliente|servi[cç]o/, 'sell'],
  [/cashback/, 'currency_exchange'],
  [/rendim|invest|aplica|poupan/, 'savings'],
  [/manuten|reparo|conserto/, 'build'],
  [/fatura|cart[aã]o/, 'credit_card'],
  [/pagament|extra|pix/, 'payments'],
  [/reembols|estorno/, 'undo'],
  [/empresa|trabalho/, 'work'],
];
const ICONE_OUTROS = 'more_horiz';
/** Bolinha colorida com o ícone da categoria (ou "?" para sem categoria). */
/** Ícone pelo nome (para categorias que ainda não têm ícone escolhido). */
function iconeSugerido(c) {
  const n = normDesc(nomeClasse(c));
  return (ICONES_CAT.find(([re]) => re.test(n)) || [null, ICONE_OUTROS])[1];
}
/** Ícone e cor de uma categoria: as subcategorias usam os da principal. */
function iconeDe(c) { const r = raizClasse(c); return r?.icone || iconeSugerido(r || c); }
function iconeCat(c, extra = '', cor = null) {
  if (!c) return `<span class="ic-cat sem ${extra}" aria-hidden="true">${mi('question_mark')}</span>`;
  return `<span class="ic-cat ${extra}" style="--cor:${cor || raizClasse(c)?.cor || c.cor}" aria-hidden="true">${mi(iconeDe(c))}</span>`;
}
/** Subcategorias sempre com a cor da principal (gráficos, chips e listas usam c.cor). */
function herdarDaPrincipal() {
  for (const c of S.data?.classes || []) {
    const p = c.pai_id && classePorId(c.pai_id);
    if (p && p.cor && c.cor !== p.cor) c.cor = p.cor;
  }
}
/** Primeira cor da paleta que nenhuma categoria principal usa. */
function corLivre(preferida) {
  const usadas = new Set(S.data.classes.filter((c) => !c.pai_id && c.ativo !== false && c.cor).map((c) => c.cor.toLowerCase()));
  if (preferida && !usadas.has(preferida.toLowerCase())) return preferida;
  return CORES_CATEGORIA.find((c) => !usadas.has(c)) || preferida || '#94a3b8';
}
function editarCategoria(opcoes) {
  abrirEditorCategoria({ S, mi, esc, toast, render, normDesc, iconeSugerido, segurarParaConfirmar, btnSegurar }, opcoes);
}

/* ============================================ blocos usados nas páginas */
/** Ranking de categorias (principal): barra, valor e % do total. */
/** Largura de barra em %: nunca negativa nem infinita (categoria só com estorno fecha em zero ou menos). */
/** % sobre o que foi gasto (categorias positivas); a que fechou negativa (só estorno) mostra "estorno". */
const pctTexto = (v, base) => (v < 0 ? 'estorno' : `${base > 0 ? Math.round((v / base) * 100) : 0}%`);
const pctBarra = (v, total) => (total > 0 ? Math.max(0, Math.min(100, (v / total) * 100)) : 0);
function blocoRanking(lancs, vazio = 'Nenhum gasto no período.') {
  const total = lancs.reduce((s, l) => s + valorLiq(l), 0);
  const m = new Map();
  for (const l of lancs) {
    const c = raizClasse(classePorId(l.classe_id));
    const k = c?.id || '';
    const x = m.get(k) || { c, v: 0, n: 0 };
    x.v += valorLiq(l); x.n += 1; m.set(k, x);
  }
  const lista = [...m.values()].sort((a, b) => b.v - a.v);
  const maior = Math.max(1, ...lista.map((x) => x.v));
  if (!lista.length) return `<p class="sub">${vazio}</p>`;
  return `<ol class="ranking">${lista.map((x, i) => `<li>
      <span class="ranking-pos">${i + 1}</span>${iconeCat(x.c)}
      <div class="ranking-txt"><b>${esc(x.c?.nome || 'Sem categoria')}</b><small>${x.n} ${x.n === 1 ? 'compra' : 'compras'}</small>
        <span class="ranking-barra"><i style="width:${pctBarra(x.v, maior)}%;background:${x.c?.cor || '#94a3b8'}"></i></span></div>
      <div class="ranking-val"><b>${fmtBRL(x.v)}</b><small>${pctTexto(x.v, lista.reduce((t, y) => t + Math.max(0, y.v), 0))}</small></div>
    </li>`).join('')}</ol>`;
}

/** Fixa × parcelada × variável: rosca + legenda. */
function dadosRecorrencia(lancs) {
  const t = { fixa: 0, parcelada: 0, variavel: 0 };
  for (const l of lancs) t[recorrenciaDe(l)] += valorLiq(l);
  return Object.entries(t).map(([k, v]) => ({ k, nome: RECORRENCIAS[k], cor: COR_RECORRENCIA[k], v }));
}
function blocoRecorrencia(lancs, id) {
  const d = dadosRecorrencia(lancs);
  const total = d.reduce((s, x) => s + x.v, 0);
  if (total <= 0) return '<p class="sub">Nenhum gasto no período.</p>';
  const base = d.reduce((s, x) => s + Math.max(0, x.v), 0); // % sobre as fatias positivas (estorno isolado não passa de 100%)
  return `<div class="graf-rosca">
    <div class="rosca pequena"><canvas id="${id}"></canvas><div class="rosca-centro"><span>Total</span><strong>${grande(total)}</strong></div></div>
    <ul class="leg-rosca">${d.map((x) => `<li><i style="background:${x.cor}"></i><span>${x.nome}</span><b>${fmtBRL(x.v)}</b><small>${pctTexto(x.v, base)}</small></li>`).join('')}</ul>
  </div>`;
}
function roscaRecorrencia(main, id, lancs) {
  const el = main.querySelector('#' + id);
  if (!el || !window.Chart) return;
  const d = dadosRecorrencia(lancs).filter((x) => x.v > 0);
  S.charts.push(new Chart(el, {
    type: 'doughnut',
    data: { labels: d.map((x) => x.nome), datasets: [{ data: d.map((x) => x.v), backgroundColor: d.map((x) => x.cor), borderWidth: 2, borderColor: cssVar('--surface'), hoverOffset: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '70%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` } } } },
  }));
}

/** Linha de transação no estilo extrato: ícone, descrição, categoria, etiquetas e valor. */
function linhaExtrato(l, { saldo = null, mostrarConta = false } = {}) {
  const entrada = sentidoDe(l) === 'entrada';
  const t = l.destino === 'transferencia';
  const c = classePorId(l.classe_id);
  const conta = mostrarConta ? S.data.categorias.find((x) => x.id === l.categoria_id) : null;
  const rec = l.destino === 'despesa' ? recorrenciaDe(l) : null;
  return `<button class="ext-linha" data-lanc="${l.id}">
    ${t ? `<span class="ic-cat transf" aria-hidden="true">${mi('swap_horiz')}</span>` : iconeCat(c)}
    <span class="ext-txt"><b>${esc(l.descricao)}</b>
      <small>${fmtDia(l.data)} · ${esc(rotuloLanc(l))}${conta ? ` · ${esc(conta.banco || conta.nome)}` : ''}
        ${l.parcelas ? `<span class="tag parcela">${textoParcela(l)}</span>` : rec === 'fixa' ? '<span class="tag fixa">fixa</span>' : ''}
        ${l.escopo === 'empresa' && !t ? '<span class="tag empresa">Empresa</span>' : ''}${l.portador ? `<span class="tag">${esc(l.portador)}</span>` : ''}</small></span>
    <span class="ext-valor"><b class="${t ? '' : entrada ? 'pos' : 'neg'}">${entrada ? '+' : '−'} ${fmtBRL(l.valor)}</b>${saldo !== null ? `<small>saldo ${fmtBRL(saldo)}</small>` : ''}</span>
  </button>`;
}
function bindExtrato(main, ano, mes) {
  main.querySelectorAll('[data-lanc]').forEach((b) => b.addEventListener('click', () => {
    const l = S.data.lancamentos.find((x) => x.id === b.dataset.lanc);
    if (l) abrirLancamento(l, { ano, mes });
  }));
}

/* ============================================ detalhes do cartão / da conta
   Como no Minhas Finanças: à esquerda o cartão (ou a conta), atalhos e análises;
   à direita o extrato dia a dia, com a linha da fatura (ou do saldo) no fim de cada dia. */

/** Extrato agrupado por dia. `linhaDia(dia)` devolve {rotulo, valor} para a linha azul do fim do dia. */
function extratoPorDia(lista, linhaDia, vazio = 'Nenhuma movimentação.') {
  if (!lista.length) return `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b><span>${vazio}</span></div>`;
  const porDia = new Map();
  for (const l of [...lista].sort((a, b) => b.data.localeCompare(a.data))) {
    if (!porDia.has(l.data)) porDia.set(l.data, []);
    porDia.get(l.data).push(l);
  }
  return [...porDia.entries()].map(([dia, ls]) => {
    const d = new Date(dia + 'T12:00:00');
    const fim = linhaDia ? linhaDia(dia) : null;
    return `<div class="mf-dia"><div class="mf-dia-cab">${fmtDia(dia)}/${dia.slice(0, 4)} • ${DIAS_LONGO[d.getDay()]}</div>
      ${ls.map((l) => {
        const entrada = sentidoDe(l) === 'entrada';
        const t = l.destino === 'transferencia';
        const c = contaPorId(l.categoria_id);
        return `<button class="mf-ult" data-lanc="${l.id}">
          ${t ? `<span class="ic-cat transf" aria-hidden="true">${mi('swap_horiz')}</span>` : iconeCat(classePorId(l.classe_id))}
          <span class="mf-ult-txt"><b title="${esc(l.descricao)}">${esc(l.descricao)}</b><small>${esc(c?.banco || c?.nome || '')}${l.parcelas ? ` · ${textoParcela(l)}` : ''}${l.data > isoHoje() ? ' · pendente' : ''}</small></span>
          <span class="mf-ult-lado"><b class="${t ? '' : entrada ? 'pos' : 'neg'}">${entrada ? '' : '-'}${fmtNum(l.valor)}</b></span>
        </button>`;
      }).join('')}
      ${fim ? `<div class="mf-dia-saldo"><span class="ponto azul"></span><span>${fim.rotulo}</span><b>${fmtNum(fim.valor)}</b></div>` : ''}
    </div>`;
  }).join('');
}

/** Atalhos em quadradinhos (Ajustar, Faturas, Evolução, Analisar…). */
const atalhos = (itens) => `<div class="mf-atalhos">${itens.map(([a, ic, nome, href]) => (href
  ? `<a class="mf-atalho" href="${href}">${mi(ic)}<span>${nome}</span></a>`
  : `<button type="button" class="mf-atalho" data-atalho="${a}">${mi(ic)}<span>${nome}</span></button>`)).join('')}</div>`;

/** Janela simples com título, conteúdo e um gráfico opcional (destruído ao fechar). */
function janela(titulo, html, aoAbrir) {
  const dlg = document.createElement('dialog');
  dlg.className = 'editor mf-det';
  dlg.innerHTML = `<form method="dialog"><header class="mf-det-cab"><button type="button" class="mf-ic" data-a="fechar" aria-label="Fechar">${ICON.fechar}</button><h2>${titulo}</h2><span></span></header><div class="corpo">${html}</div></form>`;
  document.body.appendChild(dlg);
  const graficos = [];
  const fechar = () => { graficos.forEach((g) => g.destroy()); dlg.close(); dlg.remove(); };
  dlg.querySelector('[data-a="fechar"]').addEventListener('click', fechar);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  dlg.showModal();
  aoAbrir?.(dlg, graficos, fechar);
}

/** Janela "Fatura de <mês>": rosca do limite (em aberto × disponível) e os totais. */
function abrirFatura(cat, ano, mes) {
  const f = faturaDoMes(cat, ano, mes);
  if (!f) return;
  const lim = limiteCartao(cat);
  const limite = Number(cat.limite) || 0;
  const emAberto = lim ? lim.usado : f.total;
  const hojeF = isoHoje(); // estornos abatem também aqui, senão "Pendentes" (total − efetivadas) fica negativo
  const efetivadas = f.compras.filter((l) => l.data <= hojeF).reduce((s, l) => s + l.valor, 0) - f.estornos.filter((l) => l.data <= hojeF).reduce((s, l) => s + l.valor, 0);
  janela(`Fatura de ${MESES[mes - 1]} ${ano}`, `
    <div class="mf-fat-topo">
      <div class="rosca mf-rosca"><canvas id="g-fat-lim"></canvas><div class="rosca-centro"><strong>${fmtBRL(limite || f.total)}</strong><span>${limite ? 'Limite' : 'Fatura'}</span></div></div>
      <dl class="mf-fat-leg">
        <div><dt><i class="ponto" style="background:var(--text)"></i> Limite</dt><dd>${limite ? fmtBRL(limite) : '—'}</dd></div>
        <div><dt><i class="ponto azul"></i> Em aberto</dt><dd>${fmtBRL(emAberto)}</dd></div>
        <div><dt><i class="ponto" style="background:var(--muted)"></i> Limite disp.</dt><dd>${limite ? fmtBRL(limite - emAberto) : '—'}</dd></div>
      </dl>
    </div>
    <dl class="mf-fluxo-tab">
      <div><dt>Efetivadas</dt><dd class="pos">${fmtBRL(efetivadas)}</dd></div>
      <div><dt>Pendentes</dt><dd style="color:var(--amarelo)">${fmtBRL(f.total - efetivadas)}</dd></div>
      <div class="destaque"><dt>Fatura</dt><dd>${fmtBRL(f.total)}</dd></div>
      <div><dt>Compras de</dt><dd>${fmtDia(f.ini)} a ${fmtDia(f.fim)} · vence ${fmtDia(f.venc)}</dd></div>
      <div><dt>Situação</dt><dd>${STATUS_FATURA[f.status].nome}${f.status === 'paga' ? (f.manual ? ' (marcada por você)' : f.valorPago ? ` · ${fmtBRL(f.valorPago)} pagos` : '') : f.status === 'parcial' ? ` · ${fmtBRL(f.valorPago)} de ${fmtBRL(f.total)}` : ''}</dd></div>
    </dl>
    ${f.status !== 'aberta' && f.status !== 'vazia' && (!f.pago || f.manual) ? `<div class="acoes" style="margin-top:12px">
      <button type="button" class="btn ${f.manual ? '' : 'primario'}" data-a="marcar-paga">${mi(f.manual ? 'undo' : 'check')}<span>${f.manual ? 'Desmarcar como paga' : 'Marcar como paga'}</span></button>
      ${f.manual ? '' : '<small class="sub">Use se o pagamento não está nos extratos importados.</small>'}</div>` : ''}`, (dlg, graficos, fechar) => {
    dlg.querySelector('[data-a="marcar-paga"]')?.addEventListener('click', async (e) => {
      const chave = `${ano}-${pad2(mes)}`;
      const lista = (cat.faturas_pagas || []).filter((x) => x !== chave);
      if (!f.manual) lista.push(chave);
      e.currentTarget.disabled = true;
      try {
        Object.assign(cat, await S.store.saveCategoria({ ...cat, faturas_pagas: lista.sort() }));
        toast(f.manual ? 'Fatura desmarcada.' : `Fatura de ${MESES[mes - 1].toLowerCase()} marcada como paga.`);
        fechar(); render();
      } catch (ex) { e.currentTarget.disabled = false; toast(ex.message, 'erro'); }
    });
    if (!window.Chart) return;
    const dados = limite ? [emAberto, Math.max(0, limite - emAberto)] : [f.total];
    graficos.push(new Chart(dlg.querySelector('#g-fat-lim'), {
      type: 'doughnut',
      data: { labels: limite ? ['Em aberto', 'Disponível'] : ['Fatura'], datasets: [{ data: dados, backgroundColor: limite ? [cssVar('--azul'), cssVar('--surface-2')] : [cssVar('--azul')], borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '72%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.label}: ${fmtBRL(c.parsed)}` } } } },
    }));
  });
}

/** Janela "Faturas": o histórico das últimas 12 faturas do cartão. */
function abrirHistoricoFaturas(cat, ano, mes) {
  const meses = Array.from({ length: 12 }, (_, i) => { const d = new Date(ano, mes - 1 - i, 1); return { ano: d.getFullYear(), mes: d.getMonth() + 1 }; });
  const linhas = meses.map((p) => ({ p, f: faturaDoMes(cat, p.ano, p.mes) })).filter((x) => x.f);
  janela('Faturas', linhas.length ? `<div class="mf-lista">${linhas.map(({ p, f }) => {
    const st = STATUS_FATURA[f.status];
    return `<a class="mf-item" href="#/cartoes/${p.ano}/${p.mes}/${cat.id}" data-fecha>${mi('receipt_long', 'mf-item-ic')}
      <span class="mf-item-txt"><b>${MESES[p.mes - 1]} ${p.ano}</b><small>vence ${fmtDia(f.venc)} · ${st.nome}</small></span>
      <span class="mf-item-val"><b>${fmtBRL(f.total)}</b><small>${f.compras.length} ${f.compras.length === 1 ? 'compra' : 'compras'}</small></span></a>`;
  }).join('')}</div>` : '<p class="sub">Informe o dia de fechamento e de vencimento do cartão para ver as faturas.</p>',
  (dlg, _g, fechar) => dlg.querySelectorAll('[data-fecha]').forEach((a) => a.addEventListener('click', fechar)));
}

/** Janela "Evolução": gasto de cada dia da fatura e a fatura acumulada. */
function abrirEvolucao(cat, ano, mes) {
  const f = faturaDoMes(cat, ano, mes);
  const ini = f ? f.ini : `${ano}-${pad2(mes)}-01`, fim = f ? f.fim : isoFim(ano, mes);
  const dias = [];
  for (let d = new Date(ini + 'T12:00'); isoDe(d) <= fim; d.setDate(d.getDate() + 1)) dias.push(isoDe(d));
  const compras = S.data.lancamentos.filter((l) => l.categoria_id === cat.id && l.destino === 'despesa' && l.data >= ini && l.data <= fim);
  const porDia = dias.map((d) => compras.filter((l) => l.data === d).reduce((s, l) => s + valorLiq(l), 0));
  let acc = 0;
  const acum = porDia.map((v) => (acc += v));
  janela('Evolução', `<p class="sub">Compras de ${fmtDia(ini)} a ${fmtDia(fim)}: ${fmtBRL(acc)}</p><div class="canvas-box" style="height:320px"><canvas id="g-evol-fat"></canvas></div>
    <div class="mf-evol-leg"><span class="neg">Gasto diário</span><span class="azul">Fatura acumulada</span></div>`, (dlg, graficos) => {
    if (!window.Chart) return;
    graficos.push(new Chart(dlg.querySelector('#g-evol-fat'), {
      data: { labels: dias.map(fmtDia), datasets: [
        { type: 'bar', label: 'Gasto no dia', data: porDia, backgroundColor: cssVar('--c-despesa'), borderRadius: 999, maxBarThickness: 18, yAxisID: 'y' },
        { type: 'line', label: 'Fatura', data: acum, borderColor: cssVar('--azul'), backgroundColor: cssVar('--azul') + '22', fill: true, borderWidth: 2, pointRadius: 0, tension: 0.3, yAxisID: 'y2' },
      ] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } } },
        scales: { x: { grid: { display: false }, ticks: { color: cssVar('--muted'), maxRotation: 0, autoSkip: true } }, y: { grid: { color: cssVar('--border') }, border: { display: false }, ticks: { color: cssVar('--c-despesa') } }, y2: { position: 'right', grid: { display: false }, border: { display: false }, ticks: { color: cssVar('--azul') } } } },
    }));
  });
}

function renderCartao(main, ano, mes, id) {
  const cat = S.data.categorias.find((c) => c.id === id);
  if (!cat) { location.hash = `#/cartoes/${ano}/${mes}`; return; }
  const fat = faturaDoMes(cat, ano, mes);
  const lim = limiteCartao(cat);
  const pre = `${ano}-${pad2(mes)}`;
  const compras = fat ? fat.compras : S.data.lancamentos.filter((l) => l.categoria_id === id && l.destino === 'despesa' && String(l.data).startsWith(pre)).sort((a, b) => b.data.localeCompare(a.data));
  const parceladas = compras.filter((l) => l.parcelas);
  const terminando = parceladas.map((l) => ({ l, faltam: l.parcelas - l.parcela })).sort((a, b) => a.faltam - b.faltam || b.l.valor - a.l.valor);
  const mesDaParcela = (faltam) => { const d = new Date(ano, mes - 1 + faltam, 1); return `${MESES_CURTO[d.getMonth()].toLowerCase()}/${String(d.getFullYear()).slice(2)}`; };
  const ext = S.extCartao || (S.extCartao = { busca: '', tudo: false });
  const todasDoCartao = S.data.lancamentos.filter((l) => l.categoria_id === id);
  const listaExt = (ext.tudo ? todasDoCartao : (fat ? S.data.lancamentos.filter((l) => l.categoria_id === id && l.data >= fat.ini && l.data <= fat.fim) : compras))
    .filter((l) => !ext.busca || normDesc(l.descricao).includes(normDesc(ext.busca)));
  // linha "Fatura" no fim de cada dia: o total da fatura até aquele dia
  const faturaAte = (dia) => {
    const ciclo = ext.tudo ? null : fat;
    return S.data.lancamentos.filter((l) => l.categoria_id === id && l.destino === 'despesa' && l.data <= dia && (ciclo ? l.data >= ciclo.ini : l.data.slice(0, 7) === dia.slice(0, 7))).reduce((s, l) => s + valorLiq(l), 0);
  };
  const ultimas = [...compras].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8);

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/cartoes', `
      <a class="btn" href="#/cartoes/${ano}/${mes}">${mi('chevron_left')}<span>Cartões</span></a>
      <button class="btn primario" data-a="importar-mes">${ICON.upload}<span>Importar fatura</span></button>`, `/${id}`)}
    <h1 class="mf-titulo-pag">Detalhes do cartão</h1>
    <div class="mf-detalhe">
      <div class="mf-det-esq">
        ${tileCartao({ c: cat, f: fat, lim }, ano, mes, { detalhe: true })}
        ${atalhos([['ajustar', 'tune', 'Ajustar'], ['modelo', 'palette', 'Modelo'], ['faturas', 'receipt_long', 'Faturas'], ['evolucao', 'monitoring', 'Evolução']])}
        <section class="card">
          <div class="mf-cab"><div><h2>Ranking categorias</h2><p class="sub">Fatura de ${MESES[mes - 1].toLowerCase()}</p></div></div>
          ${blocoRanking(fat ? fat.despesas : compras, 'Nenhuma compra nesta fatura.')}
        </section>
        <section class="card">
          <div class="mf-cab"><h2>Despesas por recorrência</h2></div>
          ${blocoRecorrencia(fat ? fat.despesas : compras, 'g-rec-cartao')}
        </section>
        ${terminando.length ? `<section class="card">
          <div class="mf-cab"><div><h2>Parcelas</h2><p class="sub">Quanto falta de cada compra parcelada</p></div></div>
          <ul class="parcelas">${terminando.slice(0, 8).map(({ l, faltam }) => `<li>
            ${iconeCat(classePorId(l.classe_id))}
            <span class="parc-txt"><b>${esc(l.descricao)}</b><small>${faltam === 0 ? '<span class="tag pos">última parcela</span>' : `termina em ${mesDaParcela(faltam)} · faltam ${faltam}`}</small>
              <span class="parc-barra"><i style="width:${(l.parcela / l.parcelas) * 100}%"></i></span></span>
            <span class="parc-val"><b>${fmtBRL(l.valor)}</b><small>${textoParcela(l)}</small></span>
          </li>`).join('')}</ul>
        </section>` : ''}
        <section class="card">
          <div class="mf-cab"><h2>Últimas despesas</h2></div>
          ${ultimas.length ? ultimas.map((l) => `<button class="mf-ult" data-lanc="${l.id}">${iconeCat(classePorId(l.classe_id))}<span class="mf-ult-txt"><b>${esc(l.descricao)}</b><small>${esc(cat.banco || cat.nome)}${l.parcelas ? ` · ${textoParcela(l)}` : ''}</small></span><span class="mf-ult-lado"><b>${fmtBRL(l.valor)}</b><small>${fmtDia(l.data)}</small></span></button>`).join('') : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b></div>`}
        </section>
        <section class="card">
          <div class="mf-cab"><div><h2>Últimos 12 meses</h2><p class="sub">Valor de cada fatura</p></div></div>
          <div class="canvas-box pequeno"><canvas id="g-faturas"></canvas></div>
        </section>
      </div>
      <section class="card mf-det-dir">
        <div class="mf-cab"><div><h2>Extrato</h2><p class="sub">${ext.tudo ? 'Tudo do cartão' : fat ? `Fatura de ${MESES[mes - 1].toLowerCase()} · ${fmtBRL(fat.total)}` : MESES[mes - 1]}</p></div>
          <div class="mf-cab-acoes"><div class="seg pequeno" role="group" aria-label="Período"><button data-ext-tudo="0" class="${!ext.tudo ? 'ativo' : ''}">Fatura</button><button data-ext-tudo="1" class="${ext.tudo ? 'ativo' : ''}">Tudo</button></div></div></div>
        <div class="mf-busca-mini">${ICON.busca}<input type="search" data-ext="busca" placeholder="Buscar compra…" value="${esc(ext.busca)}" aria-label="Buscar"></div>
        ${extratoPorDia(listaExt, (dia) => ({ rotulo: 'Fatura', valor: faturaAte(dia) }), 'Nenhuma compra nesta fatura.')}
      </section>
    </div>`;

  const acoes = { ajustar: () => abrirConta(cat), modelo: () => abrirModeloCartao(cat), faturas: () => abrirHistoricoFaturas(cat, ano, mes), evolucao: () => abrirEvolucao(cat, ano, mes) };
  main.querySelectorAll('[data-atalho]').forEach((b) => b.addEventListener('click', () => acoes[b.dataset.atalho]?.()));
  main.querySelectorAll('[data-novo]').forEach((b) => b.addEventListener('click', () => abrirLancamento(null, { ano, mes }, { destino: 'despesa', categoria_id: id })));
  main.querySelectorAll('[data-modelo]').forEach((b) => b.addEventListener('click', () => abrirModeloCartao(cat)));
  main.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => abrirConta(cat)));
  main.querySelectorAll('[data-fatura]').forEach((el) => {
    el.addEventListener('click', () => abrirFatura(cat, ano, mes));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrirFatura(cat, ano, mes); });
  });
  main.querySelectorAll('[data-ext-tudo]').forEach((b) => b.addEventListener('click', () => { ext.tudo = b.dataset.extTudo === '1'; render(); }));
  const busca = main.querySelector('[data-ext="busca"]');
  busca.addEventListener('input', () => {
    clearTimeout(renderCartao._t);
    renderCartao._t = setTimeout(() => { ext.busca = busca.value; render(); const b2 = app.querySelector('[data-ext="busca"]'); if (b2) { b2.focus(); b2.setSelectionRange(b2.value.length, b2.value.length); } }, 250);
  });
  bindExtrato(main, ano, mes);
  roscaRecorrencia(main, 'g-rec-cartao', fat ? fat.despesas : compras);
  const canvas = main.querySelector('#g-faturas');
  if (canvas && window.Chart) {
    const meses = Array.from({ length: 12 }, (_, i) => { const d = new Date(ano, mes - 12 + i, 1); return { ano: d.getFullYear(), mes: d.getMonth() + 1 }; });
    const vals = meses.map((p) => { const f = faturaDoMes(cat, p.ano, p.mes); return f ? f.total : S.data.lancamentos.filter((l) => l.categoria_id === id && l.destino === 'despesa' && String(l.data).startsWith(`${p.ano}-${pad2(p.mes)}`)).reduce((s, l) => s + valorLiq(l), 0); });
    const cor = cssVar('--azul');
    S.charts.push(new Chart(canvas, {
      type: 'bar',
      data: { labels: meses.map((p) => `${MESES_CURTO[p.mes - 1]}.`), datasets: [{ label: 'Fatura', data: vals, backgroundColor: meses.map((_, i) => (i === 11 ? cor : cor + 'aa')), borderRadius: 999, borderSkipped: false, maxBarThickness: 16 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtBRL(c.parsed.y) } } },
        scales: { x: { grid: { display: false }, ticks: { color: cssVar('--muted') } }, y: { grid: { color: cssVar('--border') }, border: { display: false }, ticks: { color: cssVar('--muted'), callback: (v) => v.toLocaleString('pt-BR') } } } },
    }));
  }
}

/* ======================================================== página da conta */
function renderConta(main, ano, mes, id) {
  const cat = S.data.categorias.find((c) => c.id === id);
  if (!cat) { location.hash = `#/contas/${ano}/${mes}`; return; }
  const pre = `${ano}-${pad2(mes)}`;
  const hoje = isoHoje();
  const m = movimentoConta(cat, ano, mes);
  const doMes = S.data.lancamentos.filter((l) => l.categoria_id === id && String(l.data).startsWith(pre));
  const soma = (ls) => ls.reduce((s, l) => s + valorLiq(l), 0);
  const ef = (ls) => soma(ls.filter((l) => l.data <= hoje)), pe = (ls) => soma(ls.filter((l) => l.data > hoje));
  const rec = doMes.filter((l) => l.destino !== 'transferencia' && l.destino !== 'despesa' && sentidoDe(l) === 'entrada');
  const desp = doMes.filter((l) => l.destino !== 'transferencia' && (sentidoDe(l) === 'saida' || l.destino === 'despesa')); // estorno entra aqui, com sinal menos
  const tEnt = doMes.filter((l) => l.destino === 'transferencia' && sentidoDe(l) === 'entrada');
  const tSai = doMes.filter((l) => l.destino === 'transferencia' && sentidoDe(l) === 'saida');
  const temSaldo = cat.saldo_inicial !== null && cat.saldo_inicial !== undefined;
  const ehAtual = hoje.startsWith(pre);
  const saldoHoje = saldoConta(cat, ehAtual ? hoje : isoFim(ano, mes));
  const despesas = desp.filter((l) => l.destino === 'despesa');
  const ultimas = [...despesas].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8);
  const fc = S.extConta || (S.extConta = { busca: '' });
  const listaExt = doMes.filter((l) => !fc.busca || normDesc(l.descricao).includes(normDesc(fc.busca)));
  const mov = (ic, cor, nome, ls) => `<div class="mf-mov"><span class="mf-mov-ic" style="--cor:${cor}">${mi(ic)}</span><div class="mf-mov-txt"><b>${nome}</b><small>Efetivadas</small><small>Pendentes</small></div>
    <div class="mf-mov-val"><b>${fmtBRL(soma(ls))}</b><small>${fmtBRL(ef(ls))}</small><small>${fmtBRL(pe(ls))}</small></div></div>`;

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/contas', `
      <a class="btn" href="#/contas/${ano}/${mes}">${mi('chevron_left')}<span>Contas</span></a>
      <button class="btn primario" data-a="importar-mes">${ICON.upload}<span>Importar extratos</span></button>`, `/${id}`)}
    <h1 class="mf-titulo-pag">Detalhes da conta</h1>
    <div class="mf-detalhe">
      <div class="mf-det-esq">
        <section class="card mf-conta-card">
          <div class="mf-cartao-cab">${avatarConta(cat)}<div class="mf-cartao-nome"><b>${esc(cat.nome)}</b><small>${esc(SUBTIPOS[cat.subtipo] || 'Conta')}${cat.banco ? ` • ${esc(cat.banco)}` : ''}</small></div>
            <div class="mf-cartao-acoes"><button type="button" class="mf-ic" data-a="editar-conta" title="Ajustar tipo e saldo inicial" aria-label="Ajustar a conta">${ICON.editar}</button></div></div>
          <div class="mf-linha-saldo"><span>Saldo inicial</span><b>${temSaldo ? fmtBRL(m.saldoInicio) : '—'}</b></div>
          <h3 class="sub-secao">Movimentação</h3>
          ${mov('south', 'var(--pos)', 'Receitas', rec)}
          ${mov('call_received', 'var(--pos)', 'Transf. creditadas', tEnt)}
          ${mov('call_made', 'var(--neg)', 'Transf. debitadas', tSai)}
          ${mov('north', 'var(--neg)', 'Despesas', desp)}
          <div class="mf-saldo-final"><span>${ehAtual ? 'Saldo atual' : 'Saldo final'}</span><strong class="${saldoHoje < 0 ? 'neg' : ''}">${temSaldo ? fmtBRL(saldoHoje) : '—'}</strong></div>
          <dl class="mf-fluxo-tab"><div><dt>Saldo previsto (fim do mês)</dt><dd>${temSaldo ? fmtBRL(saldoPrevisto(cat, isoFim(ano, mes))) : '—'}</dd></div>
            <div><dt>Resultado do mês (sem o saldo inicial)</dt><dd class="${cls(m.saldoFim - m.saldoInicio)}">${fmtBRL(m.saldoFim - m.saldoInicio)}</dd></div></dl>
          ${!temSaldo ? '<p class="hint aviso-txt">Informe o saldo inicial (lápis acima) para o site calcular o saldo da conta dia a dia.</p>' : ''}
        </section>
        ${atalhos([['', 'receipt_long', 'Extrato', `#/lancamentos/${ano}/${mes}/extrato`], ['ajustar', 'tune', 'Ajustar'], ['importar', 'upload_file', 'Importar'], ['', 'pie_chart', 'Analisar', `#/graficos/${ano}/${mes}/outros`]])}
        <section class="card">
          <div class="mf-cab"><h2>Fluxo de caixa</h2></div>
          <div class="canvas-box" style="height:220px"><canvas id="g-fluxo-conta"></canvas></div>
          <dl class="mf-fluxo-tab">
            <div><dt><i class="ponto azul"></i> Saldo inicial</dt><dd>${fmtBRL(m.saldoInicio)}</dd></div>
            <div><dt><i class="ponto pos"></i> Entradas</dt><dd>${fmtBRL(soma(rec) + soma(tEnt))}</dd></div>
            <div><dt><i class="ponto neg"></i> Saídas</dt><dd>${fmtBRL(soma(desp) + soma(tSai))}</dd></div>
            <div class="destaque"><dt>Saldo no fim</dt><dd>${fmtBRL(m.saldoFim)}</dd></div>
          </dl>
        </section>
        <section class="card">
          <div class="mf-cab"><h2>Despesas por categoria</h2></div>
          ${blocoRanking(despesas, 'Nenhuma despesa nesta conta no mês.')}
        </section>
        <section class="card">
          <div class="mf-cab"><h2>Últimas despesas</h2></div>
          ${ultimas.length ? ultimas.map((l) => `<button class="mf-ult" data-lanc="${l.id}">${iconeCat(classePorId(l.classe_id))}<span class="mf-ult-txt"><b>${esc(l.descricao)}</b><small>${esc(cat.nome)}</small></span><span class="mf-ult-lado"><b>${fmtBRL(l.valor)}</b><small>${fmtDia(l.data)}</small></span></button>`).join('') : `<div class="mf-vazio">${ICON.nuvem}<b>Nada aqui</b></div>`}
        </section>
      </div>
      <section class="card mf-det-dir" id="extrato-conta">
        <div class="mf-cab"><div><h2>Extrato</h2><p class="sub">${temSaldo ? fmtBRL(saldoHoje) : MESES[mes - 1]}</p></div></div>
        <div class="mf-busca-mini">${ICON.busca}<input type="search" data-ext="busca" placeholder="Buscar no extrato…" value="${esc(fc.busca)}" aria-label="Buscar"></div>
        ${extratoPorDia(listaExt, temSaldo ? (dia) => ({ rotulo: dia > hoje ? 'Saldo previsto' : 'Saldo', valor: saldoConta(cat, dia) }) : null, 'Nenhuma movimentação neste mês.')}
      </section>
    </div>`;

  const acoes = { ajustar: () => abrirConta(cat), importar: () => importarExtratos({ ano, mes }) };
  main.querySelectorAll('[data-atalho]').forEach((b) => b.addEventListener('click', () => acoes[b.dataset.atalho]?.()));
  main.querySelector('[data-a="editar-conta"]').addEventListener('click', () => abrirConta(cat));
  const busca = main.querySelector('[data-ext="busca"]');
  busca.addEventListener('input', () => {
    clearTimeout(renderConta._t);
    renderConta._t = setTimeout(() => { fc.busca = busca.value; render(); const b2 = app.querySelector('[data-ext="busca"]'); if (b2) { b2.focus(); b2.setSelectionRange(b2.value.length, b2.value.length); } }, 250);
  });
  bindExtrato(main, ano, mes);
  const g = main.querySelector('#g-fluxo-conta');
  if (g && window.Chart) {
    const ent = soma(rec) + soma(tEnt), sai = soma(desp) + soma(tSai);
    S.charts.push(new Chart(g, {
      type: 'bar',
      data: { labels: ['Entradas', 'Saídas', 'Saldo no fim'], datasets: [
        { label: 'Saldo inicial', data: [m.saldoInicio, 0, 0], backgroundColor: '#2dd4bf77', borderRadius: 6, stack: 's' },
        { label: 'Valor', data: [ent, sai, m.saldoFim], backgroundColor: [cssVar('--c-receita'), cssVar('--c-despesa'), cssVar('--azul')], borderRadius: 6, stack: 's' },
      ] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtBRL(c.parsed.y)}` } } },
        scales: { x: { stacked: true, grid: { display: false }, ticks: { color: cssVar('--muted') } }, y: { stacked: true, grid: { color: cssVar('--border') }, border: { display: false }, ticks: { color: cssVar('--muted') } } } },
    }));
  }
}

/* ========================================================= classificar */
function cardSemClasses(tipo = 'despesa') {
  return tipo === 'receita'
    ? `<section class="card destaque-acao">
    <h2>Crie as categorias de receita</h2>
    <p class="sub">Dizem <b>de onde veio</b> o dinheiro: Serviço, Locação, Rendimentos… Comece com o modelo e ajuste depois.</p>
    <div class="acoes"><button class="btn primario" data-a="sugeridas" data-tipo="receita">Usar o modelo de receitas</button><a class="btn" href="#/categorias/${mesPadrao().ano}/${mesPadrao().mes}/receitas">Criar as minhas</a></div>
  </section>`
    : `<section class="card destaque-acao">
    <h2>Crie as categorias de gasto</h2>
    <p class="sub">Categorias dizem <b>com o quê</b> o dinheiro foi gasto, independente da conta. O modelo da família já vem com
      13 categorias e as subcategorias (Moradia/Família › Luz, Mercado…; Pagamentos Funcionários › cada pessoa; Fornecedores › cada empresa).
      Com elas o site já reconhece muitos gastos sozinho. Dá para editar depois.</p>
    <div class="acoes"><button class="btn primario" data-a="sugeridas" data-tipo="despesa">Usar o modelo da família</button><a class="btn" href="#/categorias">Criar as minhas</a></div>
  </section>`;
}
/**
 * Categorias principais sem ícone ou com cor repetida (ex.: criadas por uma versão antiga do site).
 * Devolve a lista do que mudar: [{ c, icone, cor }].
 */
function aparenciaAjustar() {
  const raizes = classes().filter((c) => !c.pai_id && c.ativo !== false);
  const doModelo = (c) => (MODELO_CATEGORIAS[tipoDaClasse(c)] || []).find((m) => normDesc(m[0]) === normDesc(c.nome));
  const usadas = new Set();
  const mudar = [];
  const repetidas = [];
  for (const c of raizes) {
    const cor = (c.cor || '').toLowerCase();
    if (!cor || usadas.has(cor)) repetidas.push(c); else usadas.add(cor);
  }
  for (const c of raizes) {
    const icone = c.icone || doModelo(c)?.[4] || iconeSugerido(c);
    let cor = c.cor;
    if (repetidas.includes(c)) {
      const pref = doModelo(c)?.[1];
      cor = (pref && !usadas.has(pref) ? pref : CORES_CATEGORIA.find((x) => !usadas.has(x))) || c.cor;
      usadas.add(cor);
    }
    if (icone !== c.icone || cor !== c.cor) mudar.push({ c, icone, cor });
  }
  return mudar;
}
async function ajustarAparencia() {
  let n = 0;
  for (const { c, icone, cor } of aparenciaAjustar()) {
    Object.assign(c, await S.store.saveClasse({ ...c, icone, cor }));
    for (const f of S.data.classes.filter((x) => x.pai_id === c.id && x.cor !== c.cor)) Object.assign(f, await S.store.saveClasse({ ...f, cor: c.cor }));
    n++;
  }
  return n;
}

/**
 * "Modelo da família": cria de uma vez as categorias (com ícones e cores) e as contas e cartões dos extratos.
 * Só cria o que falta (pelo nome); nada é apagado nem duplicado.
 */
function abrirModeloFamilia() {
  const existeConta = (m) => S.data.categorias.some((c) => normDesc(c.nome) === normDesc(m.nome));
  const faltamCats = (tipo) => {
    const doTipo = S.data.classes.filter((c) => tipoDaClasse(c) === tipo);
    let n = 0;
    for (const [nome, , , subs] of MODELO_CATEGORIAS[tipo]) {
      const raiz = doTipo.find((c) => !c.pai_id && normDesc(c.nome) === normDesc(nome));
      if (!raiz) { n += 1 + subs.length; continue; }
      n += subs.filter((x) => !doTipo.some((c) => c.pai_id === raiz.id && normDesc(c.nome) === normDesc(x))).length;
    }
    return n;
  };
  const itens = [
    { k: 'despesa', grupo: 'Categorias', titulo: 'Categorias de gasto', desc: `${MODELO_CATEGORIAS.despesa.length} categorias com ícone e cor, e as subcategorias`, ic: 'shopping_bag', falta: faltamCats('despesa') },
    { k: 'receita', grupo: 'Categorias', titulo: 'Categorias de receita', desc: MODELO_CATEGORIAS.receita.map((x) => x[0]).join(', '), ic: 'paid', falta: faltamCats('receita') },
    { k: 'aparencia', grupo: 'Categorias', titulo: 'Ícones e cores', desc: 'Dá ícone a quem não tem e troca as cores repetidas (cada categoria com a sua)', ic: 'palette', falta: aparenciaAjustar().length, ajustar: true },
    ...MODELO_CONTAS.map((m, i) => ({ k: `conta${i}`, grupo: 'Contas e cartões', titulo: m.nome, m,
      desc: `${m.tipo === 'credito' ? 'Cartão de crédito' : 'Conta corrente'}${m.subtipo === 'empresa' ? ' · gastos contam como empresa' : ''}`,
      ic: m.tipo === 'credito' ? 'credit_card' : 'account_balance', falta: existeConta(m) ? 0 : 1 })),
  ];
  const dlg = document.createElement('dialog');
  dlg.className = 'editor modelo-fam';
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.innerHTML = `<form>
    <header><h2>Modelo pronto da família</h2></header>
    <div class="corpo">
      <p class="sub">Monta a conta de uma vez, igual à da família: categorias com ícones e cores, e as contas e cartões do Santander
        (os mesmos nomes que a importação de extratos usa, então ela reconhece sozinha). Só cria o que falta; nada é apagado nem duplicado.</p>
      ${['Categorias', 'Contas e cartões'].map((g) => `<h3 class="sub-secao">${g}</h3><div class="modelo-lista">
        ${itens.filter((x) => x.grupo === g).map((x) => `<label class="modelo-item ${x.falta ? '' : 'feito'}">
          <input type="checkbox" name="${x.k}" ${x.falta ? 'checked' : 'disabled'}>
          <span class="ic-cat" style="--cor:var(--accent)" aria-hidden="true">${mi(x.ic)}</span>
          <span><b>${esc(x.titulo)}</b><small>${esc(x.desc)}</small></span>
          <span class="tag ${x.falta ? '' : 'pos'}">${x.falta ? (x.k.startsWith('conta') ? 'criar' : `${x.falta} a ${x.ajustar ? 'ajustar' : 'criar'}`) : x.ajustar ? 'tudo certo' : 'já existe'}</span>
        </label>`).join('')}</div>`).join('')}
    </div>
    <footer><span></span><div class="direita">
      <button type="button" class="btn" data-a="cancelar">Cancelar</button>
      <button type="submit" class="btn primario" autofocus ${itens.some((x) => x.falta) ? '' : 'disabled'}>${itens.some((x) => x.falta) ? 'Aplicar o que está marcado' : 'Tudo já existe'}</button>
    </div></footer>
  </form>`;
  const form = dlg.querySelector('form');
  form.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true; btn.classList.add('ocupado');
    let cats = 0; let contas = 0;
    try {
      for (const tipo of ['despesa', 'receita']) if (form[tipo]?.checked) cats += await criarClassesSugeridas(tipo);
      const ajustadas = form.aparencia?.checked ? await ajustarAparencia() : 0;
      let ordem = S.data.categorias.length;
      for (const x of itens.filter((i) => i.m && form[i.k]?.checked && !existeConta(i.m))) {
        S.data.categorias.push(await S.store.saveCategoria({ perfil_id: S.perfilId, ...x.m, ordem: ++ordem, ativo: true }));
        contas++;
      }
      toast(([cats && `${cats} categorias e subcategorias criadas`, contas && `${contas} ${contas === 1 ? 'conta/cartão criado' : 'contas e cartões criados'}`,
        ajustadas && `${ajustadas} ${ajustadas === 1 ? 'categoria ganhou' : 'categorias ganharam'} ícone e cor`].filter(Boolean).join(' · ') || 'Nada a criar: nada marcado ou já existia tudo') + '.');
      fechar(); render();
    } catch (ex) { toast(ex.message, 'erro'); btn.disabled = false; btn.classList.remove('ocupado'); }
  });
  document.body.appendChild(dlg);
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); fechar(); });
  dlg.showModal();
}

function bindSemClasses(main) {
  main.querySelectorAll('[data-a="modelo-familia"]').forEach((b) => b.addEventListener('click', abrirModeloFamilia));
  main.querySelectorAll('[data-a="sugeridas"]').forEach((b) => b.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    b.classList.add('ocupado');
    try {
      const tipo = b.dataset.tipo || 'despesa';
      const outro = tipo === 'despesa' ? 'receita' : 'despesa';
      // Quem começa do zero ganha também o outro lado (sem categorias de receita, nenhuma receita
      // importada recebe sugestão). Se já existe alguma categoria do outro tipo, não mexe nele.
      const criarOutro = !S.data.classes.some((c) => tipoDaClasse(c) === outro);
      let n = await criarClassesSugeridas(tipo);
      if (criarOutro) n += await criarClassesSugeridas(outro);
      toast(n ? `${n} categorias e subcategorias criadas${criarOutro ? ' (gastos e receitas)' : ''}.` : 'Todas as categorias do modelo já existem.');
      render();
    } catch (ex) { toast(ex.message, 'erro'); b.disabled = false; b.classList.remove('ocupado'); }
  }));
}

/* Classificar: fila de grupos (mesma loja/pessoa) com sugestão, atalhos das categorias mais usadas,
   busca por digitação e teclado. "Todos os meses" junta a mesma loja do ano todo num grupo só. */
const CLASS_PERIODO_KEY = 'financas-class-periodo';
const fmtN = (n) => Number(n || 0).toLocaleString('pt-BR');
function classPeriodo() {
  if (!S.classPeriodo) { try { S.classPeriodo = localStorage.getItem(CLASS_PERIODO_KEY) || 'tudo'; } catch { S.classPeriodo = 'tudo'; } }
  return S.classPeriodo === 'mes' ? 'mes' : 'tudo';
}
/** As categorias mais usadas do tipo (as que a pessoa mais escolhe), para os atalhos 1 a 8. */
function classesMaisUsadas(tipo, n = 8) {
  const cont = new Map();
  for (const l of S.data.lancamentos) if (l.classe_id && tipoClasseDe(l.destino) === tipo) cont.set(l.classe_id, (cont.get(l.classe_id) || 0) + 1);
  const ativas = (c) => c && c.ativo !== false && tipoDaClasse(c) === tipo;
  return [...cont.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => classePorId(id)).filter(ativas).slice(0, n);
}

function renderClassificar(main, ano, mes) {
  const prefixo = `${ano}-${pad2(mes)}`;
  const tipo = S.classTipo === 'receita' ? 'receita' : 'despesa';
  const periodo = classPeriodo();
  const tudo = periodo === 'tudo';
  const pendentesDe = tipo === 'receita' ? receitasSemClasse : semClasse;
  const nomeItem = (n) => (tipo === 'receita' ? (n === 1 ? 'receita' : 'receitas') : (n === 1 ? 'gasto' : 'gastos'));
  const doPeriodo = (l) => tudo || String(l.data).startsWith(prefixo);
  const lancPeriodo = S.data.lancamentos.filter((l) => doPeriodo(l) && l.destino === (tipo === 'receita' ? 'receita' : 'despesa'));
  const pulados = S.classPulados || (S.classPulados = new Set());
  const pendTodos = pendentesDe(lancPeriodo);
  const feitos = lancPeriodo.length - pendTodos.length;
  const pct = lancPeriodo.length ? Math.floor((feitos / lancPeriodo.length) * 100) : 0;
  const pendOutroTipo = (tipo === 'receita' ? semClasse : receitasSemClasse)(S.data.lancamentos.filter(doPeriodo)).length;
  const outros = new Map();
  if (!tudo) for (const l of pendentesDe(S.data.lancamentos)) {
    const k = l.data.slice(0, 7);
    if (k !== prefixo) outros.set(k, (outros.get(k) || 0) + 1);
  }
  // Agrupa pelas palavras que identificam a loja/pessoa ("mercadolivre", "joao silva"), ignorando "PIX ENVIADO", datas e códigos.
  // A mesma loja com sugestões diferentes vira grupos separados: "AMAZON BR" (compra) × "AMAZON PRIME" (assinatura).
  const contaPorId = new Map(S.data.categorias.map((c) => [c.id, c]));
  const sugMemo = new Map();
  const sugDe = (l) => {
    const esc0 = l.escopo || escopoDaConta(contaPorId.get(l.categoria_id));
    const k = `${esc0}|${l.descricao}`;
    if (!sugMemo.has(k)) {
      const s = sugerirClasse(l.descricao, tipo, esc0);
      sugMemo.set(k, s.classe_id && classePorId(s.classe_id) ? s : null);
    }
    return sugMemo.get(k);
  };
  const mapa = new Map();
  for (const l of pendTodos) {
    const b = regraPadrao(l.descricao) || normDesc(l.descricao) || 'sem descricao';
    const k = `${b}|${sugDe(l)?.classe_id || ''}`;
    if (!mapa.has(k)) mapa.set(k, { base: b, ls: [] });
    mapa.get(k).ls.push(l);
  }
  const gruposPorBase = new Map();
  for (const { base } of mapa.values()) gruposPorBase.set(base, (gruposPorBase.get(base) || 0) + 1);
  const problemas = conferir(tudo ? '' : prefixo);
  const todosGrupos = [...mapa.entries()]
    .map(([chave, { base, ls }]) => {
      // Loja dividida em grupos: a regra "amazon" levaria a assinatura junto com as compras.
      // A regra fica mais específica ("amazon prime") e só vem marcada se cobrir o grupo todo.
      let texto = base; let lembrar = true;
      if (gruposPorBase.get(base) > 1) {
        texto = palavrasChave(ls[0].descricao).slice(0, 2).join(' ') || base;
        lembrar = texto !== base && ls.every((l) => textoBase(l.descricao).includes(texto));
      }
      return { base: chave, texto, lembrar, ls, total: ls.reduce((s, l) => s + valorLiq(l), 0), sug: sugDe(ls[0]) };
    })
    // primeiro o que resolve mais de uma vez (mais lançamentos), depois o maior valor
    .sort((a, b) => b.ls.length - a.ls.length || b.total - a.total);
  const nPulados = todosGrupos.filter((g) => pulados.has(g.base)).length;
  const fila = todosGrupos.filter((g) => !pulados.has(g.base));
  const limite = S.classLimite || 20;
  const grupos = fila.slice(0, limite);
  const comSugestao = fila.filter((g) => g.sug);
  const POR_SUG = { regra: 'por uma regra', historico: 'igual a um lançamento anterior', nome: 'o nome está na descrição', parecido: 'parecido com um já classificado', palavra: 'pela descrição do banco' };
  const cl = arvoreClasses(tipo);
  // a ordem dos atalhos fica fixa enquanto a tela está aberta (senão o número de cada categoria mudaria a cada clique)
  const memo = S.classRapidas || (S.classRapidas = {});
  const ids = (memo[tipo] || []).filter((id) => classePorId(id) && classePorId(id).ativo !== false); // arquivada sai dos atalhos
  if (ids.length < 8) for (const c of classesMaisUsadas(tipo)) if (ids.length < 8 && !ids.includes(c.id)) ids.push(c.id);
  memo[tipo] = ids;
  const rapidas = ids.map(classePorId);
  const catPorId = new Map(S.data.categorias.map((c) => [c.id, c]));
  const mesesDe = (ls) => {
    const ks = [...new Set(ls.map((l) => l.data.slice(0, 7)))].sort();
    const t = (k) => `${MESES_CURTO[Number(k.slice(5)) - 1].toLowerCase()}/${k.slice(2, 4)}`;
    return ks.length === 1 ? t(ks[0]) : `${ks.length} meses (${t(ks[0])} a ${t(ks[ks.length - 1])})`;
  };

  main.innerHTML = `
    ${cabecalhoMes(ano, mes, '#/classificar', `
      <div class="seg" role="group" aria-label="Período">${[['tudo', 'Todos os meses'], ['mes', 'Só este mês']].map(([k, t]) => `<button data-periodo="${k}" class="${periodo === k ? 'ativo' : ''}" aria-pressed="${periodo === k}">${t}</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Gastos ou receitas">${Object.entries(TIPOS_CLASSE).map(([k, t]) => `<button data-tipo-classe="${k}" class="${tipo === k ? 'ativo' : ''}" aria-pressed="${tipo === k}">${t}</button>`).join('')}</div>
      <button class="btn" data-a="aplicar-regras" title="Usa as regras salvas nos lançamentos ainda sem categoria">Aplicar regras</button>`)}
    ${comSugestao.length > 1 ? `<section class="card sug-todas"><div>${mi('auto_awesome')}<span><b>${comSugestao.length} grupos já têm sugestão</b>
      <small>${fmtN(comSugestao.reduce((n, g) => n + g.ls.length, 0))} ${nomeItem(2)}${tudo ? ' de todos os meses' : ''}. Confira abaixo e confirme um por um, ou todos de uma vez.</small></span></div>
      <button type="button" class="btn primario" data-a="confirmar-todas">Confirmar todas</button></section>` : ''}

    ${!cl.length ? cardSemClasses(tipo) : ''}

    ${blocoConferencia(problemas)}
    ${pendOutroTipo ? `<p class="hint">Também há ${fmtN(pendOutroTipo)} ${tipo === 'receita' ? (pendOutroTipo === 1 ? 'gasto' : 'gastos') : (pendOutroTipo === 1 ? 'receita' : 'receitas')} sem categoria ${tudo ? '' : 'neste mês'}. <a href="#" data-tipo-classe="${tipo === 'receita' ? 'despesa' : 'receita'}">Ver →</a></p>` : ''}

    <section class="card progresso-card">
      <div class="progresso-topo">
        <div><strong>${fmtN(feitos)} de ${fmtN(lancPeriodo.length)}</strong> ${nomeItem(lancPeriodo.length)} ${tudo ? 'de todos os meses' : `de ${MESES[mes - 1].toLowerCase()}`} ${tipo === 'receita' ? 'classificadas' : 'classificados'}
          ${pendTodos.length ? `<span class="sub"> · faltam ${fmtN(pendTodos.length)} em ${fmtN(todosGrupos.length)} ${todosGrupos.length === 1 ? 'grupo' : 'grupos'}</span>` : ''}</div>
        <span class="pct">${pct}%</span>
      </div>
      <div class="progresso grande"><span style="width:${pct}%"></span></div>
      ${outros.size ? `<p class="hint">Outros meses com ${nomeItem(2)} sem categoria:
        ${[...outros.entries()].sort().map(([k, n]) => { const [a, m] = k.split('-').map(Number); return `<a href="#/classificar/${a}/${m}">${MESES_CURTO[m - 1]}/${String(a).slice(2)} (${n})</a>`; }).join(' · ')}</p>` : ''}
      ${pendTodos.length ? `<p class="hint class-teclas">${mi('keyboard')} Rápido: clique num grupo e use <kbd>Enter</kbd> para confirmar a sugestão, ${rapidas.length ? `<kbd>1</kbd>${rapidas.length > 1 ? `–<kbd>${rapidas.length}</kbd>` : ''} para as categorias mais usadas, ` : ''}
        <kbd>/</kbd> para buscar categoria e <kbd>P</kbd> para pular.</p>` : ''}
    </section>

    ${!lancPeriodo.length ? `
      <section class="card vazio">
        <h2>${tipo === 'receita' ? 'Nenhuma receita lançada' : 'Nenhum gasto lançado'}${tudo ? '' : ` em ${MESES[mes - 1].toLowerCase()}`}</h2>
        <p>Importe os extratos das contas e cartões na tela Transações e volte aqui para classificar.</p>
        <div class="acoes"><a class="btn primario" href="#/lancamentos/${ano}/${mes}">Ir para Transações</a></div>
      </section>`
    : !pendTodos.length ? `
      <section class="card vazio pronto">
        <h2>Tudo classificado ✓</h2>
        <p>${tipo === 'receita' ? 'Todas as receitas' : 'Todos os gastos'} ${tudo ? 'de todos os meses' : `de ${MESES[mes - 1].toLowerCase()}`} têm categoria.</p>
        <div class="acoes"><a class="btn primario" href="#/graficos/${ano}/${mes}">Ver quanto foi para cada categoria</a></div>
      </section>`
    : `<div class="grupos">${grupos.map((g, gi) => `
      <section class="card grupo" data-g="${gi}" tabindex="0" aria-label="${esc(g.ls[0].descricao)}">
        <div class="grupo-cab">
          <div class="grupo-txt">
            <b>${esc(g.ls[0].descricao)}</b>
            <span class="sub">${g.ls.length > 1 ? `<span class="tag">${g.ls.length} lançamentos</span> ` : ''}<strong>${fmtBRL(g.total)}</strong> ·
              ${tudo ? mesesDe(g.ls) : `${[...new Set(g.ls.map((l) => fmtDia(l.data)))].slice(0, 4).join(', ')}${g.ls.length > 4 ? '…' : ''}`} ·
              ${[...new Set(g.ls.map((l) => l.conta || catPorId.get(l.categoria_id)?.nome).filter(Boolean))].map(esc).join(', ')}</span>
          </div>
          <div class="grupo-cab-dir">
            <div class="seg" role="radiogroup" aria-label="Pessoal ou empresa">
              ${[['', 'Pela categoria'], ['pessoal', 'Pessoal'], ['empresa', 'Empresa']].map(([v, t]) =>
                `<label><input type="radio" name="lado-${gi}" value="${v}" ${v === '' ? 'checked' : ''}><span>${t}</span></label>`).join('')}
            </div>
            <button type="button" class="btn pequeno" data-pular title="Deixa para depois (tecla P)">${mi('skip_next')}<span>Pular</span></button>
          </div>
        </div>
        ${g.sug ? `<div class="grupo-sugestao">
          ${iconeCat(classePorId(g.sug.classe_id), 'mini')}
          <span>Sugestão: <b>${esc(nomeClasse(classePorId(g.sug.classe_id)))}</b><small>${POR_SUG[g.sug.por] || ''}</small></span>
          <button type="button" class="btn primario" data-classe="${g.sug.classe_id}" title="Confirmar (Enter)">${mi('check')}<span>Confirmar</span></button>
        </div>` : ''}
        ${rapidas.length ? `<div class="chips chips-rapidas"><span class="chips-sub-tit">Mais usadas</span>
          ${rapidas.map((c, i) => `<button type="button" class="chip" data-classe="${c.id}" data-tecla="${i + 1}" style="--cor:${c.cor}" title="${esc(nomeClasse(c))} (tecla ${i + 1})"><kbd>${i + 1}</kbd>${esc(nomeClasse(c))}</button>`).join('')}</div>` : ''}
        <div class="class-busca">${ICON.busca}<input type="search" data-busca-cat placeholder="Digite para achar a categoria (ex.: merc, uber, luz)…" aria-label="Buscar categoria" autocomplete="off"></div>
        <div class="chips chips-achadas" data-achadas hidden></div>
        <details class="class-todas" ${g.sug || rapidas.length ? '' : 'open'}><summary>Todas as categorias</summary>
        ${(() => {
          // Só as categorias principais; as subcategorias abrem ao clicar (a categoria da sugestão fica destacada)
          const raizes = cl.filter((c) => !c.nivel);
          const subsDe = (r) => cl.filter((c) => c.nivel && c.pai_id === r.id);
          const sugRaiz = g.sug ? (classePorId(g.sug.classe_id)?.pai_id || g.sug.classe_id) : null;
          const lado = (c) => (c.escopo_padrao ? `<small>${LADO[c.escopo_padrao]}</small>` : '');
          return `<div class="chips">${raizes.map((r) => {
            const tem = subsDe(r).length > 0;
            return `<button type="button" class="chip ${sugRaiz === r.id ? 'sugerido' : ''}" ${tem ? `data-abre="${r.id}" aria-expanded="false"` : `data-classe="${r.id}"`}
              style="--cor:${r.cor}"><i></i>${esc(r.nome)}${lado(r)}${tem ? mi('expand_more') : ''}</button>`;
          }).join('')}</div>
          ${raizes.filter((r) => subsDe(r).length).map((r) => `<div class="chips chips-sub" data-de="${r.id}" hidden>
            <span class="chips-sub-tit">${esc(r.nome)} ›</span>
            ${subsDe(r).map((c) => `<button type="button" class="chip sub ${g.sug?.classe_id === c.id ? 'sugerido' : ''}" data-classe="${c.id}" style="--cor:${c.cor}" title="${esc(nomeClasse(c))}"><i></i>${esc(c.nome)}</button>`).join('')}
            <button type="button" class="chip sub so-cat" data-classe="${r.id}" style="--cor:${r.cor}"><i></i>Só ${esc(r.nome)}</button>
          </div>`).join('')}`;
        })()}
        </details>
        <div class="grupo-pe">
          <label class="check-linha"><input type="checkbox" data-lembrar ${g.lembrar ? 'checked' : ''}> Lembrar: sempre que a descrição tiver
            <input class="regra-texto" data-texto value="${esc(g.texto)}" aria-label="Texto da regra"></label>
          ${g.ls.length > 1 ? `<details><summary>Escolher quais (${g.ls.length})</summary>
            <div class="grupo-itens">${g.ls.map((l) => `<label class="check-linha"><input type="checkbox" data-id="${l.id}" checked>
              ${fmtDia(l.data)}${tudo ? `/${l.data.slice(2, 4)}` : ''} · ${esc(l.descricao)} · <b>${fmtBRL(l.valor)}</b></label>`).join('')}</div></details>` : ''}
        </div>
      </section>`).join('')}</div>
      ${fila.length > grupos.length ? `<div class="acoes centro"><button type="button" class="btn" data-a="mais-grupos">Mostrar mais ${Math.min(20, fila.length - grupos.length)} grupos (faltam ${fmtN(fila.length - grupos.length)})</button></div>` : ''}
      ${nPulados ? `<p class="hint centro">${nPulados} ${nPulados === 1 ? 'grupo pulado' : 'grupos pulados'}. <a href="#" data-a="despular">Mostrar de novo</a></p>` : ''}`}`;

  bindSemClasses(main);
  bindConferencia(main, problemas);
  main.querySelectorAll('[data-tipo-classe]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); S.classTipo = b.dataset.tipoClasse; S.classLimite = 20; render(); }));
  main.querySelectorAll('[data-periodo]').forEach((b) => b.addEventListener('click', () => {
    S.classPeriodo = b.dataset.periodo; S.classLimite = 20;
    try { localStorage.setItem(CLASS_PERIODO_KEY, S.classPeriodo); } catch { /* sem armazenamento */ }
    render();
  }));
  main.querySelector('[data-a="mais-grupos"]')?.addEventListener('click', () => { S.classLimite = limite + 20; render(); });
  main.querySelector('[data-a="despular"]')?.addEventListener('click', (e) => { e.preventDefault(); pulados.clear(); render(); });
  main.querySelector('[data-a="aplicar-regras"]').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    // só regras de categorias do tipo certo (gasto para despesa, receita para receita)
    const regrasTipo = S.data.regras.filter((r) => classePorId(r.classe_id) && tipoDaClasse(classePorId(r.classe_id)) === tipo);
    const alvo = pendentesDe(S.data.lancamentos).map((l) => ({ l, r: regraPara(l.descricao, regrasTipo) })).filter((x) => x.r);
    if (!alvo.length) { toast(`Nenhum${tipo === 'receita' ? 'a receita' : ' gasto'} sem categoria combina com as regras salvas.`); return; }
    // um envio por (categoria, lado) em vez de um por lançamento
    const grupos = new Map();
    for (const { l, r } of alvo) {
      const k = `${r.classe_id}|${r.escopo || ''}`;
      if (!grupos.has(k)) grupos.set(k, { classe: r.classe_id, escopo: r.escopo || null, ids: [] });
      grupos.get(k).ids.push(l.id);
    }
    b.disabled = true; b.classList.add('ocupado');
    try {
      for (const g of grupos.values()) await classificar(g.ids, g.classe, g.escopo, null);
      const extra = await aplicarAprendizado();
      toast(`${alvo.length} ${nomeItem(alvo.length)} classificados pelas regras${textoAprendeu(extra)}.`);
      render();
    } catch (ex) { b.disabled = false; b.classList.remove('ocupado'); toast(ex.message, 'erro'); }
  });
  main.querySelector('[data-a="confirmar-todas"]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.classList.add('ocupado');
    try {
      let n = 0;
      for (const g of comSugestao) { await classificar(g.ls.map((l) => l.id), g.sug.classe_id, null, null); n += g.ls.length; }
      const extra = await aplicarAprendizado();
      toast(`${n} ${nomeItem(n)} classificados pelas sugestões${textoAprendeu(extra)}.`);
      render();
    } catch (ex) { b.disabled = false; b.classList.remove('ocupado'); toast(ex.message, 'erro'); }
  });

  // Depois de classificar ou pular, a tela volta no mesmo lugar e o próximo grupo já fica selecionado
  const voltarPara = (gi) => {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
    const prox = app.querySelector(`.grupo[data-g="${gi}"]`) || app.querySelector('.grupo:last-of-type');
    prox?.focus({ preventScroll: true });
  };
  const folhas = cl.map((c) => ({ c, nome: normDesc(nomeClasse(c)) }));

  main.querySelectorAll('.grupo').forEach((card) => {
    const gi = Number(card.dataset.g);
    const g = grupos[gi];
    const aplicar = async (classeId) => {
      const marcados = card.querySelectorAll('[data-id]').length
        ? [...card.querySelectorAll('[data-id]:checked')].map((x) => x.dataset.id)
        : g.ls.map((l) => l.id);
      if (!marcados.length) { toast('Marque pelo menos um lançamento.', 'erro'); return; }
      const lado = card.querySelector(`input[name="lado-${gi}"]:checked`).value || null;
      const lembrar = card.querySelector('[data-lembrar]').checked;
      const texto = normDesc(card.querySelector('[data-texto]').value).trim();
      card.classList.add('saindo');
      try {
        await classificar(marcados, classeId, lado, lembrar ? texto : null);
        const extra = await aplicarAprendizado();
        const c = classePorId(classeId);
        toast(`${marcados.length} → ${nomeClasse(c)}${lado ? ` · ${LADO[lado]}` : c?.escopo_padrao ? ` · ${LADO[c.escopo_padrao]}` : ''}${lembrar ? ' · regra salva' : ''}${textoAprendeu(extra)}`);
        voltarPara(gi);
      } catch (e) { card.classList.remove('saindo'); toast(e.message, 'erro'); }
    };
    // um clique em qualquer categoria (sugestão, mais usadas, busca, lista) classifica o grupo
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-classe]');
      if (b && card.contains(b)) { aplicar(b.dataset.classe); return; }
      const abre = e.target.closest('[data-abre]');
      if (abre) {
        const abrir = abre.getAttribute('aria-expanded') !== 'true';
        card.querySelectorAll('[data-abre]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
        card.querySelectorAll('.chips-sub').forEach((x) => { x.hidden = true; });
        if (abrir) { abre.setAttribute('aria-expanded', 'true'); card.querySelector(`.chips-sub[data-de="${abre.dataset.abre}"]`).hidden = false; }
      }
    });
    card.querySelector('[data-pular]').addEventListener('click', () => { pulados.add(g.base); voltarPara(gi); });
    // busca: mostra as categorias que têm o texto (também nas subcategorias); Enter escolhe a primeira
    const busca = card.querySelector('[data-busca-cat]');
    const achadas = card.querySelector('[data-achadas]');
    busca.addEventListener('input', () => {
      const q = normDesc(busca.value).trim();
      const lista = q ? folhas.filter((x) => x.nome.split(/[\s›]+/).some((p) => p.startsWith(q)) || x.nome.includes(q)).slice(0, 10) : [];
      achadas.hidden = !q;
      achadas.innerHTML = lista.length
        ? lista.map((x, i) => `<button type="button" class="chip ${i === 0 ? 'sugerido' : ''}" data-classe="${x.c.id}" style="--cor:${x.c.cor}"><i></i>${esc(nomeClasse(x.c))}</button>`).join('')
        : '<span class="sub">Nenhuma categoria com esse nome.</span>';
    });
    busca.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); achadas.querySelector('[data-classe]')?.click(); }
      if (e.key === 'Escape') { busca.value = ''; busca.dispatchEvent(new Event('input')); card.focus(); }
    });
    // teclado com o grupo selecionado (fora dos campos de texto)
    card.addEventListener('keydown', (e) => {
      if (e.target.matches('input[type="search"], input.regra-texto') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' && e.target === card) { e.preventDefault(); card.querySelector('.grupo-sugestao [data-classe]')?.click(); }
      else if (/^[1-9]$/.test(e.key)) { const b = card.querySelector(`[data-tecla="${e.key}"]`); if (b) { e.preventDefault(); b.click(); } }
      else if (e.key === '/') { e.preventDefault(); busca.focus(); }
      else if (e.key.toLowerCase() === 'p') { e.preventDefault(); card.querySelector('[data-pular]').click(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const outro = main.querySelector(`.grupo[data-g="${gi + (e.key === 'ArrowDown' ? 1 : -1)}"]`);
        if (outro) { e.preventDefault(); outro.focus(); outro.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      }
    });
  });
}

/* ========================================================== categorias */
/* ---------------------------------------------------------- filtro */
const FILTRO_KEY = 'financas-filtro-v1';
const PRESETS = {
  tudo: 'Todo o período',
  ano: 'Este ano',
  anoant: 'Ano passado',
  '12m': 'Últimos 12 meses',
  '6m': 'Últimos 6 meses',
  '3m': 'Últimos 3 meses',
  personalizado: 'Personalizado',
};
function lerFiltro() {
  try { return JSON.parse(localStorage.getItem(FILTRO_KEY)) || { preset: 'tudo' }; } catch { return { preset: 'tudo' }; }
}
function salvarFiltro() {
  try { localStorage.setItem(FILTRO_KEY, JSON.stringify(S.filtro)); } catch { /* sem armazenamento: filtro vale só nesta visita */ }
}
const ymTexto = (n) => `${MESES_CURTO[(n % 100) - 1]}/${String(Math.floor(n / 100)).slice(2)}`;
const ymInput = (n) => `${Math.floor(n / 100)}-${String(n % 100).padStart(2, '0')}`;
const ymDeInput = (s) => { const [a, m] = String(s || '').split('-').map(Number); return a && m ? a * 100 + m : null; };

/** Intervalo {de, ate} (AAAAMM) do filtro, ou null para todo o período. */
function intervalo(f) {
  const d = new Date();
  const a = d.getFullYear(), m = d.getMonth() + 1;
  const ultimos = (n) => {
    const x = new Date(a, m - n, 1);
    return { de: x.getFullYear() * 100 + x.getMonth() + 1, ate: a * 100 + m };
  };
  switch (f.preset) {
    case 'ano': return { de: a * 100 + 1, ate: a * 100 + 12 };
    case 'anoant': return { de: (a - 1) * 100 + 1, ate: (a - 1) * 100 + 12 };
    case '12m': return ultimos(12);
    case '6m': return ultimos(6);
    case '3m': return ultimos(3);
    case 'personalizado': return { de: ymDeInput(f.de) ?? 0, ate: ymDeInput(f.ate) ?? 999912 };
    default: return null;
  }
}

function filtroHTML(f, todasCats) {
  const iv = intervalo(f);
  const sel = f.cats ? todasCats.filter((c) => f.cats.includes(c.id)) : todasCats;
  const ativo = f.preset !== 'tudo' || !!f.cats;
  return `
  <section class="card filtro">
    <label class="campo"><span>Período</span>
      <select name="preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${f.preset === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
    </label>
    <label class="campo"><span>De</span><input type="month" name="de" value="${iv && iv.de ? ymInput(iv.de) : ''}"></label>
    <label class="campo"><span>Até</span><input type="month" name="ate" value="${iv && iv.ate < 999912 ? ymInput(iv.ate) : ''}"></label>
    <details class="filtro-cats">
      <summary class="btn">Despesas: ${sel.length === todasCats.length ? 'todas' : `${sel.length} de ${todasCats.length}`}</summary>
      <div class="filtro-cats-lista">
        ${todasCats.map((c) => `<label><input type="checkbox" value="${c.id}" ${sel.includes(c) ? 'checked' : ''}> ${esc(c.nome)} <small>(${c.tipo === 'debito' ? 'débito' : 'crédito'})</small></label>`).join('')}
      </div>
    </details>
    ${ativo ? '<button class="btn" data-a="limpar-filtro">Limpar filtro</button>' : ''}
  </section>`;
}

function bindFiltro(main, todasCats) {
  const box = main.querySelector('.filtro');
  if (!box) return;
  const aplicar = () => { salvarFiltro(); render(); };
  box.querySelector('[name="preset"]').addEventListener('change', (e) => {
    const iv = intervalo(S.filtro);
    S.filtro = { ...S.filtro, preset: e.target.value };
    if (e.target.value === 'personalizado' && iv) { S.filtro.de = ymInput(iv.de); S.filtro.ate = iv.ate < 999912 ? ymInput(iv.ate) : ''; }
    aplicar();
  });
  box.querySelectorAll('input[type="month"]').forEach((inp) => inp.addEventListener('change', () => {
    S.filtro = {
      ...S.filtro,
      preset: 'personalizado',
      de: box.querySelector('[name="de"]').value,
      ate: box.querySelector('[name="ate"]').value,
    };
    aplicar();
  }));
  box.querySelectorAll('.filtro-cats input').forEach((chk) => chk.addEventListener('change', () => {
    const marcados = [...box.querySelectorAll('.filtro-cats input:checked')].map((x) => x.value);
    S.filtro = { ...S.filtro, cats: marcados.length === todasCats.length ? null : marcados, catsAberto: true };
    aplicar();
  }));
  if (S.filtro.catsAberto) { box.querySelector('.filtro-cats').open = true; S.filtro.catsAberto = false; }
  box.querySelector('[data-a="limpar-filtro"]')?.addEventListener('click', () => { S.filtro = { preset: 'tudo' }; aplicar(); });
}

/* ========================================================== visão geral */
function renderGeral(main) {
  const f = S.filtro;
  const todasCats = cats();
  const c = f.cats ? todasCats.filter((x) => f.cats.includes(x.id)) : todasCats;
  const map = indexMeses(efetivos());
  const iv = intervalo(f);
  const dentro = (r) => !iv || (r.ano * 100 + r.mes >= iv.de && r.ano * 100 + r.mes <= iv.ate);
  const porAno = anosComDados(efetivos())
    .map((ano) => ({ ano, linhas: linhasDoAno(ano, map, c).filter(dentro) }))
    .filter((a) => a.linhas.some((l) => l.temDados));
  const todas = porAno.flatMap((a) => a.linhas);
  const st = estatisticas(todas, c, prefs());

  if (!st.mesesComDados && !efetivos().some(mesTemDados)) {
    main.innerHTML = `
      <section class="vazio card">
        <h1>Bem-vindo às Finanças Marques</h1>
        <p>Ainda não há meses lançados. Importe a sua planilha <b>FINANÇAS GERAIS.xlsx</b> para trazer todo o histórico, ou lance o primeiro mês.</p>
        <div class="acoes">
          <a class="btn primario" href="#/ajustes">Importar planilha</a>
          <button class="btn" data-acao="primeiro">Lançar primeiro mês</button>
        </div>
      </section>`;
    main.querySelector('[data-acao="primeiro"]').addEventListener('click', () => abrirEditor(anoAtual(), new Date().getMonth() + 1));
    return;
  }

  const comDados = todas.filter((r) => r.temDados);
  const creditos = st.porCategoria.filter((p) => p.cat.tipo === 'credito' && p.meses);
  const filtrado = !!iv || !!f.cats;
  const ym = (r) => r.ano * 100 + r.mes;
  const periodo = !comDados.length ? '' : !iv ? 'Todos os anos'
    : `${ymTexto(ym(comDados[0]))} a ${ymTexto(ym(comDados[comDados.length - 1]))}`;
  const cabecalho = `
    ${cabecalhoSimples('Todos os anos', `<span class="sub">${periodo}${periodo ? ' · ' : ''}${st.mesesComDados} ${st.mesesComDados === 1 ? 'mês' : 'meses'}${f.cats ? ' · filtrado' : ''}</span>`)}
    ${filtroHTML(f, todasCats)}`;

  if (!comDados.length) {
    main.innerHTML = `${cabecalho}<section class="card vazio"><p>Nenhum mês lançado neste período.</p></section>`;
    bindFiltro(main, todasCats);
    return;
  }

  main.innerHTML = `
    ${cabecalho}

    <section class="kpis">
      ${kpi('Receita total', st.receitaTotal)}
      ${kpi('Gasto total', st.gastoTotal)}
      ${kpi('Saldo total (receita − despesas)', st.saldoTotal, true)}
      ${kpi('Último saldo informado', st.ultimoSaldo)}
    </section>

    <section class="planilha info-esq">
    ${blocoInfo(filtrado ? 'Informações gerais (filtro)' : 'Informações gerais (todos os anos)', [
      ['', [
        ['Gasto total', st.gastoTotal],
        ['Gasto crédito total', st.creditoTotal],
        ['Receita total', st.receitaTotal],
        ['Saldo total', st.saldoTotal, true],
        ['Média de receita por mês', st.mediaReceita],
        ['Média de despesas por mês', st.mediaDespesas],
        ['Média de gasto no débito', st.mediaDebito],
      ]],
      ['Informações crédito', [
        ...creditos.map((p) => [`Média de gasto ${p.cat.nome}`, p.media]),
        ['Média de gasto no crédito', st.mediaCredito],
      ]],
      ['Informações investimentos', [
        ['Total investido', st.totalInvestido],
        ['Média de investimento por mês', st.mediaInvestimento],
        ['Total de rendimento', st.totalRendimento],
        ['Total de cashback', st.totalCashback],
        ['Total de outras rendas', st.totalOutrasRendas],
        ...tiposRenda().map((t) => [`Total de ${t.nome}`, st.totalPorRenda?.[t.id] ?? 0]),
      ]],
      ['Saldo financeiro (invest. + débito)', [
        ['Último saldo informado', st.ultimoSaldo],
        ['Resultado acumulado', st.resultadoAcumulado, true],
        ['Meses com saldo negativo', st.mesesNegativos, false, 'int'],
      ]],
    ])}
    <div class="coluna">
    <section>
      <h2 class="secao">Ano a ano</h2>
      <div class="anos-grade">
        ${[...porAno].reverse().map(({ ano, linhas }) => {
          const s = estatisticas(linhas, c, prefs());
          const maior = Math.max(s.receitaTotal, s.gastoTotal) || 1;
          return `<a class="card ano-card" href="#/ano/${ano}">
            <div class="ano-card-topo"><b>${ano}</b><span class="sub">${s.mesesComDados} ${s.mesesComDados === 1 ? 'mês' : 'meses'}</span></div>
            <div class="ano-sobra"><span>Sobra</span><strong class="${cls(s.saldoTotal)}">${grande(s.saldoTotal)}</strong></div>
            <div class="ano-barras" aria-hidden="true">
              <div><span>Receita</span><i style="width:${(s.receitaTotal / maior) * 100}%;background:var(--c-receita)"></i><b>${fmtBRL(s.receitaTotal)}</b></div>
              <div><span>Gastos</span><i style="width:${(s.gastoTotal / maior) * 100}%;background:var(--c-despesa)"></i><b>${fmtBRL(s.gastoTotal)}</b></div>
            </div>
            <dl class="lista compacta">
              <div><dt>Investido</dt><dd>${fmtBRL(s.totalInvestido)}</dd></div>
              <div><dt>Resultado do saldo</dt><dd class="${cls(s.resultadoAcumulado)}">${fmtBRL(s.resultadoAcumulado)}</dd></div>
            </dl>
            <span class="ano-ver">Ver o ano →</span>
          </a>`;
        }).join('')}
      </div>
    </section>
    <section class="card grafico">
      ${tituloCard('Receita × despesas por mês', 'Todos os meses lançados, do primeiro ao último.', 'grafico')}
      <div class="canvas-box"><canvas id="g-geral"></canvas></div>
    </section>
    </div>
    </section>`;

  bindFiltro(main, todasCats);
  // Gráfico: do primeiro ao último mês com dados
  const ini = todas.indexOf(comDados[0]);
  const fim = todas.indexOf(comDados[comDados.length - 1]);
  grafico(main.querySelector('#g-geral'), todas.slice(ini, fim + 1));
}

function kpi(label, v, colorir = false) {
  return `<div class="card kpi"><span>${label}</span><strong class="${colorir ? cls(v) : ''}">${fmtBRL(v)}</strong></div>`;
}

/** Bloco único com todas as informações, como a coluna de resumo da planilha. */
function blocoInfo(titulo, secoes) {
  return `<aside class="card info">
    <h2>${esc(titulo)}</h2>
    ${secoes.filter(([, linhas]) => linhas.length).map(([sub, linhas]) => `
      ${sub ? `<h3>${esc(sub)}</h3>` : ''}
      <dl>${linhas.map(([k, v, colorir, tipo]) => `<div><dt>${esc(k)}</dt><dd class="${colorir ? cls(v) : ''}">${tipo === 'int' ? v : fmtBRL(v)}</dd></div>`).join('')}</dl>
    `).join('')}
  </aside>`;
}

/* ================================================================ ano */
/** Cabeçalho do ano: seletor de ano + abas Resumo / Planilha. */
function cabecalhoAno(ano, aba, st) {
  const anos = [...new Set([...anosComDados(efetivos()), anoAtual(), ano, ano - 1, ano + 1])].sort((a, b) => a - b);
  const sufixo = aba === 'planilha' ? '/planilha' : '';
  return `
    <div class="barra-pagina">
      <div class="barra-esq seletor-ano">
        <a class="btn icone discreto" href="#/ano/${ano - 1}${sufixo}" aria-label="Ano anterior">‹</a>
        <a class="btn icone discreto" href="#/ano/${ano + 1}${sufixo}" aria-label="Próximo ano">›</a>
        <select class="titulo-mes" aria-label="Ano">${anos.map((a) => `<option ${a === ano ? 'selected' : ''}>${a}</option>`).join('')}</select>
      </div>
      <div class="barra-dir">
        <div class="abas" role="tablist">
          <a role="tab" href="#/ano/${ano}" class="${aba === 'resumo' ? 'ativo' : ''}" aria-selected="${aba === 'resumo'}">Resumo</a>
          <a role="tab" href="#/ano/${ano}/planilha" class="${aba === 'planilha' ? 'ativo' : ''}" aria-selected="${aba === 'planilha'}">Planilha</a>
        </div>
      </div>
    </div>`;
}

function bindCabecalhoAno(main, aba) {
  main.querySelector('.seletor-ano select').addEventListener('change', (e) => {
    location.hash = `#/ano/${e.target.value}${aba === 'planilha' ? '/planilha' : ''}`;
  });
}

function renderAno(main, ano, aba) {
  if (aba === 'planilha') renderAnoPlanilha(main, ano);
  else renderAnoResumo(main, ano);
}

function renderAnoResumo(main, ano) {
  const c = cats();
  const map = indexMeses(efetivos());
  const linhas = linhasDoAno(ano, map, c);
  const st = estatisticas(linhas, c, prefs());
  const linhasAnt = linhasDoAno(ano - 1, map, c);
  const stAnt = estatisticas(linhasAnt, c, prefs());
  const p = prefs();

  if (!st.mesesComDados) {
    main.innerHTML = `${cabecalhoAno(ano, 'resumo', st)}
      <section class="card vazio">
        <h2>Nenhum mês lançado em ${ano}</h2>
        <p>Comece pelo mês atual na tela <b>Mês</b>, ou abra a aba <b>Planilha</b> e toque em qualquer mês para lançar.</p>
        <div class="acoes"><a class="btn primario" href="#/mes">Ir para o mês</a><a class="btn" href="#/ano/${ano}/planilha">Abrir planilha de ${ano}</a></div>
      </section>`;
    bindCabecalhoAno(main, 'resumo');
    return;
  }

  const com = linhas.filter((l) => l.temDados);
  const pega = (k, maior) => com.filter((l) => l[k] !== null).sort((a, b) => (maior ? b[k] - a[k] : a[k] - b[k]))[0];
  const melhor = pega('saldoMes', true), pior = pega('saldoMes', false);
  const maisGasto = pega('totalDesp', true), maisReceita = pega('receita', true);
  const nomeMes = (l) => (l ? MESES[l.mes - 1] : '—');
  // compara com o ano anterior só se os dois anos tiverem quantidade parecida de meses (um com ao menos metade
  // do outro, nos dois sentidos): 1 mês contra 12 dava "↓ 9073%" (e daria "↓ 92%" em jan/2027 contra 2026)
  const temAnt = stAnt.mesesComDados > 0 && Math.min(st.mesesComDados, stAnt.mesesComDados) * 2 >= Math.max(st.mesesComDados, stAnt.mesesComDados);
  const vsAnt = `vs ${ano - 1}`;

  // Para onde foi a receita do ano
  const receita = st.receitaTotal;
  const sobra = st.saldoTotal;
  const base = Math.max(receita, st.gastoTotal) || 1;
  const partes = [
    ...st.porCategoria.filter((x) => x.total > 0).map((x) => ({ nome: x.cat.nome, valor: x.total, cor: corCat(x.cat) })),
    ...(sobra > 0 ? [{ nome: 'Sobra', valor: sobra, cor: 'var(--sobra)' }] : []),
  ];
  const pctReceita = (v) => (receita > 0 ? ` <small>${Math.round((v / receita) * 100)}%</small>` : '');

  const metaAno = receita * p.pct_investir;
  const pctMeta = metaAno > 0 ? Math.min(100, (st.totalInvestido / metaAno) * 100) : 0;
  const maxGastar = st.maximoGastar;

  main.innerHTML = `${cabecalhoAno(ano, 'resumo', st)}
    <div class="mes-grid">
      <section class="card hero">
        <div class="hero-cab">
          <div>
            <span class="rotulo">Sobra de ${ano} (receita − despesas)</span>
            <strong class="valor-grande ${cls(sobra)}">${grande(sobra)}</strong>
            <p class="sub">${receita > 0
              ? sobra >= 0 ? `<span class="pos">${Math.round((sobra / receita) * 100)}% da receita</span> ficou com você`
                : `<span class="neg">gastou ${fmtBRL(-sobra)} além da receita</span>`
              : 'sem receita lançada'}
              ${temAnt ? delta(sobra, stAnt.saldoTotal, vsAnt) : ''}</p>
          </div>
          <div class="hero-lado">
            <div><span>Receita do ano</span><strong>${fmtBRL(receita)}</strong>${temAnt ? delta(receita, stAnt.receitaTotal, vsAnt) : ''}</div>
            <div><span>Despesas do ano</span><strong>${fmtBRL(st.gastoTotal)}</strong>${temAnt ? delta(st.gastoTotal, stAnt.gastoTotal, vsAnt, true) : ''}</div>
            ${(() => { const aj = contasEmprestimo().length ? ajusteDiaADia(`${ano}-01-01`, `${ano}-12-31`) : 0; return aj ? `<div title="Sem os gastos pagos com o empréstimo e contando a parcela inteira. Os lançamentos não mudam."><span>Sobra do dia a dia (sem o empréstimo)</span><strong class="${cls(sobra + aj)}">${fmtBRL(sobra + aj)}</strong></div>` : ''; })()}
          </div>
          <div class="ilustra hero-ilustra">${ILUSTRA.carteira}</div>
        </div>
        <div class="barra-empilhada" role="img" aria-label="Divisão da receita do ano">
          ${partes.map((x) => `<span style="width:${(x.valor / base) * 100}%;background:${corVisivel(x.cor)}" title="${esc(x.nome)}: ${fmtBRL(x.valor)}"></span>`).join('')}
        </div>
        <ul class="legenda">
          ${partes.map((x) => `<li><span class="dot" style="background:${corVisivel(x.cor)}"></span><span>${esc(x.nome)}</span><b>${fmtBRL(x.valor)}${pctReceita(x.valor)}</b></li>`).join('')}
        </ul>
      </section>

      ${blocoGanhos(linhas, ano)}

      <section class="card">
        ${tituloCard('Médias por mês', 'Contam só os meses lançados.', 'calendario')}
        <dl class="lista">
          <div><dt>Receita</dt><dd>${fmtBRL(st.mediaReceita)}</dd></div>
          <div><dt>Despesas</dt><dd>${fmtBRL(st.mediaDespesas)}</dd></div>
          <div><dt>No débito</dt><dd>${fmtBRL(st.mediaDebito)}</dd></div>
          <div><dt>No crédito</dt><dd>${fmtBRL(st.mediaCredito)}</dd></div>
          <div><dt>Investimento</dt><dd>${fmtBRL(st.mediaInvestimento)}</dd></div>
        </dl>
        <p class="hint">Contam só os meses lançados (${st.mesesComDados}).</p>
      </section>

      <section class="card grafico largo">
        ${tituloCard(`Mês a mês em ${ano}`, 'Receita, despesas e sobra de cada mês.')}
        <div class="canvas-box"><canvas id="g-ano"></canvas></div>
      </section>

      <section class="card">
        ${tituloCard('Cartões e contas no ano', 'Quanto foi gasto em cada um.', 'cartoes')}
        ${st.porCategoria.filter((x) => x.meses).map((x) => `
          <div class="linha-cat">
            <span class="dot" style="background:${corCat(x.cat)}"></span>
            <div class="nome">${esc(x.cat.nome)}<small>${x.cat.tipo === 'debito' ? 'débito' : 'crédito'} · média ${fmtBRL(x.media)}/mês</small></div>
            <div class="val"><strong>${fmtBRL(x.total)}</strong><span class="delta">${st.gastoTotal ? Math.round((x.total / st.gastoTotal) * 100) : 0}% das despesas</span></div>
          </div>`).join('')}
        <div class="linha-total"><span>Crédito ${fmtBRL(st.creditoTotal)} · Débito ${fmtBRL(st.debitoTotal)}</span></div>
      </section>

      <section class="card">
        ${tituloCard('Destaques do ano', 'Os melhores e os piores meses.', 'grafico')}
        <dl class="lista">
          <div><dt>Melhor mês (maior sobra)</dt><dd>${nomeMes(melhor)}<small class="pos">${melhor ? fmtBRL(melhor.saldoMes) : ''}</small></dd></div>
          <div><dt>Pior mês (menor sobra)</dt><dd>${nomeMes(pior)}<small class="${cls(pior?.saldoMes)}">${pior ? fmtBRL(pior.saldoMes) : ''}</small></dd></div>
          <div><dt>Mês com mais despesas</dt><dd>${nomeMes(maisGasto)}<small>${maisGasto ? fmtBRL(maisGasto.totalDesp) : ''}</small></dd></div>
          <div><dt>Mês com mais receita</dt><dd>${nomeMes(maisReceita)}<small>${maisReceita ? fmtBRL(maisReceita.receita) : ''}</small></dd></div>
          <div><dt>Meses com saldo negativo</dt><dd>${st.mesesNegativos}</dd></div>
        </dl>
      </section>

      <section class="card">
        ${tituloCard('Investimentos', 'Total guardado e a meta do ano.', 'cofrinho')}
        <dl class="lista">
          <div><dt>Total investido</dt><dd>${fmtBRL(st.totalInvestido)}</dd></div>
          <div><dt>Meta do ano (${fmtPct(p.pct_investir)} da receita)</dt><dd>${fmtBRL(metaAno)}</dd></div>
        </dl>
        <div class="progresso"><span style="width:${pctMeta}%"></span></div>
        <dl class="lista">
          <div><dt>Rendimento dos investimentos</dt><dd>${fmtBRL(st.totalRendimento)}</dd></div>
          <div><dt>Reserva esperada (${p.meses_reserva}× receita média)</dt><dd>${fmtBRL(st.reservaEsperada)}</dd></div>
        </dl>
      </section>

      <section class="card">
        ${tituloCard('Metas', 'A média do ano comparada às metas.', 'alvo')}
        <dl class="lista">
          <div><dt>Máximo para gastar por mês (${fmtPct(p.pct_max_gasto)})</dt><dd>${fmtBRL(maxGastar)}</dd></div>
          <div><dt>Despesa média por mês</dt><dd class="${st.mediaDespesas > maxGastar ? 'neg' : 'pos'}">${fmtBRL(st.mediaDespesas)}</dd></div>
          <div><dt>Investir por mês (${fmtPct(p.pct_investir)})</dt><dd>${fmtBRL(st.investirEsperado)}</dd></div>
          <div><dt>Investimento médio por mês</dt><dd class="${st.mediaInvestimento >= st.investirEsperado ? 'pos' : 'neg'}">${fmtBRL(st.mediaInvestimento)}</dd></div>
        </dl>
      </section>

      <!-- Saldo financeiro + evolução no mesmo quadro, ocupando duas colunas (o gráfico precisa de largura) -->
      <section class="card grafico span-2">
        ${tituloCard('Saldo financeiro', 'Como o dinheiro guardado evoluiu no ano (saldo no dia 1º de cada mês).', 'cofre')}
        <div class="saldo-evolucao">
          <dl class="lista">
            <div><dt>Saldo no início do ano</dt><dd>${fmtBRL(st.saldoInicio)}</dd></div>
            <div><dt>Último saldo informado</dt><dd>${fmtBRL(st.ultimoSaldo)}</dd></div>
            <div class="destaque"><dt>Resultado acumulado</dt><dd class="${cls(st.resultadoAcumulado)}">${fmtBRL(st.resultadoAcumulado)}</dd></div>
            <div><dt>Média do resultado por mês</dt><dd class="${cls(st.mediaResultado)}">${fmtBRL(st.mediaResultado)}</dd></div>
          </dl>
          <div class="canvas-box pequeno"><canvas id="g-saldo"></canvas></div>
        </div>
      </section>

      ${temAnt ? `
      <section class="card largo">
        ${tituloCard(`Comparado a ${ano - 1}`, 'Este ano contra o anterior.', 'grafico')}
        <div class="comparativo">
          ${[
            ['Receita', st.receitaTotal, stAnt.receitaTotal, false],
            ['Despesas', st.gastoTotal, stAnt.gastoTotal, true],
            ['Sobra', st.saldoTotal, stAnt.saldoTotal, false],
            ['Investido', st.totalInvestido, stAnt.totalInvestido, false],
            ['Despesa média/mês', st.mediaDespesas, stAnt.mediaDespesas, true],
          ].map(([k, a, b, menor]) => `<div><span>${k}</span><strong>${fmtBRL(a)}</strong><small>${ano - 1}: ${fmtBRL(b)}</small>${delta(a, b, '', menor)}</div>`).join('')}
        </div>
      </section>` : ''}
    </div>`;

  bindCabecalhoAno(main, 'resumo');
  grafico(main.querySelector('#g-ano'), linhas);
  graficoSaldo(main.querySelector('#g-saldo'), linhas);
}

function graficoSaldo(canvas, linhas) {
  if (!window.Chart || !canvas) return;
  const text = cssVar('--muted');
  S.charts.push(new Chart(canvas, {
    type: 'line',
    data: {
      labels: linhas.map((r) => MESES_CURTO[r.mes - 1]),
      datasets: [{
        label: 'Saldo inicial', data: linhas.map((r) => r.saldoIni), spanGaps: true, tension: 0.3,
        borderColor: cssVar('--accent'), backgroundColor: cssVar('--accent'), pointRadius: 3,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtBRL(c.parsed.y) } } },
      scales: {
        x: { grid: { display: false }, ticks: { color: text } },
        y: { grid: { color: cssVar('--border') }, ticks: { color: text, callback: (v) => v.toLocaleString('pt-BR') } },
      },
    },
  }));
}

function renderAnoPlanilha(main, ano) {
  const c = cats();
  const map = indexMeses(efetivos());
  const linhas = linhasDoAno(ano, map, c);
  // Mostra categorias ativas + inativas que têm valor neste ano
  const colunas = c.filter((cat) => cat.ativo !== false || linhas.some((l) => l.desp[cat.id] !== null));
  const st = estatisticas(linhas, c, prefs());

  const td = (v, colorir = false, calc = false) =>
    `<td class="${calc ? 'calc ' : ''}${colorir ? cls(v) : ''}">${v === null || v === undefined ? '' : fmtNum(v)}</td>`;
  const tdF = (v, f) => `<td${f ? ` title="=${esc(f.replace(/\./g, ','))}"` : ''}>${v === null || v === undefined ? '' : fmtNum(v)}${f ? '<i class="fx">fx</i>' : ''}</td>`;
  const tot = (k) => linhas.reduce((s, l) => s + (l[k] ?? 0), 0);

  main.innerHTML = `
    ${cabecalhoAno(ano, 'planilha', st)}

    ${st.mesesComDados ? `
    <section class="kpis">
      ${kpi(`Receita ${ano}`, st.receitaTotal)}
      ${kpi(`Gasto ${ano}`, st.gastoTotal)}
      ${kpi('Saldo do ano (receita − despesas)', st.saldoTotal, true)}
      ${kpi('Último saldo informado', st.ultimoSaldo)}
    </section>` : ''}

    <section class="planilha ${st.mesesComDados ? 'info-dir' : ''}">
    <div class="coluna">
    <section class="card">
      <div class="tabela-wrap">
        <table class="tabela ano">
          <thead><tr>
            <th>Mês</th><th>Receita total</th>
            ${colunas.map((cat) => `<th>${esc(cat.nome)}</th>`).join('')}
            <th class="calc">Total despesas</th><th class="calc">Saldo mês</th>
            <th>Investimento</th><th>Rendimento</th><th>Cashback</th><th>Outras rendas</th>${tiposRenda().map((t) => `<th>${esc(t.nome)}</th>`).join('')}<th>Saldo inicial</th>
            <th class="calc">Saldo final</th><th class="calc">Resultado saldo</th>
          </tr></thead>
          <tbody>
            ${linhas.map((l) => {
              const f = l.rec?.formulas || {};
              return `<tr class="clicavel ${l.temDados ? '' : 'vazio'}" data-mes="${l.mes}" tabindex="0">
                <th>${MESES[l.mes - 1]}${l.rec?.observacao ? ` <i class="nota" title="${esc(l.rec.observacao)}">●</i>` : ''}</th>
                ${tdF(l.receita, f.receita)}
                ${colunas.map((cat) => tdF(l.desp[cat.id], f['cat:' + cat.id])).join('')}
                ${td(l.totalDesp, false, true)}${td(l.saldoMes, true, true)}
                ${l.investirSobra && l.investimentoSobra !== null ? `<td title="Direto ${fmtBRL(l.investimentoDireto ?? 0)} + o que sobrou ${fmtBRL(l.investimentoSobra)}">${fmtNum(l.investimento)}<i class="fx">+sobra</i></td>` : tdF(l.investimento, f.investimento)}${tdF(l.rendimento, f.rendimento)}${tdF(l.cashback, f.cashback)}${tdF(l.outrasRendas, f.outras_rendas)}${tiposRenda().map((t) => tdF(l.rendas?.[t.id] ?? null, f['renda:' + t.id])).join('')}${tdF(l.saldoIni, f.saldo_inicial)}
                ${td(l.saldoFin, false, true)}${td(l.resultado, true, true)}
              </tr>`;
            }).join('')}
          </tbody>
          <tfoot><tr>
            <th>Total</th><td>${fmtNum(tot('receita'))}</td>
            ${colunas.map((cat) => `<td>${fmtNum(linhas.reduce((s, l) => s + (l.desp[cat.id] ?? 0), 0))}</td>`).join('')}
            <td class="calc">${fmtNum(st.gastoTotal)}</td><td class="calc ${cls(st.saldoTotal)}">${fmtNum(st.saldoTotal)}</td>
            <td>${fmtNum(st.totalInvestido)}</td><td>${fmtNum(st.totalRendimento)}</td><td>${fmtNum(st.totalCashback)}</td><td>${fmtNum(st.totalOutrasRendas)}</td>${tiposRenda().map((t) => `<td>${fmtNum(st.totalPorRenda?.[t.id] ?? 0)}</td>`).join('')}<td></td><td class="calc"></td>
            <td class="calc ${cls(st.resultadoAcumulado)}">${fmtNum(st.resultadoAcumulado)}</td>
          </tr></tfoot>
        </table>
      </div>
    </section>

    ${st.mesesComDados ? `
    <section class="card grafico">
      <h2>Receita × despesas em ${ano}</h2>
      <div class="canvas-box"><canvas id="g-ano"></canvas></div>
    </section>` : ''}
    </div>

    ${st.mesesComDados ? blocoInfo(`Informações gerais ${ano}`, [
      ['', [
        ['Gasto total', st.gastoTotal],
        ['Receita total', st.receitaTotal],
        ['Saldo total', st.saldoTotal, true],
        ['Média de receita por mês', st.mediaReceita],
        ['Média de despesas por mês', st.mediaDespesas],
        ['Média de gasto no crédito', st.mediaCredito],
        ['Média de gasto no débito', st.mediaDebito],
      ]],
      ['Informações crédito', [
        ...st.porCategoria.filter((p) => p.cat.tipo === 'credito' && p.meses).map((p) => [`Média de gasto ${p.cat.nome}`, p.media]),
        ['Total gasto no crédito', st.creditoTotal],
      ]],
      ['Informações investimentos', [
        ['Total investido', st.totalInvestido],
        ['Média de investimento por mês', st.mediaInvestimento],
        ['Total de rendimento', st.totalRendimento],
        ['Total de cashback', st.totalCashback],
        ['Total de outras rendas', st.totalOutrasRendas],
        ...tiposRenda().map((t) => [`Total de ${t.nome}`, st.totalPorRenda?.[t.id] ?? 0]),
      ]],
      ['Organização finanças', [
        [`Dinheiro esperado investir (${fmtPct(prefs().pct_investir)})`, st.investirEsperado],
        [`Reserva esperada (${prefs().meses_reserva}× receita)`, st.reservaEsperada],
        [`Dinheiro máximo para gastar (${fmtPct(prefs().pct_max_gasto)})`, st.maximoGastar],
      ]],
      ['Saldo financeiro (invest. + débito)', [
        ['Saldo no início do ano', st.saldoInicio],
        ['Último saldo informado', st.ultimoSaldo],
        ['Resultado acumulado no ano', st.resultadoAcumulado, true],
        ['Média do resultado por mês', st.mediaResultado, true],
        ['Meses com saldo negativo', st.mesesNegativos, false, 'int'],
      ]],
    ]) : ''}
    </section>`;

  bindCabecalhoAno(main, 'planilha');
  main.querySelectorAll('tr[data-mes]').forEach((tr) => {
    const abrir = () => abrirEditor(ano, Number(tr.dataset.mes));
    tr.addEventListener('click', abrir);
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrir(); });
  });
  if (st.mesesComDados) grafico(main.querySelector('#g-ano'), linhas);
}

/* ============================================================ editor */
async function garantirCategorias() {
  if (S.data.categorias.length) return;
  const padrao = [
    { nome: 'Débito', tipo: 'debito', ordem: 1, ativo: true },
    { nome: 'Cartão de crédito', tipo: 'credito', ordem: 2, ativo: true },
  ];
  for (const c of padrao) S.data.categorias.push(await S.store.saveCategoria({ ...c, perfil_id: S.perfilId }));
}

async function abrirEditor(ano, mes) {
  try { await garantirCategorias(); } catch (e) { toast(e.message, 'erro'); return; }
  const rec = S.data.meses.find((m) => m.ano === ano && m.mes === mes) || { ano, mes, despesas: {}, formulas: {} };
  const f = rec.formulas || {};
  // Mês "efetivo": inclui as somas dos lançamentos (campos em ef.auto vêm dos lançamentos)
  const ef = efetivos().find((m) => m.ano === ano && m.mes === mes) || { despesas: {}, auto: {} };
  const autoVal = (name) => (ef.auto?.[name] ? (name.startsWith('cat:') ? ef.despesas[name.slice(4)] : ef[name]) : undefined);
  const c = cats().filter((cat) => cat.ativo !== false || (rec.despesas?.[cat.id] ?? null) !== null || ef.auto?.['cat:' + cat.id]);
  const prox = efetivos().find((m) => (mes === 12 ? m.ano === ano + 1 && m.mes === 1 : m.ano === ano && m.mes === mes + 1));

  const campo = (name, label, value, formula, hint = '') => {
    const n = ef.auto?.[name];
    if (n) {
      return `
      <label class="campo auto">
        <span>${esc(label)}</span>
        <input name="${esc(name)}" value="${esc(fmtNum(autoVal(name)))}" disabled>
        <small class="hint">${ICON.lista} Soma de ${n} ${n === 1 ? 'lançamento' : 'lançamentos'}. Para mudar, use a tela
          <a href="#/lancamentos/${ano}/${mes}" data-fechar>Transações</a>.</small>
      </label>`;
    }
    return `
    <label class="campo">
      <span>${esc(label)}</span>
      <input name="${esc(name)}" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(toInputText(value, formula))}">
      <small class="calc-preview"></small>
      ${hint ? `<small class="hint">${hint}</small>` : ''}
    </label>`;
  };

  const dlg = document.createElement('dialog');
  dlg.className = 'editor';
  dlg.innerHTML = `
    <form method="dialog">
      <header>
        <button type="button" class="btn icone" data-nav="-1" aria-label="Mês anterior">‹</button>
        <h2>${MESES[mes - 1]} de ${ano}</h2>
        <button type="button" class="btn icone" data-nav="1" aria-label="Próximo mês">›</button>
      </header>
      <div class="corpo">
        <p class="dica">Pode digitar contas direto, sem "=": <code>1598,40-38,90</code> · <code>3x49,90</code> · <code>300/2</code></p>
        <fieldset><legend>Receita</legend>
          ${campo('receita', 'Receita total do mês', rec.receita, f.receita, 'Tudo o que entrou: salário, venda de produto, venda de item usado, Pix recebido… Só não entram rendimento, cashback e outras rendas (campos abaixo).')}
        </fieldset>
        <fieldset><legend>Despesas</legend>
          ${c.map((cat) => campo('cat:' + cat.id, `${cat.nome} (${cat.tipo === 'debito' ? 'débito' : 'crédito'})`, rec.despesas?.[cat.id], f['cat:' + cat.id])).join('')}
          <a class="link-peq" href="#/ajustes">+ adicionar cartão/categoria</a>
        </fieldset>
        <fieldset><legend>Entradas fora da receita</legend>
          ${campo('rendimento', 'Rendimento dos investimentos', rec.rendimento, f.rendimento, 'Juros e rendimento do dinheiro guardado (CDB, poupança, caixinha…).')}
          ${campo('cashback', 'Cashback', rec.cashback, f.cashback, 'Dinheiro de volta do cartão ou de compras.')}
          ${campo('outras_rendas', 'Outras rendas', rec.outras_rendas, f.outras_rendas, 'Dividendos, juros de outros investimentos, prêmios… Anote a origem em Observação.')}
          ${tiposRenda().map((t) => campo('renda:' + t.id, t.nome, rec.rendas?.[t.id], f['renda:' + t.id])).join('')}
          <button type="button" class="link-peq" data-acao="novo-tipo-renda">+ criar tipo de rendimento</button>
        </fieldset>
        <fieldset><legend>Investimento e saldo</legend>
          ${campo('investimento', 'Investimento direto (guardado no mês)', rec.investimento, f.investimento, 'O que você guardou de propósito: no começo do mês, num dia qualquer…')}
          <label class="campo-marcar"><input type="checkbox" name="investir_sobra" ${rec.investir_sobra ? 'checked' : ''}>
            <span><b>Investir também o que sobrar no mês</b><small>O que sobra (receita − despesas − investimento direto) entra como investimento do mês, somado ao direto.</small></span></label>
          ${campo('saldo_inicial', 'Saldo inicial (1º dia do mês)', rec.saldo_inicial, f.saldo_inicial, 'Quanto você tinha no total (investimento + débito) no 1º dia do mês. O saldo final deste mês vem do saldo inicial do mês seguinte.')}
        </fieldset>
        <label class="campo"><span>Observação</span><textarea name="observacao" rows="2">${esc(rec.observacao || '')}</textarea></label>
        <div class="resumo-mes"></div>
      </div>
      <footer>
        ${mesTemDados(rec) ? '<button type="button" class="btn perigo" data-acao="limpar">Limpar mês</button>' : '<span></span>'}
        <div class="direita">
          <button type="button" class="btn" data-acao="cancelar">Cancelar</button>
          <button type="submit" class="btn primario">Salvar</button>
        </div>
      </footer>
    </form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form');
  const fechar = () => { dlg.close(); dlg.remove(); };

  function ler() {
    // valores de tipos de rendimento apagados não aparecem no formulário, mas continuam guardados no mês
    const ativosRenda = new Set(tiposRenda().map((t) => t.id));
    const rendasGuardadas = Object.fromEntries(Object.entries(rec.rendas || {}).filter(([id]) => !ativosRenda.has(id)));
    const out = { perfil_id: S.perfilId, ano, mes, despesas: {}, rendas: rendasGuardadas, formulas: {}, observacao: form.observacao.value.trim() || null };
    for (const id of Object.keys(rendasGuardadas)) if (rec.formulas?.['renda:' + id]) out.formulas['renda:' + id] = rec.formulas['renda:' + id];
    let erro = null;
    // Campos travados (vindos dos lançamentos) não são salvos no mês
    out.investir_sobra = !!form.investir_sobra?.checked;
    form.querySelectorAll('input[name]:not([disabled]):not([type="checkbox"])').forEach((inp) => {
      const prev = inp.parentElement.querySelector('.calc-preview');
      try {
        const { value, formula } = parseExpr(inp.value);
        inp.classList.remove('invalido');
        prev.textContent = formula ? `= ${fmtBRL(value)}` : '';
        if (inp.name.startsWith('cat:')) {
          if (value !== null) out.despesas[inp.name.slice(4)] = value;
        } else if (inp.name.startsWith('renda:')) {
          if (value !== null) out.rendas[inp.name.slice(6)] = value;
        } else out[inp.name] = value;
        if (formula) out.formulas[inp.name] = formula;
      } catch (e) {
        inp.classList.add('invalido');
        prev.textContent = e.message;
        erro = erro || e.message;
      }
    });
    return { out, erro };
  }

  function atualizarResumo() {
    const { out } = ler();
    const vals = Object.values(out.despesas);
    for (const [campo] of Object.entries(ef.auto || {})) if (campo.startsWith('cat:')) vals.push(autoVal(campo));
    const total = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    const receita = autoVal('receita') ?? out.receita;
    const saldo = total === null ? null : (receita ?? 0) - total;
    const fin = prox?.saldo_inicial ?? null;
    const invDireto = autoVal('investimento') ?? out.investimento ?? 0; // o investimento pode vir dos lançamentos (campo travado)
    const res = out.saldo_inicial !== null && out.saldo_inicial !== undefined && fin !== null ? fin - out.saldo_inicial : null;
    dlg.querySelector('.resumo-mes').innerHTML = `
      <div><span>Total despesas</span><strong>${fmtBRL(total)}</strong></div>
      <div><span>Saldo do mês</span><strong class="${cls(saldo)}">${fmtBRL(saldo)}</strong></div>
      <div><span>Resultado saldo</span><strong class="${cls(res)}">${res === null ? '—' : fmtBRL(res)}</strong></div>
      ${out.investir_sobra ? `<div><span>Investido no mês (direto + sobra)</span><strong>${saldo === null ? '—' : fmtBRL(invDireto + Math.max(0, saldo - invDireto))}</strong></div>` : ''}`;
  }

  form.addEventListener('input', atualizarResumo);
  atualizarResumo();
  // criar um tipo de rendimento sem sair do mês: o campo novo aparece na hora
  form.querySelector('[data-acao="novo-tipo-renda"]')?.addEventListener('click', async (e) => {
    const botao = e.currentTarget; // guardado antes da espera (depois dela o evento já não aponta o botão)
    const t = await criarTipoRenda();
    if (!t) return;
    botao.insertAdjacentHTML('beforebegin', campo('renda:' + t.id, t.nome, null, null));
    form.querySelector(`[name="renda:${t.id}"]`)?.focus();
  });

  async function salvar() {
    const { out, erro } = ler();
    if (erro) { toast('Corrija os campos em vermelho.', 'erro'); return false; }
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      // "investir o que sobrar" sozinho também é dado do mês (ex.: mês todo vindo dos lançamentos)
      if (!mesTemDados(out) && !out.observacao && !out.investir_sobra) {
        if (mesTemDados(rec) || rec.observacao || rec.investir_sobra) await S.store.deleteMes(S.perfilId, ano, mes); // inclui mês que só guardava "investir sobra"
        S.data.meses = S.data.meses.filter((m) => !(m.ano === ano && m.mes === mes));
      } else {
        const salvo = await S.store.saveMes(out);
        const i = S.data.meses.findIndex((m) => m.ano === ano && m.mes === mes);
        if (i >= 0) S.data.meses[i] = salvo; else S.data.meses.push(salvo);
      }
      toast(`${MESES[mes - 1]} de ${ano} salvo.`);
      return true;
    } catch (e) {
      toast('Erro ao salvar: ' + e.message, 'erro');
      return false;
    } finally {
      btn.disabled = false;
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (await salvar()) {
      fechar();
      const r = rota();
      const destino = r.view === 'mes' ? `#/mes/${ano}/${mes}`
        : r.view === 'ano' ? `#/ano/${ano}${r.aba === 'planilha' ? '/planilha' : ''}` : location.hash;
      if (destino !== location.hash) location.hash = destino; else render();
    }
  });
  dlg.querySelector('[data-acao="cancelar"]').addEventListener('click', fechar);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  dlg.querySelectorAll('a.link-peq, a[data-fechar]').forEach((a) => a.addEventListener('click', fechar));
  dlg.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', async () => {
    const d = Number(b.dataset.nav);
    const alvo = new Date(ano, mes - 1 + d, 1);
    fechar();
    abrirEditor(alvo.getFullYear(), alvo.getMonth() + 1);
  }));
  dlg.querySelector('[data-acao="limpar"]')?.addEventListener('click', async () => {
    if (!confirm(`Apagar todos os valores de ${MESES[mes - 1]} de ${ano}?`)) return;
    try {
      await S.store.deleteMes(S.perfilId, ano, mes);
      S.data.meses = S.data.meses.filter((m) => !(m.ano === ano && m.mes === mes));
      toast('Mês apagado.');
      fechar();
      render();
    } catch (e) { toast(e.message, 'erro'); }
  });
  dlg.showModal();
  if (!mesTemDados(rec)) form.querySelector('input[name="receita"]').focus();
}

/* ============================================================== ajuda */
const GLOSSARIO = [
  ['Receita', 'Todo o dinheiro que entrou no mês: salário, pró-labore, faturamento, venda de produto, venda de item usado, Pix recebido. Se vier de vários lugares, digite a conta direto, sem "=": 2500+800.'],
  ['Débito / conta', 'Gastos pagos direto da conta: Pix, boleto, débito, transferências. Pode ter mais de uma categoria de débito (ex.: "Débito pessoal", "Funcionários").'],
  ['Crédito (cartões)', 'O valor da fatura de cada cartão no mês. Cada cartão é uma categoria: "Crédito Iogo", "Cartão empresa"...'],
  ['Total de despesas', 'Débito + todos os cartões. Calculado sozinho.'],
  ['Sobra do mês (saldo do mês)', 'Receita − despesas. Verde: sobrou dinheiro. Vermelho: gastou mais do que entrou.'],
  ['Investimento', 'Quanto foi guardado/investido no mês de propósito (investimento direto).'],
  ['Investir o que sobrar', 'Marcado no mês, o que sobra (receita − despesas − investimento direto) também conta como investido, somado ao direto.'],
  ['Entradas fora da receita', 'Dinheiro que entra mas não é receita do mês: Rendimento dos investimentos (CDB, poupança, caixinha), Cashback, Outras rendas (dividendos, prêmios…) e os tipos de rendimento que você criar em Ajustes. Anote a origem em Observação.'],
  ['Saldo inicial', 'Quanto havia no total (conta + investimentos) no dia 1º do mês. É o número que mostra se o patrimônio cresceu.'],
  ['Saldo final', 'É o saldo inicial do mês seguinte, puxado sozinho. Por isso ele só aparece depois que o mês seguinte é lançado.'],
  ['Resultado do saldo', 'Saldo final − saldo inicial. Mostra quanto o dinheiro guardado cresceu (verde) ou diminuiu (vermelho) no mês.'],
  ['Médias', 'Contam só os meses lançados. Um mês em branco não puxa a média para baixo.'],
  ['Transferência entre contas', 'Dinheiro passando de uma conta sua para outra (ex.: Santander pessoal → Santander Empresas) ou pagamento da fatura do cartão. Fica registrado, mas não conta como receita nem gasto.'],
  ['Regra automática', 'Se a descrição tem um texto (ex.: "joao silva", "mercadolivre"), o gasto já entra com a categoria certa. Criada ao classificar com "Lembrar" marcado.'],
  ['Organização (15% / 6× / 70%)', 'Metas a partir da receita média: investir 15%, ter reserva de 6 meses de receita e gastar no máximo 70%. Os percentuais mudam em Ajustes.'],
];

/* ============================================================ relatórios
   Busca com filtros, no estilo dos Relatórios do Minhas Finanças: período, tipo, contas e cartões,
   categorias, pessoal/empresa, valor e texto. Agrupa por categoria, conta, mês, dia, descrição ou
   pessoal × empresa, mostra gráfico + tabela + lista e exporta para Excel (CSV) ou imprime.
   Os filtros ficam lembrados neste navegador. */
const REL_PADRAO = { periodo: 'mes', de: '', ate: '', mesSel: '', tipo: 'despesas', texto: '', contas: [], classes: [], lado: 'todos', forma: 'todas', min: '', max: '', grupo: 'categoria', ordem: 'data' };
/** Atalhos do calendário de período (o intervalo livre é escolhido no próprio calendário). */
const REL_ATALHOS = [['mes', 'Este mês'], ['mes-passado', 'Mês passado'], ['3m', 'Últimos 3 meses'], ['6m', 'Últimos 6 meses'], ['12m', 'Últimos 12 meses'],
  ['ano', 'Este ano'], ['ano-passado', 'Ano passado'], ['tudo', 'Todo o período']];
/** Forma de pagamento de um lançamento: pela conta dele (cartão de crédito = crédito; conta = débito). */
const formaDe = (l) => (contaPorId(l.categoria_id)?.tipo === 'credito' ? 'credito' : 'debito');
const FORMAS = { credito: 'Crédito', debito: 'Débito' };
const REL_PERIODOS = [['mes', 'Este mês'], ['mes-passado', 'Mês passado'], ['3m', 'Últimos 3 meses'], ['6m', 'Últimos 6 meses'], ['12m', 'Últimos 12 meses'],
  ['ano', 'Este ano'], ['ano-passado', 'Ano passado'], ['tudo', 'Todo o período'], ['um-mes', 'Um mês específico'], ['personalizado', 'Escolher datas']];
const REL_TIPOS = [['despesas', 'Despesas'], ['receitas', 'Receitas'], ['entradas', 'Entradas'], ['saidas', 'Saídas'], ['transferencias', 'Transferências'], ['todas', 'Todas']];
// Entradas / Saídas: tudo o que entrou ou saiu da conta, como no extrato do banco (receitas, estornos e transferências recebidas;
// despesas, transferências enviadas e aplicações). Despesas / Receitas continuam sendo só o que foi gasto e ganho de verdade.
const REL_MOVIMENTO = { entradas: 'entrada', saidas: 'saida' };
const REL_GRUPOS = [['categoria', 'Categoria'], ['tipo', 'Tipo (receita, transferência…)'], ['forma', 'Débito × crédito'], ['conta', 'Conta / cartão'], ['mes', 'Mês'], ['dia', 'Dia'], ['descricao', 'Descrição'], ['lado', 'Pessoal × empresa']];
const REL_LIMITE_LISTA = 200;

function relFiltro() {
  if (!S.rel) {
    try { S.rel = { ...REL_PADRAO, ...JSON.parse(localStorage.getItem('financas-relatorio') || '{}') }; } catch { S.rel = { ...REL_PADRAO }; }
  }
  return S.rel;
}
function salvarRel() { try { localStorage.setItem('financas-relatorio', JSON.stringify(S.rel)); } catch { /* sem armazenamento */ } }

/** [de, até] em ISO para o período escolhido. */
function relIntervalo(f) {
  const h = new Date(), a = h.getFullYear(), m = h.getMonth() + 1;
  const inicio = (n) => { let aa = a, mm = m - n + 1; while (mm < 1) { mm += 12; aa -= 1; } return `${aa}-${pad2(mm)}-01`; };
  const p = anterior(a, m);
  switch (f.periodo) {
    case 'mes': return [inicio(1), isoFim(a, m)];
    case 'mes-passado': return [`${p.ano}-${pad2(p.mes)}-01`, isoFim(p.ano, p.mes)];
    case '3m': return [inicio(3), isoFim(a, m)];
    case '6m': return [inicio(6), isoFim(a, m)];
    case '12m': return [inicio(12), isoFim(a, m)];
    case 'ano': return [`${a}-01-01`, `${a}-12-31`];
    case 'ano-passado': return [`${a - 1}-01-01`, `${a - 1}-12-31`];
    case 'um-mes': { const [ya, ym] = String(f.mesSel || `${a}-${pad2(m)}`).split('-').map(Number); return [`${ya}-${pad2(ym)}-01`, isoFim(ya, ym)]; }
    case 'personalizado': return [f.de || '0000-01-01', f.ate || '9999-12-31'];
    default: return ['0000-01-01', '9999-12-31'];
  }
}
const relNum = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const relTipoDe = (l) => (l.destino === 'despesa' ? (sentidoDe(l) === 'entrada' ? 'Estorno' : 'Despesa') : l.destino === 'transferencia' ? 'Transferência' : l.destino === 'investimento' ? 'Investimento' : l.destino === 'rendimento' ? 'Rendimento' : 'Receita');
/** Em "Todas" e "Transferências" o valor leva sinal (entrada +, saída −); nas outras, o total é positivo. */
const relValor = (f, l) => (REL_MOVIMENTO[f.tipo] ? l.valor : f.tipo === 'todas' || f.tipo === 'transferencias' ? (sentidoDe(l) === 'entrada' ? l.valor : -l.valor) : valorLiq(l)); // estorno abate em "Despesas"
const relChaveClasse = (l) => (l.classe_id ? (raizClasse(classePorId(l.classe_id))?.id || l.classe_id) : 'sem');

function relLancamentos(f) {
  const [de, ate] = relIntervalo(f);
  const txt = normDesc(f.texto || '');
  const min = relNum(f.min), max = relNum(f.max);
  const contas = new Set(f.contas || []), cls = new Set(f.classes || []);
  return S.data.lancamentos.filter((l) => {
    const d = String(l.data);
    if (d < de || d > ate) return false;
    if (f.tipo === 'despesas' && l.destino !== 'despesa') return false;
    if (f.tipo === 'receitas' && l.destino !== 'receita' && l.destino !== 'rendimento') return false;
    if (f.tipo === 'transferencias' && l.destino !== 'transferencia') return false;
    if (REL_MOVIMENTO[f.tipo] && sentidoDe(l) !== REL_MOVIMENTO[f.tipo]) return false;
    if (contas.size && !contas.has(l.categoria_id)) return false;
    if (cls.size && !cls.has(relChaveClasse(l)) && !cls.has(l.classe_id)) return false;
    if (f.lado !== 'todos' && (l.escopo || 'pessoal') !== f.lado) return false;
    if (f.forma && f.forma !== 'todas' && formaDe(l) !== f.forma) return false;
    if (min !== null && l.valor < min) return false;
    if (max !== null && l.valor > max) return false;
    if (txt) {
      const onde = normDesc(`${l.descricao || ''} ${nomeClasse(classePorId(l.classe_id))} ${contaPorId(l.categoria_id)?.nome || ''}`);
      if (!txt.split(' ').every((p) => onde.includes(p))) return false;
    }
    return true;
  });
}

/** Grupo de um lançamento: chave, nome, cor e ícone. */
function relGrupoDe(f, l) {
  const d = String(l.data);
  switch (f.grupo) {
    case 'conta': {
      const c = contaPorId(l.categoria_id);
      return { k: c?.id || 'sem', nome: c ? (c.banco ? `${c.banco} · ${c.nome}` : c.nome) : 'Sem conta', ic: c ? avatarConta(c) : iconeCat(null, 'mini'), cor: c ? corCat(c) : '#94a3b8', ord: c?.ordem ?? 99 };
    }
    case 'mes': { const [a, m] = d.split('-').map(Number); return { k: d.slice(0, 7), nome: `${MESES[m - 1]} de ${a}`, rot: `${MESES_CURTO[m - 1]}/${String(a).slice(2)}`, cor: cssVar('--cor-azul'), ord: d.slice(0, 7) }; }
    case 'dia': { const [a, m, dd] = d.split('-'); return { k: d, nome: `${dd}/${m}/${a}`, rot: `${dd}/${m}`, cor: cssVar('--cor-azul'), ord: d }; }
    case 'descricao': {
      const base = (l.descricao || '').replace(/\s*(parc(ela)?\.?\s*)?\d{1,2}\s*\/\s*\d{1,2}\s*$/i, '').trim() || '(sem descrição)';
      return { k: normDesc(base), nome: base, cor: '#6366f1' };
    }
    case 'tipo': { const t = relTipoDe(l); return { k: t, nome: t, cor: { Despesa: '#dc2626', Estorno: '#16a34a', Receita: '#16a34a', Rendimento: '#0ea5e9', Transferência: '#64748b', Investimento: '#7c3aed' }[t] || '#94a3b8' }; }
    case 'lado': { const e = l.escopo || 'pessoal'; return { k: e, nome: LADO[e] || e, cor: e === 'empresa' ? '#6366f1' : '#14b8a6' }; }
    case 'forma': { const fm = formaDe(l); return { k: fm, nome: fm === 'credito' ? 'Crédito (cartões)' : 'Débito (contas)', ic: `<span class="ic-forma ${fm}">${mi(fm === 'credito' ? 'credit_card' : 'account_balance')}</span>`, cor: fm === 'credito' ? cssVar('--cor-roxo') : cssVar('--cor-azul') }; }
    default: {
      if (l.destino === 'transferencia') return { k: 'transf', nome: 'Transferências', ic: `<span class="ic-cat transf mini">${mi('swap_horiz')}</span>`, cor: '#64748b' };
      const c = l.classe_id ? raizClasse(classePorId(l.classe_id)) : null;
      return { k: c?.id || 'sem', nome: c?.nome || 'Sem categoria', ic: iconeCat(c, 'mini'), cor: c?.cor || '#94a3b8' };
    }
  }
}
function relAgrupar(f, lista) {
  const m = new Map();
  for (const l of lista) {
    const g = relGrupoDe(f, l);
    const x = m.get(g.k) || { ...g, qtd: 0, total: 0, itens: [] };
    x.qtd += 1; x.total += relValor(f, l); x.itens.push(l);
    m.set(g.k, x);
  }
  const grupos = [...m.values()];
  if (f.grupo === 'mes' || f.grupo === 'dia') grupos.sort((a, b) => String(a.ord).localeCompare(String(b.ord)));
  else grupos.sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
  return distinguir(grupos);
}

/** Resumo em palavras dos filtros ativos (aparece no topo do resultado e na impressão). */
function relDescricao(f) {
  const [de, ate] = relIntervalo(f);
  const dataBR = (iso) => iso.split('-').reverse().join('/');
  const per = f.periodo === 'tudo' ? 'todo o período' : f.periodo === 'um-mes' ? `${MESES[Number(de.slice(5, 7)) - 1]} de ${de.slice(0, 4)}` : f.periodo === 'personalizado'
    ? `${f.de ? dataBR(f.de) : 'o início'} até ${f.ate ? dataBR(f.ate) : 'hoje'}` : `${dataBR(de)} a ${dataBR(ate)}`;
  return `${REL_TIPOS.find((t) => t[0] === f.tipo)[1]}${f.forma && f.forma !== 'todas' ? ` no ${FORMAS[f.forma].toLowerCase()}` : ''} · ${per}`;
}
/** Texto curto do período para o botão do calendário. */
function relPeriodoTxt(f) {
  if (f.periodo === 'tudo') return 'Todo o período';
  const [de, ate] = relIntervalo(f);
  const br = (iso) => iso.split('-').reverse().join('/');
  const nome = REL_ATALHOS.find((x) => x[0] === f.periodo)?.[1];
  if (f.periodo === 'personalizado') return `${f.de ? br(f.de) : 'Início'} – ${f.ate ? br(f.ate) : 'hoje'}`;
  return nome ? `${nome} · ${br(de).slice(0, 5)} – ${br(ate)}` : `${br(de)} – ${br(ate)}`;
}
/** "dd/mm/aaaa" → ISO, só se a data existir (31/11 não passa). */
function brParaIso(t) {
  const m = String(t || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [, d, mm, a] = m.map(Number);
  const dt = new Date(a, mm - 1, d);
  return dt.getFullYear() === a && dt.getMonth() === mm - 1 && dt.getDate() === d ? `${a}-${pad2(mm)}-${pad2(d)}` : null;
}

/** Preenche a versão para imprimir do relatório (vazia na tela); afterprint esvazia de novo. */
function montarImpressaoRel() {
  const el = document.querySelector('.rel-res .rel-impressao');
  if (el && S.relImpressao) el.innerHTML = S.relImpressao();
}
window.addEventListener('beforeprint', montarImpressaoRel);
window.addEventListener('afterprint', () => { const el = document.querySelector('.rel-res .rel-impressao'); if (el) el.innerHTML = ''; });

/** Calendário de período do relatório: atalhos, datas digitadas (dd/mm/aaaa) e dois meses para clicar início e fim. */
function ligarCalendarioRel(main, f, aplicar) {
  const pop = main.querySelector('[data-rel-pop="periodo"]');
  const cal = pop.querySelector('.rel-cal');
  const inDe = pop.querySelector('[data-rel-data="de"]'), inAte = pop.querySelector('[data-rel-data="ate"]');
  const br = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
  const hoje = isoHoje();
  let escolhaDe = null; // 1º clique feito, esperando o 2º
  let vista; // { ano, mes } do mês da esquerda
  const intervalo = () => {
    if (f.periodo === 'tudo') return [null, null];
    const [de, ate] = relIntervalo(f);
    return [de.startsWith('0000') ? null : de, ate.startsWith('9999') ? null : ate];
  };
  const preencher = () => {
    const [de, ate] = intervalo();
    inDe.value = br(escolhaDe || de); inAte.value = escolhaDe ? '' : br(ate);
    inDe.classList.remove('invalido'); inAte.classList.remove('invalido');
    pop.querySelectorAll('[data-rel-atalho]').forEach((b) => b.classList.toggle('ativo', b.dataset.relAtalho === f.periodo));
  };
  const mesHTML = (a, m) => {
    const [de, ate] = escolhaDe ? [escolhaDe, escolhaDe] : intervalo();
    const primeiro = new Date(a, m - 1, 1).getDay(); // 0 = domingo
    const dias = new Date(a, m, 0).getDate();
    let h = `<div class="rel-cal-mes"><p class="rel-cal-tit">${MESES[m - 1]} ${a}</p><div class="rel-cal-grade" role="grid">`;
    h += ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d) => `<span class="rel-cal-sem" aria-hidden="true">${d}</span>`).join('');
    for (let i = 0; i < primeiro; i++) h += '<span></span>';
    for (let d = 1; d <= dias; d++) {
      const iso = `${a}-${pad2(m)}-${pad2(d)}`;
      const dentro = de && ate && iso >= de && iso <= ate;
      const c = [dentro ? 'dentro' : '', iso === de ? 'ini' : '', iso === ate ? 'fim' : '', iso === hoje ? 'hoje' : ''].filter(Boolean).join(' ');
      h += `<button type="button" class="${c}" data-dia="${iso}" aria-pressed="${!!dentro}" aria-label="${d} de ${MESES[m - 1]} de ${a}">${d}</button>`;
    }
    return `${h}</div></div>`;
  };
  const desenhar = () => {
    const seg = seguinte(vista.ano, vista.mes);
    cal.innerHTML = `<div class="rel-cal-nav"><button type="button" class="btn-icone" data-cal="ant" aria-label="Mês anterior">${mi('chevron_left')}</button>
      <button type="button" class="btn-icone" data-cal="prox" aria-label="Próximo mês">${mi('chevron_right')}</button></div>
      <div class="rel-cal-meses">${mesHTML(vista.ano, vista.mes)}${mesHTML(seg.ano, seg.mes)}</div>`;
  };
  const posicionar = () => { // abre mostrando o mês do fim do intervalo à direita
    const [, ate] = intervalo();
    const base = ate || hoje;
    const [a, m] = base.split('-').map(Number);
    vista = anterior(a, m);
  };
  const usar = (de, ate) => {
    if (de > ate) [de, ate] = [ate, de];
    f.periodo = 'personalizado'; f.de = de; f.ate = ate; escolhaDe = null;
    preencher(); desenhar(); aplicar();
  };
  pop.addEventListener('toggle', () => { if (pop.open) { escolhaDe = null; posicionar(); preencher(); desenhar(); } });
  cal.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-cal]');
    if (nav) { vista = nav.dataset.cal === 'ant' ? anterior(vista.ano, vista.mes) : seguinte(vista.ano, vista.mes); desenhar(); return; }
    const b = e.target.closest('[data-dia]');
    if (!b) return;
    if (!escolhaDe) { escolhaDe = b.dataset.dia; preencher(); desenhar(); cal.querySelector(`[data-dia="${escolhaDe}"]`)?.focus(); }
    else usar(escolhaDe, b.dataset.dia);
  });
  pop.querySelectorAll('[data-rel-atalho]').forEach((b) => b.addEventListener('click', () => {
    f.periodo = b.dataset.relAtalho; escolhaDe = null;
    posicionar(); preencher(); desenhar(); aplicar();
  }));
  // digitar: a máscara põe as barras; aplica quando as duas datas são válidas
  [inDe, inAte].forEach((el) => el.addEventListener('input', () => {
    const dg = el.value.replace(/\D/g, '').slice(0, 8);
    el.value = dg.length > 4 ? `${dg.slice(0, 2)}/${dg.slice(2, 4)}/${dg.slice(4)}` : dg.length > 2 ? `${dg.slice(0, 2)}/${dg.slice(2)}` : dg;
    const iso = brParaIso(el.value);
    const ruim = el.value.length === 10 && !iso;
    el.classList.toggle('invalido', ruim); el.setAttribute('aria-invalid', ruim);
    const de = brParaIso(inDe.value), ate = brParaIso(inAte.value);
    // início digitado depois do fim que já estava lá: espera o novo fim em vez de inverter as datas
    if (el === inDe && de && ate && de > ate) { inAte.value = ''; inAte.focus(); return; }
    if (de && ate) {
      const [a, m] = (de > ate ? de : ate).split('-').map(Number); vista = anterior(a, m);
      usar(de, ate);
    }
  }));
}

function renderRelatorios(main) {
  const f = relFiltro();
  if (!S.data.lancamentos.length) {
    main.innerHTML = `<div class="barra-pagina"><div class="barra-esq"><h1>Buscar e relatórios</h1></div></div>
      <section class="card"><div class="mf-vazio">${ICON.nuvem}<b>Nada para pesquisar ainda</b>
      <span>Os relatórios usam as transações. Importe um extrato em Transações (modo Controle) ou lance os gastos para começar.</span></div></section>`;
    return;
  }
  const opc = (lista, sel) => lista.map(([v, t]) => `<option value="${v}" ${sel === v ? 'selected' : ''}>${t}</option>`).join('');
  // Contas separadas por forma: débito (contas), crédito (cartões) e investimento
  const gruposConta = [
    ['debito', 'Contas · débito', 'account_balance', (c) => c.tipo !== 'credito' && c.subtipo !== 'investimento' && !ehEmprestimo(c)],
    ['credito', 'Cartões · crédito', 'credit_card', (c) => c.tipo === 'credito'],
    ['invest', 'Investimentos', 'savings', (c) => c.tipo !== 'credito' && c.subtipo === 'investimento'],
    ['emprest', 'Empréstimos', 'request_quote', (c) => ehEmprestimo(c)],
  ].map(([k, t, ic, ok]) => ({ k, t, ic, l: cats().filter(ok) })).filter((g) => g.l.length);
  const totalContas = cats().length;
  const descConta = (c) => [c.banco, c.tipo === 'credito' ? (c.subtipo === 'empresa' ? 'Cartão empresa' : 'Cartão pessoal') : (SUBTIPOS[c.subtipo] || 'conta')].filter(Boolean).join(' · ');
  const contaEmpresa = (c) => c.subtipo === 'empresa' || /empresa|\bPJ\b/i.test(c.nome || '');
  const temAmbas = cats().some(contaEmpresa) && cats().some((c) => !contaEmpresa(c));
  const contasOpc = (temAmbas ? `<div class="rel-sub-linha rel-atalho-dono"><p class="rel-sub">${mi('badge')}Pela conta de onde saiu</p>
      <span><button type="button" class="rel-link" data-rel-marcar-dono="pessoal">Só pessoais</button> · <button type="button" class="rel-link" data-rel-marcar-dono="empresa">Só empresa</button></span></div>` : '')
    + gruposConta.map((g) => `<div class="rel-grupo-conta">
      <div class="rel-sub-linha"><p class="rel-sub">${mi(g.ic)}${g.t} <span class="rel-n">${g.l.length}</span></p>
        <button type="button" class="rel-link" data-rel-marcar-grupo="${g.k}">Só ${g.k === 'credito' ? 'os cartões' : g.k === 'invest' ? 'investimentos' : g.k === 'emprest' ? 'empréstimos' : 'as contas'}</button></div>
      ${g.l.map((c) => `<label><input type="checkbox" data-rel-conta data-grupo="${g.k}" data-dono="${contaEmpresa(c) ? 'empresa' : 'pessoal'}" value="${c.id}" ${f.contas.includes(c.id) ? 'checked' : ''}>${avatarConta(c)}<span>${esc(c.nome)}<small>${esc(descConta(c))}</small></span></label>`).join('')}
    </div>`).join('');
  const raizes = classes().filter((c) => !c.pai_id && c.ativo !== false);
  // Categorias em sanfona: só as principais aparecem; a seta abre as subcategorias daquela
  const grupoCls = (tipo, titulo) => {
    const l = raizes.filter((c) => tipoDaClasse(c) === tipo);
    const subsDe = (r) => classes().filter((c) => c.pai_id === r.id && c.ativo !== false);
    const marcado = (id) => (f.classes.includes(id) ? 'checked' : '');
    return l.length ? `<p class="rel-sub">${titulo}</p>${l.map((c) => {
      const subs = subsDe(c), abrir = subs.some((sc) => f.classes.includes(sc.id));
      return `<div class="rel-cat ${abrir ? 'aberta' : ''}" data-busca="${esc(normDesc(`${c.nome} ${subs.map((x) => x.nome).join(' ')}`))}">
        <div class="rel-cat-linha"><label><input type="checkbox" data-rel-classe value="${c.id}" ${marcado(c.id)}>${iconeCat(c, 'mini')}<span>${esc(c.nome)}</span></label>
          ${subs.length ? `<button type="button" class="rel-cat-abrir" aria-expanded="${abrir}" aria-label="Ver as ${subs.length} subcategorias de ${esc(c.nome)}"><small>${subs.length}</small>${mi('expand_more')}</button>` : ''}</div>
        ${subs.length ? `<div class="rel-cat-subs">${subs.map((sc) => `<label class="rel-subcat" data-busca="${esc(normDesc(sc.nome))}"><input type="checkbox" data-rel-classe value="${sc.id}" ${marcado(sc.id)}><span>${esc(sc.nome)}</span></label>`).join('')}</div>` : ''}
      </div>`;
    }).join('')}` : '';
  };
  const clsOpc = `${grupoCls('despesa', 'Gastos')}${grupoCls('receita', 'Receitas')}
    <p class="rel-sub">Outros</p><div class="rel-cat" data-busca="sem categoria"><div class="rel-cat-linha"><label><input type="checkbox" data-rel-classe value="sem" ${f.classes.includes('sem') ? 'checked' : ''}>${iconeCat(null, 'mini')}<span>Sem categoria</span></label></div></div>`;

  main.innerHTML = `
    <div class="barra-pagina">
      <div class="barra-esq"><h1>Buscar e relatórios</h1></div>
      <div class="barra-dir">
        <button type="button" class="btn" data-rel="pdf">${mi('picture_as_pdf')}<span>Baixar PDF</span></button>
        <button type="button" class="btn" data-rel="imprimir">${mi('print')}<span class="so-desktop-txt">Imprimir</span></button>
        <button type="button" class="btn primario" data-rel="csv">${mi('download')}<span><span class="so-desktop-txt">Exportar para </span>Excel</span></button>
      </div>
    </div>

    <section class="card rel-filtros" aria-label="Filtros do relatório">
      <div class="rel-busca">
        ${mi('search')}
        <input type="search" data-rel-campo="texto" value="${esc(f.texto)}" placeholder="Buscar por descrição, categoria ou conta (ex.: mercado, posto, uber)" aria-label="Buscar">
      </div>
      <div class="rel-linha">
        <div class="campo"><span>Período</span>
          <details class="filtro-cats rel-multi rel-periodo" data-rel-pop="periodo"><summary class="btn">${mi('calendar_month')}<span class="rel-periodo-txt">${esc(relPeriodoTxt(f))}</span>${mi('expand_more')}</summary>
            <div class="filtro-cats-lista rel-cal-pop">
              <div class="rel-atalhos" role="group" aria-label="Atalhos de período">${REL_ATALHOS.map(([v, t]) => `<button type="button" data-rel-atalho="${v}" class="${f.periodo === v ? 'ativo' : ''}">${t}</button>`).join('')}</div>
              <div class="rel-cal-lado">
                <div class="rel-cal-datas">
                  <label class="campo"><span>De</span><input type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" data-rel-data="de" autocomplete="off"></label>
                  <span class="rel-cal-ate" aria-hidden="true">até</span>
                  <label class="campo"><span>Até</span><input type="text" inputmode="numeric" maxlength="10" placeholder="dd/mm/aaaa" data-rel-data="ate" autocomplete="off"></label>
                </div>
                <div class="rel-cal" aria-label="Calendário"></div>
                <p class="rel-cal-dica">Clique no primeiro dia e depois no último. Para um dia só, clique duas vezes nele.</p>
              </div>
            </div></details></div>
        <div class="campo"><span>Tipo</span><div class="seg rel-seg" role="group" aria-label="Tipo">${REL_TIPOS.map(([v, t]) => `<button type="button" data-rel-tipo="${v}" class="${f.tipo === v ? 'ativo' : ''}" aria-pressed="${f.tipo === v}">${t}</button>`).join('')}</div></div>
      </div>
      <div class="rel-linha">
        <div class="campo"><span>Forma de pagamento</span><div class="seg rel-seg" role="group" aria-label="Débito ou crédito">${[['todas', 'Tudo'], ['debito', 'Débito'], ['credito', 'Crédito']].map(([v, t]) => `<button type="button" data-rel-forma="${v}" class="${(f.forma || 'todas') === v ? 'ativo' : ''}" aria-pressed="${(f.forma || 'todas') === v}">${v === 'todas' ? '' : mi(v === 'credito' ? 'credit_card' : 'account_balance')}${t}</button>`).join('')}</div></div>
        <div class="campo"><span>Contas e cartões</span>
        <details class="filtro-cats rel-multi" data-rel-multi="contas"><summary class="btn">${mi('account_balance_wallet')}<span class="rel-multi-txt"></span><span class="rel-badge" aria-hidden="true"></span>${mi('expand_more')}</summary>
          <div class="filtro-cats-lista rel-contas-lista">${contasOpc}<button type="button" class="btn" data-rel-limpar="contas">Todas (${totalContas})</button></div></details></div>
        <div class="campo"><span>Categorias</span>
        <details class="filtro-cats rel-multi" data-rel-multi="classes"><summary class="btn">${mi('category')}<span class="rel-multi-txt"></span>${mi('expand_more')}</summary>
          <div class="filtro-cats-lista rel-cats-lista">
            <div class="rel-cats-busca">${mi('search')}<input type="search" placeholder="Procurar categoria" aria-label="Procurar categoria" data-rel-cat-busca></div>
            <div class="rel-cats-corpo">${clsOpc}</div>
            <button type="button" class="btn" data-rel-limpar="classes">Todas as categorias</button></div></details></div>
      </div>
      <div class="rel-linha rel-rodape">
        <div class="campo"><span title="Pela categoria do gasto, não pela conta de onde saiu. Para filtrar pela conta use “Contas e cartões”.">Gasto de <small class="rel-dica">(pela categoria, não pela conta)</small></span><div class="seg" role="group" aria-label="Gasto pessoal ou da empresa (pela categoria)">${[['todos', 'Todos'], ['pessoal', 'Pessoal'], ['empresa', 'Empresa']].map(([v, t]) => `<button type="button" data-rel-lado="${v}" class="${f.lado === v ? 'ativo' : ''}" aria-pressed="${f.lado === v}">${t}</button>`).join('')}</div></div>
        <div class="campo"><span>Valor da transação</span><div class="rel-valor-par">
          <input type="number" inputmode="decimal" min="0" step="0.01" data-rel-campo="min" value="${esc(f.min)}" placeholder="de 0,00" aria-label="Valor mínimo">
          <span aria-hidden="true">–</span>
          <input type="number" inputmode="decimal" min="0" step="0.01" data-rel-campo="max" value="${esc(f.max)}" placeholder="sem limite" aria-label="Valor máximo"></div></div>
        <label class="campo"><span>Agrupar por</span><select data-rel-campo="grupo">${opc(REL_GRUPOS, f.grupo)}</select></label>
        <button type="button" class="btn fantasma" data-rel="limpar">${mi('restart_alt')}<span>Limpar filtros</span></button>
      </div>
    </section>

    <div class="rel-res" aria-live="polite"></div>`;

  const res = main.querySelector('.rel-res');
  const atualizarMulti = () => {
    main.querySelectorAll('[data-rel-multi]').forEach((d) => {
      const qual = d.dataset.relMulti, n = f[qual].length;
      if (qual === 'contas') {
        const nome = n === 1 ? contaPorId(f.contas[0])?.nome : null;
        d.querySelector('.rel-multi-txt').textContent = n ? (nome || `${n} de ${totalContas}`) : 'Todas';
        d.querySelector('.rel-badge').textContent = n ? '' : String(totalContas);
        d.querySelector('.rel-badge').hidden = !!n;
        d.querySelector('summary').setAttribute('aria-label', n ? `${n} de ${totalContas} contas e cartões selecionados` : `Todas as ${totalContas} contas e cartões`);
      } else d.querySelector('.rel-multi-txt').textContent = n ? `${n} ${n === 1 ? 'selecionada' : 'selecionadas'}` : 'Todas';
      d.classList.toggle('com-filtro', n > 0);
    });
  };
  const mudou = () => { salvarRel(); atualizarMulti(); desenharRelatorio(res, f); };

  main.querySelectorAll('[data-rel-campo]').forEach((el) => {
    const ev = el.type === 'search' || el.type === 'number' ? 'input' : 'change';
    let t;
    el.addEventListener(ev, () => {
      clearTimeout(t);
      t = setTimeout(() => {
        f[el.dataset.relCampo] = el.value;
        mudou();
      }, ev === 'input' ? 250 : 0);
    });
  });
  const seg = (attr, chave) => main.querySelectorAll(`[${attr}]`).forEach((b) => b.addEventListener('click', () => {
    f[chave] = b.getAttribute(attr);
    main.querySelectorAll(`[${attr}]`).forEach((x) => { const on = x === b; x.classList.toggle('ativo', on); x.setAttribute('aria-pressed', on); });
    mudou();
  }));
  seg('data-rel-tipo', 'tipo');
  seg('data-rel-lado', 'lado');
  seg('data-rel-forma', 'forma');
  main.querySelectorAll('[data-rel-marcar-grupo]').forEach((b) => b.addEventListener('click', () => {
    const g = b.dataset.relMarcarGrupo;
    main.querySelectorAll('[data-rel-conta]').forEach((x) => { x.checked = x.dataset.grupo === g; });
    f.contas = [...main.querySelectorAll('[data-rel-conta]:checked')].map((x) => x.value);
    mudou();
  }));
  main.querySelectorAll('[data-rel-marcar-dono]').forEach((b) => b.addEventListener('click', () => {
    const d = b.dataset.relMarcarDono;
    main.querySelectorAll('[data-rel-conta]').forEach((x) => { x.checked = x.dataset.dono === d; });
    f.contas = [...main.querySelectorAll('[data-rel-conta]:checked')].map((x) => x.value);
    mudou();
  }));
  main.querySelectorAll('.rel-cat-abrir').forEach((b) => b.addEventListener('click', (e) => {
    e.preventDefault();
    const c = b.closest('.rel-cat'), on = !c.classList.contains('aberta');
    c.classList.toggle('aberta', on); b.setAttribute('aria-expanded', on);
  }));
  const buscaCat = main.querySelector('[data-rel-cat-busca]');
  buscaCat.addEventListener('input', () => {
    const q = normDesc(buscaCat.value);
    main.querySelectorAll('.rel-cats-corpo .rel-cat').forEach((c) => {
      const ok = !q || c.dataset.busca.includes(q);
      c.hidden = !ok;
      c.classList.toggle('busca-aberta', !!q && ok);
      c.querySelectorAll('.rel-subcat').forEach((sc) => { sc.hidden = !!q && !sc.dataset.busca.includes(q) && !normDesc(c.querySelector('.rel-cat-linha span').textContent).includes(q); });
    });
    main.querySelectorAll('.rel-cats-corpo .rel-sub').forEach((t) => {
      let el = t.nextElementSibling, algum = false;
      while (el && !el.classList.contains('rel-sub')) { if (!el.hidden) algum = true; el = el.nextElementSibling; }
      t.hidden = !algum;
    });
  });
  ligarCalendarioRel(main, f, () => { main.querySelector('.rel-periodo-txt').textContent = relPeriodoTxt(f); mudou(); });
  main.querySelectorAll('[data-rel-conta], [data-rel-classe]').forEach((c) => c.addEventListener('change', () => {
    const qual = c.hasAttribute('data-rel-conta') ? 'contas' : 'classes';
    f[qual] = [...main.querySelectorAll(qual === 'contas' ? '[data-rel-conta]:checked' : '[data-rel-classe]:checked')].map((x) => x.value);
    mudou();
  }));
  main.querySelectorAll('[data-rel-limpar]').forEach((b) => b.addEventListener('click', () => {
    const qual = b.dataset.relLimpar;
    f[qual] = [];
    main.querySelectorAll(qual === 'contas' ? '[data-rel-conta]' : '[data-rel-classe]').forEach((x) => { x.checked = false; });
    b.closest('details').open = false;
    mudou();
  }));
  // fecha a lista aberta ao clicar fora
  main.addEventListener('click', (e) => {
    if (!e.target.isConnected) return; // o calendário se redesenha no clique: o botão clicado já saiu da página
    main.querySelectorAll('.rel-multi[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; });
  });
  // abrir um filtro fecha os outros; Esc fecha
  main.querySelectorAll('.rel-multi').forEach((d) => d.addEventListener('toggle', () => { if (d.open) main.querySelectorAll('.rel-multi[open]').forEach((o) => { if (o !== d) o.open = false; }); }));
  main.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const d = main.querySelector('.rel-multi[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } } });
  main.querySelector('[data-rel="limpar"]').addEventListener('click', () => { S.rel = { ...REL_PADRAO }; salvarRel(); render(); });
  // PDF de verdade (jsPDF): baixar ou imprimir o mesmo arquivo, sem o endereço do site no rodapé
  const comPdf = async (b, acao) => {
    if (!S.relPdf) { toast('Nada para gerar com esses filtros.', 'erro'); return; }
    b.disabled = true; b.classList.add('ocupado');
    try { const d = S.relPdf(); if (acao === 'baixar') await baixarPdfRelatorio(d, d.arquivo); else await imprimirPdfRelatorio(d); }
    catch (ex) {
      if (acao === 'imprimir') { montarImpressaoRel(); window.print(); } // sem o gerador (sem internet): impressão do navegador
      else toast(ex.message || 'Não deu para gerar o PDF.', 'erro');
    } finally { b.disabled = false; b.classList.remove('ocupado'); }
  };
  main.querySelector('[data-rel="pdf"]').addEventListener('click', (e) => comPdf(e.currentTarget, 'baixar'));
  main.querySelector('[data-rel="imprimir"]').addEventListener('click', (e) => comPdf(e.currentTarget, 'imprimir'));
  main.querySelector('[data-rel="csv"]').addEventListener('click', () => exportarRelatorioCSV(f));
  atualizarMulti();
  desenharRelatorio(res, f);
}

function desenharRelatorio(res, f) {
  destroyCharts();
  const lista = relLancamentos(f);
  if (!lista.length) {
    S.relPdf = null; S.relImpressao = null; // nada para gerar: não reaproveita o relatório anterior
    res.innerHTML = `<section class="card"><p class="rel-desc">${esc(relDescricao(f))}</p><div class="mf-vazio">${ICON.nuvem}<b>Nenhuma transação encontrada</b>
      <span>Tente outro período, tire algum filtro ou busque por outra palavra.</span></div></section>`;
    // seleção feita em outra busca continua valendo: deixa mudar ou limpar daqui
    const lt = S.relLote;
    if (lt?.ligado && lt.ids.size) {
      res.insertAdjacentHTML('beforeend', `<div class="rel-lote" role="region" aria-label="Mudar em lote">
        <span class="rel-lote-n"><b>${lt.ids.size.toLocaleString('pt-BR')}</b> ${lt.ids.size === 1 ? 'selecionada' : 'selecionadas'} <small>(de outra busca)</small></span>
        <button type="button" class="btn pequeno fantasma" data-lote="nenhuma">Desmarcar</button>
        <button type="button" class="btn primario" data-lote="mudar">${mi('sell')}<span>Mudar categoria</span></button></div>`);
      res.querySelector('[data-lote="nenhuma"]').addEventListener('click', () => { lt.ids.clear(); desenharRelatorio(res, f); });
      res.querySelector('[data-lote="mudar"]').addEventListener('click', () => abrirMudarLote([...lt.ids], f, () => desenharRelatorio(res, f)));
    }
    return;
  }
  const grupos = relAgrupar(f, lista);
  const total = grupos.reduce((s, g) => s + g.total, 0);
  const comSinal = f.tipo === 'todas' || f.tipo === 'transferencias';
  const semEstorno = f.tipo === 'despesas' ? lista.filter((l) => valorLiq(l) > 0) : lista; // em Despesas o estorno não é a "maior transação"
  const maior = (semEstorno.length ? semEstorno : lista).reduce((a, l) => (l.valor > a.valor ? l : a), (semEstorno.length ? semEstorno : lista)[0]);
  const meses = new Set(lista.map((l) => String(l.data).slice(0, 7))).size;
  const clsValor = (v) => (comSinal ? cls(v) : f.tipo === 'receitas' || f.tipo === 'entradas' ? 'pos' : '');
  const fmtV = (v) => fmtBRL(v);
  const totalAbs = grupos.reduce((s, g) => s + Math.abs(g.total), 0) || 1;
  const ordenada = [...lista].sort(f.ordem === 'valor' ? (a, b) => relValor(f, b) - relValor(f, a) : (a, b) => String(b.data).localeCompare(String(a.data)));
  // Mudar em lote: com a seleção ligada, cada transação ganha uma caixinha (fica marcada entre as buscas)
  const lote = S.relLote || (S.relLote = { ligado: false, ids: new Set() });
  const linhaLanc = (l) => {
    const c = classePorId(l.classe_id), conta = contaPorId(l.categoria_id), v = relValor(f, l);
    const tag = lote.ligado ? 'label' : 'button type="button"';
    return `<${tag} class="rel-item ${lote.ligado ? 'com-sel' : ''}" data-id="${l.id}">
      ${lote.ligado ? `<input type="checkbox" data-sel-id="${l.id}" ${lote.ids.has(l.id) ? 'checked' : ''} aria-label="Selecionar ${esc(l.descricao || '')}">` : ''}
      ${l.destino === 'transferencia' ? `<span class="ic-cat transf mini">${mi('swap_horiz')}</span>` : iconeCat(c ? raizClasse(c) : null, 'mini')}
      <span class="rel-item-txt"><b title="${esc(l.descricao)}">${esc(l.descricao || '(sem descrição)')}</b>
        <small>${l.destino === 'despesa' ? `<span class="tag-forma mini ${formaDe(l)}">${FORMAS[formaDe(l)]}</span>` : ''}${fmtDia(l.data)}/${String(l.data).slice(2, 4)} · ${esc(conta?.nome || conta?.banco || '')}${c ? ` · ${esc(nomeClasse(c))}` : l.destino === 'despesa' || l.destino === 'receita' ? ' · sem categoria' : ''}${f.tipo === 'todas' || REL_MOVIMENTO[f.tipo] ? ` · ${relTipoDe(l)}` : ''}${lote.ligado && l.escopo ? ` · ${LADO[l.escopo] || ''}` : ''}</small></span>
      <span class="rel-item-v ${clsValor(v)}">${fmtV(v)}</span>
    </${lote.ligado ? 'label' : 'button'}>`;
  };
  const tempo = f.grupo === 'mes' || f.grupo === 'dia';
  const porForma = { debito: 0, credito: 0 };
  for (const l of lista) porForma[formaDe(l)] += relValor(f, l);
  // Versão para imprimir / salvar em PDF: escondida na tela; no papel substitui a tela inteira por um relatório limpo
  // (filtros usados, resumo e uma tabela com todas as transações em ordem de data, com o total no fim).
  const filtrosTxt = [
    ['Período e tipo', relDescricao(f)],
    f.texto ? ['Busca', `“${f.texto}”`] : null,
    ['Contas', f.contas.length ? f.contas.map((id) => contaPorId(id)?.nome).filter(Boolean).join(', ') : 'Todas'],
    f.classes.length ? ['Categorias', f.classes.map((id) => (id === 'sem' ? 'Sem categoria' : nomeClasse(classePorId(id)))).filter(Boolean).join(', ')] : null,
    f.lado !== 'todos' ? ['Gasto de', LADO[f.lado] || f.lado] : null,
    f.forma && f.forma !== 'todas' ? ['Forma de pagamento', FORMAS[f.forma]] : null,
    f.min !== '' || f.max !== '' ? ['Valor', `${f.min !== '' ? `de ${fmtBRL(Number(f.min))}` : ''}${f.max !== '' ? ` até ${fmtBRL(Number(f.max))}` : ''}`.trim()] : null,
  ].filter(Boolean);
  // montado só na hora de imprimir (botão ou Ctrl+P): com milhares de transações, não pesa a cada filtro
  S.relImpressao = () => {
  const agora = new Date();
  const cronologica = [...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)));
  return `<header class="ri-cab"><div><h1>Relatório de transações</h1><p>Gerado em ${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p></div></header>
    <dl class="ri-filtros">${filtrosTxt.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <dl class="ri-resumo">
      <div><dt>Total</dt><dd>${fmtV(total)}</dd></div>
      <div><dt>Transações</dt><dd>${lista.length.toLocaleString('pt-BR')}</dd></div>
      <div><dt>Média por mês</dt><dd>${fmtV(total / Math.max(1, meses))}</dd></div>
      <div><dt>Maior</dt><dd>${fmtBRL(maior.valor)}</dd></div>
      ${f.tipo === 'despesas' ? `<div><dt>No débito</dt><dd>${fmtV(porForma.debito)}</dd></div>
      <div><dt>No crédito</dt><dd>${fmtV(porForma.credito)}</dd></div>` : ''}
    </dl>
    <table class="ri-tabela">
      <thead><tr><th>Data</th><th>Descrição</th><th>Forma</th><th>Conta</th><th>Categoria</th><th>Gasto de</th><th class="num">Valor</th></tr></thead>
      <tbody>${cronologica.map((l) => {
        const c = classePorId(l.classe_id);
        return `<tr><td>${String(l.data).split('-').reverse().join('/')}</td><td>${esc(l.descricao || '(sem descrição)')}</td><td>${l.destino === 'despesa' ? FORMAS[formaDe(l)] : '—'}</td><td>${esc(contaPorId(l.categoria_id)?.nome || l.conta || '')}</td>
          <td>${c ? esc(nomeClasse(c)) : l.destino === 'transferencia' ? 'Transferência' : 'Sem categoria'}</td><td>${esc(LADO[l.escopo] || '')}</td><td class="num">${fmtV(relValor(f, l))}</td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr><td colspan="6">Total (${lista.length.toLocaleString('pt-BR')} ${lista.length === 1 ? 'transação' : 'transações'})</td><td class="num">${fmtV(total)}</td></tr></tfoot>
    </table>`;
  };
  // dados do PDF (relatorio-pdf.js só desenha): montados na hora do clique
  S.relPdf = () => {
    const agora = new Date();
    const br = (iso) => { const [a, m, d] = String(iso).split('-'); return `${d}/${m}/${a.slice(2)}`; };
    const cronologica = [...lista].sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.descricao).localeCompare(String(b.descricao)));
    const totAbs = grupos.reduce((s2, g) => s2 + Math.abs(g.total), 0) || 1;
    const topo = grupos.slice(0, 14), resto = grupos.slice(14);
    const corPapel = (c) => ({ [cssVar('--cor-azul')]: '#2563eb', [cssVar('--cor-roxo')]: '#7c3aed' }[c] || c); // tema escuro: azul/roxo claros demais no papel
    const gl = topo.map((g) => ({ nome: g.nome, qtd: g.qtd, total: g.total, valor: fmtBRL(g.total), pct: `${(Math.abs(g.total) / totAbs * 100).toFixed(1).replace('.', ',')}%`, cor: /^#/.test(g.cor || '') ? corPapel(g.cor) : '#94a3b8' }));
    if (resto.length) {
      const t = resto.reduce((s2, g) => s2 + g.total, 0);
      gl.push({ nome: `Outros (${resto.length})`, qtd: resto.reduce((s2, g) => s2 + g.qtd, 0), total: t, valor: fmtBRL(t), pct: `${(Math.abs(t) / totAbs * 100).toFixed(1).replace('.', ',')}%`, cor: '#94a3b8' });
    }
    const despesas = f.tipo === 'despesas';
    const cards = [
      { rot: 'Total', valor: fmtBRL(total), cor: '#b8862b' },
      { rot: 'Transações', valor: lista.length.toLocaleString('pt-BR'), cor: '#475569' },
      { rot: 'Média por mês', valor: fmtBRL(total / Math.max(1, meses)), cor: '#0f766e', sub: `${meses} ${meses === 1 ? 'mês' : 'meses'}` },
      { rot: 'Maior', valor: fmtBRL(maior.valor), cor: '#c2410c', sub: `${maior.descricao || ''} · ${br(maior.data)}` },
      ...(despesas ? [{ rot: 'No débito', valor: fmtBRL(porForma.debito), cor: '#2563eb' }, { rot: 'No crédito', valor: fmtBRL(porForma.credito), cor: '#7c3aed' }] : []),
    ];
    const datas = cronologica.map((l) => String(l.data));
    return {
      titulo: 'Relatório de transações',
      subtitulo: `${relDescricao(f)}${f.texto ? ` · busca: “${f.texto}”` : ''}`,
      geradoEm: `${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      filtros: [...filtrosTxt.filter(([k]) => k !== 'Período e tipo' && !(k === 'Contas' && !f.contas.length)),
        ...(REL_MOVIMENTO[f.tipo] ? [['Inclui', f.tipo === 'entradas' ? 'receitas, rendimentos, estornos e transferências recebidas' : 'despesas, transferências enviadas e aplicações']] : [])],
      cards,
      formas: despesas ? porForma : null,
      formasTxt: { debito: fmtBRL(porForma.debito), credito: fmtBRL(porForma.credito) },
      grupoTitulo: `Por ${(REL_GRUPOS.find((g) => g[0] === f.grupo)?.[1] || 'categoria').toLowerCase()}`,
      grupos: gl,
      totalTxt: fmtBRL(total),
      arquivo: (() => { let [de, ate] = f.periodo === 'tudo' ? [datas[0], datas[datas.length - 1]] : relIntervalo(f); if (de === '0000-01-01') de = datas[0]; if (ate === '9999-12-31') ate = datas[datas.length - 1]; return `relatorio-${f.tipo}-${de || ''}-a-${ate || ''}.pdf`; })(),
      linhas: cronologica.map((l) => {
        const c = classePorId(l.classe_id), conta = contaPorId(l.categoria_id), v = relValor(f, l), raiz = c ? raizClasse(c) : null;
        const fm = l.destino === 'despesa' ? formaDe(l) : '';
        return {
          data: br(l.data), desc: l.descricao || '(sem descrição)',
          meta: [REL_MOVIMENTO[f.tipo] && l.destino !== 'transferencia' ? relTipoDe(l) : '', c ? nomeClasse(c) : l.destino === 'transferencia' ? 'Transferência' : l.destino === 'investimento' ? '' : 'Sem categoria', conta?.nome || l.conta || ''].filter(Boolean).join(' · '),
          forma: fm ? FORMAS[fm] : '', corForma: fm === 'credito' ? '#7c3aed' : '#2563eb',
          corCat: l.destino === 'transferencia' ? '#64748b' : /^#/.test(raiz?.cor || c?.cor || '') ? (raiz?.cor || c.cor) : '#cbd5e1',
          valor: fmtBRL(v), corValor: f.tipo === 'entradas' ? '#15803d' : l.destino === 'transferencia' ? '#64748b' : v < 0 || l.destino === 'receita' || l.destino === 'rendimento' ? '#15803d' : '#1f2328',
        };
      }),
    };
  };
  const impressao = '<section class="rel-impressao" aria-hidden="true"></section>';
  res.innerHTML = `
    <p class="rel-desc">${esc(relDescricao(f))}${f.texto ? ` · busca: “${esc(f.texto)}”` : ''}</p>
    ${REL_MOVIMENTO[f.tipo] ? `<p class="hint rel-mov-dica">${mi('info', 'mi-txt')} ${f.tipo === 'entradas' ? 'Tudo o que entrou, como no extrato do banco: receitas, rendimentos, estornos e transferências recebidas (de outra conta sua ou resgate).' : 'Tudo o que saiu, como no extrato do banco: despesas, transferências enviadas (para outra conta sua) e aplicações.'} Para ver só o que foi ${f.tipo === 'entradas' ? 'ganho de verdade, use Receitas' : 'gasto de verdade, use Despesas'}. Agrupe por <b>Tipo</b> para ver cada parte.</p>` : ''}
    <div class="kpis-linha rel-kpis">
      <div class="kpi-pill card"><span class="kpi-ic" style="--cor:var(--cor-azul)">${mi('payments')}</span><div><small>Total</small><strong class="${clsValor(total)}">${fmtV(total)}</strong>
        ${f.tipo !== 'despesas' ? '' : `<small class="kpi-sub rel-formas"><span class="tag-forma debito">${mi('account_balance')}Débito ${fmtV(porForma.debito)}</span><span class="tag-forma credito">${mi('credit_card')}Crédito ${fmtV(porForma.credito)}</span></small>`}</div></div>
      <div class="kpi-pill card"><span class="kpi-ic" style="--cor:var(--cor-roxo)">${mi('receipt_long')}</span><div><small>Transações</small><strong>${lista.length.toLocaleString('pt-BR')}</strong></div></div>
      <div class="kpi-pill card"><span class="kpi-ic" style="--cor:var(--cor-verde)">${mi('calendar_month')}</span><div><small>Média por mês</small><strong>${fmtV(total / Math.max(1, meses))}</strong><small class="kpi-sub">${meses} ${meses === 1 ? 'mês' : 'meses'}</small></div></div>
      <div class="kpi-pill card"><span class="kpi-ic" style="--cor:var(--cor-laranja)">${mi('trending_up')}</span><div><small>Maior transação</small><strong>${fmtBRL(maior.valor)}</strong><small class="kpi-sub" title="${esc(maior.descricao)}">${esc(maior.descricao || '')}</small></div></div>
    </div>
    <div class="rel-grade">
      <section class="card">
        <div class="mf-cab"><div><h2>Por ${REL_GRUPOS.find((g) => g[0] === f.grupo)[1].toLowerCase()}</h2><p class="sub">${grupos.length} ${grupos.length === 1 ? 'grupo' : 'grupos'}${!tempo && grupos.length > 12 ? ' · gráfico com os 12 maiores' : ''}</p></div></div>
        <div class="rel-graf ${tempo ? 'tempo' : ''}" style="height:${tempo ? 280 : Math.max(160, Math.min(12, grupos.length) * 34 + 40)}px"><canvas id="g-rel"></canvas></div>
      </section>
      <section class="card rel-grupos">
        <div class="mf-cab"><h2>Resumo</h2></div>
        <div class="rel-tab">
          ${grupos.map((g, i) => `<details class="rel-grupo">
            <summary>
              ${g.ic || `<i class="ponto" style="background:${g.cor}"></i>`}
              <span class="rel-g-nome"><b>${esc(g.nome)}</b><small>${g.qtd} ${g.qtd === 1 ? 'transação' : 'transações'}</small></span>
              <span class="rel-g-barra" aria-hidden="true"><i style="width:${(Math.abs(g.total) / totalAbs) * 100}%;background:${g.cor}"></i></span>
              <span class="rel-g-v"><b class="${clsValor(g.total)}">${fmtV(g.total)}</b><small>${Math.round((Math.abs(g.total) / totalAbs) * 100)}%</small></span>
              ${mi('expand_more')}
            </summary>
            <div class="rel-g-itens">${lote.ligado ? `<button type="button" class="btn pequeno rel-sel-grupo" data-sel-grupo="${i}">${mi('select_all')}<span>Marcar as ${g.qtd} deste grupo</span></button>` : ''}
              ${g.itens.sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 60).map(linhaLanc).join('')}
              ${g.itens.length > 60 ? `<p class="sub">+ ${g.itens.length - 60} transações — veja todas na lista abaixo.</p>` : ''}</div>
          </details>`).join('')}
        </div>
        <div class="rel-total"><span>Total</span><b class="${clsValor(total)}">${fmtV(total)}</b></div>
      </section>
    </div>
    <section class="card rel-lista-card">
      <div class="mf-cab"><div><h2>Transações</h2><p class="sub">${lista.length.toLocaleString('pt-BR')} encontradas${lista.length > REL_LIMITE_LISTA ? ` · mostrando ${REL_LIMITE_LISTA}` : ''}. ${lote.ligado ? 'Marque as que quer mudar.' : 'Clique numa para editar.'}</p></div>
        <div class="barra-dir">
          <div class="seg" role="group" aria-label="Ordenar">${[['data', 'Mais recentes'], ['valor', 'Maiores valores']].map(([v, t]) => `<button type="button" data-rel-ordem="${v}" class="${f.ordem === v ? 'ativo' : ''}" aria-pressed="${f.ordem === v}">${t}</button>`).join('')}</div>
          <button type="button" class="btn ${lote.ligado ? 'ativo' : ''}" data-rel="lote" aria-pressed="${lote.ligado}" title="Selecionar várias transações e trocar a categoria de todas de uma vez">${mi('checklist')}<span>${lote.ligado ? 'Sair da seleção' : 'Mudar em lote'}</span></button>
        </div>
      </div>
      ${lote.ligado ? `<div class="rel-lote" role="region" aria-label="Mudar em lote">
        <span class="rel-lote-n" aria-live="polite"></span>
        <button type="button" class="btn pequeno" data-lote="todas">${mi('select_all')}<span>Marcar as ${lista.length.toLocaleString('pt-BR')} encontradas</span></button>
        <button type="button" class="btn pequeno fantasma" data-lote="nenhuma">Desmarcar</button>
        <button type="button" class="btn primario" data-lote="mudar">${mi('sell')}<span>Mudar categoria</span></button>
      </div>` : ''}
      <div class="rel-lista">${ordenada.slice(0, REL_LIMITE_LISTA).map(linhaLanc).join('')}</div>
      ${lista.length > REL_LIMITE_LISTA ? `<button type="button" class="btn rel-mais" data-rel="mais">Mostrar todas (${lista.length.toLocaleString('pt-BR')})</button>` : ''}
    </section>
    ${impressao}`;

  // gráfico
  const canvas = res.querySelector('#g-rel');
  if (window.Chart && canvas) {
    const g = tempo ? grupos : grupos.slice(0, 12);
    const txt = cssVar('--muted'), grade = cssVar('--border');
    const fmtEixo = (v) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : v.toLocaleString('pt-BR'));
    S.charts.push(new Chart(canvas, {
      type: 'bar',
      data: { labels: g.map((x) => x.rot || x.nome),
        datasets: [{ data: g.map((x) => x.total), backgroundColor: tempo ? g.map((x) => (x.total < 0 ? cssVar('--c-despesa') : f.tipo === 'despesas' || f.tipo === 'saidas' ? cssVar('--c-despesa') : cssVar('--c-receita'))) : g.map((x) => x.cor),
          borderRadius: 6, borderSkipped: false, maxBarThickness: tempo ? 36 : 22, mesmaCor: tempo }] },
      options: {
        indexAxis: tempo ? 'x' : 'y', responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtBRL(c.parsed[tempo ? 'y' : 'x']) } } },
        scales: {
          x: { grid: { display: !tempo, color: grade }, ticks: { color: txt, callback: tempo ? function (v) { return this.getLabelForValue(v); } : (v) => fmtEixo(v) } },
          y: { grid: { display: tempo, color: grade }, ticks: { color: txt, callback: tempo ? (v) => fmtEixo(v) : function (v) { const l = this.getLabelForValue(v); return l.length > 22 ? `${l.slice(0, 21)}…` : l; } } },
        },
      },
    }));
  }
  // interações
  const abrir = (id) => { const l = S.data.lancamentos.find((x) => x.id === id); if (!l) return; const [a, m] = String(l.data).split('-').map(Number); abrirLancamento(l, { ano: a, mes: m }); };
  const naLista = new Set(lista.map((l) => l.id));
  const contarSel = () => {
    const el = res.querySelector('.rel-lote-n');
    if (!el) return;
    const n = lote.ids.size, fora = [...lote.ids].filter((id) => !naLista.has(id)).length;
    el.innerHTML = `<b>${n.toLocaleString('pt-BR')}</b> ${n === 1 ? 'selecionada' : 'selecionadas'}${fora ? ` <small>(${fora} de outra busca)</small>` : ''}`;
    res.querySelector('[data-lote="mudar"]').disabled = !n;
  };
  const ligarItens = (raiz) => raiz.querySelectorAll('.rel-item').forEach((b) => {
    if (!lote.ligado) { b.addEventListener('click', () => abrir(b.dataset.id)); return; }
    b.querySelector('[data-sel-id]').addEventListener('change', (e) => {
      const id = e.target.dataset.selId;
      if (e.target.checked) lote.ids.add(id); else lote.ids.delete(id);
      // a mesma transação aparece no resumo e na lista: as duas caixinhas andam juntas
      res.querySelectorAll(`[data-sel-id="${id}"]`).forEach((x) => { x.checked = e.target.checked; });
      contarSel();
    });
  });
  ligarItens(res);
  const marcar = (ids, sim) => {
    for (const id of ids) { if (sim) lote.ids.add(id); else lote.ids.delete(id); }
    res.querySelectorAll('[data-sel-id]').forEach((x) => { x.checked = lote.ids.has(x.dataset.selId); });
    contarSel();
  };
  res.querySelector('[data-rel="lote"]').addEventListener('click', () => { lote.ligado = !lote.ligado; if (!lote.ligado) lote.ids.clear(); desenharRelatorio(res, f); });
  res.querySelector('[data-lote="todas"]')?.addEventListener('click', () => marcar(lista.map((l) => l.id), true));
  res.querySelector('[data-lote="nenhuma"]')?.addEventListener('click', () => marcar([...lote.ids], false));
  res.querySelectorAll('[data-sel-grupo]').forEach((b) => b.addEventListener('click', () => marcar(grupos[Number(b.dataset.selGrupo)].itens.map((l) => l.id), true)));
  res.querySelector('[data-lote="mudar"]')?.addEventListener('click', () => abrirMudarLote([...lote.ids], f, () => desenharRelatorio(res, f)));
  contarSel();
  res.querySelectorAll('[data-rel-ordem]').forEach((b) => b.addEventListener('click', () => { f.ordem = b.dataset.relOrdem; salvarRel(); desenharRelatorio(res, f); }));
  res.querySelector('[data-rel="mais"]')?.addEventListener('click', (e) => {
    res.querySelector('.rel-lista').innerHTML = ordenada.map(linhaLanc).join('');
    ligarItens(res.querySelector('.rel-lista'));
    e.currentTarget.remove();
  });
}

/**
 * Mudar em lote: troca a categoria (e o lado) de várias transações de uma vez.
 * Gastos recebem categoria de gasto e receitas, de receita; transferências ficam de fora.
 * As regras antigas que pegam essas descrições podem ir junto, para as próximas importações
 * já entrarem na categoria nova; e dá para criar uma regra nova.
 */
function abrirMudarLote(ids, f, depois) {
  const sel = ids.map((id) => S.data.lancamentos.find((l) => l.id === id)).filter(Boolean);
  const porTipo = { despesa: sel.filter((l) => l.destino === 'despesa'), receita: sel.filter((l) => l.destino === 'receita') };
  const fora = sel.length - porTipo.despesa.length - porTipo.receita.length;
  if (!porTipo.despesa.length && !porTipo.receita.length) { toast('Só gastos e receitas têm categoria. As selecionadas são transferências ou rendimentos.', 'erro'); return; }
  // texto da regra: a busca digitada ou, se todas forem da mesma loja/pessoa, o nome dela
  const bases = new Set(sel.map((l) => regraPadrao(l.descricao)));
  const textoSugerido = normDesc(f.texto || '').trim() || (bases.size === 1 ? [...bases][0] : '');
  const n = (x) => x.toLocaleString('pt-BR');
  const campoTipo = (tipo, rotulo) => (porTipo[tipo].length ? `<label class="campo"><span>${rotulo} (${n(porTipo[tipo].length)})</span>
    <select name="classe_${tipo}">${opcoesClasses(tipo, '', '— não mudar —')}<option value="__tirar">Tirar a categoria (volta para Classificar)</option></select></label>` : '');
  const dlg = document.createElement('dialog');
  dlg.className = 'editor';
  dlg.innerHTML = `<form method="dialog">
    <header><h2>Mudar ${n(sel.length)} ${sel.length === 1 ? 'transação' : 'transações'}</h2></header>
    <div class="corpo">
      <p class="sub">${[porTipo.despesa.length ? `${n(porTipo.despesa.length)} ${porTipo.despesa.length === 1 ? 'gasto' : 'gastos'}` : '', porTipo.receita.length ? `${n(porTipo.receita.length)} ${porTipo.receita.length === 1 ? 'receita' : 'receitas'}` : ''].filter(Boolean).join(' e ')}${fora ? ` · ${n(fora)} ${fora === 1 ? 'transferência ou rendimento fica' : 'transferências ou rendimentos ficam'} como está` : ''}.</p>
      ${campoTipo('despesa', 'Nova categoria dos gastos')}
      ${campoTipo('receita', 'Nova categoria das receitas')}
      <div class="campo"><span>Pessoal ou empresa</span><div class="seg" role="radiogroup" aria-label="Pessoal ou empresa">
        ${[['manter', 'Manter como está'], ['padrao', 'Padrão da categoria'], ['pessoal', 'Pessoal'], ['empresa', 'Empresa']].map(([v, t]) =>
          `<label><input type="radio" name="lado" value="${v}" ${v === 'manter' ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>
      <label class="check-linha"><input type="checkbox" name="lembrar" ${textoSugerido ? 'checked' : ''}> Daqui para frente, classificar assim sempre que a descrição tiver
        <input class="regra-texto" name="texto" value="${esc(textoSugerido)}" aria-label="Texto da regra"></label>
      <p class="sub lote-alcance" hidden></p>
      <label class="check-linha lote-regras" hidden><input type="checkbox" name="regrasVelhas"> <span></span></label>
    </div>
    <footer><div class="direita"><button type="button" class="btn" data-a="cancelar">Cancelar</button>
      <button type="submit" class="btn primario">Mudar</button></div></footer>
  </form>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector('form');
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.addEventListener('close', () => dlg.remove());
  form.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
  // regras antigas que classificariam estas descrições em outra categoria (a mais específica de cada descrição)
  const regrasAntigas = (tipo, novo) => {
    const doTipo = S.data.regras.filter((r) => classePorId(r.classe_id) && tipoDaClasse(classePorId(r.classe_id)) === tipo);
    const achadas = new Map();
    for (const l of porTipo[tipo]) { const r = regraPara(l.descricao, doTipo); if (r && r.classe_id !== novo) achadas.set(r.id || r.texto, r); }
    return [...achadas.values()];
  };
  const marcadas = new Set(ids);
  // transações NÃO marcadas que a regra também pegaria
  const foraDaSelecao = (texto) => S.data.lancamentos.filter((l) => !marcadas.has(l.id) && porTipo[l.destino]?.length && regraPara(l.descricao, [{ texto }]));
  const avisoRegras = form.querySelector('.lote-regras');
  const tiposComCategoria = () => ['despesa', 'receita'].filter((t) => { const v = form[`classe_${t}`]?.value; return porTipo[t].length && v && v !== '__tirar'; });
  const atualizarAviso = () => {
    const velhas = tiposComCategoria().flatMap((t) => regrasAntigas(t, form[`classe_${t}`].value));
    avisoRegras.hidden = !velhas.length;
    if (velhas.length) {
      // regra ampla (pega o que não foi marcado): fica desmarcada, para não estragar as outras
      const ampla = velhas.some((r) => foraDaSelecao(r.texto).length);
      form.regrasVelhas.checked = !ampla;
      avisoRegras.querySelector('span').innerHTML = `Mudar também ${velhas.length === 1 ? 'a regra' : 'as regras'} ${velhas.map((r) => `“${esc(r.texto)}”`).join(', ')} para a categoria nova
        ${ampla ? '<small>(ela também pega transações que você não marcou)</small>' : '<small>(para as próximas importações não voltarem para a antiga)</small>'}`;
    }
    // gastos e receitas mudando juntos: uma regra só não serve para os dois tipos
    const dois = tiposComCategoria().length > 1;
    form.lembrar.disabled = dois; form.texto.disabled = dois;
    if (dois) form.lembrar.checked = false;
    form.lembrar.closest('label').title = dois ? 'Para criar regra, mude os gastos e as receitas separadamente.' : '';
    atualizarAlcance();
  };
  form.querySelectorAll('select').forEach((s) => s.addEventListener('change', atualizarAviso));
  // A regra vale para as próximas importações: avisa se o texto também pega transações que ficaram desmarcadas
  const alcance = form.querySelector('.lote-alcance');
  const atualizarAlcance = () => {
    const texto = normDesc(form.texto.value).trim();
    const outras = form.lembrar.checked && texto.length >= 2 ? foraDaSelecao(texto) : [];
    const exemplos = [...new Set(outras.map((l) => l.descricao))].slice(0, 2);
    alcance.hidden = !outras.length;
    alcance.innerHTML = outras.length ? `${mi('info')} “${esc(texto)}” também aparece em ${n(outras.length)} ${outras.length === 1 ? 'transação que você não marcou' : 'transações que você não marcou'}
      (ex.: ${exemplos.map((d) => `“${esc(d)}”`).join(', ')}). Elas não mudam agora, mas as próximas assim vão entrar nesta categoria. Se não quiser, deixe o texto mais específico.` : '';
  };
  form.texto.addEventListener('input', atualizarAlcance);
  form.lembrar.addEventListener('change', atualizarAlcance);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const escolha = { despesa: form.classe_despesa?.value || '', receita: form.classe_receita?.value || '' };
    const lado = form.querySelector('[name="lado"]:checked').value;
    if (!escolha.despesa && !escolha.receita && lado === 'manter') { toast('Escolha a nova categoria ou o lado.', 'erro'); return; }
    const ok = form.querySelector('[type="submit"]');
    ok.disabled = true; ok.classList.add('ocupado');
    try {
      let feitos = 0; let regrasMudadas = 0;
      for (const tipo of ['despesa', 'receita']) {
        const ls = porTipo[tipo];
        const v = escolha[tipo];
        if (!ls.length || (!v && lado === 'manter')) continue;
        const classe = v && v !== '__tirar' ? classePorId(v) : null;
        // um envio por (categoria, lado), como em Classificar
        const blocos = new Map();
        for (const l of ls) {
          const classe_id = v === '__tirar' ? null : (v || l.classe_id || null);
          const c = classe || classePorId(classe_id);
          const escopo = lado === 'pessoal' || lado === 'empresa' ? lado : lado === 'padrao' ? (c?.escopo_padrao || raizClasse(c)?.escopo_padrao || l.escopo || 'pessoal') : (l.escopo || 'pessoal');
          const k = `${classe_id || ''}|${escopo}`;
          if (!blocos.has(k)) blocos.set(k, { mudanca: { classe_id, escopo }, ids: [] });
          blocos.get(k).ids.push(l.id);
        }
        for (const { mudanca, ids: grupo } of blocos.values()) {
          const salvos = await S.store.atualizarLancamentos(grupo, mudanca);
          for (const s of salvos) {
            const i = S.data.lancamentos.findIndex((x) => x.id === s.id);
            if (i >= 0) S.data.lancamentos[i] = { ...S.data.lancamentos[i], ...s };
          }
          feitos += grupo.length;
        }
        if (classe) {
          for (const r of form.regrasVelhas.checked ? regrasAntigas(tipo, classe.id) : []) {
            const salvo = await S.store.saveRegra({ ...r, classe_id: classe.id, escopo: lado === 'padrao' ? null : lado === 'pessoal' || lado === 'empresa' ? lado : r.escopo || null });
            const i = S.data.regras.findIndex((x) => x.texto === salvo.texto);
            if (i >= 0) S.data.regras[i] = salvo; else S.data.regras.push(salvo);
            regrasMudadas++;
          }
          const texto = normDesc(form.texto.value).trim();
          if (form.lembrar.checked && !form.lembrar.disabled && tiposComCategoria().length === 1 && texto.length >= 2) {
            const salvo = await S.store.saveRegra({ perfil_id: S.perfilId, texto, classe_id: classe.id, escopo: lado === 'pessoal' || lado === 'empresa' ? lado : null });
            const i = S.data.regras.findIndex((x) => x.texto === salvo.texto);
            if (i >= 0) S.data.regras[i] = salvo; else S.data.regras.push(salvo);
            regrasMudadas++;
          }
        }
      }
      // trocar de A para B não muda a quantidade de classificados: o classificador precisa ser remontado
      cacheClassificador = { chave: '', c: null };
      S.relLote.ids.clear();
      atualizarBadgeClassificar();
      fechar();
      toast(`${n(feitos)} ${feitos === 1 ? 'transação mudada' : 'transações mudadas'}${regrasMudadas ? ` · ${regrasMudadas} ${regrasMudadas === 1 ? 'regra salva' : 'regras salvas'}` : ''}.`);
      depois?.();
    } catch (ex) { ok.disabled = false; ok.classList.remove('ocupado'); toast(ex.message, 'erro'); }
  });
  dlg.showModal();
  atualizarAviso();
}

/** Atualiza o contador de "Classificar" no menu sem redesenhar a tela. */
function atualizarBadgeClassificar() {
  const pendentes = ehControle() ? semClasse(S.data.lancamentos).length + conferir().length : 0;
  document.querySelectorAll('a[href^="#/classificar"]').forEach((a) => {
    let b = a.querySelector('.badge');
    if (!pendentes) { b?.remove(); return; }
    if (!b) { b = document.createElement('b'); b.className = 'badge'; a.appendChild(b); }
    b.textContent = pendentes > 99 ? '99+' : String(pendentes);
  });
}

/** Planilha do relatório: abre no Excel (separador ";" e vírgula decimal, como o Excel brasileiro espera). */
function exportarRelatorioCSV(f) {
  const lista = relLancamentos(f).sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (!lista.length) { toast('Nada para exportar com esses filtros.', 'erro'); return; }
  const cel = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const linhas = [['Data', 'Descrição', 'Tipo', 'Categoria', 'Débito/Crédito', 'Conta / cartão', 'Pessoal/Empresa', 'Valor']];
  for (const l of lista) {
    const c = classePorId(l.classe_id), conta = contaPorId(l.categoria_id);
    linhas.push([String(l.data).split('-').reverse().join('/'), l.descricao || '', relTipoDe(l), nomeClasse(c) || (l.destino === 'transferencia' ? '' : 'Sem categoria'),
      l.destino === 'despesa' ? FORMAS[formaDe(l)] : '', conta ? (conta.banco ? `${conta.banco} · ${conta.nome}` : conta.nome) : '', LADO[l.escopo || 'pessoal'] || '', relValor(f, l).toFixed(2).replace('.', ',')]);
  }
  const csv = '\ufeff' + linhas.map((r) => r.map(cel).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `relatorio-financas-${isoHoje()}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Planilha com ${lista.length} transações baixada.`);
}

function renderAjuda(main) {
  const controle = ehControle();
  const { ano, mes } = mesPadrao();
  const sm = `/${ano}/${mes}`;
  // Telas: cada quadro leva direto para a tela
  const telas = [
    [`#/mes${sm}`, ICON.mes, controle ? 'Início' : 'Visão do mês', controle ? 'Saldo, o que entrou e saiu no mês, contas e cartões de uma vez.' : 'Quanto sobrou, para onde foi o dinheiro e cada cartão no mês.', true],
    [`#/contas${sm}`, ICON.banco, 'Contas', 'Saldo de cada conta. Clique numa conta para ver o extrato dela.', controle],
    [`#/lancamentos${sm}`, ICON.lista, 'Transações', 'Despesas, receitas, transferências e o extrato do mês. Aqui se importa o PDF/OFX do banco.', controle],
    [`#/cartoes${sm}`, ICON.cartao, 'Cartões de crédito', 'Fatura que vence no mês, limite livre, parcelas terminando.', true],
    [`#/classificar${sm}`, ICON.classificar, 'Classificar', 'Dê categoria aos gastos novos com um clique; o site aprende para os próximos meses.', controle],
    [`#/graficos${sm}`, ICON.grafico, 'Gráficos', 'Receitas × despesas, por categoria, débito × crédito, pessoal × empresa.', true],
    [`#/calendario${sm}`, ICON.calendario, 'Calendário', 'O mês dia a dia: quando entrou, quando saiu e quando vence cada fatura.', controle],
    ['#/relatorios', ICON.relatorio, 'Buscar e relatórios', 'Procure qualquer gasto ou receita por palavra, período, conta, categoria ou valor. Agrupa, mostra o total e exporta para o Excel.', controle || S.data.lancamentos.length > 0],
    [`#/ano/${ano}`, ICON.ano, 'Ano', 'O ano inteiro em resumo ou como a planilha do Excel (um mês por linha).', true],
    ['#/geral', ICON.geral, 'Todos os anos', 'Soma de todos os anos, com filtro por período e por cartão.', true],
    ['#/ajustes', ICON.ajustes, 'Ajustes', 'Contas e cartões, categorias, regras, metas, tema e backup.', true],
  ].filter((t) => t[4]);

  const rotina = controle
    ? `<ol class="passos curtos">
        <li>Baixe no banco o <b>PDF</b> (ou OFX) do mês de cada conta e a <b>fatura</b> de cada cartão.</li>
        <li><b>Transações → Importar extratos</b>: pode mandar vários arquivos de uma vez (o ano inteiro, PF e empresa). O site reconhece a conta, confere os saldos, não repete nada e já classifica o que tiver certeza.</li>
        <li><b>Classificar</b>: um clique por grupo de gastos parecidos. Do 2º mês em diante quase tudo já vem classificado.</li>
        <li>Pronto: veja o <b>Início</b>, os <b>Gráficos</b> e, para procurar um gasto, <b>Buscar e relatórios</b>.</li>
      </ol>`
    : `<ol class="passos curtos">
        <li>Abra a <b>Visão do mês</b> no mês que terminou e toque em <b>Lançar / Editar mês</b>.</li>
        <li>Preencha a <b>receita</b>, o <b>débito</b> e a <b>fatura de cada cartão</b>.</li>
        <li>Preencha <b>investimento</b>, <b>rendimento</b>, <b>cashback</b> e <b>outras rendas</b>, se houver.</li>
        <li>No mês novo, lance o <b>saldo do dia 1º</b>: isso fecha o mês anterior.</li>
      </ol>
      <p class="hint">Dá para digitar contas direto, sem "=": <code>1598,40-38,90</code> ou <code>3x49,90</code>.</p>`;

  main.innerHTML = `
    ${cabecalhoSimples('Ajuda')}

    <section class="card">
      ${tituloCard('Para que serve cada tela', 'Clique num quadro para abrir a tela.', 'livro')}
      <div class="telas-grade">
        ${telas.map(([href, icone, nome, texto]) => `<a class="tela-item" href="${href}"><span class="tela-ic">${icone}</span><span><b>${nome}</b><small>${texto}</small></span></a>`).join('')}
      </div>
    </section>

    <div class="ajuda-3">
      <section class="card">
        ${tituloCard('Rotina de cada mês', '5 minutos', 'calendario')}
        ${rotina}
      </section>
      <section class="card">
        ${tituloCard('Dicas', '', 'ideia')}
        <ul class="passos curtos">
          <li><b>Celular:</b> no navegador, <b>Adicionar à Tela de Início</b>. Vira um app.</li>
          <li><b>Mês em branco</b> não entra nas médias.</li>
          <li><b>Cartão que deixou de usar:</b> Ajustes → <b>Arquivar</b>.</li>
          <li><b>Backup</b> de vez em quando em Ajustes.</li>
          <li>Os dados ficam na nuvem: o que você lança no computador aparece no celular.</li>
        </ul>
      </section>
      <section class="card">
        ${tituloCard('Configurar uma conta nova', '', 'engrenagem')}
        <ol class="passos curtos">
          <li>O administrador libera o e-mail em <b>Ajustes → Acesso de outras pessoas</b>.</li>
          <li>A pessoa entra em <b>Criar conta</b> e confirma pelo e-mail.</li>
          <li>Em <b>Ajustes</b>, cadastre as contas e cartões e escolha o modo de uso.</li>
          <li>Tem a planilha do Excel? Use <b>Importar planilha</b>.</li>
        </ol>
      </section>
    </div>

    <section class="card ajuda-mais">
      ${controle ? `<details>
        <summary>Como o site evita contar duas vezes</summary>
        <ul class="passos">
          <li>Cada movimentação importada tem uma identidade (data + valor + descrição + conta). <b>Importar de novo, ou em outro formato (PDF e OFX), pula o que já entrou.</b></li>
          <li>O que parece repetido de um lançamento manual aparece em <b>Classificar → Conferir</b>, com o botão para excluir o segundo.</li>
          <li>Pagamento da fatura e dinheiro entre as suas contas entram como <b>Transferência</b> (não contam como gasto nem receita).</li>
          <li>Quando um campo do mês tem lançamentos, o valor do mês é <b>a soma deles</b>.</li>
        </ul>
      </details>` : ''}
      <details>
        <summary>O que significa cada número</summary>
        <dl class="glossario">
          ${GLOSSARIO.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
        </dl>
      </details>
      <p class="hint creditos">Ícones: Material Symbols, do Google (licença Apache 2.0). Logos dos bancos: conjunto theSVG (licença MIT); as marcas pertencem aos próprios bancos. Ilustrações 3D: Fluent Emoji, da Microsoft (MIT).</p>
    </section>`;
}

/* ============================================================ ajustes */
/**
 * Quadro "Acesso de outras pessoas" (só aparece para o administrador).
 * O banco confere de novo em cada ação: esconder o quadro não é a proteção.
 */
async function montarAcessos(main) {
  const slot = main.querySelector('#acessos-slot');
  if (!slot || !S.user) return;
  const quem = S.user.id || S.user.email || '?'; // lembra a resposta por login
  if (S.adminDe !== quem) { S.souAdmin = await S.store.souAdmin().catch(() => false); S.adminDe = quem; }
  if (!S.souAdmin || !slot.isConnected) return;
  let lista = [];
  try { lista = await S.store.listarConvites(); } catch (e) { slot.innerHTML = `<section class="card"><p class="neg">${esc(e.message)}</p></section>`; return; }
  if (!slot.isConnected) return;
  const meu = (S.user.email || '').toLowerCase();
  slot.innerHTML = `<section class="card" id="acessos">
    ${tituloCard('Acesso de outras pessoas', 'Só você vê este quadro. Libere o e-mail da pessoa e depois ela cria a conta no site com esse mesmo e-mail. Cada pessoa vê só os próprios dados.')}
    <form class="acesso-form">
      <input type="email" name="email" placeholder="email.da.pessoa@gmail.com" required autocomplete="off" aria-label="E-mail">
      <button class="btn primario">${ICON.mais}<span>Liberar acesso</span></button>
    </form>
    ${lista.length ? `<ul class="acessos">${lista.map((x) => `<li>
        <span class="avatar">${esc(x.email[0].toUpperCase())}</span>
        <div><b>${esc(x.email)}</b><small>liberado em ${new Date(x.criado_em).toLocaleDateString('pt-BR')}</small></div>
        <span class="tag ${x.cadastrado ? 'pos' : 'aviso'}">${x.cadastrado ? 'já criou a conta' : 'aguardando criar a conta'}</span>
        ${x.email === meu ? '' : `<button class="btn perigo" data-remover="${esc(x.email)}">Tirar acesso</button>`}
      </li>`).join('')}</ul>` : '<p class="sub">Nenhum e-mail liberado ainda. Quem já tinha acesso antes desta tela continua com acesso.</p>'}
  </section>`;
  const form = slot.querySelector('.acesso-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim().toLowerCase();
    form.querySelector('button').disabled = true;
    try { await S.store.convidar(email); toast(`Acesso liberado para ${email}. Agora a pessoa pode criar a conta no site com esse e-mail.`); montarAcessos(main); }
    catch (ex) { toast(ex.message, 'erro'); form.querySelector('button').disabled = false; }
  });
  slot.querySelectorAll('[data-remover]').forEach((b) => b.addEventListener('click', async () => {
    const email = b.dataset.remover;
    if (!confirm(`Tirar o acesso de ${email}?\n\nA pessoa não consegue mais entrar no site. Os dados dela continuam guardados; se liberar de novo, ela volta a ver tudo.`)) return;
    try { await S.store.removerConvite(email); toast(`Acesso de ${email} removido.`); montarAcessos(main); } catch (ex) { toast(ex.message, 'erro'); }
  }));
}

function renderAjustes(main) {
  const c = cats();
  const usada = (id) => S.data.lancamentos.some((l) => l.categoria_id === id) || S.data.meses.some((m) => m.despesas && m.despesas[id] !== undefined && m.despesas[id] !== null);
  const p = prefs();
  main.innerHTML = `
    ${cabecalhoSimples('Ajustes', '<a class="btn" href="#/ajuda">Ajuda</a>')}

    <div id="acessos-slot"></div>

    <section class="card modelo-cta">
      <span class="ic-cat grande" style="--cor:var(--accent)" aria-hidden="true">${mi('auto_awesome')}</span>
      <div><h2>Modelo pronto da família</h2>
        <p class="sub">Categorias com ícones e cores, e as contas e cartões do Santander (pessoal e empresa), de uma vez. Só cria o que falta.</p></div>
      <button type="button" class="btn primario" data-a="modelo-familia">Usar o modelo</button>
    </section>

    ${escolhaModo('Modo de uso')}

    <section class="card">
      <h2>Contas e cartões</h2>
      <p class="sub"><b>De onde sai o dinheiro.</b> Um item para cada conta ou cartão (ex.: "Conta empresa", "Cartão empresa", "Conta pessoal", "Cartão Nubank").
        <b>Crédito</b> para cartões, <b>Débito</b> para o que sai direto da conta (Pix, boleto, débito). Também viram as colunas da planilha do ano.</p>
      <div class="lista-cat">
        ${c.map((cat, i) => `
          <div class="cat ${cat.ativo === false ? 'inativa' : ''}" data-id="${cat.id}">
            <input name="nome" value="${esc(cat.nome)}" aria-label="Nome">
            <select name="tipo" aria-label="Tipo">
              <option value="debito" ${cat.tipo === 'debito' ? 'selected' : ''}>Débito</option>
              <option value="credito" ${cat.tipo === 'credito' ? 'selected' : ''}>Crédito</option>
            </select>
            <div class="cat-acoes">
              <button class="btn icone" data-a="up" ${i === 0 ? 'disabled' : ''} aria-label="Subir">↑</button>
              <button class="btn icone" data-a="down" ${i === c.length - 1 ? 'disabled' : ''} aria-label="Descer">↓</button>
              ${usada(cat.id)
                ? `<button class="btn" data-a="ativo">${cat.ativo === false ? 'Reativar' : 'Arquivar'}</button>`
                : '<button class="btn perigo" data-a="del">Excluir</button>'}
            </div>
            <details class="aparencia">
              <summary>Aparência do cartão</summary>
              <div class="aparencia-grid">
                <div class="aparencia-campos">
                  <label class="campo"><span>Banco / nome no cartão</span><input name="banco" maxlength="40" placeholder="Ex.: Mercado Pago, Santander" value="${esc(cat.banco || '')}"></label>
                  <label class="campo"><span>Titular</span><input name="titular" maxlength="40" placeholder="Ex.: Iogo, Ivoney" value="${esc(cat.titular || '')}"></label>
                  ${seletorModelos(cat)}
                </div>
                ${cartaoVisual(cat, { valor: 1234.56, rotulo: 'Exemplo', classe: 'previa' })}
              </div>
            </details>
          </div>`).join('') || '<p class="sub">Nenhuma conta ou cartão ainda.</p>'}
      </div>
      <div class="acoes"><button type="button" class="btn" data-a="modelo-familia">${mi('auto_awesome')}<span>Criar as contas e cartões do modelo</span></button></div>
      <form class="nova-cat">
        <input name="nome" placeholder="Nova conta ou cartão (ex.: Cartão empresa)" required>
        <select name="tipo"><option value="credito">Crédito</option><option value="debito">Débito</option></select>
        <button class="btn primario">Adicionar</button>
      </form>
    </section>

    ${ehControle() ? `<section class="card" id="classes">
      <div class="card-cab"><h2>Categorias</h2>
        <a class="btn" href="#/categorias">${mi('category')}<span>Gerenciar categorias</span></a></div>
      <p class="sub">Criar, renomear, escolher <b>ícone e cor</b> e arquivar fica na página <a href="#/categorias">Categorias</a>
        (botão "Nova categoria" e o ⋮ de cada uma). As subcategorias usam o ícone e a cor da principal.</p>
      <div class="ajustes-cats">
        ${['despesa', 'receita'].map((tipo) => {
          const raizes = classes().filter((c) => tipoDaClasse(c) === tipo && !c.pai_id && c.ativo !== false);
          const nSub = S.data.classes.filter((c) => tipoDaClasse(c) === tipo && c.pai_id && c.ativo !== false).length;
          return `<a class="ajustes-cat" href="#/categorias/${anoAtual()}/${new Date().getMonth() + 1}/${tipo === 'receita' ? 'receitas' : 'despesas'}">
            <span class="ajustes-cat-ics">${raizes.slice(0, 8).map((c) => iconeCat(c, 'mini')).join('')}${raizes.length > 8 ? `<small>+${raizes.length - 8}</small>` : ''}</span>
            <b>${raizes.length} ${tipo === 'receita' ? 'de receita' : 'de gasto'}</b>
            <small>${nSub} ${nSub === 1 ? 'subcategoria' : 'subcategorias'}</small></a>`;
        }).join('')}
      </div>
    </section>

    <section class="card" id="regras">
      <h2>Regras automáticas</h2>
      <p class="sub">Quando a descrição de um gasto contém o texto, ele já entra com essa categoria (e lado). As regras são criadas na tela
        <a href="#/classificar">Classificar</a>; aqui dá para ajustar o texto (ex.: deixar só "joao silva") ou apagar.</p>
      ${!S.data.regras.length ? '<p class="sub"><i>Nenhuma regra ainda.</i></p>' : `
      <div class="lista-regras">
        ${[...S.data.regras].sort((a, b) => (classePorId(a.classe_id)?.nome || '').localeCompare(classePorId(b.classe_id)?.nome || '') || a.texto.localeCompare(b.texto)).map((r) => `
          <div class="regra" data-regra-id="${r.id}">
            <span class="sub">contém</span>
            <input name="texto" value="${esc(r.texto)}" aria-label="Texto">
            <span class="sub">→</span>
            <select name="classe_id" aria-label="Categoria">${Object.entries(TIPOS_CLASSE).map(([t, nomeT]) => `<optgroup label="${nomeT}">${arvoreClasses(t, { todas: true }).map((cl) => `<option value="${cl.id}" ${cl.id === r.classe_id ? 'selected' : ''}>${cl.nivel ? '↳ ' : ''}${esc(cl.nome)}</option>`).join('')}</optgroup>`).join('')}</select>
            <select name="escopo" aria-label="Lado">
              <option value="" ${!r.escopo ? 'selected' : ''}>Lado da categoria</option>
              <option value="pessoal" ${r.escopo === 'pessoal' ? 'selected' : ''}>Pessoal</option>
              <option value="empresa" ${r.escopo === 'empresa' ? 'selected' : ''}>Empresa</option>
            </select>
            <button class="btn icone perigo" data-a="apagar-regra" aria-label="Apagar regra">×</button>
          </div>`).join('')}
      </div>`}
    </section>

    <section class="card" id="minhas-contas">
      <h2>Transferências entre as suas contas</h2>
      <p class="sub">Escreva <b>um por linha</b> os nomes que aparecem no extrato quando o dinheiro vai de uma conta sua para outra:
        o nome do titular, o nome da empresa, o CNPJ… Ex.: "IVONEY MARQUES", "MARQUES COMERCIO LTDA".
        Pix/TED com esses nomes entram como <b>transferência</b> (não contam como receita nem gasto).
        O site também reconhece sozinho pagamento de fatura e o mesmo valor saindo de uma conta e entrando em outra.</p>
      <form class="meus-nomes">
        <textarea name="nomes" rows="3" placeholder="IVONEY MARQUES&#10;MARQUES COMERCIO LTDA">${esc((p.meus_nomes || []).join('\n'))}</textarea>
        <div class="acoes"><button class="btn primario">Salvar nomes</button></div>
      </form>
    </section>

    ` : ''}

    <section class="card" id="tipos-renda">
      <h2>Tipos de rendimento</h2>
      <p class="sub">Entradas que não entram na receita do mês. Rendimento, Cashback e Outras rendas já vêm prontos; crie outros (ex.: Dividendos, Tesouro, Cashback Nubank) e eles aparecem no "Lançar mês", na Visão do mês e na planilha do Ano.</p>
      <ul class="tipos-renda">
        <li class="fixo"><span>Rendimento dos investimentos</span><small>padrão</small></li>
        <li class="fixo"><span>Cashback</span><small>padrão</small></li>
        <li class="fixo"><span>Outras rendas</span><small>padrão</small></li>
        ${tiposRenda().map((t) => `<li><input value="${esc(t.nome)}" maxlength="40" data-renomear-renda="${t.id}" aria-label="Nome do tipo"><button type="button" class="btn perigo" data-apagar-renda="${t.id}">Apagar</button></li>`).join('')}
      </ul>
      <button type="button" class="btn" data-a="novo-tipo-renda">${ICON.mais}<span>Criar tipo de rendimento</span></button>
    </section>

    <section class="card">
      <h2>Metas</h2>
      <p class="sub">Calculadas sobre a receita: quanto investir, quantos meses de reserva ter e o máximo para gastar. Aparecem nas telas Mês e Ano.</p>
      <form class="prefs">
        <label class="campo"><span>% esperado para investir</span><input name="pct_investir" inputmode="decimal" value="${fmtNum(p.pct_investir * 100)}"></label>
        <label class="campo"><span>Reserva esperada (meses de receita)</span><input name="meses_reserva" inputmode="decimal" value="${fmtNum(p.meses_reserva)}"></label>
        <label class="campo"><span>% máximo para gastar</span><input name="pct_max_gasto" inputmode="decimal" value="${fmtNum(p.pct_max_gasto * 100)}"></label>
        <button class="btn primario">Salvar</button>
      </form>
    </section>

    <section class="card">
      <h2>Importar planilha do Excel</h2>
      <p class="sub">Selecione o arquivo <b>FINANÇAS GERAIS.xlsx</b>. As abas de ano (2026, 2027…) são lidas aqui no navegador; meses que já existirem no site serão substituídos.</p>
      <label class="btn arquivo">Escolher planilha…<input type="file" accept=".xlsx,.xls" data-a="xlsx" hidden></label>
      <div class="import-preview"></div>
    </section>

    <section class="card">
      <h2>Aparência</h2>
      <p class="sub">Claro, escuro ou automático (segue o celular/computador). Vale só para este aparelho.</p>
      <div class="acoes">${seletorTema()}</div>
    </section>

    <section class="card">
      <h2>Backup</h2>
      <p class="sub">Baixe uma cópia de todos os dados (JSON) ou restaure um backup.</p>
      <div class="acoes">
        <button class="btn" data-a="exportar">Baixar backup</button>
        <label class="btn arquivo">Restaurar backup…<input type="file" accept=".json" data-a="restaurar" hidden></label>
      </div>
    </section>

    ${S.store.mode === 'supabase' ? `<section class="card" id="conta-acesso">
      <h2>Conta</h2>
      <p class="sub">Você está na conta <b>${esc(S.user?.email || '')}</b>. As outras contas que já entraram neste aparelho aparecem abaixo: um clique troca de conta, sem digitar a senha.</p>
      <div class="contas-lista">${listaContas(contasOutras(), true)}</div>
      <div class="acoes-linha">
        <button type="button" class="btn" data-a="add-conta">${ICON.mais}<span>Entrar em outra conta</span></button>
        <button type="button" class="btn perigo" data-a="sair-conta">${ICON.sair}<span>Sair desta conta</span></button>
      </div>
      <p class="hint">A lista fica salva só neste aparelho. Num celular ou computador de outra pessoa, use <b>Sair desta conta</b>.</p>
    </section>` : ''}`;

  // --- contas e cartões
  main.querySelectorAll('.cat[data-id]').forEach((row) => {
    const cat = S.data.categorias.find((x) => x.id === row.dataset.id);
    const salvarCat = async (mud) => {
      try {
        const salvo = await S.store.saveCategoria({ ...cat, ...mud });
        Object.assign(cat, salvo);
        return true;
      } catch (e) { toast(e.message, 'erro'); return false; }
    };
    row.querySelector('[name="nome"]').addEventListener('change', async (e) => {
      const nome = e.target.value.trim();
      if (!nome) { e.target.value = cat.nome; return; }
      if (await salvarCat({ nome })) toast('Nome atualizado.');
    });
    row.querySelector('[name="tipo"]').addEventListener('change', async (e) => { if (await salvarCat({ tipo: e.target.value })) toast('Tipo atualizado.'); });
    // Aparência do cartão (banco, titular, cor) — atualiza só a prévia, sem redesenhar a tela
    const atualizarPrevia = () => {
      const prev = row.querySelector('.previa');
      if (prev) prev.outerHTML = cartaoVisual(cat, { valor: 1234.56, rotulo: 'Exemplo', classe: 'previa' });
    };
    for (const campo of ['banco', 'titular']) {
      row.querySelector(`[name="${campo}"]`).addEventListener('change', async (e) => {
        if (!(await salvarCat({ [campo]: e.target.value.trim() || null }))) return;
        atualizarPrevia();
        toast('Cartão atualizado.');
      });
    }
    row.querySelectorAll('[data-estilo]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await salvarCat({ estilo: b.dataset.estilo }))) return;
      row.querySelectorAll('[data-estilo]').forEach((x) => { x.classList.toggle('ativo', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      atualizarPrevia();
    }));
    row.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => {
      const a = b.dataset.a;
      if (a === 'up' || a === 'down') {
        const lista = cats();
        const i = lista.findIndex((x) => x.id === cat.id);
        const j = a === 'up' ? i - 1 : i + 1;
        [lista[i], lista[j]] = [lista[j], lista[i]];
        try {
          for (let k = 0; k < lista.length; k++) {
            if (lista[k].ordem !== k + 1) {
              const s = await S.store.saveCategoria({ ...lista[k], ordem: k + 1 });
              Object.assign(S.data.categorias.find((x) => x.id === lista[k].id), s);
            }
          }
        } catch (e) { toast(e.message, 'erro'); }
      } else if (a === 'ativo') {
        await salvarCat({ ativo: cat.ativo === false });
      } else if (a === 'del') {
        if (!confirm(`Excluir "${cat.nome}"?`)) return;
        try {
          await S.store.deleteCategoria(cat.id);
          S.data.categorias = S.data.categorias.filter((x) => x.id !== cat.id);
        } catch (e) { toast(e.message, 'erro'); }
      }
      render();
    }));
  });
  main.querySelector('.nova-cat').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const nova = await S.store.saveCategoria({ perfil_id: S.perfilId, nome: f.nome.value.trim(), tipo: f.tipo.value, ordem: S.data.categorias.length + 1, ativo: true });
      S.data.categorias.push(nova);
      toast('Conta/cartão adicionado.');
      render();
    } catch (ex) { toast(ex.message, 'erro'); }
  });

  // --- categorias de gasto
  montarAcessos(main); // só aparece para o administrador
  bindSemClasses(main);
  // (categorias: a edição fica na página Categorias, em editor-categoria.js)

  // --- regras
  main.querySelectorAll('[data-regra-id]').forEach((row) => {
    const r = S.data.regras.find((x) => x.id === row.dataset.regraId);
    const atualizar = async () => {
      const texto = normDesc(row.querySelector('[name="texto"]').value).trim();
      if (texto.length < 2) { toast('O texto precisa ter pelo menos 2 letras.', 'erro'); return; }
      try {
        // Mudar o texto cria uma regra nova e apaga a antiga
        const nova = await S.store.saveRegra({ perfil_id: S.perfilId, texto, classe_id: row.querySelector('[name="classe_id"]').value, escopo: row.querySelector('[name="escopo"]').value || null });
        if (nova.id !== r.id) { await S.store.deleteRegra(r.id); S.data.regras = S.data.regras.filter((x) => x.id !== r.id); }
        const i = S.data.regras.findIndex((x) => x.id === nova.id);
        if (i >= 0) S.data.regras[i] = nova; else S.data.regras.push(nova);
        toast('Regra atualizada.');
        render();
      } catch (e) { toast(e.message, 'erro'); }
    };
    row.querySelectorAll('input, select').forEach((x) => x.addEventListener('change', atualizar));
    row.querySelector('[data-a="apagar-regra"]').addEventListener('click', async () => {
      try {
        await S.store.deleteRegra(r.id);
        S.data.regras = S.data.regras.filter((x) => x.id !== r.id);
        toast('Regra apagada.');
        render();
      } catch (e) { toast(e.message, 'erro'); }
    });
  });

  // --- tipos de rendimento
  main.querySelector('[data-a="novo-tipo-renda"]')?.addEventListener('click', async () => { if (await criarTipoRenda()) render(); });
  main.querySelectorAll('[data-renomear-renda]').forEach((inp) => inp.addEventListener('change', async () => {
    const nome = inp.value.trim();
    if (!nome) { toast('O nome não pode ficar vazio.', 'erro'); render(); return; }
    const repetido = tiposRenda().some((t) => t.id !== inp.dataset.renomearRenda && normDesc(t.nome) === normDesc(nome))
      || ['rendimento', 'cashback', 'outras rendas'].includes(normDesc(nome));
    if (repetido) { toast('Já existe um tipo com esse nome.', 'erro'); render(); return; }
    try {
      await salvarTiposRenda(tiposRenda().map((t) => (t.id === inp.dataset.renomearRenda ? { ...t, nome } : t)));
      toast('Tipo renomeado.');
    } catch (e) { toast('Erro ao renomear: ' + e.message, 'erro'); render(); }
  }));
  main.querySelectorAll('[data-apagar-renda]').forEach((b) => b.addEventListener('click', async () => {
    const t = tiposRenda().find((x) => x.id === b.dataset.apagarRenda);
    const usado = S.data.meses.some((m) => m.rendas?.[t.id] !== undefined && m.rendas?.[t.id] !== null);
    if (!confirm(`Apagar o tipo "${t.nome}"?${usado ? '\n\nOs valores já lançados nele deixam de aparecer (ficam guardados no mês).' : ''}`)) return;
    try {
      await salvarTiposRenda(tiposRenda().filter((x) => x.id !== t.id));
    } catch (e) { toast('Erro ao apagar: ' + e.message, 'erro'); }
    render();
  }));

  // --- preferências
  main.querySelector('.prefs').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      const v = (n) => parseExpr(f[n].value).value;
      const novo = { pct_investir: v('pct_investir') / 100, meses_reserva: v('meses_reserva'), pct_max_gasto: v('pct_max_gasto') / 100 };
      if (Object.values(novo).some((x) => x === null || Number.isNaN(x))) throw new Error('Preencha os três campos.');
      S.data.prefs[S.perfilId] = await S.store.savePrefs(S.perfilId, { ...prefs(), ...novo });
      toast('Preferências salvas.');
    } catch (ex) { toast(ex.message, 'erro'); }
  });
  main.querySelector('.meus-nomes')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nomes = [...new Set(e.target.nomes.value.split('\n').map((x) => x.trim()).filter((x) => x.length >= 4))].slice(0, 30);
    try {
      S.data.prefs[S.perfilId] = await S.store.savePrefs(S.perfilId, { ...prefs(), meus_nomes: nomes });
      toast(`${nomes.length} ${nomes.length === 1 ? 'nome salvo' : 'nomes salvos'}.`);
    } catch (ex) { toast(ex.message, 'erro'); }
  });

  // --- importar planilha
  main.querySelector('[data-a="xlsx"]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const box = main.querySelector('.import-preview');
    box.innerHTML = '<p class="sub">Lendo planilha…</p>';
    try {
      const lido = await lerPlanilha(file);
      if (!lido.meses.length) { box.innerHTML = '<p class="sub">Nenhum mês com dados encontrado nas abas de ano.</p>'; return; }
      const anos = [...new Set(lido.meses.map((m) => m.ano))];
      const existentes = lido.meses.filter((m) => S.data.meses.some((x) => x.ano === m.ano && x.mes === m.mes)).length;
      box.innerHTML = `
        <div class="import-ok">
          <p><b>${lido.meses.length} meses</b> encontrados (${anos.join(', ')}) · categorias: ${lido.categorias.map((x) => esc(x.nome)).join(', ')}</p>
          ${existentes ? `<p class="aviso-inline">${existentes} desses meses já existem no site e serão substituídos.</p>` : ''}
          <button class="btn primario" data-a="confirmar">Importar</button>
        </div>`;
      box.querySelector('[data-a="confirmar"]').addEventListener('click', async (ev) => {
        ev.target.disabled = true;
        try {
          await importar(lido);
          toast(`${lido.meses.length} meses importados.`);
          location.hash = '#/geral';
          render();
        } catch (ex) {
          toast('Erro ao importar: ' + ex.message, 'erro');
          ev.target.disabled = false;
        }
      });
    } catch (ex) {
      box.innerHTML = `<p class="erro-msg">${esc(ex.message)}</p>`;
    }
    e.target.value = '';
  });

  // --- backup
  main.querySelector('[data-a="exportar"]').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ versao: 2, exportado_em: new Date().toISOString(), ...S.data }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `financas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  main.querySelector('[data-a="restaurar"]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.meses) || !Array.isArray(data.categorias)) throw new Error('Arquivo de backup inválido.');
      if (!confirm(`Substituir TODOS os dados atuais pelo backup (${data.meses.length} meses)?`)) return;
      await S.store.replaceAll(data);
      await carregar();
      toast('Backup restaurado.');
      render();
    } catch (ex) { toast(ex.message, 'erro'); }
    e.target.value = '';
  });

  const contaSec = main.querySelector('#conta-acesso');
  if (contaSec) bindContas(contaSec);
}

async function importar(lido) {
  // Reaproveita categorias com o mesmo nome; cria as que faltam.
  const porNome = new Map(S.data.categorias.map((c) => [c.nome.toLowerCase(), c]));
  let ordem = S.data.categorias.length;
  for (const nc of lido.categorias) {
    if (porNome.has(nc.nome.toLowerCase())) continue;
    const salvo = await S.store.saveCategoria({ ...nc, perfil_id: S.perfilId, ordem: ++ordem, ativo: true });
    S.data.categorias.push(salvo);
    porNome.set(salvo.nome.toLowerCase(), salvo);
  }
  for (const m of lido.meses) {
    const rec = {
      perfil_id: S.perfilId, ano: m.ano, mes: m.mes,
      receita: m.receita ?? null, investimento: m.investimento ?? null, rendimento: m.rendimento ?? null, saldo_inicial: m.saldo_inicial ?? null,
      despesas: {}, formulas: { ...m.formulas }, observacao: null,
    };
    for (const [nome, { value, formula }] of Object.entries(m.despesasPorNome)) {
      const cat = porNome.get(nome.toLowerCase());
      rec.despesas[cat.id] = round2(value);
      if (formula) rec.formulas['cat:' + cat.id] = formula;
    }
    const antigo = S.data.meses.find((x) => x.ano === m.ano && x.mes === m.mes);
    if (antigo?.observacao) rec.observacao = antigo.observacao;
    // a planilha não tem estes campos: reimportar não pode apagar o que foi lançado no site
    if (antigo) {
      for (const k of ['cashback', 'outras_rendas']) {
        rec[k] = antigo[k] ?? null;
        if (antigo.formulas?.[k]) rec.formulas[k] = antigo.formulas[k];
      }
      rec.rendas = { ...(antigo.rendas || {}) };
      for (const [k, v] of Object.entries(antigo.formulas || {})) if (k.startsWith('renda:')) rec.formulas[k] = v;
      rec.investir_sobra = !!antigo.investir_sobra;
    }
    const salvo = await S.store.saveMes(rec);
    const i = S.data.meses.findIndex((x) => x.ano === m.ano && x.mes === m.mes);
    if (i >= 0) S.data.meses[i] = salvo; else S.data.meses.push(salvo);
  }
}

/* ============================================================== ícones */
const svg = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// Ícones no estilo do Minhas Finanças: Material Symbols Rounded (Google, licença Apache 2.0)
const mi = (nome, extra = '') => `<span class="mi ${extra}" aria-hidden="true">${nome}</span>`;
const ICON = {
  menu: mi('menu'),
  mes: mi('space_dashboard'),
  geral: mi('monitoring'),
  grafico: mi('pie_chart'),
  relatorio: mi('query_stats'),
  ano: mi('calendar_view_month'),
  ajustes: mi('settings'),
  mais: mi('add'),
  banco: mi('account_balance'),
  cartao: mi('credit_card'),
  editar: mi('edit'),
  classificar: mi('sell'),
  categorias: mi('category'),
  calendario: mi('calendar_month'),
  lista: mi('receipt_long'),
  upload: mi('upload_file'),
  cadeado: mi('lock'),
  ajuda: mi('help'),
  trocar: mi('swap_horiz'),
  sair: mi('logout'),
  check: mi('check'),
  fechar: mi('close'),
  abrir: mi('open_in_new'),
  relogio: mi('schedule'),
  nuvem: '<svg class="ic-nuvem" viewBox="0 0 64 48" aria-hidden="true"><circle cx="34" cy="24" r="20" fill="currentColor" opacity=".35"/><path d="M14 30a7 7 0 0 1 7-7 9 9 0 0 1 17 1 6 6 0 0 1 1 12H16a6 6 0 0 1-2-6z" fill="currentColor" opacity=".7"/></svg>',
  pendente: mi('error'),
  lapis: mi('edit'),
  pontos: mi('more_horiz'),
  busca: mi('search'),
  brilho: mi('search'),
  ajustar: mi('tune'),
  cima: mi('arrow_upward'),
  baixo: mi('arrow_downward'),
  ver: mi('visibility'),
  esconder: mi('visibility_off'),
  transacoes: mi('payments'),
  carteira: mi('account_balance_wallet'),
  receita: mi('add'),
  despesa: mi('remove'),
  balanco: mi('swap_vert'),
  investir: mi('savings'),
  tendencia: mi('trending_up'),
};

boot();
