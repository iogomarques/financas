// Camada de dados. Dois modos:
//  - "supabase": dados na nuvem, sincronizados entre computador, celular e iPad (com login).
//  - "local":    dados só neste navegador (testes: abrir o site com ?local).
//
// Formato em memória (igual nos dois modos):
//   { perfis:      [{id, nome, tipo, cor, ordem}],
//     categorias:  [{id, perfil_id, nome, tipo: 'debito'|'credito', ordem, ativo}]      ← contas e cartões (de onde saiu)
//     classes:     [{id, perfil_id, nome, cor, ordem, ativo, escopo_padrao, tipo, pai_id}]           ← categorias de gasto (com o quê)
//     regras:      [{id, perfil_id, texto, classe_id, escopo}]                         ← classificação automática
//     meses:       [{perfil_id, ano, mes, receita, investimento, rendimento, saldo_inicial, despesas, formulas, observacao}],
//     lancamentos: [{id, perfil_id, data, descricao, valor, destino, categoria_id, classe_id, escopo, origem, conta, chave}],
//     prefs:       { [perfil_id]: {pct_investir, meses_reserva, pct_max_gasto} } }
import { uid } from './util.js?v=20261224214320';

const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm';

// meus_nomes: nomes que identificam as próprias contas (Pix/TED com eles = transferência entre contas)
export const PREFS_PADRAO = { pct_investir: 0.15, meses_reserva: 6, pct_max_gasto: 0.7, meus_nomes: [], modo: null, rendas_tipos: [] };

export async function createStore() {
  const cfg = window.FIN_CONFIG || {};
  if (cfg.SUPABASE_URL && cfg.SUPABASE_KEY) return supabaseStore(cfg);
  return localStore();
}

/** Converte backups/dados antigos para o formato atual. */
export function normalizarDados(data) {
  const lista = (x) => (Array.isArray(x) ? x : []);
  const d = {
    perfis: lista(data.perfis),
    categorias: lista(data.categorias),
    classes: lista(data.classes).map((c) => ({ ...c, tipo: c.tipo === 'receita' ? 'receita' : 'despesa', pai_id: c.pai_id || null })),
    regras: lista(data.regras),
    meses: lista(data.meses),
    lancamentos: lista(data.lancamentos),
    prefs: data.prefs && typeof data.prefs === 'object' ? data.prefs : {},
  };
  if (!d.perfis.length && (d.categorias.length || d.meses.length)) {
    const p = { id: uid(), nome: 'Pessoal', tipo: 'pessoal', cor: '#0f766e', ordem: 1 };
    d.perfis = [p];
    d.categorias = d.categorias.map((c) => ({ ...c, perfil_id: c.perfil_id || p.id }));
    d.meses = d.meses.map((m) => ({ ...m, perfil_id: m.perfil_id || p.id }));
    if ('pct_investir' in d.prefs) d.prefs = { [p.id]: { ...PREFS_PADRAO, ...d.prefs } };
  }
  return d;
}

