// Classificação automática: escolhe a categoria (e subcategoria) e o lado pessoal × empresa de cada
// movimentação dos extratos. Funciona em camadas, da mais segura para a menos segura:
//
//   1. regra salva pela pessoa ("sempre que a descrição tiver X")                → certeza
//   2. a mesma descrição já classificada antes, sempre do mesmo jeito             → certeza
//   3. nome de uma subcategoria na descrição (ex.: funcionário "Italo",
//      fornecedor "AJEL") — palavra inteira, nome que só existe uma vez          → certeza
//   4. descrição parecida já classificada (mesma loja/pessoa)                     → sugestão
//   5. palavras do banco (posto, IOF, Equatorial, Sendas...)                      → sugestão
//      (algumas são inequívocas, como IOF e tarifa: essas valem como certeza)
//
// "Certeza" é aplicada sozinha na importação; "sugestão" aparece na tela Classificar para
// confirmar com um clique. Cada confirmação vira histórico e passa a valer como certeza.
import { normDesc } from './extrato.js?v=20261224184922';
import { textoBase, palavrasChave, mesmaLoja, regraPara } from './classes.js?v=20261224184922';

/* ------------------------------------------------------------ modelo de categorias
   Conjunto inicial (o mesmo que a família já usa): [nome, cor, lado padrão, subcategorias, ícone].
   Cada categoria principal tem cor própria (não se repete) e ícone; as subcategorias herdam os dois.
   Lado padrão null = depende do lançamento. Pode ser editado depois em Categorias. */
export const MODELO_CATEGORIAS = {
  despesa: [
    ['Cartões de crédito', '#6366f1', null, [], 'credit_card'],
    ['Compras', '#14b8a6', null, ['Presentes', 'Tecnologia', 'Vestuário', 'Outros'], 'shopping_bag'],
    ['Despesas de Instalação', '#f97316', 'empresa', ['Alimentação', 'Combustível', 'Hospedagem', 'Impostos', 'Manutenção Veículo', 'Pedágio', 'Outros'], 'solar_power'],
    ['Honorários', '#eab308', 'empresa', ['Contabilidade', 'Outros'], 'request_quote'],
    ['Impostos, Taxas e Etc', '#ef4444', null, ['IOF', 'Juros', 'Outros'], 'receipt_long'],
    ['Informática', '#3b82f6', 'empresa', ['Assinaturas', 'Implementação Sistema', 'Manutenção', 'Outros'], 'computer'],
    ['Moradia/Família', '#a855f7', 'pessoal', ['Alimentação', 'Assinaturas', 'Luz', 'Mercado', 'Saídas Família', 'Saúde', 'Telefones', 'Água', 'Outros'], 'home'],
    ['Pagamentos Fornecedores', '#0ea5e9', 'empresa', ['AJEL', 'Bel Energy', 'CREA', 'Dinamins', 'Ecori', 'Transol', 'Outros'], 'inventory_2'],
    // um item por pessoa, com o primeiro nome: o site reconhece sozinho o Pix para ela
    ['Pagamentos Funcionários', '#e11d48', 'empresa', ['Alfredo', 'Elizomar', 'Gilbert', 'Iogo', 'Italo', 'Ivone', 'Outros'], 'badge'],
    ['Pró-Labore', '#84cc16', 'pessoal', ['Consórcios', 'IPTU', 'Investimento', 'Lazer', 'Reserva', 'Outros'], 'account_balance_wallet'],
    ['Transporte', '#78716c', null, ['Combustível', 'IPVA', 'Manutenção Veículo', 'Seguro', 'Outros'], 'directions_car'],
    ['Viagens', '#f59e0b', null, ['Alimentação', 'Combustível', 'Compras', 'Lazer', 'Outros'], 'flight'],
    ['Outros', '#94a3b8', null, [], 'more_horiz'],
  ],
  receita: [
    ['Serviço', '#22c55e', 'empresa', ['Consultoria', 'Contrato de Manutenção', 'Instalação', 'Manutenção', 'Visita Técnica', 'Outros'], 'engineering'],
    ['Locação', '#d946ef', null, ['Outros'], 'real_estate_agent'],
    ['Rendimentos', '#06b6d4', null, [], 'savings'],
    ['Outros', '#64748b', null, [], 'more_horiz'],
  ],
};

