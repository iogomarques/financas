// Janela "Nova categoria" / "Editar categoria": nome, ícone, cor e lado padrão.
// Categoria principal: escolhe ícone (com busca) e cor; uma cor já usada por outra categoria fica bloqueada.
// Subcategoria: só nome, lado e "dentro de"; ícone e cor vêm da principal.
// `ctx` traz do app.js o estado e as funções de apoio.
import { GRUPOS_ICONES, CORES_CATEGORIA } from './icones.js?v=20261224143616';

const LADOS = [['', 'Depende'], ['pessoal', 'Pessoal'], ['empresa', 'Empresa']];

/**
 * abrirEditorCategoria(ctx, { classe, tipo, paiId })
 *  - classe: a categoria a editar (omitir para criar uma nova)
 *  - tipo: 'despesa' | 'receita' (para criar)
 *  - paiId: para criar uma subcategoria dentro desta principal
 */
export function abrirEditorCategoria(ctx, { classe = null, tipo = 'despesa', paiId = null } = {}) {
  const { S, mi, esc, toast, render, normDesc, iconeSugerido, segurarParaConfirmar, btnSegurar } = ctx;
  const editando = !!classe;
  tipo = classe ? (classe.tipo === 'receita' ? 'receita' : 'despesa') : tipo;
  const ativas = () => S.data.classes.filter((c) => (c.tipo === 'receita' ? 'receita' : 'despesa') === tipo);
  const raizes = () => ativas().filter((c) => !c.pai_id && c.ativo !== false && c.id !== classe?.id);
  const usos = editando ? S.data.lancamentos.filter((l) => l.classe_id === classe.id).length : 0;
  const filhas = editando ? S.data.classes.filter((c) => c.pai_id === classe.id) : [];

  const est = {
    nome: classe?.nome || '',
    pai: classe ? classe.pai_id || '' : paiId || '',
    lado: classe ? classe.escopo_padrao || '' : (paiId ? S.data.classes.find((c) => c.id === paiId)?.escopo_padrao || '' : ''),
    icone: classe?.icone || (classe ? iconeSugerido(classe) : ''),
    cor: classe?.cor || '',
    busca: '',
  };
  const ehSub = () => !!est.pai;
  // Cores ocupadas por outras categorias principais (de gasto e de receita): cor → nome
  const ocupadas = () => {
    const m = new Map();
    for (const c of S.data.classes) if (!c.pai_id && c.ativo !== false && c.id !== classe?.id && c.cor) m.set(c.cor.toLowerCase(), c.nome);
    return m;
  };
  // com todas as cores da paleta em uso, deixa repetir uma (senão não daria para criar mais categorias)
  const paletaCheia = () => { const oc = ocupadas(); return CORES_CATEGORIA.every((c) => oc.has(c)); };
  if (!est.cor || (!editando && ocupadas().has(est.cor.toLowerCase()))) est.cor = CORES_CATEGORIA.find((c) => !ocupadas().has(c)) || CORES_CATEGORIA[0];
  if (!est.icone) est.icone = 'more_horiz';

  const dlg = document.createElement('dialog');
  dlg.className = 'editor ed-cat';
  const fechar = () => { dlg.close(); dlg.remove(); };

  const previa = () => {
    const pai = S.data.classes.find((c) => c.id === est.pai);
    const cor = ehSub() ? pai?.cor || '#94a3b8' : est.cor;
    const ic = ehSub() ? pai?.icone || (pai ? iconeSugerido(pai) : 'more_horiz') : est.icone;
    return `<span class="ic-cat grande" style="--cor:${cor}" aria-hidden="true">${mi(ic)}</span>
      <span><b>${esc(est.nome || (ehSub() ? 'Nova subcategoria' : 'Nova categoria'))}</b>
      <small>${ehSub() ? `Subcategoria de ${esc(pai?.nome || '')} · ícone e cor vêm dela` : tipo === 'receita' ? 'Categoria de receita' : 'Categoria de gasto'}</small></span>`;
  };

  const gradeIcones = () => {
    const q = normDesc(est.busca);
    const grupos = GRUPOS_ICONES.map(([g, ls]) => [g, ls.filter(([n, rot]) => !q || normDesc(`${rot} ${n.replace(/_/g, ' ')} ${g}`).includes(q))]).filter(([, ls]) => ls.length);
    if (!grupos.length) return '<p class="sub">Nenhum ícone com esse nome.</p>';
    return grupos.map(([g, ls]) => `<div class="ed-ic-grupo"><small>${esc(g)}</small><div class="ed-ic-lista" role="group" aria-label="${esc(g)}">
      ${ls.map(([n, rot]) => `<button type="button" class="ed-ic ${est.icone === n ? 'sel' : ''}" data-ic="${n}" aria-pressed="${est.icone === n}" title="${esc(rot)}" aria-label="${esc(rot)}">${mi(n)}</button>`).join('')}
    </div></div>`).join('');
  };

  const desenhar = () => {
    const oc = paletaCheia() ? new Map() : ocupadas();
    const pais = raizes();
    dlg.innerHTML = `
      <form>
        <header><h2>${editando ? (ehSub() ? 'Editar subcategoria' : 'Editar categoria') : ehSub() ? 'Nova subcategoria' : 'Nova categoria'}</h2></header>
        <div class="corpo">
          <div class="ed-previa">${previa()}</div>
          <label class="campo"><span>Nome</span><input name="nome" value="${esc(est.nome)}" maxlength="60" required placeholder="${ehSub() ? 'Ex.: Hortifruti' : 'Ex.: Mercado, Funcionários'}"></label>
          ${!filhas.length ? `<label class="campo"><span>Dentro de</span><select name="pai">
            <option value="" ${!est.pai ? 'selected' : ''}>— é uma categoria principal —</option>
            ${pais.map((r) => `<option value="${r.id}" ${est.pai === r.id ? 'selected' : ''}>${esc(r.nome)}</option>`).join('')}
          </select></label>` : `<p class="sub">Tem ${filhas.length} ${filhas.length === 1 ? 'subcategoria' : 'subcategorias'}: elas usam o ícone e a cor desta.</p>`}
          ${ehSub() ? '' : `
          <div class="campo"><span>Ícone</span>
            <input type="search" name="busca" value="${esc(est.busca)}" placeholder="Procurar ícone (ex.: carro, mercado, luz)" aria-label="Procurar ícone">
            <div class="ed-icones" style="--cor:${est.cor}">${gradeIcones()}</div>
          </div>
          <div class="campo"><span>Cor</span>
            <div class="ed-cores" role="radiogroup" aria-label="Cor">
              ${CORES_CATEGORIA.map((c) => {
                const dono = oc.get(c);
                return `<button type="button" class="ed-cor ${est.cor.toLowerCase() === c ? 'sel' : ''}" data-cor="${c}" style="--cor:${c}" role="radio"
                  aria-checked="${est.cor.toLowerCase() === c}" ${dono ? `disabled title="Já usada por ${esc(dono)}" aria-label="Cor já usada por ${esc(dono)}"` : `aria-label="Cor ${c}"`}>${dono ? mi('block') : est.cor.toLowerCase() === c ? mi('check') : ''}</button>`;
              }).join('')}
            </div>
            <small class="sub">${paletaCheia() ? 'Todas as cores já estão em uso: escolha uma para repetir.' : `As cores com ${mi('block')} já são de outra categoria: cada categoria tem a sua.`}</small>
          </div>`}
          <div class="campo"><span>Lado padrão</span>
            <div class="seg" role="radiogroup">${LADOS.map(([v, t]) => `<label><input type="radio" name="lado" value="${v}" ${est.lado === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>
            <small class="sub">Decide sozinho se o gasto é pessoal ou da empresa ao classificar. "Depende" mantém o da conta.</small>
          </div>
        </div>
        <footer>
          ${editando ? (usos
            ? `<button type="button" class="btn" data-a="arquivar">${classe.ativo === false ? 'Reativar' : 'Arquivar'}</button>`
            : btnSegurar('Excluir', 'data-a="excluir"')) : '<span></span>'}
          <div class="direita">
            <button type="button" class="btn" data-a="cancelar">Cancelar</button>
            <button type="submit" class="btn primario">${editando ? 'Salvar' : 'Criar'}</button>
          </div>
        </footer>
      </form>`;
    ligar();
  };

  const atualizarPrevia = () => { dlg.querySelector('.ed-previa').innerHTML = previa(); };

  function ligar() {
    const form = dlg.querySelector('form');
    form.nome.addEventListener('input', () => { est.nome = form.nome.value; atualizarPrevia(); });
    form.pai?.addEventListener('change', () => { est.nome = form.nome.value; est.pai = form.pai.value; desenhar(); });
    form.querySelectorAll('[name="lado"]').forEach((r) => r.addEventListener('change', () => { est.lado = r.value; }));
    const busca = form.busca;
    busca?.addEventListener('input', () => {
      est.busca = busca.value;
      dlg.querySelector('.ed-icones').innerHTML = gradeIcones();
      ligarIcones();
    });
    const ligarIcones = () => dlg.querySelectorAll('[data-ic]').forEach((b) => b.addEventListener('click', () => {
      est.icone = b.dataset.ic;
      dlg.querySelectorAll('[data-ic]').forEach((x) => { const s = x.dataset.ic === est.icone; x.classList.toggle('sel', s); x.setAttribute('aria-pressed', String(s)); });
      atualizarPrevia();
    }));
    ligarIcones();
    dlg.querySelectorAll('[data-cor]').forEach((b) => b.addEventListener('click', () => {
      est.cor = b.dataset.cor; est.nome = form.nome.value; est.busca = busca?.value || '';
      const rolagem = dlg.querySelector('.ed-icones')?.scrollTop || 0;
      desenhar();
      const ed = dlg.querySelector('.ed-icones'); if (ed) ed.scrollTop = rolagem;
      dlg.querySelector(`[data-cor="${est.cor}"]`)?.focus();
    }));
    form.querySelector('[data-a="cancelar"]').addEventListener('click', fechar);
    form.querySelector('[data-a="arquivar"]')?.addEventListener('click', async () => {
      try {
        Object.assign(classe, await S.store.saveClasse({ ...classe, ativo: classe.ativo === false }));
        toast(classe.ativo === false ? 'Categoria arquivada (some das listas; os lançamentos continuam com ela).' : 'Categoria reativada.');
        fechar(); render();
      } catch (e) { toast(e.message, 'erro'); }
    });
    const exc = form.querySelector('[data-a="excluir"]');
    if (exc) {
      segurarParaConfirmar(exc, async () => {
        try {
          await S.store.deleteClasse(classe.id);
          S.data.classes = S.data.classes.filter((x) => x.id !== classe.id);
          S.data.classes.forEach((x) => { if (x.pai_id === classe.id) x.pai_id = null; });
          S.data.regras = S.data.regras.filter((r) => r.classe_id !== classe.id);
          toast('Categoria excluída.');
          fechar(); render();
        } catch (e) { toast(e.message, 'erro'); }
      });
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nome = form.nome.value.trim();
      if (!nome) return;
      // mesmo nome no mesmo lugar (mesma principal ou entre as principais) não pode
      const repetida = ativas().some((c) => c.id !== classe?.id && (c.pai_id || '') === est.pai && normDesc(c.nome) === normDesc(nome));
      if (repetida) { toast(`Já existe "${nome}" ${est.pai ? 'nesta categoria' : 'entre as categorias'}.`, 'erro'); return; }
      if (!ehSub() && !paletaCheia() && ocupadas().has(est.cor.toLowerCase())) { toast('Essa cor já é de outra categoria. Escolha outra.', 'erro'); return; }
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true; btn.classList.add('ocupado');
      try {
        const pai = S.data.classes.find((c) => c.id === est.pai);
        const dados = {
          ...(classe || { perfil_id: S.perfilId, ordem: S.data.classes.length + 1, ativo: true, tipo }),
          nome, pai_id: est.pai || null, escopo_padrao: est.lado || null,
          cor: ehSub() ? pai.cor : est.cor, icone: ehSub() ? null : est.icone,
        };
        const salva = await S.store.saveClasse(dados);
        if (classe) Object.assign(classe, salva); else S.data.classes.push(salva);
        // subcategorias acompanham a cor da principal
        if (!ehSub()) {
          for (const f of S.data.classes.filter((c) => c.pai_id === salva.id && c.cor !== salva.cor)) Object.assign(f, await S.store.saveClasse({ ...f, cor: salva.cor }));
        }
        toast(editando ? 'Categoria salva.' : ehSub() ? 'Subcategoria criada.' : 'Categoria criada.');
        fechar(); render();
      } catch (ex) { toast(ex.message, 'erro'); btn.disabled = false; btn.classList.remove('ocupado'); }
    });
  }

  document.body.appendChild(dlg);
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); fechar(); });
  desenhar();
  dlg.showModal();
  if (!editando) dlg.querySelector('[name="nome"]').focus();
}
