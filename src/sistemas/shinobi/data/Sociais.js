// Testes sociais (Livro Básico, págs. 54–56).
// Precisão = Carisma ou Manipulação + metade (arredondada para cima) do atributo ou perícia pedido.

export const TESTES_SOCIAIS = [
  {
    key: 'atuacao', nome: 'Atuação', base: 'carisma', meio: { tipo: 'pericia', key: 'arte', rotulo: 'Arte' }, pagina: 54,
    resumo: 'Impressionar uma plateia com arte que você conhece. Dif 12 performance rotineira, 20 grande atuação, 28 espetáculo inesquecível.',
  },
  {
    key: 'barganhar', nome: 'Barganha', base: 'carisma', meio: { tipo: 'atributo', key: 'percepcao', rotulo: 'Percepção' }, pagina: 55,
    resumo: 'Resistido contra a Barganha do negociante. Ganhou: preço muda 10% a seu favor (20% se ganhar por 8+). Perdeu por 4+: ele não negocia com você por uma semana.',
  },
  {
    key: 'obter', nome: 'Obter Informação', base: 'carisma', meio: { tipo: 'atributo', key: 'inteligencia', rotulo: 'Inteligência' }, pagina: 56,
    resumo: 'Um dia inteiro ouvindo rumores. Dif 8 informação geral (300 Ryos), 12 específica (500), 16 restrita (900), 20 protegida.',
  },
  {
    key: 'intimidar', nome: 'Intimidação', base: 'manipulacao', meio: { tipo: 'atributo', key: 'percepcao', rotulo: 'Percepção' }, pagina: 55,
    resumo: 'Resistido contra a Inteligência do alvo. Sucesso: ele obedece na sua presença e por mais 1d8×10 minutos, depois fica inamistoso. Falhou por 4+: ele faz o oposto.',
  },
  {
    key: 'blefar', nome: 'Blefar', base: 'manipulacao', meio: { tipo: 'atributo', key: 'inteligencia', rotulo: 'Inteligência' }, pagina: 55,
    resumo: 'Ação padrão, resistido contra a Inteligência do alvo. Dif −4 se ele quer acreditar, +4 difícil, +8 muito difícil, +16 fantástico. Pode usar Carisma (+3 inamistoso, +6 hostil, −3 amistoso, −6 prestativo).',
  },
  {
    key: 'mudar', nome: 'Mudar Atitude', base: 'manipulacao', meio: { tipo: 'atributo', key: 'percepcao', rotulo: 'Percepção' }, pagina: 54,
    resumo: 'Resistido contra a Inteligência do alvo; 1 minuto (ou ação completa com −8). Muda a atitude 1 passo (Hostil, Inamistoso, Indiferente, Amistoso, Prestativo), 1 vez por dia. Falhou por 4+: vai para o lado contrário. Com Carisma, só para melhorar.',
  },
];

const metadeParaCima = (v) => Math.ceil(Number(v || 0) / 2);

/** Precisão de cada teste social: { atuacao: 3, ... }. */
export function valoresSociais({ social = {}, attributes = {}, pericias = {} }) {
  return Object.fromEntries(TESTES_SOCIAIS.map((t) => {
    const metade = t.meio.tipo === 'pericia' ? metadeParaCima(pericias[t.meio.key]) : metadeParaCima(attributes[t.meio.key]);
    return [t.key, Number(social[t.base] || 0) + metade];
  }));
}
