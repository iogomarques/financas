// Tela "Importar extratos": vários arquivos de uma vez (o ano inteiro, conta pessoal e da empresa juntas).
//   1. Arquivos  — escolher/arrastar; cada um é lido aqui no navegador.
//   2. Contas    — o site reconhece a conta de cada arquivo pelo número (importações anteriores);
//                  conta nova: a pessoa diz se já existe no site ou se cria agora.
//   3. Resumo    — o que entra, o que já estava, transferências entre as contas, o que já sai classificado.
// A lógica sem tela está em lote.js; a classificação, em classificador.js.
// `ctx` traz do app.js o estado e as funções de apoio (o app.js é quem chama).
import { palavrasChave, RE_ESTORNO } from './classes.js?v=20261224220444';
import { lerExtrato, normDesc } from './extrato.js?v=20261224220444';
import { contaPorNumero, arquivosRepetidos, parearTransferencias, saldoInicialDe, primeiraData, ultimaData } from './lote.js?v=20261224220444';

const FORMATOS = '.pdf,.ofx,.csv,.txt';
const PARECE_TRANSF = /\bpix\b|\bted\b|\bdoc\b|transf/;

export function abrirImportacaoLote(ctx, { ano, mes } = {}) {
  const { S, mi, esc, fmtBRL, toast } = ctx;
  const dlg = document.createElement('dialog');
  dlg.className = 'editor largo lote';
  let ocupado = false; // lendo ou gravando: não deixa fechar
  const segurar = (e) => { e.preventDefault(); e.returnValue = ''; };
  const travar = (sim) => {
    ocupado = sim;
    if (sim) window.addEventListener('beforeunload', segurar); else window.removeEventListener('beforeunload', segurar);
  };
  const fechar = () => { if (ocupado) return; dlg.close(); dlg.remove(); };

  /**
   * Tela de carregamento animada: folhas entrando na pasta, etapas com ✓ e barra de progresso.
   * carregamento(titulo, etapas) → { etapa(i, detalhe), progresso(fração, detalhe) }
   */
  function carregamento(titulo, etapas) {
    dlg.innerHTML = `
      <div class="carga" role="status" aria-live="polite">
        <div class="carga-anim" aria-hidden="true">
          <svg viewBox="0 0 120 100">
            <g class="carga-folhas">
              ${[0, 1, 2].map((i) => `<g class="carga-folha f${i}"><rect x="38" y="6" width="44" height="54" rx="5"/>
                <path d="M46 20h28M46 29h28M46 38h18"/></g>`).join('')}
            </g>
            <path class="carga-pasta-tras" d="M14 46a6 6 0 0 1 6-6h24l8 8h48a6 6 0 0 1 6 6v34a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z"/>
            <path class="carga-pasta-frente" d="M10 58a6 6 0 0 1 6-6h88a6 6 0 0 1 6 6l-4 30a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z"/>
            <text class="carga-marca" x="60" y="80" text-anchor="middle">MQ$</text>
          </svg>
        </div>
        <h2 class="carga-tit">${esc(titulo)}</h2>
        <p class="carga-detalhe sub">&nbsp;</p>
        <div class="carga-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
        <ol class="carga-etapas">${etapas.map((t) => `<li><span class="carga-marcador">${mi('check')}</span><span>${esc(t)}</span></li>`).join('')}</ol>
        <p class="carga-aviso">${mi('info')} Pode levar alguns minutos. Deixe esta página aberta até terminar.</p>
      </div>`;
    const lis = [...dlg.querySelectorAll('.carga-etapas li')];
    const barra = dlg.querySelector('.carga-barra');
    const det = dlg.querySelector('.carga-detalhe');
    let atual = 0;
    const pintar = (frac) => {
      const pct = Math.round(((atual + Math.max(0, Math.min(1, frac))) / etapas.length) * 100);
      barra.firstElementChild.style.width = `${pct}%`;
      barra.setAttribute('aria-valuenow', String(pct));
    };
    return {
      etapa(i, detalhe = '') {
        atual = i;
        lis.forEach((li, k) => { li.className = k < i ? 'feita' : k === i ? 'atual' : ''; });
        det.textContent = detalhe || '\u00a0';
        pintar(0);
      },
      progresso(frac, detalhe) { if (detalhe != null) det.textContent = detalhe; pintar(frac); },
      fim() { atual = etapas.length; lis.forEach((li) => { li.className = 'feita'; }); pintar(0); },
    };
  }
  const tentar = async (fn, vezes = 4) => {
    for (let i = 0; ; i++) {
      try { return await fn(); } catch (e) { if (i >= vezes - 1) throw e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
    }
  };
  let arquivos = [];   // File[]
  let lidos = [];      // { nome, lido?, erro?, repetidoDe }
  let grupos = [];     // contas encontradas nos arquivos
  const mesAno = (iso) => (iso ? `${ctx.MESES_CURTO[Number(iso.slice(5, 7)) - 1]}/${iso.slice(2, 4)}` : '');

  /* ---------------------------------------------------------------- 1. arquivos */
  function passoArquivos() {
    dlg.innerHTML = `
      <form>
        <header><h2>Importar extratos</h2></header>
        <div class="corpo">
          <p class="sub">Vá <b>adicionando os arquivos</b>, em quantas vezes quiser: extratos e faturas, pessoal e empresa, tudo misturado.
            No final, clique em <b>Enviar</b> e o site faz o resto: separa extrato de conta e fatura de cartão, acha a conta de cada um,
            pula o que já foi importado e grava tudo conferido. Vale PDF, OFX ou CSV. Nada sai do computador antes de você enviar.</p>
          <div class="lote-soltar" tabindex="0" role="button" aria-label="Adicionar arquivos">
            ${mi('upload_file')}
            <b>Arraste os arquivos para cá</b>
            <span>ou</span>
            <div class="lote-botoes">
              <button type="button" class="btn primario" data-a="arquivos">${mi('add')}<span>Adicionar arquivos</span></button>
            </div>
            <button type="button" class="lote-link" data-a="pasta">${mi('folder_open')} ou escolher uma pasta inteira</button>
            <input type="file" name="arquivos" accept="${FORMATOS}" multiple hidden>
            <input type="file" name="pasta" webkitdirectory multiple hidden>
          </div>
          <p class="lote-achados sub" aria-live="polite"></p>
          <details class="lote-lista-sel" hidden><summary>Ver os arquivos</summary><ul class="lote-arquivos"></ul></details>
          <p class="erro-msg" hidden></p>
        </div>
        <footer><span class="sub lote-progresso" aria-live="polite"></span><div class="direita">
          <button type="button" class="btn" data-a="cancelar">Cancelar</button>
          <button type="submit" class="btn primario" disabled>Ler arquivos</button>
        </div></footer>
      </form>`;
    const form = dlg.querySelector('form');
    const input = form.arquivos;
    const inputPasta = form.pasta;
    const zona = form.querySelector('.lote-soltar');
    const lista = form.querySelector('.lote-arquivos');
    const caixaLista = form.querySelector('.lote-lista-sel');
    const achados = form.querySelector('.lote-achados');
    const ok = form.querySelector('[type="submit"]');
    let ignorados = 0;
    const caminho = (f) => f.caminho || f.webkitRelativePath || f.name;
    const desenhar = () => {
      lista.innerHTML = arquivos.map((f, i) => {
        const pasta = caminho(f).split('/').slice(-2, -1)[0] || ''; // só a subpasta (ex.: "FATURAS CRÉDITO PF")
        return `<li>${mi(/\.pdf$/i.test(f.name) ? 'picture_as_pdf' : 'description')}<span title="${esc(caminho(f))}">${esc(f.name)}${pasta ? `<small>${esc(pasta)}</small>` : ''}</span>
        <button type="button" class="btn-icone" data-tirar="${i}" aria-label="Tirar ${esc(f.name)}">${mi('close')}</button></li>`;
      }).join('');
      lista.querySelectorAll('[data-tirar]').forEach((b) => b.addEventListener('click', () => { arquivos.splice(Number(b.dataset.tirar), 1); desenhar(); }));
      const pastas = new Set(arquivos.map((f) => caminho(f).split('/').slice(0, -1).join('/')).filter(Boolean));
      achados.innerHTML = arquivos.length
        ? `${mi('check_circle')} <b>${arquivos.length} ${arquivos.length === 1 ? 'arquivo adicionado' : 'arquivos adicionados'}</b>${pastas.size > 1 ? ` de ${pastas.size} pastas` : ''}${ignorados ? ` · ${ignorados} ${ignorados === 1 ? 'outro arquivo ignorado' : 'outros arquivos ignorados'} (não é extrato)` : ''}. Adicione mais ou clique em Enviar.`
        : (ignorados ? `Nenhum extrato encontrado (${ignorados} ${ignorados === 1 ? 'arquivo ignorado' : 'arquivos ignorados'}).` : '');
      caixaLista.hidden = !arquivos.length;
      caixaLista.open = arquivos.length > 0 && arquivos.length <= 8;
      form.querySelector('[data-a="arquivos"] span').textContent = arquivos.length ? 'Adicionar mais arquivos' : 'Adicionar arquivos';
      ok.disabled = !arquivos.length;
      ok.textContent = arquivos.length > 1 ? `Enviar ${arquivos.length} arquivos` : 'Enviar';
    };
    const juntar = (files) => {
      for (const f of files) {
        if (!/\.(pdf|ofx|csv|txt)$/i.test(f.name)) { if (!/^\.|desktop\.ini$|thumbs\.db$/i.test(f.name)) ignorados++; continue; }
        if (!arquivos.some((x) => caminho(x) === caminho(f) && x.size === f.size)) arquivos.push(f);
      }
      arquivos.sort((a, b) => caminho(a).localeCompare(caminho(b), 'pt-BR', { numeric: true }));
      desenhar();
    };
    // Pasta arrastada: percorre as subpastas (o navegador só entrega os arquivos de cima em dataTransfer.files)
    const lerEntrada = (ent) => new Promise((res) => {
      if (ent.isFile) { ent.file((f) => { f.caminho = ent.fullPath.replace(/^\//, ''); res([f]); }, () => res([])); return; }
      const leitor = ent.createReader(); const todos = [];
      const lote = () => leitor.readEntries(async (es) => {
        if (!es.length) { res((await Promise.all(todos.map(lerEntrada))).flat()); return; }
        todos.push(...es); lote();
      }, () => res([]));
      lote();
    });
    input.addEventListener('change', () => { juntar(input.files); input.value = ''; });
    inputPasta.addEventListener('change', () => { juntar(inputPasta.files); inputPasta.value = ''; });
    form.querySelector('[data-a="pasta"]').addEventListener('click', (e) => { e.stopPropagation(); inputPasta.click(); });
    form.querySelector('[data-a="arquivos"]').addEventListener('click', (e) => { e.stopPropagation(); input.click(); });
    zona.addEventListener('click', (e) => { if (!e.target.closest('button')) input.click(); });
    zona.addEventListener('keydown', (e) => { if (e.target === zona && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); input.click(); } });
    zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('sobre'); });
    zona.addEventListener('dragleave', () => zona.classList.remove('sobre'));
    zona.addEventListener('drop', async (e) => {
      e.preventDefault(); zona.classList.remove('sobre');
      const entradas = [...(e.dataTransfer.items || [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
      if (!entradas.length) { juntar(e.dataTransfer.files); return; }
      achados.textContent = 'Procurando extratos nas pastas…';
      juntar((await Promise.all(entradas.map(lerEntrada))).flat());
    });
    form.querySelectorAll('[data-a="cancelar"]').forEach((b) => b.addEventListener('click', fechar));
    desenhar();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      travar(true);
      const c = carregamento('Lendo os arquivos', ['Lendo cada arquivo', 'Separando extratos e faturas', 'Reconhecendo as contas']);
      c.etapa(0);
      lidos = [];
      for (let i = 0; i < arquivos.length; i++) {
        const f = arquivos[i];
        c.progresso(i / arquivos.length, `${i + 1} de ${arquivos.length} · ${f.name}`);
        try {
          const lido = await lerExtrato(f);
          lidos.push(lido.linhas.length ? { nome: f.name, lido } : { nome: f.name, erro: 'Nenhuma movimentação encontrada.' });
        } catch (ex) { lidos.push({ nome: f.name, erro: ex.message }); }
      }
      c.etapa(1, `${lidos.filter((x) => x.lido && !x.lido.cartao).length} extratos de conta · ${lidos.filter((x) => x.lido?.cartao).length} faturas de cartão`);
      const rep = arquivosRepetidos(lidos);
      lidos.forEach((x, i) => { x.repetidoDe = rep[i] >= 0 ? lidos[rep[i]].nome : null; });
      await new Promise((r) => setTimeout(r, 350));
      c.etapa(2);
      montarGrupos();
      await new Promise((r) => setTimeout(r, 350));
      travar(false);
      if (!grupos.length) {
        passoArquivos();
        const erro = dlg.querySelector('.erro-msg');
        erro.textContent = lidos.map((x) => `${x.nome}: ${x.erro}`).join(' · ');
        erro.hidden = false;
        return;
      }
      passoContas();
    });
  }

  /* ---------------------------------------------------------------- 2. contas */
  function montarGrupos() {
    const mapa = new Map();
    lidos.forEach((x, i) => {
      if (!x.lido) return;
      const k = `${x.lido.cartao ? 'c' : 'd'}|${x.lido.conta}`;
      if (!mapa.has(k)) mapa.set(k, { chave: k, numero: x.lido.conta, cartao: !!x.lido.cartao, itens: [] });
      mapa.get(k).itens.push(i);
    });
    // Faturas do mesmo cartão com número novo (cartão trocado): os cartões adicionais continuam os mesmos,
    // então faturas que dividem algum final de cartão são da mesma conta.
    const finais = (g) => new Set(g.itens.flatMap((i) => [String(lidos[i].lido.conta).slice(-4),
      ...lidos[i].lido.linhas.map((l) => String(l.portador || '').slice(-4))]).filter((f) => /^\d{4}$/.test(f)));
    const lista = [...mapa.values()].map((g) => ({ ...g, numeros: [g.numero] }));
    for (let a = 0; a < lista.length; a++) {
      for (let b = lista.length - 1; b > a; b--) {
        if (!lista[a].cartao || !lista[b].cartao) continue;
        const fa = finais(lista[a]);
        if (![...finais(lista[b])].some((f) => fa.has(f))) continue;
        lista[a].itens.push(...lista[b].itens); lista[a].numeros.push(...lista[b].numeros);
        lista.splice(b, 1);
      }
    }
    for (const g of lista) {
      // o número mais recente identifica o cartão
      g.itens.sort((x, y) => (ultimaData(lidos[x].lido) || '').localeCompare(ultimaData(lidos[y].lido) || ''));
      g.numero = lidos[g.itens[g.itens.length - 1]].lido.conta;
      g.chave = `${g.cartao ? 'c' : 'd'}|${g.numeros.sort().join('+')}`;
    }
    grupos = lista.map((g) => {
      const anterior = grupos.find((x) => x.chave === g.chave); // ao voltar, mantém a escolha
      const ex = lidos[g.itens[0]].lido;
      const auto = g.numeros.map((n) => contaPorNumero(n, S.data.lancamentos)).find(Boolean) || null;
      const doTipo = S.data.categorias.filter((c) => c.ativo !== false && c.tipo === (g.cartao ? 'credito' : 'debito'));
      const pj = ex.pessoa === 'pj';
      const nomeSugerido = `${g.cartao ? 'Cartão ' : ''}${ex.banco || (g.cartao ? '' : 'Conta')} ${pj ? 'empresa' : 'pessoal'}`.replace(/\s+/g, ' ').trim();
      // conta já criada com o mesmo nome (ex.: pelo "Modelo pronto da família") entra sozinha
      const peloNome = auto ? null : doTipo.find((c) => normDesc(c.nome) === normDesc(nomeSugerido))?.id || null;
      return {
        ...g, banco: ex.banco, pessoa: ex.pessoa, auto: auto || peloNome, peloNome: !!peloNome,
        destino: anterior?.destino ?? (auto || peloNome || (doTipo.length ? '' : 'nova')),
        nova: anterior?.nova ?? { nome: nomeSugerido, subtipo: pj ? 'empresa' : 'corrente' },
      };
    });
  }

  function passoContas() {
    const nomeConta = (id) => S.data.categorias.find((c) => c.id === id)?.nome || '';
    const erros = lidos.filter((x) => x.erro);
    dlg.innerHTML = `
      <form>
        <header><h2>De qual conta é cada extrato?</h2></header>
        <div class="corpo">
          <p class="sub">${(() => {
            const bons = lidos.filter((x) => x.lido && !x.repetidoDe);
            const fat = bons.filter((x) => x.lido.cartao).length;
            const ext = bons.length - fat;
            const partes = [ext && `${ext} ${ext === 1 ? 'extrato de conta' : 'extratos de conta'}`, fat && `${fat} ${fat === 1 ? 'fatura de cartão' : 'faturas de cartão'}`].filter(Boolean);
            return `${lidos.length} ${lidos.length === 1 ? 'arquivo lido' : 'arquivos lidos'}: <b>${partes.join(' e ') || 'nenhum válido'}</b>, de ${grupos.length} ${grupos.length === 1 ? 'conta' : 'contas'}.`;
          })()} As contas que já receberam extratos antes são reconhecidas sozinhas pelo número.
            Para uma conta nova, escolha a conta do site ou crie uma agora.</p>
          ${grupos.map((g, gi) => {
            const its = g.itens.map((i) => lidos[i]);
            const validos = its.filter((x) => !x.repetidoDe);
            const datas = validos.flatMap((x) => [primeiraData(x.lido), ultimaData(x.lido)]).filter(Boolean).sort();
            const conf = validos.filter((x) => x.lido.conferencia);
            const confOk = conf.filter((x) => x.lido.conferencia.ok).length;
            const opcoes = S.data.categorias.filter((c) => c.ativo !== false && c.tipo === (g.cartao ? 'credito' : 'debito'));
            return `<section class="lote-conta">
              <div class="lote-conta-cab">
                <span class="lote-ic" style="--cor:var(--cor-${g.cartao ? 'roxo' : g.pessoa === 'pj' ? 'azul' : 'verde'})">${mi(g.cartao ? 'credit_card' : 'account_balance')}</span>
                <div class="lote-conta-txt">
                  <b>${g.cartao ? 'Cartão' : 'Conta'} ${esc(g.banco || '')} ${g.cartao ? '' : g.pessoa === 'pj' ? '(empresa)' : '(pessoal)'} · final ${esc(String(g.numero).replace(/\D/g, '').slice(-4) || '?')}</b>
                  <small>${validos.length} ${validos.length === 1 ? 'arquivo' : 'arquivos'} · ${mesAno(datas[0])}${datas.length > 1 && mesAno(datas[datas.length - 1]) !== mesAno(datas[0]) ? ` a ${mesAno(datas[datas.length - 1])}` : ''}
                    ${conf.length ? ` · saldos conferidos em ${confOk} de ${conf.length}` : ''}</small>
                </div>
                ${g.auto ? `<span class="tag pos">${mi('check_circle')} ${g.peloNome ? 'é a conta' : 'reconhecida'}: ${esc(nomeConta(g.auto))}</span>` : ''}
              </div>
              <div class="lote-conta-escolha">
                <label class="campo"><span>No site, esta ${g.cartao ? 'fatura é do cartão' : 'conta é'}</span>
                  <select data-g="${gi}" data-c="destino">
                    <option value="" ${g.destino === '' ? 'selected' : ''} disabled>Escolha…</option>
                    ${opcoes.map((c) => `<option value="${c.id}" ${g.destino === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}
                    <option value="nova" ${g.destino === 'nova' ? 'selected' : ''}>Criar ${g.cartao ? 'cartão novo' : 'conta nova'}</option>
                  </select></label>
                ${g.destino === 'nova' ? `
                  <label class="campo"><span>Nome</span><input data-g="${gi}" data-c="nome" value="${esc(g.nova.nome)}" maxlength="80" required></label>
                  ${`<div class="campo"><span>Gastos sem regra contam como</span>
                    <div class="seg" role="radiogroup">${[['corrente', 'Pessoal'], ['empresa', 'Empresa']].map(([v, t]) =>
                      `<label><input type="radio" name="sub-${gi}" data-g="${gi}" data-c="subtipo" value="${v}" ${g.nova.subtipo === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></div>`}` : ''}
              </div>
              <details class="lote-lista-arq"><summary>Ver arquivos</summary><ul>
                ${its.map((x) => `<li><span>${esc(x.nome)}</span>${x.repetidoDe ? `<span class="tag aviso">igual a ${esc(x.repetidoDe)} · será pulado</span>`
                  : x.lido.conferencia ? `<span class="tag ${x.lido.conferencia.ok ? 'pos' : 'aviso'}">${x.lido.conferencia.ok ? 'saldos batem' : 'saldo não bateu'}</span>` : ''}
                  <small>${x.lido.linhas.length} mov. · ${mesAno(primeiraData(x.lido))}</small></li>`).join('')}
              </ul></details>
            </section>`;
          }).join('')}
          ${erros.length ? `<div class="lote-erros"><b>${erros.length} ${erros.length === 1 ? 'arquivo não foi lido' : 'arquivos não foram lidos'}</b>
            <ul>${erros.map((x) => `<li>${esc(x.nome)}: ${esc(x.erro)}</li>`).join('')}</ul></div>` : ''}
        </div>
        <footer><button type="button" class="btn" data-a="voltar">Voltar</button><div class="direita">
          <button type="button" class="btn" data-a="cancelar">Cancelar</button>
          <button type="submit" class="btn primario" ${grupos.every((g) => g.destino) ? '' : 'disabled'}>Continuar</button>
        </div></footer>
      </form>`;
    const form = dlg.querySelector('form');
    form.querySelectorAll('[data-c]').forEach((el) => el.addEventListener(el.tagName === 'INPUT' && el.type !== 'radio' ? 'input' : 'change', () => {
      const g = grupos[Number(el.dataset.g)];
      if (el.dataset.c === 'destino') { g.destino = el.value; passoContas(); return; }
      g.nova[el.dataset.c] = el.value;
    }));
    form.querySelector('[data-a="voltar"]').addEventListener('click', passoArquivos);
    form.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (grupos.some((g) => g.destino === 'nova' && !g.nova.nome.trim())) { toast('Dê um nome para a conta nova.', 'erro'); return; }
      passoResumo();
    });
  }

  /* ---------------------------------------------------------------- 3. resumo */
  function planejar() {
    const contaDe = (g) => (g.destino === 'nova'
      ? { id: `nova:${g.chave}`, nome: g.nova.nome.trim(), tipo: g.cartao ? 'credito' : 'debito', subtipo: g.cartao ? (g.nova.subtipo === 'empresa' ? 'empresa' : null) : g.nova.subtipo }
      : S.data.categorias.find((c) => c.id === g.destino));
    const jaTem = new Set(S.data.lancamentos.filter((l) => l.chave).map((l) => l.chave));
    const vistas = new Set();
    const linhas = [];
    let jaImportadas = 0; let repetidasLote = 0;
    for (const g of grupos) {
      const conta = contaDe(g);
      for (const i of g.itens) {
        const x = lidos[i];
        if (x.repetidoDe) continue;
        x.lido.linhas.forEach((l, k) => {
          if (l.chave && jaTem.has(l.chave)) { jaImportadas++; return; }
          if (l.chave && vistas.has(l.chave)) { repetidasLote++; return; }
          if (l.chave) vistas.add(l.chave);
          linhas.push({ ref: `${i}:${k}`, arquivo: i, conta, l });
        });
      }
    }
    // meses com compras de cartão (no site ou neste lote), por lado (pessoal/empresa): nesses, o pagamento da fatura
    // é transferência. Vale o mês do pagamento ou o anterior (a fatura fecha num mês e vence no outro).
    const ladoDe = (conta) => (conta?.subtipo === 'empresa' ? 'empresa' : 'pessoal');
    const mesesComCartao = new Set([
      ...S.data.lancamentos.filter((l) => S.data.categorias.find((c) => c.id === l.categoria_id)?.tipo === 'credito' && l.destino === 'despesa')
        .map((l) => `${ladoDe(S.data.categorias.find((c) => c.id === l.categoria_id))}|${l.data.slice(0, 7)}`),
      ...linhas.filter((x) => x.conta.tipo === 'credito' && x.l.valor < 0).map((x) => `${ladoDe(x.conta)}|${x.l.data.slice(0, 7)}`),
    ]);
    const temCartaoNoMes = (conta, data) => {
      const [a, m] = data.split('-').map(Number);
      const ant = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
      return [data.slice(0, 7), ant].some((k) => mesesComCartao.has(`${ladoDe(conta)}|${k}`));
    };
    // nomes da própria pessoa/empresa (titulares + Ajustes)
    const nomes = [...new Set([...(ctx.prefs().meus_nomes || []), ...titulares()])];
    const minhasPalavras = new Set(nomes.flatMap((n) => palavrasChave(n)));
    // Par de transferência só quando a descrição não tem o nome de OUTRA pessoa/loja:
    // "PIX RECEBIDO 12345678900" ou "PIX ENVIADO <titular>" pode; "PIX ENVIADO <funcionário>" não.
    const podeSerPar = (desc) => PARECE_TRANSF.test(normDesc(desc)) && palavrasChave(desc).every((p) => minhasPalavras.has(p));
    // transferências entre as contas: dentro do lote e com o que já está no site
    const candidatos = [
      ...linhas.filter((x) => x.conta.tipo === 'debito' && podeSerPar(x.l.descricao))
        .map((x) => ({ ref: x.ref, conta: x.conta.id, data: x.l.data, valor: x.l.valor })),
      ...S.data.lancamentos.filter((l) => l.destino !== 'transferencia' && S.data.categorias.find((c) => c.id === l.categoria_id)?.tipo === 'debito'
        && podeSerPar(l.descricao))
        .map((l) => ({ ref: `e:${l.id}`, conta: l.categoria_id, data: l.data, valor: ctx.sentidoDe(l) === 'entrada' ? l.valor : -l.valor })),
    ];
    const pares = parearTransferencias(candidatos);
    const corrigirExistentes = [];
    // Fatura paga por boleto ("PAGAMENTO DE BOLETO BANCO SANTANDER"): saída da conta com o mesmo valor de um
    // pagamento recebido no cartão (até 5 dias de distância) é pagamento de fatura, não gasto; senão conta duas vezes.
    const tipoConta = (l) => S.data.categorias.find((c) => c.id === l.categoria_id)?.tipo;
    const RE_PAG_CARTAO = /fatura|pagamento|pagto|pgto|deb(?:ito)?\.? ?aut/;
    const dias = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;
    const pagCartaoLote = linhas.filter((x) => x.conta.tipo === 'credito' && x.l.valor > 0 && !x.l.estorno && RE_PAG_CARTAO.test(normDesc(x.l.descricao)))
      .map((x) => ({ data: x.l.data, valor: x.l.valor }));
    // pagamento já no site que tem a saída da conta (transferência) com o mesmo valor já está pago: fica de fora
    const saidasConta = S.data.lancamentos.filter((l) => tipoConta(l) === 'debito' && l.destino === 'transferencia' && ctx.sentidoDe(l) === 'saida');
    const jaPago = (l) => saidasConta.some((s) => Math.abs(s.valor - l.valor) < 0.005 && dias(s.data, l.data) <= 5);
    const pagCartao = [...pagCartaoLote,
      ...S.data.lancamentos.filter((l) => tipoConta(l) === 'credito' && l.destino === 'transferencia' && ctx.sentidoDe(l) === 'entrada'
        && RE_PAG_CARTAO.test(normDesc(l.descricao)) && !jaPago(l))
        .map((l) => ({ data: l.data, valor: l.valor }))];
    const usados = new Set();
    // casa com o pagamento de data mais próxima (como em lote.js), cada pagamento só uma vez
    const pagaFatura = (lista, data, valor) => {
      let p = null;
      for (const q of lista) {
        if (usados.has(q) || Math.abs(q.valor - valor) >= 0.005 || dias(q.data, data) > 5) continue;
        if (!p || dias(q.data, data) < dias(p.data, data)) p = q;
      }
      if (p) usados.add(p);
      return !!p;
    };
    // Nome próprio (Ajustes › Meus nomes, titular, CPF/CNPJ) só é transferência se o outro lado estiver numa conta do
    // site (mesmo valor ao contrário, até 5 dias). Sem o outro lado, o dinheiro foi para/veio de uma conta que não é
    // controlada aqui (conta inativa): conta como receita/despesa, para o balanço bater com os extratos.
    // só contas correntes: ContaMax/aplicações e empréstimo têm espelhos próprios e não são o outro lado de um Pix
    const contaDoSite = (c) => c?.tipo === 'debito' && c.subtipo !== 'emprestimo' && c.subtipo !== 'investimento';
    const soPeloNome = (desc) => ctx.detectarTransferencia(desc, nomes) === 'propria' && !ctx.detectarTransferencia(desc, []);
    // o outro lado precisa parecer Pix/TED entre contas da pessoa (nome próprio ou "entre contas"), nunca CDB,
    // capitalização, prestação ou fatura, que são movimentos completos sozinhos
    const RE_ENTRE_CONTAS = /mesma titularidade|entre contas|transf(erencia)? (entre )?(contas )?propria/;
    const ladoProprio = (desc) => soPeloNome(desc) || RE_ENTRE_CONTAS.test(normDesc(desc));
    const transfSite = S.data.lancamentos.filter((l) => l.destino === 'transferencia' && contaDoSite(S.data.categorias.find((c) => c.id === l.categoria_id)))
      .map((l) => ({ id: l.id, conta: l.categoria_id, data: l.data, valor: ctx.sentidoDe(l) === 'entrada' ? l.valor : -l.valor }));
    // transferência do site que já tem o seu par no site não pode ser "roubada" por um Pix de conta inativa
    const jaPareada = (l) => transfSite.some((o) => o.id !== l.id && o.conta !== l.conta && Math.abs(o.valor + l.valor) < 0.005 && dias(o.data, l.data) <= 5);
    const outrosLados = [
      ...linhas.filter((x) => contaDoSite(x.conta)).map((x) => ({ ref: x.ref, conta: x.conta.id, data: x.l.data, valor: x.l.valor, desc: x.l.descricao })),
      ...S.data.lancamentos.filter((l) => contaDoSite(S.data.categorias.find((c) => c.id === l.categoria_id)))
        .map((l) => ({ ref: `e:${l.id}`, id: l.id, conta: l.categoria_id, data: l.data, valor: ctx.sentidoDe(l) === 'entrada' ? l.valor : -l.valor,
          desc: l.descricao, transf: l.destino === 'transferencia' }))
        .filter((o) => !(o.transf && jaPareada(o))),
    ];
    const ladosUsados = new Set(pares.keys()); // linhas já casadas pelo pareamento normal ficam com o seu par
    const casados = new Map(); // ref da linha do lote → o lado que já a escolheu (assim os dois lados ficam transferência)
    const outroLado = (x) => {
      if (casados.has(x.ref)) return casados.get(x.ref);
      let melhor = null;
      for (const o of outrosLados) {
        if (o.ref === x.ref || o.conta === x.conta.id || ladosUsados.has(o.ref) || Math.abs(o.valor + x.l.valor) >= 0.005) continue;
        const d = dias(o.data, x.l.data);
        if (d > 5 || !(ladoProprio(o.desc) || (o.transf && !ctx.detectarTransferencia(o.desc, [])))) continue;
        if (!melhor || d < dias(melhor.data, x.l.data)) melhor = o;
      }
      if (melhor) { ladosUsados.add(melhor.ref); ladosUsados.add(x.ref); casados.set(melhor.ref, { ref: x.ref, transf: true }); }
      return melhor;
    };
    // boletos já no site como gasto que pagaram uma fatura deste lote
    for (const l of S.data.lancamentos) {
      if (l.destino === 'despesa' && tipoConta(l) === 'debito' && ctx.sentidoDe(l) === 'saida' && /boleto/.test(normDesc(l.descricao))
        && pagaFatura(pagCartaoLote, l.data, l.valor)) corrigirExistentes.push(l.id);
    }
    for (const x of linhas) {
      const { l, conta } = x;
      const saida = l.valor < 0;
      const desc = normDesc(l.descricao);
      let tipoTransf = ctx.detectarTransferencia(l.descricao, nomes);
      const par = pares.get(x.ref);
      if (tipoTransf === 'propria' && !par && contaDoSite(conta) && soPeloNome(l.descricao)) {
        const o = outroLado(x);
        if (!o) tipoTransf = null; // conta inativa: receita/despesa
        else if (o.id && !o.transf) corrigirExistentes.push(o.id);
      }
      if (par?.startsWith('e:')) corrigirExistentes.push(par.slice(2));
      let destino;
      const boletoFatura = !par && !tipoTransf && conta.tipo === 'debito' && saida && /boleto/.test(desc) && pagaFatura(pagCartao, l.data, -l.valor);
      if (tipoTransf === 'propria' || par || boletoFatura) destino = 'transferencia';
      else if (tipoTransf === 'fatura') destino = conta.tipo === 'credito' || temCartaoNoMes(conta, l.data) ? 'transferencia' : 'despesa';
      // crédito no cartão: estorno de compra diminui o gasto (despesa que entra); o resto (pagamento recebido) é transferência.
      // Na dúvida fica transferência: um pagamento lido como estorno abateria a fatura inteira das despesas.
      else if (conta.tipo === 'credito' && !saida) destino = (l.estorno || RE_ESTORNO.test(desc)) && !/pagamento|pagto|pgto|deb(?:ito)?\.? ?aut/.test(desc) ? 'despesa' : 'transferencia';
      else if (saida) destino = 'despesa';
      else destino = /remuneracao|rendimento|juros sobre/.test(desc) ? 'rendimento' : 'receita';
      x.destino = destino;
      x.motivo = par ? 'par' : boletoFatura ? 'fatura' : tipoTransf;
      const escopoConta = conta.subtipo === 'empresa' ? 'empresa' : 'pessoal';
      const tipoClasse = ctx.tipoClasseDe(destino);
      x.escopo = escopoConta;
      x.classe_id = null;
      if (tipoClasse) {
        const sug = ctx.sugerirClasse(l.descricao, tipoClasse, escopoConta);
        x.escopo = sug.escopo || escopoConta;
        if (sug.certeza) x.classe_id = sug.classe_id;
        else if (sug.classe_id) x.sugerida = true;
      }
    }
    return { linhas, jaImportadas, repetidasLote, corrigirExistentes: [...new Set(corrigirExistentes)] };
  }

  function titulares() {
    return [...new Set(lidos.filter((x) => x.lido?.titular && !x.repetidoDe).map((x) => x.lido.titular.replace(/\s+(ltda|me|eireli|epp|s\.?a\.?)\.?$/i, '').trim()))]
      .filter((n) => n.length >= 6);
  }

  function passoResumo() {
    const plano = planejar();
    const { linhas } = plano;
    const n = (f) => linhas.filter(f).length;
    const comCategoria = n((x) => x.classe_id);
    const sugeridas = n((x) => !x.classe_id && x.sugerida);
    const semCategoria = n((x) => ctx.tipoClasseDe(x.destino) && !x.classe_id && !x.sugerida);
    const transf = n((x) => x.destino === 'transferencia');
    const faturasGasto = n((x) => x.destino === 'despesa' && ctx.detectarTransferencia(x.l.descricao, []) === 'fatura');
    const repetidos = lidos.filter((x) => x.repetidoDe);
    // tabela: uma linha por arquivo (conta × mês)
    const porArquivo = new Map();
    for (const x of linhas) {
      const a = porArquivo.get(x.arquivo) || { conta: x.conta.nome, ent: 0, sai: 0, qtd: 0, auto: 0, transf: 0 };
      a.qtd++;
      if (x.l.valor > 0) a.ent += x.l.valor; else a.sai -= x.l.valor;
      if (x.classe_id) a.auto++;
      if (x.destino === 'transferencia') a.transf++;
      porArquivo.set(x.arquivo, a);
    }
    const ordem = [...porArquivo.entries()].sort((a, b) => a[1].conta.localeCompare(b[1].conta) || primeiraData(lidos[a[0]].lido).localeCompare(primeiraData(lidos[b[0]].lido)));
    const classificaveis = linhas.filter((x) => ctx.tipoClasseDe(x.destino)).length || 1;
    const qtdContaMax = linhas.filter((x) => x.conta.tipo === 'debito' && x.destino === 'transferencia' && /contamax/.test(normDesc(x.l.descricao))).length;
    dlg.innerHTML = `
      <form>
        <header><h2>Conferir e importar</h2></header>
        <div class="corpo">
          <div class="lote-numeros">
            <div><b>${linhas.length.toLocaleString('pt-BR')}</b><span>movimentações novas</span></div>
            <div><b>${Math.round((comCategoria / classificaveis) * 100)}%</b><span>já com categoria (${comCategoria.toLocaleString('pt-BR')})</span></div>
            <div><b>${sugeridas.toLocaleString('pt-BR')}</b><span>com sugestão para confirmar</span></div>
            <div><b>${transf.toLocaleString('pt-BR')}</b><span>transferências e aplicações (não contam como gasto)</span></div>
          </div>
          <div class="status-import">
            ${plano.jaImportadas ? `<span class="tag">${plano.jaImportadas} já estavam no site (puladas)</span>` : ''}
            ${plano.repetidasLote ? `<span class="tag">${plano.repetidasLote} repetidas entre arquivos (puladas)</span>` : ''}
            ${semCategoria ? `<span class="tag">${semCategoria} sem categoria (você escolhe em Classificar)</span>` : ''}
            ${plano.corrigirExistentes.length ? `<span class="tag">${plano.corrigirExistentes.length} lançamentos antigos viram transferência (par encontrado)</span>` : ''}
            ${qtdContaMax ? `<span class="tag">${qtdContaMax} aplicações e resgates do ContaMax também entram na conta de investimento; o rendimento sai do saldo do extrato</span>` : ''}
          </div>
          ${repetidos.length ? `<p class="hint">${mi('content_copy')} ${repetidos.map((x) => `<b>${esc(x.nome)}</b> é igual a ${esc(x.repetidoDe)}`).join('; ')} — ${repetidos.length === 1 ? 'foi pulado' : 'foram pulados'}. Se era para ser outro mês, baixe de novo no banco.</p>` : ''}
          ${faturasGasto ? `<p class="hint">${mi('credit_card')} ${faturasGasto} ${faturasGasto === 1 ? 'pagamento de fatura entrou' : 'pagamentos de fatura entraram'} como gasto em <b>Cartões de crédito</b>, porque as compras do cartão desses meses não foram importadas. Se importar a fatura do cartão depois, o site troca sozinho (aviso em Classificar).</p>` : ''}
          <div class="tabela-wrap"><table class="tabela lote-tab">
            <thead><tr><th>Conta</th><th>Mês</th><th class="num">Mov.</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Com categoria</th><th>Saldos</th></tr></thead>
            <tbody>${ordem.map(([i, a]) => {
              const x = lidos[i];
              const cls = Math.max(1, a.qtd - a.transf);
              return `<tr><td>${esc(a.conta)}</td><td>${mesAno(primeiraData(x.lido))}${mesAno(ultimaData(x.lido)) !== mesAno(primeiraData(x.lido)) ? `–${mesAno(ultimaData(x.lido))}` : ''}</td>
                <td class="num">${a.qtd}</td><td class="num pos">${fmtBRL(a.ent)}</td><td class="num neg">${fmtBRL(a.sai)}</td>
                <td class="num">${Math.round((a.auto / cls) * 100)}%</td>
                <td>${x.lido.conferencia ? (x.lido.conferencia.ok ? `<span class="tag pos">${mi('check')} batem</span>` : '<span class="tag aviso">conferir</span>') : '—'}</td></tr>`;
            }).join('')}</tbody>
          </table></div>
          <p class="hint">Depois de importar, o site abre <b>Classificar</b>: as sugestões aparecem prontas, é só confirmar. Cada confirmação ensina o site, e nos próximos meses esses gastos já entram classificados.</p>
        </div>
        <footer><button type="button" class="btn" data-a="voltar">Voltar</button><div class="direita">
          <button type="button" class="btn" data-a="cancelar">Cancelar</button>
          <button type="submit" class="btn primario" ${linhas.length ? '' : 'disabled'}>${linhas.length ? `Importar ${linhas.length.toLocaleString('pt-BR')}` : 'Nada novo para importar'}</button>
        </div></footer>
      </form>`;
    const form = dlg.querySelector('form');
    form.querySelector('[data-a="voltar"]').addEventListener('click', passoContas);
    form.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await importar(plano);
    });
  }

  /**
   * Aplicação automática do Santander (ContaMax). Cada aplicação/resgate da conta corrente entra também, ao contrário,
   * na conta de investimento "ContaMax (<conta>)" (criada na primeira vez). O saldo do resumo do extrato
   * ("Saldo de Investimentos com Resgate Automático") acerta o rendimento do mês: o que o banco mostra a mais é
   * rendimento; a menos, IR/IOF. Diferença grande demais para ser rendimento não é lançada: vira aviso.
   */
  async function contaMax(plano, ids) {
    const out = [];
    const avisos = [];
    let criadas = 0;
    const sinal = (l) => (ctx.sentidoDe(l) === 'entrada' ? l.valor : -l.valor);
    for (const g of grupos.filter((x) => !x.cartao)) {
      const conta = ids.get(`nova:${g.chave}`) || S.data.categorias.find((x) => x.id === g.destino);
      if (!conta) continue;
      const movs = plano.linhas.filter((x) => (ids.get(x.conta.id) || x.conta).id === conta.id
        && x.destino === 'transferencia' && /contamax/.test(normDesc(x.l.descricao)));
      // um saldo por mês: o do extrato que vai mais longe (o parcial do dia 15 dá lugar ao fechado do dia 31)
      const porMes = new Map();
      for (const x of g.itens.map((i) => lidos[i]).filter((y) => !y.repetidoDe && y.lido.investAuto)) {
        const s = x.lido.investAuto;
        const atual = porMes.get(s.data);
        if (!atual || String(s.ate) > String(atual.ate)) porMes.set(s.data, s);
      }
      const saldos = [...porMes.values()].sort((a, b) => a.data.localeCompare(b.data));
      const nome = `ContaMax (${conta.nome})`.slice(0, 80);
      let inv = S.data.categorias.find((c) => c.tipo === 'debito' && c.subtipo === 'investimento' && c.nome === nome);
      if (!inv && !movs.length) continue; // esta conta não usa a aplicação automática
      if (!inv) {
        const desde = `${movs.map((x) => x.l.data).sort()[0].slice(0, 7)}-01`;
        inv = await tentar(() => S.store.saveCategoria({
          perfil_id: S.perfilId, nome, tipo: 'debito', subtipo: 'investimento', banco: conta.banco || null,
          ordem: S.data.categorias.length + 1, ativo: true, saldo_inicial: 0, saldo_desde: desde,
        }));
        S.data.categorias.push(inv);
        criadas++;
      }
      const escopo = conta.subtipo === 'empresa' ? 'empresa' : 'pessoal';
      const doSite = S.data.lancamentos.filter((l) => l.categoria_id === inv.id);
      const chavesSite = new Set(doSite.map((l) => l.chave).filter(Boolean));
      const lanc = (data, descricao, valor, destino, sentido, chave) => {
        const tipo = ctx.tipoClasseDe(destino);
        const sug = tipo ? ctx.sugerirClasse(descricao, tipo, escopo) : null; // rendimento → Rendimentos; IR/IOF → Impostos > IOF
        return {
          perfil_id: S.perfilId, data, descricao, valor: Math.round(valor * 100) / 100, destino, categoria_id: inv.id,
          classe_id: sug?.certeza ? sug.classe_id : null, sentido, escopo: sug?.certeza && sug.escopo ? sug.escopo : escopo,
          origem: 'extrato', conta: inv.nome, chave, recorrencia: null, parcela: null, parcelas: null, portador: null,
        };
      };
      const ajuste = (data, dif, chave) => (dif > 0
        ? lanc(data, 'RENDIMENTO CONTAMAX (conferido com o extrato)', dif, 'rendimento', 'entrada', chave)
        : lanc(data, 'IR/IOF CONTAMAX (conferido com o extrato)', -dif, 'despesa', 'saida', chave));
      const novosInv = [];
      for (const x of movs) {
        const chave = `contamax:${x.l.chave}`;
        if (chavesSite.has(chave)) continue; // espelho já gravado (ex.: só a linha da conta corrente foi apagada)
        const aplicou = x.l.valor < 0;
        novosInv.push(lanc(x.l.data, aplicou ? `APLICACAO CONTAMAX (vinda da ${conta.nome})` : `RESGATE CONTAMAX (para a ${conta.nome})`,
          Math.abs(x.l.valor), 'transferencia', aplicou ? 'entrada' : 'saida', chave));
      }
      const doInv = [...doSite, ...novosInv];
      const desde = inv.saldo_desde || '0000-00-00';
      for (const s of saldos) {
        if (s.data < desde) continue;
        const calc = Number(inv.saldo_inicial || 0) + doInv.filter((l) => l.data >= desde && l.data <= s.data).reduce((t, l) => t + sinal(l), 0);
        const dif = Math.round((s.saldo - calc) * 100) / 100;
        if (Math.abs(dif) < 0.01) continue;
        // a conta pode zerar no fim do mês (tudo resgatado): o limite olha também o que passou por ela no mês
        const mes = s.data.slice(0, 7);
        const aplicadoMes = doInv.filter((l) => l.destino === 'transferencia' && ctx.sentidoDe(l) === 'entrada' && l.data.startsWith(mes)).reduce((t, l) => t + l.valor, 0);
        if (Math.abs(dif) > 5 + Math.max(Math.abs(s.saldo), Math.abs(calc), aplicadoMes) * 0.02) {
          avisos.push(`${inv.nome}: o extrato mostra ${fmtBRL(s.saldo)} em ${s.data.split('-').reverse().join('/')}, mas o site calculou ${fmtBRL(calc)}. Falta importar algum mês? Nada foi lançado como rendimento.`);
          continue;
        }
        const chave = `contamax:rend:${inv.id}:${mes}`;
        const existente = doInv.find((l) => l.chave === chave);
        if (!existente) {
          const l = ajuste(s.data, dif, chave);
          novosInv.push(l);
          doInv.push(l);
          continue;
        }
        // o mês já tinha ajuste (extrato parcial antes): corrige o mesmo lançamento em vez de criar outro com a mesma chave
        const liquido = Math.round((sinal(existente) + dif) * 100) / 100;
        const idx = doInv.indexOf(existente);
        if (Math.abs(liquido) < 0.01) {
          if (existente.id) await tentar(() => S.store.deleteLancamento(existente.id));
          doInv.splice(idx, 1);
          continue;
        }
        const l = { ...ajuste(s.data, liquido, chave), ...(existente.id ? { id: existente.id, user_id: existente.user_id } : {}) };
        if (existente.id) {
          const salvo = await tentar(() => S.store.saveLancamento(l));
          Object.assign(S.data.lancamentos.find((x) => x.id === existente.id) || {}, salvo);
        } else novosInv[novosInv.indexOf(existente)] = l;
        doInv[idx] = l;
      }
      out.push(...novosInv);
    }
    return { extras: out, avisos, criadas };
  }

  async function importar(plano) {
    travar(true);
    const c = carregamento('Colocando os dados no site', [
      'Criando as contas', 'Gravando as movimentações', 'Conferindo se chegou tudo', 'Ajustando transferências', 'Atualizando o site',
    ]);
    try {
      // 1) contas novas (com o saldo de antes do primeiro extrato) e saldo inicial das contas ainda sem saldo
      c.etapa(0);
      const ids = new Map();
      let ordem = S.data.categorias.length;
      for (const g of grupos) {
        const doGrupo = g.itens.map((i) => lidos[i]).filter((x) => !x.repetidoDe);
        const saldo = g.cartao ? null : saldoInicialDe(doGrupo);
        if (g.destino === 'nova') {
          // já criada numa tentativa anterior: reaproveita (não cria duas vezes)
          if (!g.criada) {
            g.criada = await tentar(() => S.store.saveCategoria({
              perfil_id: S.perfilId, nome: g.nova.nome.trim(), tipo: g.cartao ? 'credito' : 'debito', ordem: ++ordem, ativo: true,
              subtipo: g.cartao ? (g.nova.subtipo === 'empresa' ? 'empresa' : null) : g.nova.subtipo, banco: g.banco || null,
              saldo_inicial: saldo?.valor ?? null, saldo_desde: saldo?.desde || null,
            }));
            S.data.categorias.push(g.criada);
          }
          ids.set(`nova:${g.chave}`, g.criada);
        } else if (saldo) {
          const conta = S.data.categorias.find((x) => x.id === g.destino);
          const semMov = !S.data.lancamentos.some((l) => l.categoria_id === conta?.id);
          if (conta && conta.saldo_inicial == null && semMov) Object.assign(conta, await tentar(() => S.store.saveCategoria({ ...conta, saldo_inicial: saldo.valor, saldo_desde: saldo.desde })));
        }
      }
      // fatura do cartão: fechamento, vencimento e limite da fatura mais recente
      for (const g of grupos.filter((x) => x.cartao)) {
        const ultima = g.itens.map((i) => lidos[i]).filter((x) => !x.repetidoDe && x.lido.cartaoInfo)
          .sort((a, b) => String(a.lido.cartaoInfo.vencimento).localeCompare(String(b.lido.cartaoInfo.vencimento))).pop();
        const conta = ids.get(`nova:${g.chave}`) || S.data.categorias.find((x) => x.id === g.destino);
        if (!ultima || !conta) continue;
        const ci = ultima.lido.cartaoInfo;
        const mud = { dia_fechamento: ci.diaFechamento, dia_vencimento: ci.diaVencimento, limite: ci.limite || conta.limite || null };
        if (mud.dia_fechamento !== conta.dia_fechamento || mud.dia_vencimento !== conta.dia_vencimento || mud.limite !== conta.limite) {
          Object.assign(conta, await tentar(() => S.store.saveCategoria({ ...conta, ...mud })));
        }
      }
      // 2) movimentações, em partes (cada parte tenta de novo sozinha se a internet falhar)
      const { extras: contaMaxNovos, avisos: avisosContaMax, criadas: contaMaxCriadas } = await contaMax(plano, ids);
      const novos = plano.linhas.map((x) => {
        const conta = ids.get(x.conta.id) || x.conta;
        const { l } = x;
        const parc = x.destino !== 'despesa' || l.valor > 0 ? null // estorno (entra no cartão) não é parcela
          : l.parcelas ? { parcela: l.parcela, parcelas: l.parcelas }
          : ctx.detectarParcela(l.descricao, { cartao: conta.tipo === 'credito' });
        return {
          perfil_id: S.perfilId, data: l.data, descricao: String(l.descricao).slice(0, 200), valor: Math.round(Math.abs(l.valor) * 100) / 100,
          destino: x.destino, categoria_id: conta.id, classe_id: x.classe_id,
          sentido: l.valor < 0 ? 'saida' : 'entrada', escopo: x.escopo, origem: 'extrato', conta: conta.nome, chave: l.chave,
          recorrencia: parc ? 'parcelada' : null, parcela: parc?.parcela || null, parcelas: parc?.parcelas || null,
          portador: l.portador || null,
        };
      }).concat(contaMaxNovos);
      const total = novos.length;
      const fmtN = (n) => n.toLocaleString('pt-BR');
      c.etapa(1, `0 de ${fmtN(total)}`);
      await S.store.importarLancamentos(novos, (feitos) => c.progresso(feitos / total, `${fmtN(feitos)} de ${fmtN(total)}`));

      // 3) conferência: lê tudo de novo do banco e procura cada movimentação pela chave; o que faltar vai de novo
      c.etapa(2, 'Lendo de volta o que foi gravado…');
      let faltam = [];
      // 3 reenvios no máximo; a última leitura confere o 3º reenvio (antes, ele nunca era conferido)
      for (let rodada = 1; rodada <= 4; rodada++) {
        await tentar(() => ctx.recarregar());
        const noSite = new Set(S.data.lancamentos.filter((l) => l.perfil_id === S.perfilId && l.chave).map((l) => l.chave));
        faltam = novos.filter((n) => n.chave && !noSite.has(n.chave));
        if (!faltam.length) { c.progresso(1, `${fmtN(total)} de ${fmtN(total)} conferidas`); break; }
        if (rodada === 4) break;
        c.progresso(rodada / 4, `${fmtN(faltam.length)} ainda não chegaram; enviando de novo (vez ${rodada} de 3)…`);
        await S.store.importarLancamentos(faltam);
      }
      if (faltam.length) throw new Error(`${fmtN(faltam.length)} movimentações não chegaram ao banco mesmo depois de 3 tentativas.`);

      // 4) transferências com o que já estava no site e nomes do titular
      c.etapa(3);
      const chavesPlano = new Set(novos.map((n) => n.chave).filter(Boolean));
      if (plano.corrigirExistentes.length) await tentar(() => ctx.virarTransferencia(plano.corrigirExistentes));
      const meus = ctx.prefs().meus_nomes || [];
      const novosNomes = titulares().filter((n) => !meus.some((m) => normDesc(m) === normDesc(n)));
      if (novosNomes.length) await tentar(() => ctx.salvarMeusNomes([...meus, ...novosNomes]));

      // 5) recarrega tudo e redesenha o site com os dados novos
      c.etapa(4);
      await tentar(() => ctx.recarregar());
      const gravados = S.data.lancamentos.filter((l) => l.perfil_id === S.perfilId && chavesPlano.has(l.chave));
      c.fim();
      await new Promise((r) => setTimeout(r, 400));
      travar(false);
      telaPronto(gravados, total, grupos.filter((g) => g.criada).length + contaMaxCriadas, avisosContaMax);
    } catch (ex) {
      travar(false);
      telaErro(ex, plano);
    }
  }

  function telaPronto(gravados, total, contasNovas, avisos = []) {
    const fmtN = (n) => n.toLocaleString('pt-BR');
    const pend = [...ctx.semClasse(gravados), ...ctx.receitasSemClasse(gravados)].map((l) => l.data).sort();
    const auto = gravados.filter((l) => l.classe_id).length;
    const transf = gravados.filter((l) => l.destino === 'transferencia').length;
    dlg.innerHTML = `
      <div class="carga pronto">
        <div class="carga-ok" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg></div>
        <h2 class="carga-tit">${avisos.length ? 'Importado, com aviso' : 'Tudo certo!'}</h2>
        <p class="sub">${fmtN(gravados.length)} de ${fmtN(total)} movimentações gravadas e conferidas uma a uma no banco.</p>
        <div class="lote-numeros">
          <div><b>${fmtN(gravados.length)}</b><span>movimentações novas</span></div>
          <div><b>${fmtN(auto)}</b><span>já com categoria</span></div>
          <div><b>${fmtN(pend.length)}</b><span>para confirmar em Classificar</span></div>
          <div><b>${fmtN(transf)}</b><span>transferências e aplicações</span></div>
        </div>
        ${contasNovas ? `<p class="sub">${contasNovas} ${contasNovas === 1 ? 'conta nova criada' : 'contas novas criadas'}, com o saldo inicial e os dados do cartão.</p>` : ''}
        ${avisos.map((a) => `<p class="sub aviso-txt">${mi('error')} ${esc(a)}</p>`).join('')}
        <div class="carga-acoes">
          <button type="button" class="btn" data-a="fechar">Fechar</button>
          ${pend.length ? `<button type="button" class="btn primario" data-a="classificar">${mi('sell')}<span>Classificar agora</span></button>` : ''}
        </div>
      </div>`;
    const ir = (destino) => {
      fechar();
      if (!destino || location.hash === destino) ctx.render(); else location.hash = destino;
    };
    dlg.querySelector('[data-a="fechar"]').addEventListener('click', () => ir(null));
    dlg.querySelector('[data-a="classificar"]')?.addEventListener('click', () => {
      const [a, m] = pend[pend.length - 1].split('-').map(Number);
      ir(`#/classificar/${a}/${m}`);
    });
    ctx.render();
    dlg.querySelector('.carga-acoes .primario, [data-a="fechar"]')?.focus();
  }

  function telaErro(ex, plano) {
    dlg.innerHTML = `
      <div class="carga erro">
        <div class="carga-ok erro" aria-hidden="true">${mi('wifi_off')}</div>
        <h2 class="carga-tit">A importação parou no meio</h2>
        <p class="sub">${esc(ex.message || String(ex))}</p>
        <p class="sub">Nada se perde e nada fica duplicado: o que já foi gravado fica, e ao tentar de novo o site envia só o que falta.
          Confira a internet e clique em <b>Tentar de novo</b>.</p>
        <div class="carga-acoes">
          <button type="button" class="btn" data-a="fechar">Fechar</button>
          <button type="button" class="btn primario" data-a="denovo">${mi('refresh')}<span>Tentar de novo</span></button>
        </div>
      </div>`;
    dlg.querySelector('[data-a="fechar"]').addEventListener('click', () => { fechar(); ctx.render(); });
    dlg.querySelector('[data-a="denovo"]').addEventListener('click', () => importar(plano));
  }

  document.body.appendChild(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); }); // fechar() não fecha enquanto lê/grava
  passoArquivos();
  dlg.showModal();
  void ano; void mes;
}
