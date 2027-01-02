// =====================================================================
// 🧱 Peças 3D do cenário. Lista gerada junto com os modelos (Blender); não editar à mão.
//
// w e d: quantos blocos ocupa (largura e fundo, sem girar) · alt: altura em blocos
// m: metade do lado do quadrado que cabe a peça inteira vista de cima (fotos em /pecas/2d)
// bloqueia: não dá para atravessar · alto: também tapa a visão na névoa
// teto: some quando alguém está embaixo · chao: dá para pisar em cima
// luz: [raio em blocos, cor] · fx: efeito do canvas/PropFx.js
// =====================================================================

export const CATEGORIAS_PECAS = [
  { key: 'natureza', label: '🌳 Natureza' },
  { key: 'vila', label: '🏮 Vila' },
  { key: 'construcao', label: '🏠 Construção' },
  { key: 'interior', label: '🪑 Interior' },
  { key: 'treino', label: '🎯 Treino' },
  { key: 'luz', label: '🔥 Fogo' },
];

export const PECAS = [
  { key: 'arvore', nome: 'Árvore', cat: 'natureza', w: 1, d: 1, alt: 4.48, m: 2.02, bloqueia: true, alto: true, fx: 'folhas' },
  { key: 'arvore_larga', nome: 'Árvore larga', cat: 'natureza', w: 1, d: 1, alt: 5.03, m: 2.72, bloqueia: true, alto: true },
  { key: 'pinheiro', nome: 'Pinheiro', cat: 'natureza', w: 1, d: 1, alt: 5.05, m: 1.56, bloqueia: true, alto: true },
  { key: 'sakura', nome: 'Cerejeira', cat: 'natureza', w: 1, d: 1, alt: 4.09, m: 2.33, bloqueia: true, alto: true, fx: 'sakura' },
  { key: 'bordo', nome: 'Bordo vermelho', cat: 'natureza', w: 1, d: 1, alt: 3.74, m: 1.86, bloqueia: true, alto: true },
  { key: 'arbusto', nome: 'Arbusto', cat: 'natureza', w: 1, d: 1, alt: 0.87, m: 0.86 },
  { key: 'flores', nome: 'Flores', cat: 'natureza', w: 1, d: 1, alt: 0.54, m: 0.62 },
  { key: 'mato', nome: 'Mato alto', cat: 'natureza', w: 1, d: 1, alt: 0.86, m: 0.67 },
  { key: 'bambu', nome: 'Bambuzal', cat: 'natureza', w: 1, d: 1, alt: 4.44, m: 1.2, bloqueia: true, alto: true },
  { key: 'pedra', nome: 'Pedra grande', cat: 'natureza', w: 1, d: 1, alt: 0.8, m: 0.74, bloqueia: true },
  { key: 'rocha', nome: 'Rochedo', cat: 'natureza', w: 2, d: 2, alt: 1.92, m: 1.27, bloqueia: true, alto: true },
  { key: 'pedras', nome: 'Pedrinhas', cat: 'natureza', w: 1, d: 1, alt: 0.27, m: 0.46 },
  { key: 'toco', nome: 'Toco', cat: 'natureza', w: 1, d: 1, alt: 0.5, m: 0.66, bloqueia: true },
  { key: 'tronco_caido', nome: 'Tronco caído', cat: 'natureza', w: 2, d: 1, alt: 0.77, m: 1.04, bloqueia: true },
  { key: 'banco', nome: 'Banco', cat: 'vila', w: 2, d: 1, alt: 0.47, m: 0.87, bloqueia: true },
  { key: 'caixotes', nome: 'Caixotes', cat: 'vila', w: 1, d: 1, alt: 1.0, m: 0.6, bloqueia: true },
  { key: 'bau', nome: 'Baú', cat: 'vila', w: 1, d: 1, alt: 0.56, m: 0.45, bloqueia: true },
  { key: 'barril', nome: 'Barril', cat: 'vila', w: 1, d: 1, alt: 0.8, m: 0.36, bloqueia: true },
  { key: 'barril_agua', nome: 'Barril com água', cat: 'vila', w: 1, d: 1, alt: 0.82, m: 0.36, bloqueia: true },
  { key: 'carroca', nome: 'Carroça', cat: 'vila', w: 2, d: 1, alt: 0.97, m: 1.33, bloqueia: true },
  { key: 'placa', nome: 'Placa', cat: 'vila', w: 1, d: 1, alt: 1.15, m: 0.49 },
  { key: 'cerca', nome: 'Cerca', cat: 'vila', w: 2, d: 1, alt: 0.86, m: 1.08, bloqueia: true },
  { key: 'poco', nome: 'Poço', cat: 'vila', w: 2, d: 2, alt: 2.39, m: 0.87, bloqueia: true },
  { key: 'torii', nome: 'Portão torii', cat: 'vila', w: 4, d: 1, alt: 3.73, m: 2.07 },
  { key: 'lanterna_pedra', nome: 'Lanterna de pedra', cat: 'vila', w: 1, d: 1, alt: 1.53, m: 0.48, bloqueia: true, luz: [3, '#ffc47a'], fx: 'brasa' },
  { key: 'lanterna_papel', nome: 'Lanterna de papel', cat: 'vila', w: 1, d: 1, alt: 2.2, m: 0.57, bloqueia: true, luz: [3.5, '#ffb066'] },
  { key: 'varal_lanternas', nome: 'Varal de lanternas', cat: 'vila', w: 4, d: 1, alt: 2.6, m: 2.03, luz: [4.5, '#ffb066'] },
  { key: 'poste', nome: 'Poste com luz', cat: 'vila', w: 1, d: 1, alt: 3.1, m: 0.69, bloqueia: true, luz: [4.5, '#ffd27a'] },
  { key: 'estandarte', nome: 'Estandarte', cat: 'vila', w: 1, d: 1, alt: 2.5, m: 0.48 },
  { key: 'ponte', nome: 'Ponte de madeira', cat: 'vila', w: 3, d: 2, alt: 0.72, m: 1.58, chao: true },
  { key: 'memorial', nome: 'Pedra memorial', cat: 'vila', w: 2, d: 2, alt: 1.9, m: 1.19, bloqueia: true, alto: true },
  { key: 'barraca', nome: 'Barraca de ramen', cat: 'vila', w: 4, d: 2, alt: 3.1, m: 2.31, bloqueia: true, alto: true, luz: [4, '#ffcf8a'], fx: 'fumaca' },
  { key: 'chamine', nome: 'Chaminé', cat: 'vila', w: 1, d: 1, alt: 2.05, m: 0.41, bloqueia: true, fx: 'fumaca' },
  { key: 'fogueira', nome: 'Fogueira', cat: 'luz', w: 1, d: 1, alt: 0.43, m: 0.55, bloqueia: true, luz: [5, '#ff9a40'], fx: 'fogo' },
  { key: 'tocha', nome: 'Tocha', cat: 'luz', w: 1, d: 1, alt: 1.62, m: 0.34, luz: [3.5, '#ffa64d'], fx: 'tocha' },
  { key: 'braseiro', nome: 'Braseiro', cat: 'luz', w: 1, d: 1, alt: 0.8, m: 0.42, bloqueia: true, luz: [4, '#ff8c3a'], fx: 'fogo' },
  { key: 'tronco_treino', nome: 'Tronco de treino', cat: 'treino', w: 1, d: 1, alt: 1.85, m: 0.47, bloqueia: true },
  { key: 'alvo', nome: 'Alvo de kunai', cat: 'treino', w: 1, d: 1, alt: 1.63, m: 0.56, bloqueia: true },
  { key: 'espantalho', nome: 'Espantalho', cat: 'treino', w: 1, d: 1, alt: 1.95, m: 0.74, bloqueia: true },
  { key: 'armas', nome: 'Suporte de armas', cat: 'treino', w: 1, d: 1, alt: 1.62, m: 0.51, bloqueia: true },
  { key: 'rolo', nome: 'Rolo de pergaminho', cat: 'treino', w: 1, d: 1, alt: 0.4, m: 0.6, bloqueia: true },
  { key: 'parede', nome: 'Parede', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'parede_janela', nome: 'Parede com janela', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'parede_shoji', nome: 'Parede de papel', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'parede_porta', nome: 'Parede com porta', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02 },
  { key: 'parede_madeira', nome: 'Parede de madeira', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'parede_pedra', nome: 'Parede de pedra', cat: 'construcao', w: 2, d: 1, alt: 2.21, m: 1.01, bloqueia: true, alto: true },
  { key: 'muro', nome: 'Muro de clã', cat: 'construcao', w: 2, d: 1, alt: 1.8, m: 1.18, bloqueia: true, alto: true },
  { key: 'pilar', nome: 'Pilar de madeira', cat: 'construcao', w: 1, d: 1, alt: 2.2, m: 0.27, bloqueia: true },
  { key: 'pilar_vermelho', nome: 'Pilar vermelho', cat: 'construcao', w: 1, d: 1, alt: 2.2, m: 0.25, bloqueia: true },
  { key: 'telhado', nome: 'Telhado laranja', cat: 'construcao', w: 4, d: 4, alt: 3.73, m: 2.43, teto: true },
  { key: 'telhado_azul', nome: 'Telhado escuro', cat: 'construcao', w: 4, d: 4, alt: 3.73, m: 2.43, teto: true },
  { key: 'telhado_verde', nome: 'Telhado verde', cat: 'construcao', w: 4, d: 4, alt: 3.73, m: 2.43, teto: true },
  { key: 'casa', nome: 'Casa', cat: 'construcao', w: 4, d: 3, alt: 3.58, m: 2.43, bloqueia: true, alto: true, luz: [3, '#ffd090'] },
  { key: 'casa_azul', nome: 'Casa escura', cat: 'construcao', w: 4, d: 4, alt: 3.78, m: 2.54, bloqueia: true, alto: true },
  { key: 'sobrado', nome: 'Sobrado', cat: 'construcao', w: 4, d: 4, alt: 5.83, m: 2.54, bloqueia: true, alto: true },
  { key: 'torre', nome: 'Torre de vigia', cat: 'construcao', w: 2, d: 2, alt: 5.91, m: 1.33, bloqueia: true, alto: true },
  { key: 'escada', nome: 'Escada de pedra', cat: 'construcao', w: 2, d: 1, alt: 0.56, m: 1.02, chao: true },
  { key: 'piso_madeira', nome: 'Piso de madeira', cat: 'construcao', w: 2, d: 2, alt: 0.04, m: 1.02, chao: true },
  { key: 'piso_tatame', nome: 'Tatame', cat: 'construcao', w: 2, d: 2, alt: 0.04, m: 1.02, chao: true },
  { key: 'piso_pedra', nome: 'Piso de pedra', cat: 'construcao', w: 2, d: 2, alt: 0.04, m: 1.01, chao: true },
  { key: 'mesa', nome: 'Mesa baixa', cat: 'interior', w: 2, d: 1, alt: 0.56, m: 0.77, bloqueia: true },
  { key: 'almofada', nome: 'Almofada', cat: 'interior', w: 1, d: 1, alt: 0.1, m: 0.3 },
  { key: 'futon', nome: 'Futon', cat: 'interior', w: 1, d: 2, alt: 0.25, m: 0.95, bloqueia: true },
  { key: 'cama', nome: 'Cama', cat: 'interior', w: 1, d: 2, alt: 0.95, m: 0.99, bloqueia: true },
  { key: 'estante', nome: 'Estante de livros', cat: 'interior', w: 2, d: 1, alt: 2.0, m: 0.91, bloqueia: true, alto: true },
  { key: 'carteira', nome: 'Carteira da Academia', cat: 'interior', w: 3, d: 1, alt: 0.72, m: 1.47, bloqueia: true },
  { key: 'banco_longo', nome: 'Banco comprido', cat: 'interior', w: 3, d: 1, alt: 0.41, m: 1.42 },
  { key: 'lousa', nome: 'Lousa', cat: 'interior', w: 4, d: 1, alt: 2.11, m: 1.97, bloqueia: true, alto: true },
  { key: 'escrivaninha', nome: 'Escrivaninha', cat: 'interior', w: 3, d: 1, alt: 1.1, m: 1.37, bloqueia: true },
  { key: 'balcao', nome: 'Balcão', cat: 'interior', w: 3, d: 1, alt: 1.0, m: 1.52, bloqueia: true },
  { key: 'vaso', nome: 'Vaso com planta', cat: 'interior', w: 1, d: 1, alt: 1.16, m: 0.51, bloqueia: true },
  { key: 'irori', nome: 'Lareira irori', cat: 'interior', w: 2, d: 2, alt: 0.29, m: 0.77, bloqueia: true, luz: [4, '#ff9a50'], fx: 'fogo' },
  { key: 'biombo', nome: 'Biombo', cat: 'interior', w: 2, d: 1, alt: 1.6, m: 1.04, bloqueia: true, alto: true },
  { key: 'tapete', nome: 'Tapete', cat: 'interior', w: 3, d: 2, alt: 0.03, m: 1.47, chao: true },
  { key: 'janela_grande', nome: 'Janelão', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'parede_clara', nome: 'Parede de hospital', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'meia_clara', nome: 'Meia parede de hospital', cat: 'construcao', w: 2, d: 1, alt: 1.15, m: 1.02, bloqueia: true, alto: true },
  { key: 'meia_parede', nome: 'Meia parede', cat: 'construcao', w: 2, d: 1, alt: 1.15, m: 1.02, bloqueia: true, alto: true },
  { key: 'mureta', nome: 'Mureta de madeira', cat: 'construcao', w: 2, d: 1, alt: 0.67, m: 1.03, bloqueia: true },
  { key: 'mureta_pedra', nome: 'Mureta de pedra', cat: 'construcao', w: 2, d: 1, alt: 0.66, m: 1.03, bloqueia: true },
  { key: 'parede_vermelha', nome: 'Parede vermelha', cat: 'construcao', w: 2, d: 1, alt: 2.2, m: 1.02, bloqueia: true, alto: true },
  { key: 'porta_dupla', nome: 'Portão de duas folhas', cat: 'construcao', w: 4, d: 1, alt: 2.5, m: 1.94, bloqueia: true, alto: true },
  { key: 'sofa', nome: 'Sofá', cat: 'interior', w: 2, d: 1, alt: 0.82, m: 1.01, bloqueia: true },
  { key: 'poltrona', nome: 'Poltrona', cat: 'interior', w: 1, d: 1, alt: 1.15, m: 0.42, bloqueia: true },
  { key: 'banquinho', nome: 'Banquinho', cat: 'interior', w: 1, d: 1, alt: 0.5, m: 0.22 },
  { key: 'criado', nome: 'Criado-mudo com flores', cat: 'interior', w: 1, d: 1, alt: 1.15, m: 0.3, bloqueia: true },
  { key: 'luminaria', nome: 'Luminária de chão', cat: 'interior', w: 1, d: 1, alt: 0.76, m: 0.21, bloqueia: true, luz: [3.5, '#ffcf80'] },
  { key: 'bancada', nome: 'Bancada com frascos', cat: 'interior', w: 3, d: 1, alt: 1.18, m: 1.37, bloqueia: true },
  { key: 'armario', nome: 'Armário', cat: 'interior', w: 1, d: 1, alt: 1.77, m: 0.52, bloqueia: true, alto: true },
  { key: 'estante_rolos', nome: 'Estante de pergaminhos', cat: 'interior', w: 2, d: 1, alt: 1.9, m: 0.97, bloqueia: true, alto: true },
  { key: 'kakemono', nome: 'Pergaminho de parede', cat: 'interior', w: 1, d: 1, alt: 1.98, m: 0.44 },
  { key: 'espada', nome: 'Espada no suporte', cat: 'interior', w: 2, d: 1, alt: 0.75, m: 0.97, bloqueia: true },
  { key: 'tambor', nome: 'Tambor taiko', cat: 'interior', w: 1, d: 1, alt: 0.98, m: 0.42, bloqueia: true },
  { key: 'bonsai', nome: 'Bonsai', cat: 'interior', w: 1, d: 1, alt: 1.35, m: 0.54, bloqueia: true },
  { key: 'estatua', nome: 'Estátua de pedra', cat: 'vila', w: 1, d: 1, alt: 1.67, m: 0.49, bloqueia: true, alto: true },
  { key: 'carrinho', nome: 'Carrinho de remédios', cat: 'interior', w: 1, d: 1, alt: 0.95, m: 0.44, bloqueia: true },
  { key: 'pia', nome: 'Pia', cat: 'interior', w: 1, d: 1, alt: 1.16, m: 0.49, bloqueia: true },
];

