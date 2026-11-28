// =====================================================================
// Ficha em PDF (pedido do Gabriel, 27/11): preenche a "Ficha de Personagem"
// oficial do Naruto: Shinobi no Sho (versão 1, A4, 3 páginas) com os dados da
// ficha do site, para baixar, imprimir ou mandar para o Mestre.
// O modelo não tem campos de formulário: os valores são escritos por cima, nas
// posições medidas no próprio PDF (pontos, A4 = 595 × 842, y contado do TOPO).
// pdf-lib só é baixada quando alguém clica em "Baixar PDF" (site leve).
// =====================================================================

export const MODELO_FICHA_URL = '/fichas/Ficha-SnS.pdf';
const ALTURA = 841.89;
const TINTA = [0.08, 0.12, 0.38]; // azul-escuro de caneta, destaca do modelo impresso

// Fonte padrão do PDF (Helvetica) só tem letras do português: troca o resto.
const TROCAS = { ō: 'o', Ō: 'O', ū: 'u', Ū: 'U', ā: 'a', ē: 'e', ī: 'i', '—': '-', '–': '-', '…': '...', '“': '"', '”': '"', '‘': "'", '’': "'", '−': '-', '×': 'x', '→': '->', '·': '·' };
export function textoPdf(v) {
  if (v == null) return '';
  return String(v)
    .replace(/[ōŌūŪāēī—–…“”‘’−×→]/g, (c) => TROCAS[c] || c)
    .replace(/[^\x20-\x7E -ÿ]/g, '') // tira emoji, kanji e afins
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------- Posições (medidas no modelo) ----------------
const P1 = {
  nome: { x: 147, y: 132, w: 235, tam: 18, centro: true },
  topo: [
    // [campo, x, y]: valor na linha logo abaixo do rótulo
    ['cla', 291, 63], ['nivelShinobi', 376, 63], ['nc', 475, 63],
    ['idade', 291, 101], ['genero', 376, 101], ['vilaOrigem', 475, 101],
    ['vilaAtuante', 291, 140], ['tendencia', 376, 140], ['alturaPeso', 475, 140],
  ],
  atributos: { y: 252, xs: { forca: 69.5, destreza: 142.5, agilidade: 215.5, percepcao: 288.5, inteligencia: 361, vigor: 434, espirito: 507 } },
  vidaTotal: { x: 152, y: 312, w: 72, tam: 11, centro: true },
  vidaAtual: { x: 107, y: 349, tam: 22, centro: true },
  chakraTotal: { x: 145, y: 410, w: 86, tam: 11, centro: true },
  chakraAtual: { x: 107, y: 446, tam: 22, centro: true },
  iniciativa: { x: 297, y: 321, w: 28, tam: 13, centro: true },
  reacao: { x: 426.5, y: 321, w: 28, tam: 13, centro: true },
  deslocamento: { x: 556.5, y: 321, w: 28, tam: 11, centro: true },
  armaduraNome: { x: 272, y: 395, w: 110, tam: 7, centro: true },
  dureza: { x: 272, y: 412, tam: 16, centro: true },
  absorcao: { x: 272, y: 458, tam: 16, centro: true },
  carisma: { x: 403, y: 395, tam: 16, centro: true },
  manipulacao: { x: 521, y: 395, tam: 16, centro: true },
  sociais: [
    ['atuacao', 450, 415], ['intimidar', 568, 415],
    ['barganhar', 450, 437], ['blefar', 568, 437],
    ['obter', 450, 459], ['mudar', 568, 459],
  ],
  combate: { ys: [529, 550, 571, 596], cols: { total: 177, base: 224, atrib: 276.5, outro: 328 }, tampa: { x: 253, w: 47 } },
  pericias: {
    ordem: ['acrobacia', 'arte', 'atletismo', 'ciencias_naturais', 'concentracao', 'cultura', 'disfarces', 'escapar', 'furtividade',
      'lidar_animais', 'mecanismos', 'medicina', 'ocultismo', 'prestidigitacao', 'procurar', 'prontidao', 'rastrear', 'veneficio'],
    y0: 533, passo: 14.85, cols: { total: 460, pontos: 495, meio: 534, outro: 570 }, tampa: { x: 518, w: 32 },
  },
  anotacoes: { x: 26, y: 660, w: 314, linhas: 12, passo: 9.6, tam: 7.4 },
};

const P2 = {
  inventario: { y0: 64, passo: 21, linhas: 7, cols: [[18, 74], [93, 89], [183, 116], [300, 287]] },
  poderes: { y0: 268, passo: 23.25, linhas: 5, cols: [[18, 89], [108, 73], [182, 182]] },
  compUsados: { x: 547, y: 230, tam: 11, centro: true },
  ryos: { x: 527, y: 262, tam: 11, centro: true },
  pontosPoder: { x: 559, y: 330, tam: 12, centro: true },
  pontosGastos: { x: 559, y: 361, tam: 12, centro: true },
  aptidoes: { y0: 424, passo: 19, linhas: 6, cols: [[18, 121, 140, 66], [207, 121, 329, 64], [394, 121, 516, 66]], tampaGratuita: { x: 40, w: 80 } },
  calcJutsus: { y0: 586, passo: 19, linhas: 7, cols: [[18, 116], [135, 47], [183, 116], [300, 54], [355, 86], [442, 80], [523, 59]] },
  armados: { y0: 764, passo: 19, linhas: 4, cols: [[159, 86], [246, 37], [284, 81], [366, 53], [420, 52], [473, 47], [521, 61]] },
};

// Jutsus: 3 linhas × 3 colunas de quadros. Y de cada rótulo (topo) por linha de quadros.
const P3 = {
  xs: [42, 220, 398],
  linhas: [
    { nome: 57, acao: 72, alvo: 87, alcance: 99, duracao: 114, efeitos: 129, custo: 141, desc: 182 },
    { nome: 321, acao: 336, alvo: 349, alcance: 363, duracao: 378, efeitos: 390, custo: 405, desc: 446 },
    { nome: 582, acao: 598, alvo: 612, alcance: 627, duracao: 642, efeitos: 654, custo: 669, desc: 710 },
  ],
  // deslocamento x do valor depois de cada rótulo (a partir do x do quadro)
  dx: { nome: 30, acao: 30, nivel: 129, alvo: 29, dano: 107, alcance: 46, duracao: 47, efeitos: 39, custo: 86 },
  descPasso: 12.25, descLinhas: 10, descLarg: 158, larg: 162,
};

// ---------------- Escrever ----------------

function criaEscritor(pdf, fonte, negrito, rgb) {
  const cor = rgb(...TINTA);
  const larguraDe = (t, tam, f = fonte) => f.widthOfTextAtSize(t, tam);

  /** Escreve uma linha. y = linha de base contada do topo. Diminui a letra se não couber em w. */
  function linha(pagina, valor, { x, y, w = null, tam = 9, centro = false, forte = false, min = 5 }) {
    const t = textoPdf(valor);
    if (!t) return;
    const f = forte ? negrito : fonte;
    let s = tam;
    if (w) while (s > min && larguraDe(t, s, f) > w) s -= 0.25;
    let texto = t;
    if (w && larguraDe(texto, s, f) > w) { // ainda não coube: corta com "..."
      while (texto.length > 1 && larguraDe(`${texto}...`, s, f) > w) texto = texto.slice(0, -1);
      texto = `${texto}...`;
    }
    const lx = centro ? x - larguraDe(texto, s, f) / 2 : x;
    pagina.drawText(texto, { x: lx, y: ALTURA - y, size: s, font: f, color: cor });
  }

  /** Quebra o texto em linhas que cabem em w. */
  function quebrar(valor, w, tam) {
    const palavras = textoPdf(valor).split(' ').filter(Boolean);
    const out = [];
    let atual = '';
    palavras.forEach((p) => {
      const teste = atual ? `${atual} ${p}` : p;
      if (larguraDe(teste, tam) <= w) atual = teste;
      else { if (atual) out.push(atual); atual = p; }
    });
    if (atual) out.push(atual);
    return out;
  }

  /** Texto em várias linhas (até `linhas`); o que sobrar termina em "...". */
  function bloco(pagina, valor, { x, y, w, linhas, passo, tam }) {
    const ls = quebrar(valor, w, tam);
    ls.slice(0, linhas).forEach((l, i) => {
      const ultimo = i === linhas - 1 && ls.length > linhas;
      linha(pagina, ultimo ? `${l.replace(/\s*\S+$/, '')}...` : l, { x, y: y + i * passo, tam });
    });
    return ls.length > linhas;
  }

  /** Cobre a dica clara impressa (ex.: "FORÇA", "AGI", "GRATUITA") com a cor do fundo da linha. y = base. */
  function tampa(pagina, { x, y, w, cinza = false, desce = -0.8, h = 9.4 }) {
    const cor = cinza ? rgb(208 / 255, 201 / 255, 199 / 255) : rgb(1, 1, 1);
    pagina.drawRectangle({ x, y: ALTURA - y - desce, width: w, height: h, color: cor });
  }

  return { linha, bloco, tampa };
}

/**
 * Gera o PDF preenchido. `dados` vem de montarDadosFicha (CharacterSheet) e `modelo` são os bytes do PDF vazio.
 * Mais de 9 jutsus: a página de jutsus é repetida.
 */
export async function gerarFichaPdf(dados, modelo) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.load(modelo);
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const { linha, bloco, tampa } = criaEscritor(pdf, fonte, negrito, rgb);

  // Páginas extras de jutsus (cópias da página 3, antes de escrever).
  const jutsus = dados.jutsus || [];
  const paginasJutsu = Math.max(1, Math.ceil(jutsus.length / 9));
  for (let i = 1; i < paginasJutsu; i += 1) {
    const [copia] = await pdf.copyPages(pdf, [2]);
    pdf.addPage(copia);
  }
  const paginas = pdf.getPages();
  const [p1, p2] = paginas;

  // ---------- Página 1 ----------
  linha(p1, dados.nome, { ...P1.nome, forte: true });
  P1.topo.forEach(([campo, x, y]) => linha(p1, dados[campo], { x, y, w: 80, tam: 9 }));
  Object.entries(P1.atributos.xs).forEach(([k, x]) => linha(p1, dados.atributos?.[k], { x, y: P1.atributos.y, tam: 26, centro: true, forte: true }));
  linha(p1, dados.vidaTotal, P1.vidaTotal);
  linha(p1, dados.vidaAtual, { ...P1.vidaAtual, forte: true });
  linha(p1, dados.chakraTotal, P1.chakraTotal);
  linha(p1, dados.chakraAtual, { ...P1.chakraAtual, forte: true });
  linha(p1, dados.iniciativa, { ...P1.iniciativa, forte: true });
  linha(p1, dados.reacao, { ...P1.reacao, forte: true });
  linha(p1, dados.deslocamento, { ...P1.deslocamento, forte: true });
  linha(p1, dados.armadura?.nome, P1.armaduraNome);
  linha(p1, dados.armadura?.dureza, { ...P1.dureza, forte: true });
  linha(p1, dados.armadura?.absorcao, { ...P1.absorcao, forte: true });
  linha(p1, dados.carisma, { ...P1.carisma, forte: true });
  linha(p1, dados.manipulacao, { ...P1.manipulacao, forte: true });
  P1.sociais.forEach(([k, x, y]) => linha(p1, dados.sociais?.[k], { x, y, tam: 10, centro: true, forte: true }));

  ['cc', 'cd', 'esq', 'lm'].forEach((k, i) => {
    const c = dados.combate?.[k];
    if (!c) return;
    const y = P1.combate.ys[i];
    tampa(p1, { x: P1.combate.tampa.x, y, w: P1.combate.tampa.w, cinza: i % 2 === 0, desce: 1.6, h: 11.4 });
    linha(p1, c.total, { x: P1.combate.cols.total, y, tam: 10, centro: true, forte: true });
    linha(p1, c.base, { x: P1.combate.cols.base, y, tam: 9, centro: true });
    linha(p1, c.atrib, { x: P1.combate.cols.atrib, y, tam: 9, centro: true });
    if (c.outro) linha(p1, c.outro, { x: P1.combate.cols.outro, y, tam: 9, centro: true });
  });

  P1.pericias.ordem.forEach((k, i) => {
    const pe = dados.pericias?.[k];
    if (!pe) return;
    const y = P1.pericias.y0 + i * P1.pericias.passo;
    tampa(p1, { x: P1.pericias.tampa.x, y, w: P1.pericias.tampa.w, cinza: i % 2 === 0 });
    linha(p1, pe.total ?? '-', { x: P1.pericias.cols.total, y, tam: 9, centro: true, forte: true });
    linha(p1, pe.pontos, { x: P1.pericias.cols.pontos, y, tam: 8, centro: true });
    linha(p1, pe.meio, { x: P1.pericias.cols.meio, y, tam: 8, centro: true });
    if (pe.outro) linha(p1, pe.outro, { x: P1.pericias.cols.outro, y, tam: 8, centro: true });
  });

  bloco(p1, dados.anotacoes, { x: P1.anotacoes.x, y: P1.anotacoes.y, w: P1.anotacoes.w, linhas: P1.anotacoes.linhas, passo: P1.anotacoes.passo, tam: P1.anotacoes.tam });

  // ---------- Página 2 ----------
  const tabela = (pagina, lista, { y0, passo, linhas, cols }, tam = 8) => {
    (lista || []).slice(0, linhas).forEach((itens, i) => {
      const y = y0 + i * passo;
      cols.forEach(([x, w], j) => linha(pagina, itens[j], { x: x + 3, y, w: w - 6, tam }));
    });
  };
  tabela(p2, (dados.inventario || []).map((it) => [it.nome, it.qtd, it.comp, it.anot]), P2.inventario);
  tabela(p2, (dados.poderes || []).map((po) => [po.nome, po.nivel, po.efeitos]), P2.poderes);
  linha(p2, dados.compUsados, { ...P2.compUsados, forte: true });
  linha(p2, dados.ryos, { ...P2.ryos, forte: true });
  linha(p2, dados.pontosPoder, { ...P2.pontosPoder, forte: true });
  linha(p2, dados.pontosGastos, { ...P2.pontosGastos, forte: true });

  // Aptidões: 3 gratuitas na 1ª coluna, extras no resto (até 15).
  const ap = P2.aptidoes;
  (dados.aptidoes?.gratuitas || []).slice(0, 3).forEach((nome, i) => {
    const y = ap.y0 + i * ap.passo;
    tampa(p2, { x: ap.tampaGratuita.x, y, w: ap.tampaGratuita.w, desce: 4, h: 14 });
    linha(p2, nome, { x: ap.cols[0][0] + 3, y, w: ap.cols[0][1] - 6, tam: 8 });
    linha(p2, 'grátis', { x: ap.cols[0][2] + 3, y, w: ap.cols[0][3] - 6, tam: 7 });
  });
  const vagas = [];
  for (let i = 3; i < ap.linhas; i += 1) vagas.push([0, i]);
  for (let c = 1; c < 3; c += 1) for (let i = 0; i < ap.linhas; i += 1) vagas.push([c, i]);
  (dados.aptidoes?.extras || []).slice(0, vagas.length).forEach((e, k) => {
    const [c, i] = vagas[k];
    const y = ap.y0 + i * ap.passo;
    linha(p2, e.nome, { x: ap.cols[c][0] + 3, y, w: ap.cols[c][1] - 6, tam: 8 });
    linha(p2, e.pts, { x: ap.cols[c][2] + 3, y, w: ap.cols[c][3] - 6, tam: 8 });
  });

  tabela(p2, (dados.calcJutsus || []).map((j) => [j.nome, j.custo, j.nivel, j.dureza, j.danoElemental, j.bonus, j.danoBase]), P2.calcJutsus, 7.5);
  tabela(p2, (dados.armados || []).map((a) => [a.nome, a.dano, a.bonus, a.alcance, a.critico, a.dureza, a.danoBase]), P2.armados, 7.5);

  // ---------- Páginas de jutsus ----------
  jutsus.forEach((j, idx) => {
    const pagina = paginas[2 + Math.floor(idx / 9)];
    const pos = idx % 9;
    const lin = P3.linhas[Math.floor(pos / 3)];
    const x = P3.xs[pos % 3];
    const d = P3.dx;
    // Alvo e Efeitos ficam um pouco mais altos no modelo (a linha é mais alta).
    const base = (rot) => lin[rot] + (rot === 'alvo' || rot === 'efeitos' ? 5.6 : 6.6);
    linha(pagina, j.nome, { x: x + d.nome, y: base('nome'), w: P3.larg - d.nome, tam: 8, forte: true });
    linha(pagina, j.acao, { x: x + d.acao, y: base('acao'), w: 68, tam: 7.5 });
    linha(pagina, j.nivel, { x: x + d.nivel, y: base('acao'), w: 30, tam: 7.5 });
    linha(pagina, j.alvo, { x: x + d.alvo, y: base('alvo'), w: 46, tam: 7 });
    linha(pagina, j.dano, { x: x + d.dano, y: base('alvo'), w: P3.larg - d.dano, tam: 7.5 });
    linha(pagina, j.alcance, { x: x + d.alcance, y: base('alcance'), w: P3.larg - d.alcance, tam: 7.5 });
    linha(pagina, j.duracao, { x: x + d.duracao, y: base('duracao'), w: P3.larg - d.duracao, tam: 7.5 });
    linha(pagina, j.efeitos, { x: x + d.efeitos, y: base('efeitos'), w: P3.larg - d.efeitos, tam: 7 });
    linha(pagina, j.custo, { x: x + d.custo, y: base('custo'), w: P3.larg - d.custo, tam: 7.5 });
    bloco(pagina, j.descricao, { x: x + 2, y: lin.desc - 0.4, w: P3.descLarg, linhas: P3.descLinhas, passo: P3.descPasso, tam: 6.6 });
  });

  pdf.setTitle(`Ficha - ${textoPdf(dados.nome) || 'Personagem'}`);
  pdf.setCreator('Sessão Zero');
  return pdf.save();
}

/** Baixa o PDF no navegador. */
export async function baixarFichaPdf(dados) {
  const resp = await fetch(MODELO_FICHA_URL);
  if (!resp.ok) throw new Error('Não achei o modelo da ficha no site.');
  const bytes = await gerarFichaPdf(dados, await resp.arrayBuffer());
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ficha - ${textoPdf(dados.nome) || 'Personagem'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
