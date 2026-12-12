// Tela "Importar extratos": vários arquivos de uma vez (o ano inteiro, conta pessoal e da empresa juntas).
//   1. Arquivos  — escolher/arrastar; cada um é lido aqui no navegador.
//   2. Contas    — o site reconhece a conta de cada arquivo pelo número (importações anteriores);
//                  conta nova: a pessoa diz se já existe no site ou se cria agora.
//   3. Resumo    — o que entra, o que já estava, transferências entre as contas, o que já sai classificado.
// A lógica sem tela está em lote.js; a classificação, em classificador.js.
// `ctx` traz do app.js o estado e as funções de apoio (o app.js é quem chama).
import { palavrasChave } from './classes.js?v=20261212165956';
import { lerExtrato, normDesc } from './extrato.js?v=20261212165956';
import { contaPorNumero, arquivosRepetidos, parearTransferencias, saldoInicialDe, primeiraData, ultimaData } from './lote.js?v=20261212165956';

const FORMATOS = '.pdf,.ofx,.csv,.txt';
const PARECE_TRANSF = /\bpix\b|\bted\b|\bdoc\b|transf/;

export function abrirImportacaoLote(ctx, { ano, mes } = {}) {
  const { S, mi, esc, fmtBRL, toast } = ctx;
  const dlg = document.createElement('dialog');
  dlg.className = 'editor largo lote';
  const fechar = () => { dlg.close(); dlg.remove(); };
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
          <p class="sub">Mande <b>a pasta inteira</b>, com as subpastas: extratos e faturas, pessoal e empresa, tudo misturado.
            O site separa sozinho extrato de conta e fatura de cartão, acha a conta de cada um e pula o que já foi importado.
            Só PDF, OFX e CSV entram; o resto da pasta é ignorado. Nada sai do computador.</p>
          <div class="lote-soltar" tabindex="0" role="button" aria-label="Escolher arquivos">
            ${mi('drive_folder_upload')}
            <b>Arraste a pasta ou os arquivos para cá</b>
            <span>ou</span>
            <div class="lote-botoes">
              <button type="button" class="btn primario" data-a="pasta">${mi('folder_open')}<span>Escolher pasta</span></button>
              <button type="button" class="btn" data-a="arquivos">${mi('upload_file')}<span>Escolher arquivos</span></button>
            </div>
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
        ? `${mi('check_circle')} <b>${arquivos.length} ${arquivos.length === 1 ? 'arquivo' : 'arquivos'}</b>${pastas.size ? ` em ${pastas.size} ${pastas.size === 1 ? 'pasta' : 'pastas'}` : ''}${ignorados ? ` · ${ignorados} ${ignorados === 1 ? 'outro arquivo ignorado' : 'outros arquivos ignorados'} (não é extrato)` : ''}. Pode juntar mais, ou ler.`
        : (ignorados ? `Nenhum extrato encontrado (${ignorados} ${ignorados === 1 ? 'arquivo ignorado' : 'arquivos ignorados'}).` : '');
      caixaLista.hidden = !arquivos.length;
      caixaLista.open = arquivos.length > 0 && arquivos.length <= 8;
      ok.disabled = !arquivos.length;
      ok.textContent = arquivos.length > 1 ? `Ler ${arquivos.length} arquivos` : 'Ler arquivo';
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
    zona.addEventListener('click', (e) => { if (e.target === zona || !e.target.closest('button')) inputPasta.click(); });
    zona.addEventListener('keydown', (e) => { if (e.target === zona && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); inputPasta.click(); } });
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
      ok.disabled = true; ok.classList.add('ocupado');
      const prog = form.querySelector('.lote-progresso');
      lidos = [];
      for (let i = 0; i < arquivos.length; i++) {
        const f = arquivos[i];
        prog.textContent = `Lendo ${i + 1} de ${arquivos.length}: ${f.name}`;
        ok.textContent = `Lendo ${Math.round((i / arquivos.length) * 100)}%`;
        try {
          const lido = await lerExtrato(f);
          lidos.push(lido.linhas.length ? { nome: f.name, lido } : { nome: f.name, erro: 'Nenhuma movimentação encontrada.' });
        } catch (ex) { lidos.push({ nome: f.name, erro: ex.message }); }
      }
      ok.classList.remove('ocupado'); ok.textContent = arquivos.length > 1 ? `Ler ${arquivos.length} arquivos` : 'Ler arquivo';
      const rep = arquivosRepetidos(lidos);
      lidos.forEach((x, i) => { x.repetidoDe = rep[i] >= 0 ? lidos[rep[i]].nome : null; });
      montarGrupos();
      if (!grupos.length) {
        const erro = form.querySelector('.erro-msg');
        erro.textContent = lidos.map((x) => `${x.nome}: ${x.erro}`).join(' · ');
        erro.hidden = false; ok.disabled = false; prog.textContent = '';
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
      return {
        ...g, banco: ex.banco, pessoa: ex.pessoa, auto,
        destino: anterior?.destino ?? (auto || (doTipo.length ? '' : 'nova')),
        nova: anterior?.nova ?? {
          nome: `${g.cartao ? 'Cartão ' : ''}${ex.banco || (g.cartao ? '' : 'Conta')} ${pj ? 'empresa' : 'pessoal'}`.replace(/\s+/g, ' ').trim(),
          subtipo: pj ? 'empresa' : 'corrente',
        },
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
                ${g.auto ? `<span class="tag pos">${mi('check_circle')} reconhecida: ${esc(nomeConta(g.auto))}</span>` : ''}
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
    // meses com compras de cartão (no site ou neste lote): nesses, o pagamento da fatura é transferência
    const mesesComCartao = new Set([
      ...S.data.lancamentos.filter((l) => S.data.categorias.find((c) => c.id === l.categoria_id)?.tipo === 'credito' && l.destino === 'despesa').map((l) => l.data.slice(0, 7)),
      ...linhas.filter((x) => x.conta.tipo === 'credito' && x.l.valor < 0).map((x) => x.l.data.slice(0, 7)),
    ]);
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
    for (const x of linhas) {
      const { l, conta } = x;
      const saida = l.valor < 0;
      const desc = normDesc(l.descricao);
      const tipoTransf = ctx.detectarTransferencia(l.descricao, nomes);
      const par = pares.get(x.ref);
      if (par?.startsWith('e:')) corrigirExistentes.push(par.slice(2));
      let destino;
      if (tipoTransf === 'propria' || par) destino = 'transferencia';
      else if (tipoTransf === 'fatura') destino = conta.tipo === 'credito' || mesesComCartao.has(l.data.slice(0, 7)) ? 'transferencia' : 'despesa';
      else if (conta.tipo === 'credito' && !saida) destino = 'transferencia'; // pagamento recebido no cartão
      else if (saida) destino = 'despesa';
      else destino = /remuneracao|rendimento|juros sobre/.test(desc) ? 'rendimento' : 'receita';
      x.destino = destino;
      x.motivo = par ? 'par' : tipoTransf;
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
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true; btn.classList.add('ocupado');
      try { await importar(plano); } catch (ex) {
        toast(`Erro ao importar: ${ex.message}`, 'erro');
        btn.disabled = false; btn.classList.remove('ocupado');
      }
    });
  }

  async function importar(plano) {
    // 1) contas novas (com o saldo de antes do primeiro extrato) e saldo inicial das contas ainda sem saldo
    const ids = new Map();
    let ordem = S.data.categorias.length;
    for (const g of grupos) {
      const doGrupo = g.itens.map((i) => lidos[i]).filter((x) => !x.repetidoDe);
      const saldo = g.cartao ? null : saldoInicialDe(doGrupo);
      if (g.destino === 'nova') {
        const nova = await S.store.saveCategoria({
          perfil_id: S.perfilId, nome: g.nova.nome.trim(), tipo: g.cartao ? 'credito' : 'debito', ordem: ++ordem, ativo: true,
          subtipo: g.cartao ? (g.nova.subtipo === 'empresa' ? 'empresa' : null) : g.nova.subtipo, banco: g.banco || null,
          saldo_inicial: saldo?.valor ?? null, saldo_desde: saldo?.desde || null,
        });
        S.data.categorias.push(nova);
        ids.set(`nova:${g.chave}`, nova);
      } else if (saldo) {
        const c = S.data.categorias.find((x) => x.id === g.destino);
        const semMov = !S.data.lancamentos.some((l) => l.categoria_id === c.id);
        if (c && c.saldo_inicial == null && semMov) Object.assign(c, await S.store.saveCategoria({ ...c, saldo_inicial: saldo.valor, saldo_desde: saldo.desde }));
      }
    }
    // fatura do cartão: fechamento, vencimento e limite da fatura mais recente
    for (const g of grupos.filter((x) => x.cartao)) {
      const ultima = g.itens.map((i) => lidos[i]).filter((x) => !x.repetidoDe && x.lido.cartaoInfo)
        .sort((a, b) => String(a.lido.cartaoInfo.vencimento).localeCompare(String(b.lido.cartaoInfo.vencimento))).pop();
      const c = ids.get(`nova:${g.chave}`) || S.data.categorias.find((x) => x.id === g.destino);
      if (!ultima || !c) continue;
      const ci = ultima.lido.cartaoInfo;
      const mud = { dia_fechamento: ci.diaFechamento, dia_vencimento: ci.diaVencimento, limite: ci.limite || c.limite || null };
      if (mud.dia_fechamento !== c.dia_fechamento || mud.dia_vencimento !== c.dia_vencimento || mud.limite !== c.limite) {
        Object.assign(c, await S.store.saveCategoria({ ...c, ...mud }));
      }
    }
    // 2) movimentações
    const novos = plano.linhas.map((x) => {
      const conta = ids.get(x.conta.id) || x.conta;
      const { l } = x;
      const parc = x.destino !== 'despesa' ? null
        : l.parcelas ? { parcela: l.parcela, parcelas: l.parcelas }
        : ctx.detectarParcela(l.descricao, { cartao: conta.tipo === 'credito' });
      return {
        perfil_id: S.perfilId, data: l.data, descricao: String(l.descricao).slice(0, 200), valor: Math.round(Math.abs(l.valor) * 100) / 100,
        destino: x.destino, categoria_id: conta.id, classe_id: x.classe_id,
        sentido: l.valor < 0 ? 'saida' : 'entrada', escopo: x.escopo, origem: 'extrato', conta: conta.nome, chave: l.chave,
        recorrencia: parc ? 'parcelada' : null, parcela: parc?.parcela || null, parcelas: parc?.parcelas || null,
        portador: l.portador || null,
      };
    });
    const inseridos = await S.store.importarLancamentos(novos);
    S.data.lancamentos.push(...inseridos);
    if (plano.corrigirExistentes.length) await ctx.virarTransferencia(plano.corrigirExistentes);
    // guarda os titulares em "Meus nomes" (Ajustes) para as próximas importações e para a conferência
    const meus = ctx.prefs().meus_nomes || [];
    const novosNomes = titulares().filter((n) => !meus.some((m) => normDesc(m) === normDesc(n)));
    if (novosNomes.length) await ctx.salvarMeusNomes([...meus, ...novosNomes]);
    // 3) leva para Classificar no mês mais recente que ainda tem pendência
    const pend = [...ctx.semClasse(inseridos), ...ctx.receitasSemClasse(inseridos)].map((l) => l.data).sort();
    const auto = inseridos.filter((l) => l.classe_id).length;
    toast(`${inseridos.length.toLocaleString('pt-BR')} importadas · ${auto.toLocaleString('pt-BR')} já com categoria${pend.length ? ` · ${pend.length} para classificar` : ''}.`);
    fechar();
    if (pend.length) {
      const [a, m] = pend[pend.length - 1].split('-').map(Number);
      const destino = `#/classificar/${a}/${m}`;
      if (location.hash === destino) ctx.render(); else location.hash = destino;
    } else ctx.render();
  }

  document.body.appendChild(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  passoArquivos();
  dlg.showModal();
  void ano; void mes;
}