/* ------------------------------------------------------------ modelo de contas e cartões
   As mesmas contas dos extratos da família. Os nomes são os que a importação sugere,
   então ela reconhece estas contas sozinha. subtipo 'empresa' = gastos contam como empresa. */
export const MODELO_CONTAS = [
  { nome: 'Santander pessoal', tipo: 'debito', subtipo: 'corrente', banco: 'Santander' },
  { nome: 'Santander empresa', tipo: 'debito', subtipo: 'empresa', banco: 'Santander' },
  { nome: 'Cartão Santander pessoal', tipo: 'credito', subtipo: null, banco: 'Santander' },
  { nome: 'Cartão Santander empresa', tipo: 'credito', subtipo: 'empresa', banco: 'Santander' },
];

/* Outras grafias do mesmo nome que aparecem nos extratos (o banco corta e abrevia os nomes). */
const APELIDOS = {
  crea: ['conselho regional de eng'],
  dinamins: ['dynamis', 'dinamis'],
  gilbert: ['gilberth'],
};

/* Nomes de subcategoria que são assunto (não pessoa/loja): não procuramos esses na descrição. */
const NOMES_GENERICOS = new Set(`outros outras alimentacao combustivel hospedagem impostos manutencao veiculo pedagio
  contabilidade iof juros assinaturas implementacao sistema luz mercado saidas familia saude telefones agua
  consorcios iptu investimento lazer reserva ipva seguro compras presentes tecnologia vestuario`.split(/\s+/).filter(Boolean));

/* ------------------------------------------------------------ palavras do banco
   [expressão (sobre a descrição normalizada), alvo, certeza?]. O alvo é uma lista de caminhos
   "Categoria > Subcategoria" em ordem de preferência; pode ser diferente para pessoal e empresa.
   Os caminhos antigos (Tarifas bancárias, Mercado...) ficam no fim para quem usa as categorias sugeridas. */
