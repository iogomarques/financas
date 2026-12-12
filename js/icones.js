// Ícones e cores que dá para escolher para uma categoria (as subcategorias herdam os dois).
// Os nomes são do Material Symbols; cada um precisa estar também na lista "icon_names" do index.html.

/** [grupo, [[ícone, nome em português para a busca], ...]] */
export const GRUPOS_ICONES = [
  ['Casa e família', [
    ['home', 'casa moradia'], ['family_restroom', 'família'], ['child_care', 'filhos criança bebê'], ['pets', 'pet animal'],
    ['chair', 'móveis'], ['cleaning_services', 'limpeza faxina'], ['local_laundry_service', 'lavanderia'], ['bed', 'quarto cama'],
    ['yard', 'jardim'], ['celebration', 'festa comemoração'], ['church', 'igreja dízimo'], ['volunteer_activism', 'doação ajuda'],
  ]],
  ['Contas da casa', [
    ['bolt', 'luz energia'], ['water_drop', 'água'], ['wifi', 'internet'], ['phone_iphone', 'telefone celular'],
    ['local_fire_department', 'gás'], ['tv', 'tv televisão'], ['router', 'roteador internet'], ['subscriptions', 'assinaturas streaming'],
  ]],
  ['Alimentação', [
    ['restaurant', 'restaurante comida'], ['shopping_cart', 'mercado supermercado'], ['local_cafe', 'café'], ['bakery_dining', 'padaria pão'],
    ['lunch_dining', 'lanche hambúrguer'], ['local_pizza', 'pizza'], ['local_bar', 'bar bebida'], ['icecream', 'sorvete doce'],
    ['set_meal', 'refeição marmita'], ['liquor', 'bebidas'],
  ]],
  ['Transporte', [
    ['directions_car', 'carro veículo'], ['local_gas_station', 'combustível posto'], ['two_wheeler', 'moto'], ['local_taxi', 'táxi uber'],
    ['directions_bus', 'ônibus'], ['local_parking', 'estacionamento'], ['car_repair', 'mecânico manutenção carro'], ['toll', 'pedágio'],
    ['local_shipping', 'frete caminhão'], ['train', 'trem metrô'],
  ]],
  ['Saúde e bem-estar', [
    ['medical_services', 'saúde médico'], ['local_pharmacy', 'farmácia remédio'], ['health_and_safety', 'plano de saúde seguro'],
    ['fitness_center', 'academia'], ['spa', 'beleza estética'], ['psychology', 'terapia psicólogo'], ['vaccines', 'vacina exame'],
    ['dentistry', 'dentista'],
  ]],
  ['Compras', [
    ['shopping_bag', 'compras'], ['checkroom', 'roupas vestuário'], ['redeem', 'presentes'], ['devices', 'eletrônicos tecnologia'],
    ['smartphone', 'celular aparelho'], ['computer', 'computador informática'], ['diamond', 'joias'], ['storefront', 'loja'],
  ]],
  ['Trabalho e empresa', [
    ['work', 'trabalho'], ['business_center', 'empresa negócios'], ['badge', 'funcionários salário'], ['engineering', 'serviço técnico'],
    ['construction', 'obra construção'], ['handyman', 'manutenção reparo'], ['build', 'ferramentas'], ['solar_power', 'energia solar instalação'],
    ['electrical_services', 'elétrica'], ['inventory_2', 'fornecedores estoque'], ['groups', 'equipe pessoas'], ['support_agent', 'atendimento'],
    ['receipt_long', 'impostos notas taxas'], ['request_quote', 'honorários orçamento'], ['description', 'documentos contrato'], ['gavel', 'jurídico advogado'],
    ['account_balance', 'banco governo'], ['sell', 'vendas'],
  ]],
  ['Lazer e viagens', [
    ['flight', 'viagem avião'], ['luggage', 'mala viagem'], ['hotel', 'hotel hospedagem'], ['beach_access', 'praia férias'],
    ['attractions', 'lazer passeio'], ['sports_soccer', 'esporte futebol'], ['sports_esports', 'jogos games'], ['movie', 'cinema filme'],
    ['music_note', 'música show'], ['park', 'parque'], ['pool', 'piscina clube'],
  ]],
  ['Educação', [
    ['school', 'escola educação'], ['menu_book', 'livros'], ['auto_stories', 'curso estudo'], ['science', 'ciência'],
  ]],
  ['Dinheiro', [
    ['payments', 'pagamentos dinheiro'], ['credit_card', 'cartão de crédito fatura'], ['savings', 'poupança rendimentos'],
    ['account_balance_wallet', 'carteira pró-labore'], ['attach_money', 'dinheiro'], ['paid', 'pago recebido'],
    ['currency_exchange', 'câmbio cashback'], ['trending_up', 'investimentos'], ['percent', 'juros taxa'],
    ['real_estate_agent', 'aluguel locação imóvel'], ['more_horiz', 'outros'],
  ]],
];
export const TODOS_ICONES = GRUPOS_ICONES.flatMap(([, ls]) => ls.map(([n]) => n));

/** Paleta: uma cor por categoria principal (não se repete entre categorias). */
export const CORES_CATEGORIA = [
  '#ef4444', '#f43f5e', '#e11d48', '#be185d', '#ec4899', '#d946ef', '#a855f7', '#8b5cf6', '#7c3aed', '#6366f1',
  '#1d4ed8', '#3b82f6', '#0ea5e9', '#06b6d4', '#14b8a6', '#0f766e', '#10b981', '#22c55e', '#15803d', '#84cc16',
  '#4d7c0f', '#eab308', '#a16207', '#f59e0b', '#f97316', '#b45309', '#9f1239', '#78716c', '#64748b', '#94a3b8',
];