/* ---------------------------------------------------------------- local */
function localStore() {
  const KEY = 'financas-local-v1';
  const read = () => {
    try { return normalizarDados(JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return normalizarDados({}); }
  };
  const write = (db) => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.error(e); }
  };
  const user = { email: 'Modo local (só neste dispositivo)' };
  const mesmoMes = (m, perfilId, ano, mes) => m.perfil_id === perfilId && m.ano === ano && m.mes === mes;
  /** Insere ou substitui um item (por id) numa lista do banco local. */
  const upsert = (lista, item) => {
    const db = read();
    if (!item.id) item = { ...item, id: uid() };
    const i = db[lista].findIndex((x) => x.id === item.id);
    if (i >= 0) db[lista][i] = item; else db[lista].push(item);
    write(db);
    return item;
  };
  const remove = (lista, id) => {
    const db = read();
    db[lista] = db[lista].filter((x) => x.id !== id);
    write(db);
    return db;
  };

  return {
    mode: 'local',
    async getUser() { return user; },
    async autorizado() { return true; },
    // Liberar acesso de outras pessoas só existe no site de verdade (Supabase)
    async souAdmin() { return false; },
    async listarConvites() { return []; },
    async convidar() { throw new Error('Disponível só no site com login.'); },
    async removerConvite() { throw new Error('Disponível só no site com login.'); },
    onAuthChange() {},
    async signIn() { return user; },
    async signUp() { return user; },
    async resetPassword() {},
    async signOut() {},
    contasSalvas() { return []; },
    async trocarConta() { throw new Error('Disponível só no site com login.'); },
    async adicionarConta() { throw new Error('Disponível só no site com login.'); },
    conferirTroca() { return true; },
    esquecerConta() {},
    async load() { const db = read(); write(db); return db; },

    async savePerfil(p) { return upsert('perfis', p); },
    async deletePerfil(id) {
      const db = read();
      db.perfis = db.perfis.filter((p) => p.id !== id);
      for (const k of ['categorias', 'classes', 'regras', 'meses', 'lancamentos']) db[k] = db[k].filter((x) => x.perfil_id !== id);
      delete db.prefs[id];
      write(db);
    },
    async saveMes(rec) {
      const db = read();
      const i = db.meses.findIndex((m) => mesmoMes(m, rec.perfil_id, rec.ano, rec.mes));
      if (i >= 0) db.meses[i] = rec; else db.meses.push(rec);
      write(db);
      return rec;
    },
    async deleteMes(perfilId, ano, mes) {
      const db = read();
      db.meses = db.meses.filter((m) => !mesmoMes(m, perfilId, ano, mes));
      write(db);
    },
    async saveCategoria(cat) { return upsert('categorias', cat); },
    async deleteCategoria(id) { remove('categorias', id); },
    async savePrefs(perfilId, p) {
      const db = read();
      db.prefs[perfilId] = { ...PREFS_PADRAO, ...db.prefs[perfilId], ...p };
      write(db);
      return db.prefs[perfilId];
    },

    async saveLancamento(l) { return upsert('lancamentos', l); },
    async deleteLancamento(id) { remove('lancamentos', id); },
    /** Insere vários; os que já existem (mesma chave) são ignorados. Devolve só os novos. */
    async importarLancamentos(lista, aoAvancar) {
      const db = read();
      const chaves = new Set(db.lancamentos.filter((x) => x.chave).map((x) => `${x.perfil_id}|${x.chave}`));
      const novos = [];
      for (const l of lista) {
        if (l.chave && chaves.has(`${l.perfil_id}|${l.chave}`)) continue;
        const n = { ...l, id: uid() };
        db.lancamentos.push(n);
        novos.push(n);
        if (l.chave) chaves.add(`${l.perfil_id}|${l.chave}`);
      }
      write(db);
      aoAvancar?.(lista.length, lista.length);
      return novos;
    },
    /** Muda os mesmos campos (ex.: categoria e lado) em vários lançamentos de uma vez. */
    async atualizarLancamentos(ids, mudanca) {
      const db = read();
      const alvo = new Set(ids);
      const out = [];
      db.lancamentos = db.lancamentos.map((l) => {
        if (!alvo.has(l.id)) return l;
        const n = { ...l, ...mudanca };
        out.push(n);
        return n;
      });
      write(db);
      return out;
    },

    async saveClasse(c) { return upsert('classes', c); },
    async deleteClasse(id) {
      const db = read();
      db.classes = db.classes.filter((x) => x.id !== id);
      db.classes.forEach((x) => { if (x.pai_id === id) x.pai_id = null; }); // subcategorias viram principais
      db.regras = db.regras.filter((r) => r.classe_id !== id);
      db.lancamentos = db.lancamentos.map((l) => (l.classe_id === id ? { ...l, classe_id: null } : l));
      write(db);
    },
    /** Regra por texto: se já existe uma com o mesmo texto, é substituída. */
    async saveRegra(r) {
      const db = read();
      const i = db.regras.findIndex((x) => x.perfil_id === r.perfil_id && x.texto === r.texto);
      const salvo = { ...(i >= 0 ? db.regras[i] : { id: uid() }), ...r };
      if (i >= 0) db.regras[i] = salvo; else db.regras.push(salvo);
      write(db);
      return salvo;
    },
    async deleteRegra(id) { remove('regras', id); },

    async replaceAll(data) { write(normalizarDados(data)); },
  };
}