const PALAVRAS = [
  [/\biof\b/, ['Impostos, Taxas e Etc > IOF', 'Tarifas bancárias'], true],
  [/juros saldo|juros (de )?(mora|atraso|cheque)|encargos|\bjuros\b/, ['Impostos, Taxas e Etc > Juros', 'Tarifas bancárias'], true],
  [/\btarifa|seguro cheque|pacote de servicos|mensalidade pacote|cesta de servicos|anuidade/, ['Impostos, Taxas e Etc > Outros', 'Tarifas bancárias'], true],
  // "DAS" só com contexto de imposto: sozinho é só "das" ("REI DAS JOIAS", "CASA DAS TINTAS")
  [/\bdarf\b|simples nacional|\b(pgto|pagto|pagamento|guia|boleto)\.? (do )?das\b|\bdas (mei|simples)\b|receita federal|ministerio da fazenda|sefaz|secretaria da fazenda|\biss\b|\binss\b|\bgps\b|municipio de|prefeitura|detran|departamento estadual/,
    { empresa: ['Despesas de Instalação > Impostos', 'Impostos, Taxas e Etc > Outros', 'Impostos e taxas'], pessoal: ['Impostos, Taxas e Etc > Outros', 'Impostos e taxas'] }, false],
  [/\bipva\b/, ['Transporte > IPVA', 'Impostos e taxas'], true],
  [/\biptu\b/, ['Pró-Labore > IPTU', 'Impostos e taxas'], true],
  [/consorcio|embracon/, ['Pró-Labore > Consórcios'], false],
  [/capitalizacao/, ['Pró-Labore > Investimento', 'Pró-Labore > Reserva'], false],
  [/conselho regional de eng|\bcrea\b/, ['Pagamentos Fornecedores > CREA', 'Impostos e taxas'], true],
  [/contabil/, ['Honorários > Contabilidade'], false],
  [/equatorial|energia|\benel\b|cemig|copel|\bcelg\b|neoenergia/, ['Moradia/Família > Luz', 'Luz, água e gás'], false],
  [/saneago|agua e esgoto|sabesp|copasa|saneamento/, ['Moradia/Família > Água', 'Luz, água e gás'], false],
  [/telefon|\btim\b|timfixo|\bvivo\b|\bclaro\b|\boi\b|celular|internet|fibra/, ['Moradia/Família > Telefones', 'Telefone e internet'], false],
  // Antes do supermercado: "MERCADO*MERCADOLIVRE" e "MERCADO*LOJA" são do Mercado Livre/Mercado Pago, não supermercado
  [/mercado ?livre|mercadolivre|mercado ?pago|\bmercado\s?\*/, ['Compras > Outros', 'Compras'], false],
  [/supermerc|sendas|assai|atacad|carrefour|cencosud|hipermerc|mercearia|hortifr|acougue|casa de carne|\bmercado\b|comercio atacadista/, ['Moradia/Família > Mercado', 'Mercado'], false],
  [/panificadora|\bpanif|padaria|lanchon|lanches|restaurant|ifood|\bifd\b|bar e lanch|pizzar|churrasc|marmit|pamonh|sorvet|\bcafe\b|cafeteria|\bfood\b|99food|acai|espetinho|jantinha|delicias|\bbob ?s\b/,
    { empresa: ['Despesas de Instalação > Alimentação', 'Restaurantes e lanches'], pessoal: ['Moradia/Família > Alimentação', 'Restaurantes e lanches'] }, false],
  [/posto|combust|ipiranga|\bshell\b|petrobras|petro|br mania|gasolina|diesel/,
    { empresa: ['Despesas de Instalação > Combustível', 'Transporte > Combustível', 'Combustível'], pessoal: ['Transporte > Combustível', 'Combustível'] }, false],
  [/pedagio|sem parar|conectcar|veloe|move mais|concessionaria|autopass/,
    { empresa: ['Despesas de Instalação > Pedágio', 'Transporte > Outros'], pessoal: ['Transporte > Outros', 'Viagens > Outros'] }, false],
  [/\bhotel\b|pousada|hosped|airbnb|booking/,
    { empresa: ['Despesas de Instalação > Hospedagem', 'Viagens > Outros'], pessoal: ['Viagens > Outros'] }, false],
  [/\buber\b|uberrides|\b99\s?(app|pop|taxi)\b|\btaxi\b|cabify|sitpass|\bmetro\b/, ['Transporte > Outros'], false],
  [/mecanic|auto ?pecas|auto ?center|pneu|borrachar|oficina|retifica|funilaria|lava jato|\bwash\b/,
    { empresa: ['Despesas de Instalação > Manutenção Veículo', 'Transporte > Manutenção Veículo'], pessoal: ['Transporte > Manutenção Veículo', 'Manutenção e serviços'] }, false],
  [/porto seguro|azul seguro|tokio marine|allianz|mapfre|hdi seguros|bradesco seguros|\bseguro\b/, ['Transporte > Seguro'], false],
  [/farmac|\bdrog|drogasil|\braia\b|pague menos|clinica|hospital|laborat|odonto|unimed/, ['Moradia/Família > Saúde', 'Saúde e farmácia'], false],
  [/netflix|spotify|melimais|prime video|amazon prime|kindle unl|disney|youtube|google one|icloud|apple\.com|apple com ?\/? ?bill|globoplay|deezer|hbo|max\.com/, ['Moradia/Família > Assinaturas', 'Assinaturas'], false],
  [/microsoft|adobe|google workspace|gsuite|canva|dropbox|hostinger|hostgator|registro\.br|github/, ['Informática > Assinaturas', 'Assinaturas'], false],
  [/arquidiocese|diocese|paroquia|igreja|dizimo|santuario/, ['Moradia/Família > Outros', 'Outros'], false],
  [/materiais eletricos|material eletrico|eletricos|eletrica|ferrag|ferrament|parafus|material de constr|leroy merlin|solar\b|irrig/, { empresa: ['Pagamentos Fornecedores > Outros', 'Fornecedores'], pessoal: ['Compras > Outros', 'Compras'] }, false],
  [/decolar|latam|\bgol linhas|voeazul|azul linhas|smiles|123 ?milhas|localiza|movida|\bunidas\b|maxmilhas|hurb/, ['Viagens > Outros'], false],
  [/joias|joalher|vivara|pandora|boticario|\bnatura\b|presente|floricultura/, ['Compras > Presentes', 'Compras'], false],
  [/\bdell\b|kabum|samsung|apple store|eletronic|informatica|celulares|pichau|terabyte|positivo/, ['Compras > Tecnologia', 'Compras'], false],
  [/puma|olympikus|centauro|netshoes|\bnike\b|adidas|sapato|calcados|enxova|outlet|\bmodas?\b|lofty/, ['Compras > Vestuário', 'Compras'], false],
  [/renner|riachuelo|\bc ?& ?a\b|\bcea\b|zara|hering|calcad|roupa|confec|pernambucanas|\blevis\b|dress to/, ['Compras > Vestuário', 'Compras'], false],
  [/magazine|americanas|shopee|mercado ?livre|mercadolivre|amazon|aliexpress|shein|casas bahia/, ['Compras > Outros', 'Compras'], false],
  [/pagamento cartao|fatura|cartao credito|fat\.? ?cartao/, ['Cartões de crédito', 'Fatura do cartão (sem detalhe)'], true],
];
const PALAVRAS_RECEITA = [
  [/remuneracao|rendimento|juros sobre|\bcdb\b|resgate cdb/, ['Rendimentos'], true],
  [/estorno|devolucao|reembolso|ressarc/, ['Reembolsos e estornos', 'Outros'], true],
  [/cashback/, ['Rendimentos', 'Outros'], true],
  [/aluguel|locacao/, ['Locação > Outros', 'Locação'], false],
];

