import os;REPO=os.path.abspath('../..')
import sys;sys.path.insert(0,'.')
from pecas import *
SO=sys.argv[1:];OUT='out/pecas';os.makedirs(OUT,exist_ok=True);tot=0
bpy.ops.wm.read_factory_settings(use_empty=True)
for c in CAT:
    k=c['key'];f,sem=FN[k];s=Peca(sem);f(s);c['alt']=round(s.alto,2);c['m']=round(max(max(abs(q.x),abs(q.y)) for p in s.P for q in p['p'])+.02,2);c['tri']=sum(len(p['p'])-2 for p in s.P)
    if SO and k not in SO:continue
    me=s.malha(k);o=bpy.data.objects.new(k,me);bpy.context.scene.collection.objects.link(o)
    for x in bpy.data.objects:x.select_set(x==o)
    bpy.context.view_layer.objects.active=o
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{k}.glb',export_format='GLB',use_selection=True,export_materials='EXPORT',export_vertex_color='NAME',export_vertex_color_name='Cor',export_yup=True,export_animations=False,export_tangents=False,export_morph=False,export_skins=False,export_extras=False)
    bpy.data.objects.remove(o);c['kb']=os.path.getsize(f'{OUT}/{k}.glb')//1024
json.dump(CAT,open('out/catalogo.json','w'),ensure_ascii=False)
print('\n'.join(f"{c['key']:18}{c['tri']:6} tri {c.get('kb','')} KB alt {c['alt']}" for c in CAT));print('total KB',sum(c.get('kb',0) for c in CAT),len(CAT))
R=REPO+'/'
def js(v):return json.dumps(v,ensure_ascii=False).replace('"',"'")
L=[]
for c in CAT:
    o=[f"key: {js(c['key'])}",f"nome: {js(c['nome'])}",f"cat: {js(c['cat'])}",f"w: {c['w']}",f"d: {c['d']}",f"alt: {c['alt']}",f"m: {c['m']}"]
    for k in('bloqueia','alto','teto','chao'):
        if c.get(k):o.append(f'{k}: true')
    if c.get('luz'):o.append(f"luz: {js(c['luz'])}")
    if c.get('fx'):o.append(f"fx: {js(c['fx'])}")
    L.append('  { '+', '.join(o)+' },')
open(R+'src/data/Pecas3D.js','w').write('''// =====================================================================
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
'''+'\n'.join(L)+'''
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
  const achou = /^\\/props\\/([\\w-]+)\\.png/.exec(sprite?.url || '');
  return (achou && MODELO_DO_ITEM[achou[1]]) || null;
}
''')