/* ------------------------------------------------------------- supabase */
async function supabaseStore(cfg) {
  const { createClient } = await import(SUPABASE_JS);
  const sb = createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const check = ({ data, error }) => {
    if (error) {
      const e = new Error(error.message);
      // erro de dado/regra (não adianta tentar de novo) × erro de rede/servidor (tenta de novo)
      e.permanente = /^(22|23|42|PGRST1)/.test(String(error.code || ''));
      throw e;
    }
    return data;
  };
  // Internet instável: tenta de novo (1 s, 2 s, 4 s, 8 s, 15 s) antes de desistir
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const comTentativas = async (fn, vezes = 6) => {
    let ultimo;
    for (let i = 0; i < vezes; i++) {
      try { return await fn(); } catch (e) {
        ultimo = e;
        if (e.permanente) throw e;
        if (i < vezes - 1) await espera(Math.min(15000, 1000 * 2 ** i));
      }
    }
    throw ultimo;
  };

  // ---- Contas salvas neste aparelho (para trocar de conta sem digitar a senha de novo).
  // Guarda a mesma "chave de sessão" que o Supabase já guarda no navegador para a conta aberta,
  // sempre a mais nova (o Supabase troca a chave de tempos em tempos e a antiga deixa de valer).
  const CONTAS_KEY = 'financas-contas-salvas';
  const lerContas = () => {
    try { const v = JSON.parse(localStorage.getItem(CONTAS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  const gravarContas = (lista) => {
    try { localStorage.setItem(CONTAS_KEY, JSON.stringify(lista)); } catch { /* sem armazenamento */ }
  };
  const lembrarSessao = (s) => {
    if (!s?.user?.id || !s.refresh_token) return;
    const lista = lerContas().filter((c) => c.id !== s.user.id);
    const sessao = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, expires_in: s.expires_in, token_type: s.token_type || 'bearer', user: s.user };
    lista.push({ id: s.user.id, email: s.user.email || '', sessao, usado: Date.now() });
    gravarContas(lista);
  };
  const esquecerSessao = (id) => gravarContas(lerContas().filter((c) => c.id !== id));
  // Onde o Supabase guarda a sessão aberta neste navegador
  const chaveSessao = () => sb.auth.storageKey || `sb-${new URL(cfg.SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  // Função síncrona de propósito: o Supabase espera estas funções terminarem antes de seguir
  sb.auth.onAuthStateChange((_ev, session) => { if (session) lembrarSessao(session); });

  const PERFIL_COLS = 'id, nome, tipo, cor, ordem';
  const CAT_COLS = 'id, perfil_id, nome, tipo, ordem, ativo, banco, estilo, titular, subtipo, saldo_inicial, saldo_desde, limite, dia_fechamento, dia_vencimento, faturas_pagas, contrato';
  const CLASSE_COLS_BASE = 'id, perfil_id, nome, cor, ordem, ativo, escopo_padrao, tipo, pai_id';
  // A coluna "icone" pode ainda não existir no banco (atualização em andamento): sem ela, o site segue
  // funcionando e o ícone vem do nome da categoria.
  let temIcone = true;
  const colsClasse = () => (temIcone ? `${CLASSE_COLS_BASE}, icone` : CLASSE_COLS_BASE);
  const semColunaIcone = (r) => r?.error && /icone/i.test(r.error.message || '');
  const REGRA_COLS = 'id, perfil_id, texto, classe_id, escopo';
  const MES_COLS = 'perfil_id, ano, mes, receita, investimento, rendimento, cashback, outras_rendas, rendas, investir_sobra, saldo_inicial, despesas, formulas, observacao';
  const PREF_COLS = 'perfil_id, pct_investir, meses_reserva, pct_max_gasto, meus_nomes, modo, resumo, rendas_tipos';
  const LANC_COLS = 'id, perfil_id, data, descricao, valor, destino, categoria_id, classe_id, escopo, origem, conta, chave, sentido, recorrencia, parcela, parcelas, portador';

  const comId = (row, x) => (x.id ? { ...row, id: x.id } : row);
  const limpaLanc = (l) => comId({
    perfil_id: l.perfil_id, data: l.data, descricao: String(l.descricao).slice(0, 200), valor: l.valor,
    destino: l.destino, categoria_id: l.categoria_id || null,
    classe_id: l.classe_id || null,
    sentido: l.sentido || (['receita', 'rendimento'].includes(l.destino) ? 'entrada' : 'saida'),
    escopo: l.escopo || 'pessoal', origem: l.origem || 'manual', conta: l.conta || null, chave: l.chave || null,
    recorrencia: l.recorrencia || null, parcela: l.parcelas ? l.parcela || null : null, parcelas: l.parcela ? l.parcelas || null : null,
    portador: l.portador ? String(l.portador).slice(0, 40) : null,
  }, l);
  const numLanc = (l) => ({ ...l, valor: Number(l.valor) });
  const limpaMes = (r) => ({
    perfil_id: r.perfil_id, ano: r.ano, mes: r.mes,
    receita: r.receita ?? null, investimento: r.investimento ?? null, rendimento: r.rendimento ?? null,
    cashback: r.cashback ?? null, outras_rendas: r.outras_rendas ?? null, rendas: r.rendas || {},
    investir_sobra: !!r.investir_sobra,
    saldo_inicial: r.saldo_inicial ?? null, despesas: r.despesas || {}, formulas: r.formulas || {},
    observacao: r.observacao || null,
  });
  const limpaCat = (c) => comId({
    perfil_id: c.perfil_id, nome: c.nome, tipo: c.tipo, ordem: c.ordem ?? 0, ativo: c.ativo ?? true,
    banco: c.banco || null, estilo: c.estilo || null, titular: c.titular || null,
    subtipo: c.subtipo || null, saldo_inicial: c.saldo_inicial ?? null, saldo_desde: c.saldo_desde || null,
    limite: c.limite ?? null, dia_fechamento: c.dia_fechamento || null, dia_vencimento: c.dia_vencimento || null,
    faturas_pagas: Array.isArray(c.faturas_pagas) ? c.faturas_pagas : [],
    contrato: c.contrato && typeof c.contrato === 'object' ? c.contrato : null, // dados do empréstimo (só contas "emprestimo")
  }, c);
  const limpaClasse = (c) => comId({
    perfil_id: c.perfil_id, nome: c.nome, cor: c.cor || '#64748b', ordem: c.ordem ?? 0,
    ativo: c.ativo ?? true, escopo_padrao: c.escopo_padrao || null, tipo: c.tipo === 'receita' ? 'receita' : 'despesa', pai_id: c.pai_id || null,
    ...(temIcone ? { icone: (!c.pai_id && /^[a-z0-9_]{1,40}$/.test(c.icone || '')) ? c.icone : null } : {}),
  }, c);
  const limpaRegra = (r) => comId({ perfil_id: r.perfil_id, texto: r.texto, classe_id: r.classe_id, escopo: r.escopo || null }, r);
  const limpaPerfil = (p) => comId({ nome: p.nome, tipo: p.tipo || 'pessoal', cor: p.cor || '#0f766e', ordem: p.ordem ?? 0 }, p);

  return {
    mode: 'supabase',
    async getUser() {
      const { data } = await sb.auth.getSession();
      return data.session?.user || null;
    },
    onAuthChange(cb) {
      // Roda o aviso do app "depois": se o app carregasse os dados dentro desta função, o Supabase
      // ficaria esperando o app e o app esperando o Supabase (a tela travava).
      sb.auth.onAuthStateChange((_ev, session) => { setTimeout(() => cb(session?.user || null), 0); });
    },
    async signIn(email, password) {
      return check(await sb.auth.signInWithPassword({ email, password })).user;
    },
    async signUp(email, password) {
      return check(await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })).user;
    },
    async resetPassword(email) {
      check(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
    },
    // Sai só deste aparelho (não derruba a conta aberta no celular, por exemplo) e tira da lista de contas salvas
    async signOut() {
      const { data } = await sb.auth.getSession();
      if (data.session?.user) esquecerSessao(data.session.user.id);
      await sb.auth.signOut({ scope: 'local' });
    },

    /** Contas que já entraram neste aparelho: [{id, email}] (a aberta agora incluída). */
    contasSalvas() {
      return lerContas().sort((a, b) => a.email.localeCompare(b.email)).map(({ id, email }) => ({ id, email }));
    },
    /** Deixa a sessão da conta escolhida pronta para abrir; o app recarrega a página em seguida.
     *  Não usa setSession: ele trava esperando o app (ver onAuthChange). Ao recarregar, o próprio
     *  Supabase lê a sessão guardada e, se a chave tiver vencido, pega uma nova sozinho. */
    async trocarConta(id) {
      const c = lerContas().find((x) => x.id === id);
      if (!c) throw new Error('Esta conta não está mais salva neste aparelho. Entre com o e-mail e a senha.');
      // a conta aberta agora fica salva com a chave mais nova antes de trocar
      const { data } = await sb.auth.getSession();
      if (data.session) lembrarSessao(data.session);
      sb.auth.stopAutoRefresh?.();
      // contas salvas pela versão anterior só têm as chaves: expires_at 0 faz o Supabase renovar ao abrir
      const sessao = c.sessao || { access_token: c.access_token, refresh_token: c.refresh_token, expires_at: 0, expires_in: 0, token_type: 'bearer', user: { id: c.id, email: c.email } };
      localStorage.setItem(chaveSessao(), JSON.stringify(sessao));
      try { sessionStorage.setItem('financas-trocando', id); } catch { /* sem armazenamento */ }
    },
    /** Depois de recarregar: confere se a troca deu certo. Se não, tira a conta da lista e devolve false. */
    conferirTroca(user) {
      let alvo = null;
      try { alvo = sessionStorage.getItem('financas-trocando'); sessionStorage.removeItem('financas-trocando'); } catch { /* sem armazenamento */ }
      if (!alvo) return true;
      if (user?.id === alvo) return true;
      esquecerSessao(alvo);
      return false;
    },
    /** Deixa a conta atual salva e libera a tela de login, para entrar em outra (o app recarrega a página em seguida).
     *  Não usa signOut: ele invalida a sessão no servidor e a conta salva deixaria de abrir. */
    async adicionarConta() {
      const { data } = await sb.auth.getSession();
      if (data.session) lembrarSessao(data.session);
      sb.auth.stopAutoRefresh?.();
      try { localStorage.removeItem(chaveSessao()); } catch { /* sem armazenamento */ }
    },
    /** Tira uma conta da lista deste aparelho (não apaga nada da conta). */
    esquecerConta(id) { esquecerSessao(id); },

    // Acesso liberado (conta autorizada ou e-mail convidado).
    // O projeto Supabase é dividido com outro app, por isso essa trava extra.
    async autorizado() {
      return !!check(await sb.rpc('fin_acesso'));
    },

    // Liberar acesso de outras pessoas (só o administrador; o banco confere em cada chamada)
    async souAdmin() {
      const { data, error } = await sb.rpc('fin_sou_admin');
      return !error && data === true;
    },
    async listarConvites() { return check(await sb.rpc('fin_convites_listar')) || []; },
    async convidar(email) { check(await sb.rpc('fin_convidar', { p_email: email })); },
    async removerConvite(email) { check(await sb.rpc('fin_convite_remover', { p_email: email })); },

    async load() {
      let [perfis, cats, classes, regras, meses, prefs] = await Promise.all([
        sb.from('fin_perfis').select(PERFIL_COLS).order('ordem'),
        sb.from('fin_categorias').select(CAT_COLS).order('ordem'),
        sb.from('fin_classes').select(colsClasse()).order('ordem'),
        sb.from('fin_regras').select(REGRA_COLS),
        sb.from('fin_meses').select(MES_COLS).order('ano').order('mes'),
        sb.from('fin_preferencias').select(PREF_COLS),
      ]);
      if (semColunaIcone(classes)) { temIcone = false; classes = await sb.from('fin_classes').select(colsClasse()).order('ordem'); }
      const prefsPorPerfil = {};
      for (const p of check(prefs)) {
        const { perfil_id: id, ...resto } = p;
        prefsPorPerfil[id] = { ...PREFS_PADRAO, ...resto };
      }
      // Lançamentos podem passar de 1000 linhas (limite por consulta): busca em páginas.
      const lancamentos = [];
      for (let de = 0; ; de += 1000) {
        const pagina = await comTentativas(async () => check(await sb.from('fin_lancamentos').select(LANC_COLS).order('data').order('id').range(de, de + 999)));
        lancamentos.push(...pagina.map(numLanc));
        if (pagina.length < 1000) break;
      }
      return {
        perfis: check(perfis), categorias: check(cats), classes: check(classes), regras: check(regras),
        meses: check(meses), lancamentos, prefs: prefsPorPerfil,
      };
    },

    async savePerfil(p) {
      return check(await sb.from('fin_perfis').upsert(limpaPerfil(p)).select(PERFIL_COLS).single());
    },
    async deletePerfil(id) {
      // Apaga em cascata tudo do perfil.
      check(await sb.from('fin_perfis').delete().eq('id', id));
    },
    async saveMes(rec) {
      return check(await sb.from('fin_meses').upsert(limpaMes(rec), { onConflict: 'user_id,perfil_id,ano,mes' }).select(MES_COLS).single());
    },
    async deleteMes(perfilId, ano, mes) {
      check(await sb.from('fin_meses').delete().eq('perfil_id', perfilId).eq('ano', ano).eq('mes', mes));
    },
    async saveCategoria(cat) {
      return check(await sb.from('fin_categorias').upsert(limpaCat(cat)).select(CAT_COLS).single());
    },
    async deleteCategoria(id) {
      check(await sb.from('fin_categorias').delete().eq('id', id));
    },
    async savePrefs(perfilId, p) {
      const row = {
        perfil_id: perfilId, pct_investir: p.pct_investir, meses_reserva: p.meses_reserva, pct_max_gasto: p.pct_max_gasto,
        meus_nomes: Array.isArray(p.meus_nomes) ? p.meus_nomes : [],
        modo: p.modo === 'controle' || p.modo === 'organizacao' ? p.modo : null,
        resumo: p.resumo && typeof p.resumo === 'object' ? p.resumo : null,
        rendas_tipos: Array.isArray(p.rendas_tipos) ? p.rendas_tipos : [],
      };
      const salvo = check(await sb.from('fin_preferencias').upsert(row, { onConflict: 'user_id,perfil_id' }).select(PREF_COLS).single());
      const { perfil_id: _id, ...resto } = salvo;
      return { ...PREFS_PADRAO, ...resto };
    },

    async saveLancamento(l) {
      return numLanc(check(await sb.from('fin_lancamentos').upsert(limpaLanc(l)).select(LANC_COLS).single()));
    },
    async deleteLancamento(id) {
      check(await sb.from('fin_lancamentos').delete().eq('id', id));
    },
    /** Insere vários; os que já existem (mesma chave) são ignorados pelo banco. Devolve só os novos. */
    // Em partes de 200, cada parte com novas tentativas. Repetir é seguro: a mesma chave nunca entra duas vezes.
    async importarLancamentos(lista, aoAvancar) {
      const novos = [];
      for (let i = 0; i < lista.length; i += 200) {
        const parte = lista.slice(i, i + 200).map(limpaLanc);
        const r = await comTentativas(async () => check(await sb.from('fin_lancamentos')
          .upsert(parte, { onConflict: 'user_id,perfil_id,chave', ignoreDuplicates: true })
          .select(LANC_COLS)));
        novos.push(...r.map(numLanc));
        aoAvancar?.(Math.min(i + 200, lista.length), lista.length);
      }
      return novos;
    },
    /** Muda os mesmos campos (ex.: categoria e lado) em vários lançamentos de uma vez. */
    async atualizarLancamentos(ids, mudanca) {
      const out = [];
      for (let i = 0; i < ids.length; i += 200) {
        const r = await comTentativas(async () => check(await sb.from('fin_lancamentos').update(mudanca).in('id', ids.slice(i, i + 200)).select(LANC_COLS)));
        out.push(...r.map(numLanc));
      }
      return out;
    },

    async saveClasse(c) {
      let r = await sb.from('fin_classes').upsert(limpaClasse(c)).select(colsClasse()).single();
      if (semColunaIcone(r)) { temIcone = false; r = await sb.from('fin_classes').upsert(limpaClasse(c)).select(colsClasse()).single(); }
      return { ...check(r), ...(temIcone ? {} : { icone: c.pai_id ? null : c.icone || null }) };
    },
    async deleteClasse(id) {
      // Regras da categoria são apagadas; lançamentos ficam sem categoria.
      check(await sb.from('fin_classes').delete().eq('id', id));
    },
    async saveRegra(r) {
      return check(await sb.from('fin_regras').upsert(limpaRegra(r), { onConflict: 'user_id,perfil_id,texto' }).select(REGRA_COLS).single());
    },
    async deleteRegra(id) {
      check(await sb.from('fin_regras').delete().eq('id', id));
    },

    async replaceAll(data) {
      // Restauração de backup: substitui tudo do usuário logado (apagar perfis apaga o resto em cascata).
      const d = normalizarDados(data);
      check(await sb.from('fin_perfis').delete().not('id', 'is', null));
      if (d.perfis.length) check(await sb.from('fin_perfis').insert(d.perfis.map(limpaPerfil)));
      if (d.categorias.length) check(await sb.from('fin_categorias').insert(d.categorias.map(limpaCat)));
      if (d.classes.length) check(await sb.from('fin_classes').insert([...d.classes].sort((a, b) => (a.pai_id ? 1 : 0) - (b.pai_id ? 1 : 0)).map(limpaClasse)));
      if (d.regras.length) check(await sb.from('fin_regras').insert(d.regras.map(limpaRegra)));
      if (d.meses.length) check(await sb.from('fin_meses').insert(d.meses.map(limpaMes)));
      for (let i = 0; i < d.lancamentos.length; i += 500) {
        check(await sb.from('fin_lancamentos').insert(d.lancamentos.slice(i, i + 500).map(limpaLanc)));
      }
      for (const [perfilId, p] of Object.entries(d.prefs)) await this.savePrefs(perfilId, { ...PREFS_PADRAO, ...p });
    },
  };
}