const norm = (s) => normDesc(s).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** "Categoria > Subcategoria" de uma classe (com os nomes normalizados). */
function caminhoDe(c, porId) {
  const pai = c.pai_id ? porId.get(c.pai_id) : null;
  return pai ? `${norm(pai.nome)} > ${norm(c.nome)}` : norm(c.nome);
}

/**
 * Monta o classificador para os dados atuais. Fica barato chamar sugerir() milhares de vezes
 * (importação de um ano inteiro de extratos).
 */
export function criarClassificador({ classes = [], regras = [], lancamentos = [] }) {
  const ativas = classes.filter((c) => c.ativo !== false);
  const porId = new Map(classes.map((c) => [c.id, c]));
  const tipoDe = (c) => (c?.tipo === 'receita' ? 'receita' : 'despesa');
  const ladoPadrao = (c) => c?.escopo_padrao || (c?.pai_id ? porId.get(c.pai_id)?.escopo_padrao : null) || null;

  // caminho → classe, por tipo ("moradia familia > luz", "mercado")
  const porCaminho = { despesa: new Map(), receita: new Map() };
  for (const c of ativas) porCaminho[tipoDe(c)].set(caminhoDe(c, porId), c);

  // Histórico: base da descrição → contagem de (classe, lado) já usados
  const historico = { despesa: new Map(), receita: new Map() };
  const parecidos = { despesa: [], receita: [] };
  for (const l of lancamentos) {
    const c = l.classe_id && porId.get(l.classe_id);
    if (!c || c.ativo === false) continue;
    const t = tipoDe(c);
    const base = textoBase(l.descricao);
    if (base) {
      const m = historico[t].get(base) || new Map();
      const k = `${c.id}|${l.escopo || ''}`;
      m.set(k, (m.get(k) || 0) + 1);
      historico[t].set(base, m);
    }
    parecidos[t].push({ chave: palavrasChave(l.descricao), classe: c, escopo: l.escopo });
  }

  // Nomes de subcategoria/categoria que identificam pessoa ou loja (Italo, AJEL, Transol...)
  const nomes = { despesa: [], receita: [] };
  const contagemNome = new Map();
  // só subcategorias: nome de categoria principal é assunto ("Transporte", "Viagens"), não pessoa/loja
  for (const c of ativas.filter((x) => x.pai_id)) {
    const n = norm(c.nome);
    if (n.length < 3 || NOMES_GENERICOS.has(n) || n.split(' ').every((p) => NOMES_GENERICOS.has(p))) continue;
    const k = `${tipoDe(c)}|${n}`;
    contagemNome.set(k, (contagemNome.get(k) || 0) + 1);
  }
  for (const c of ativas.filter((x) => x.pai_id)) {
    const n = norm(c.nome);
    if (contagemNome.get(`${tipoDe(c)}|${n}`) !== 1) continue; // nome repetido (ex.: "Outros") não identifica
    const formas = [n, ...(APELIDOS[n] || [])];
    nomes[tipoDe(c)].push({ classe: c, formas });
  }
  const temNome = (texto, forma) => {
    // palavra inteira; aceita uma letra a mais no fim de nomes longos ("roberto" ≈ "robertoa"), sem confundir nomes curtos
    if (forma.includes(' ')) return ` ${texto} `.includes(` ${forma} `) || texto.includes(forma);
    return texto.split(' ').some((p) => p === forma || (forma.length >= 6 && p.length === forma.length + 1 && p.startsWith(forma)));
  };

  /** Classe pelo caminho, a mais específica que existir ("A > B" → "A > B", senão "A"). */
  // Procura só entre as categorias do tipo pedido: "Outros" existe em gasto e em receita.
  function resolver(caminhos, tipo = 'despesa') {
    const mapa = porCaminho[tipo];
    for (const cam of caminhos) {
      const [pai, filho] = cam.split(' > ').map(norm);
      if (filho && mapa.has(`${pai} > ${filho}`)) return mapa.get(`${pai} > ${filho}`);
      if (!filho && mapa.has(pai)) return mapa.get(pai);
    }
    // segunda volta: aceita só a categoria principal do primeiro caminho que existir
    for (const cam of caminhos) {
      const pai = norm(cam.split(' > ')[0]);
      if (mapa.has(pai)) return mapa.get(pai);
    }
    return null;
  }

  /**
   * Sugere categoria e lado.
   * tipo: 'despesa' | 'receita' · escopoConta: lado padrão da conta (conta empresa → 'empresa')
   * Devolve { classe_id, escopo, por, certeza } — certeza true = pode aplicar sozinho.
   */
  function sugerir(descricao, { tipo = 'despesa', escopoConta = 'pessoal' } = {}) {
    const lado = (c, ladoEscolhido) => ladoEscolhido || ladoPadrao(c) || escopoConta || 'pessoal';
    const ok = (c) => c && c.ativo !== false && tipoDe(c) === tipo;
    const n = normDesc(descricao);
    const texto = norm(descricao);

    // 1) regra
    const r = regraPara(descricao, regras.filter((x) => ok(porId.get(x.classe_id))));
    if (r) { const c = porId.get(r.classe_id); return { classe_id: c.id, escopo: lado(c, r.escopo), por: 'regra', certeza: true }; }

    // 2) mesma descrição já classificada
    const base = textoBase(descricao);
    const h = base && historico[tipo].get(base);
    if (h) {
      const ordem = [...h.entries()].sort((a, b) => b[1] - a[1]);
      const [k, qtd] = ordem[0];
      const [id, esc] = k.split('|');
      const c = porId.get(id);
      const classesDiferentes = new Set(ordem.map(([x]) => x.split('|')[0])).size;
      if (ok(c)) return { classe_id: c.id, escopo: esc || lado(c), por: 'historico', certeza: classesDiferentes === 1 || qtd >= 3 };
    }

    // 3) nome de subcategoria (pessoa, fornecedor) dentro da descrição
    const achados = nomes[tipo].filter((x) => x.formas.some((f) => temNome(texto, f)));
    if (achados.length === 1) {
      const c = achados[0].classe;
      return { classe_id: c.id, escopo: lado(c), por: 'nome', certeza: true };
    }

    // 4) parecida (mesma loja/pessoa, com outro final)
    const chave = palavrasChave(descricao);
    if (chave.length && chave[0].length >= 4) {
      const lista = parecidos[tipo];
      for (let i = lista.length - 1; i >= 0; i--) {
        if (mesmaLoja(chave, lista[i].chave)) {
          const c = lista[i].classe;
          return { classe_id: c.id, escopo: lista[i].escopo || lado(c), por: 'parecido', certeza: false };
        }
      }
    }

    // 5) palavras do banco
    for (const [re, alvo, certo] of tipo === 'receita' ? PALAVRAS_RECEITA : PALAVRAS) {
      if (!re.test(n)) continue;
      const caminhos = Array.isArray(alvo) ? alvo : (alvo[escopoConta] || alvo.pessoal);
      const c = resolver(caminhos, tipo);
      if (ok(c)) return { classe_id: c.id, escopo: lado(c), por: 'palavra', certeza: !!certo };
    }
    // 6) dinheiro que entra na conta da empresa costuma ser de cliente (só sugestão)
    if (tipo === 'receita' && escopoConta === 'empresa') {
      const c = resolver(['Serviço > Outros', 'Serviço', 'Clientes e serviços'], 'receita');
      if (ok(c)) return { classe_id: c.id, escopo: 'empresa', por: 'palavra', certeza: false };
    }
    return { classe_id: null, escopo: escopoConta || 'pessoal', por: null, certeza: false };
  }

  return { sugerir };
}