export const PECA = Object.fromEntries(PECAS.map((p) => [p.key, p]));

// Itens de cenário do 2D (data/Cenario.js) que têm modelo: no 3D aparecem com volume.
const MODELO_DO_ITEM = {
  'Arvore-Grande': 'arvore', arvore: 'arvore_larga', Pinheiro: 'pinheiro', Cerejeira: 'sakura', Arbusto: 'arbusto', Bambu: 'bambu',
  'Pedra-Grande': 'pedra', 'Pedras-Pequenas': 'pedras', Toco: 'toco', 'Tronco-Caido': 'tronco_caido', 'Mato-Alto': 'mato',
  'Lanterna-Papel': 'lanterna_papel', 'Lanterna-Pedra': 'lanterna_pedra', 'Poste-Madeira': 'poste', Banco: 'banco', Caixotes: 'caixotes',
  Barril: 'barril', 'Barraca-Ramen': 'barraca', Carroca: 'carroca', Placa: 'placa', Cerca: 'cerca', Poco: 'poco', Torii: 'torii',
  Chamine: 'chamine', Tocha: 'tocha', Braseiro: 'braseiro', 'Tronco-Treino': 'tronco_treino', 'Alvo-Kunai': 'alvo', Espantalho: 'espantalho',
};

/** Modelo 3D de um item de cenário (sprite do token), ou null se for uma imagem enviada pelo Mestre. */
export function modeloDoItem(sprite) {
  if (sprite?.builtin === 'fogueira') return 'fogueira';
  const achou = /^\/props\/([\w-]+)\.png/.exec(sprite?.url || '');
  return (achou && MODELO_DO_ITEM[achou[1]]) || null;
}
