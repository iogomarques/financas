// Importação de vários extratos de uma vez (lógica, sem tela).
// A tela fica em app.js (abrirImportacaoLote); aqui ficam as decisões que dá para testar sozinhas:
//   • de qual conta é cada arquivo (pelo número da conta já visto em importações anteriores)
//   • arquivos repetidos (mesmo extrato salvo com dois nomes)
//   • transferências entre as próprias contas dentro do lote (sai de uma, entra na outra)
//   • saldo inicial de uma conta nova a partir do primeiro extrato

/**
 * Conta (categoria_id) que já recebeu extratos com este número.
 * A chave de cada movimentação importada guarda o número da conta: "h:data|valor|descrição|NÚMERO|n".
 */
export function contaPorNumero(numero, lancamentos) {
  if (!numero || numero === 'pdf' || numero === 'ofx' || numero === 'csv') return null;
  const marca = `|${numero}|`;
  const votos = new Map();
  for (const l of lancamentos) {
    if (!l.chave || !l.categoria_id || !l.chave.includes(marca)) continue;
    votos.set(l.categoria_id, (votos.get(l.categoria_id) || 0) + 1);
  }
  let melhor = null;
  for (const [id, n] of votos) if (!melhor || n > melhor.n) melhor = { id, n };
  return melhor?.id || null;
}

/** Para cada arquivo, o índice do arquivo anterior com exatamente as mesmas movimentações (ou -1). */
export function arquivosRepetidos(lidos) {
  const assinaturas = [];
  return lidos.map((x, i) => {
    if (!x.lido) { assinaturas.push(null); return -1; }
    const sig = `${x.lido.conta}#${x.lido.linhas.map((l) => l.chave || `${l.data}${l.valor}${l.descricao}`).sort().join('\n')}`;
    const igual = assinaturas.indexOf(sig);
    assinaturas.push(sig);
    return igual >= 0 && igual !== i ? igual : -1;
  });
}

const dias = (a, b) => Math.abs((new Date(`${a}T12:00:00`) - new Date(`${b}T12:00:00`)) / 86400000);

/**
 * Pares de transferência entre contas diferentes: mesmo valor, sentido oposto, até `maxDias` dias.
 * linhas: [{ ref, conta, data, valor (com sinal: saída < 0) }] — devolve Map ref → ref do par.
 * Prefere o par de data mais próxima; cada linha entra em um par só.
 */
export function parearTransferencias(linhas, maxDias = 3) {
  const pares = new Map();
  const entradas = linhas.filter((l) => l.valor > 0);
  const saidas = linhas.filter((l) => l.valor < 0).sort((a, b) => a.data.localeCompare(b.data));
  const porValor = new Map();
  for (const e of entradas) {
    const k = Math.abs(e.valor).toFixed(2);
    if (!porValor.has(k)) porValor.set(k, []);
    porValor.get(k).push(e);
  }
  for (const s of saidas) {
    const candidatas = (porValor.get(Math.abs(s.valor).toFixed(2)) || [])
      .filter((e) => !pares.has(e.ref) && e.conta !== s.conta && dias(e.data, s.data) <= maxDias)
      .sort((a, b) => dias(a.data, s.data) - dias(b.data, s.data));
    const e = candidatas[0];
    if (!e) continue;
    pares.set(s.ref, e.ref);
    pares.set(e.ref, s.ref);
  }
  return pares;
}

/**
 * Saldo da conta antes da primeira movimentação do lote: saldo final do arquivo mais antigo
 * menos as movimentações dele. Devolve { valor, desde } ou null (arquivo sem saldo).
 */
export function saldoInicialDe(lidosDaConta) {
  const comSaldo = lidosDaConta.filter((x) => x.lido?.saldoBanco && x.lido.linhas.length);
  if (!comSaldo.length) return null;
  const primeiro = comSaldo.sort((a, b) => primeiraData(a.lido).localeCompare(primeiraData(b.lido)))[0].lido;
  const ate = primeiro.saldoBanco.data || ultimaData(primeiro);
  const mov = primeiro.linhas.filter((l) => l.data <= ate).reduce((s, l) => s + l.valor, 0);
  return { valor: Math.round((primeiro.saldoBanco.valor - mov) * 100) / 100, desde: primeiraData(primeiro) };
}
export const primeiraData = (lido) => lido.linhas.map((l) => l.data).sort()[0] || '';
export const ultimaData = (lido) => lido.linhas.map((l) => l.data).sort().pop() || '';
