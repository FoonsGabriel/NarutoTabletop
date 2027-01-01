/**
 * Cofre da gravação: guarda o vídeo no disco enquanto grava (pasta privada do site no navegador).
 *
 * - Cada segundo gravado vai para o disco na hora: se a aba ou o PC cair, o vídeo até ali continua salvo
 *   e aparece como "gravação não terminada" quando abrir o site de novo.
 * - O vídeo fica em partes de 16 MB. O envio ao YouTube lê daqui, então uma queda longa de internet
 *   não enche a memória e nada se perde.
 * - No fim, as partes viram UM arquivo no PC e/ou terminam de subir; só então o cofre é apagado.
 */

export const PARTE = 16 * 1024 * 1024;
const PASTA = 'gravacoes';
const FICHA = 'ficha.json';
const nomeParte = (n) => String(n).padStart(6, '0');

// ---------- Informações da gravação: ficam junto do vídeo (o localStorage se perde se o navegador cair) ----------
const fichas = new Map(); // id -> { dados, fila }
/** Muda as informações de uma gravação do cofre (nome, até onde o YouTube recebeu…). */
export function anotar(id, novo) {
  const f = fichas.get(id) || { dados: { id }, fila: Promise.resolve() };
  f.dados = { ...f.dados, ...novo };
  fichas.set(id, f);
  f.fila = f.fila.then(async () => {
    if (!fichas.has(id)) return; // já foi apagada
    const pasta = await (await pastaRaiz()).getDirectoryHandle(id);
    const w = await (await pasta.getFileHandle(FICHA, { create: true })).createWritable();
    await w.write(JSON.stringify(f.dados));
    await w.close();
  }).catch((e) => console.warn('Gravação: não anotou', e));
  return f.fila;
}

export const cofreDisponivel = () => typeof navigator !== 'undefined' && Boolean(navigator.storage?.getDirectory)
  && typeof Worker !== 'undefined' && typeof window.FileSystemFileHandle !== 'undefined';

const pastaRaiz = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(PASTA, { create: true });

/** Marca a gravação como "em uso por esta aba" (outra aba não a oferece como não terminada). */
function segurar(id) {
  let soltar = () => {};
  let solta = Promise.resolve();
  if (navigator.locks) solta = navigator.locks.request(`gravacao_${id}`, () => new Promise((r) => { soltar = r; })).catch(() => {});
  return () => { soltar(); return solta; }; // dá para esperar: só depois disso ela aparece como pendente
}

export async function apagarDoCofre(id) {
  const f = fichas.get(id);
  fichas.delete(id);
  await f?.fila;
  try { await (await pastaRaiz()).removeEntry(id, { recursive: true }); } catch { /* já não existe */ }
}

/** Gravações que não terminaram (a aba caiu, o PC desligou, faltou internet ou espaço). */
export async function listarPendentes() {
  if (!cofreDisponivel()) return [];
  const emUso = new Set(((await navigator.locks?.query?.())?.held || []).map((l) => l.name));
  const saida = [];
  for await (const [id, pasta] of (await pastaRaiz()).entries()) {
    if (pasta.kind !== 'directory' || emUso.has(`gravacao_${id}`)) continue;
    const { total } = await medir(pasta);
    if (total < 10_000) { await apagarDoCofre(id); continue; } // nem começou: só o cabeçalho do vídeo
    let dados = {};
    try { dados = JSON.parse(await (await (await pasta.getFileHandle(FICHA)).getFile()).text()); } catch { /* caiu antes de anotar */ }
    const ficha = { nome: `Gravacao-${id}.mp4`, titulo: 'Gravação', tipo: 'video/mp4', querPc: true, youtube: null, ...dados, id };
    if (!ficha.querPc && !ficha.youtube) { await apagarDoCofre(id); continue; } // já foi salva: só faltou limpar
    if (!fichas.has(id)) fichas.set(id, { dados: ficha, fila: Promise.resolve() });
    saida.push({ ...ficha, bytes: total });
  }
  return saida;
}

async function medir(pasta) {
  let total = 0;
  let partes = 0;
  for (;;) {
    let arq;
    try { arq = await (await pasta.getFileHandle(nomeParte(partes + 1))).getFile(); } catch { break; }
    partes += 1;
    total += arq.size;
    if (arq.size < PARTE) break;
  }
  return { total, partes };
}

/** Pedaço do vídeo a partir do byte `de` (só dentro de uma parte já fechada). */
async function lerDe(pasta, de, tamanho) {
  const arq = await (await pasta.getFileHandle(nomeParte(Math.floor(de / PARTE) + 1))).getFile();
  const ini = de % PARTE;
  return arq.slice(ini, Math.min(arq.size, ini + tamanho));
}

/** Junta as partes num arquivo escolhido pela pessoa. `progresso(0..1)`. */
async function copiarPara(pasta, arquivo, total, progresso) {
  const saida = await arquivo.createWritable();
  try {
    let feito = 0;
    for (let n = 1; feito < total; n += 1) {
      const parte = await (await pasta.getFileHandle(nomeParte(n))).getFile();
      await saida.write(parte);
      feito += parte.size;
      progresso?.(feito / total);
    }
    await saida.close();
  } catch (e) { await saida.abort?.().catch(() => {}); throw e; }
}

async function comoBlob(pasta, partes, tipo) {
  const lista = [];
  for (let n = 1; n <= partes; n += 1) lista.push(await (await pasta.getFileHandle(nomeParte(n))).getFile());
  return new Blob(lista, { type: tipo });
}

// Quem escreve é um worker: só lá o navegador deixa gravar direto no disco, sem esperar "fechar" o arquivo.
const CODIGO_WORKER = `
const PARTE = ${PARTE};
let pasta, h = null, n = 0, pos = 0, total = 0, espera = [], cheio = false, fila = Promise.resolve();
const nome = (i) => String(i).padStart(6, '0');
const abrirParte = async () => { const f = await pasta.getFileHandle(nome(n + 1), { create: true }); h = await f.createSyncAccessHandle(); h.truncate(0); n += 1; pos = 0; };
async function escoar() {
  while (espera.length) {
    const u = espera[0];
    if (!h) await abrirParte();
    const k = Math.min(PARTE - pos, u.length);
    const w = h.write(u.subarray(0, k), { at: pos });
    if (w > 0) { pos += w; total += w; if (w === u.length) espera.shift(); else espera[0] = u.subarray(w); }
    if (w < k) throw new Error('sem espaço no disco');
    if (pos === PARTE) { h.flush(); h.close(); h = null; postMessage({ t: 'fechada', n, total }); }
  }
  if (h) h.flush();
}
const tentar = async () => {
  try { await escoar(); if (cheio) { cheio = false; postMessage({ t: 'ok' }); } }
  catch (e) { cheio = true; postMessage({ t: 'erro', msg: e.message, preso: espera.reduce((s, u) => s + u.length, 0) }); }
};
onmessage = ({ data: d }) => { fila = fila.then(async () => {
  if (d.t === 'abrir') {
    try { const r = await navigator.storage.getDirectory(); const g = await r.getDirectoryHandle('${PASTA}', { create: true }); pasta = await g.getDirectoryHandle(d.id, { create: true }); await abrirParte(); postMessage({ t: 'aberto' }); }
    catch (e) { postMessage({ t: 'falhou', msg: e.message }); }
  } else if (d.t === 'dados') { espera.push(new Uint8Array(d.b)); await tentar(); }
  else if (d.t === 'fechar') { await tentar(); if (h) { h.flush(); h.close(); h = null; } postMessage({ t: 'fim', n, total, preso: espera.map((u) => u.slice().buffer) }); }
}); };
`;

/** Abre um cofre novo. `aoAviso(texto)` avisa na hora se o disco encher (texto vazio = voltou ao normal). */
export async function criarCofre({ ficha, tipo, aoAviso = () => {} }) {
  const id = `g${Date.now()}`;
  const url = URL.createObjectURL(new Blob([CODIGO_WORKER], { type: 'text/javascript' }));
  const w = new Worker(url);
  let ouvir = () => {};
  const esperarMsg = (tipos) => new Promise((r) => { ouvir = (m) => { if (tipos.includes(m.t)) { ouvir = () => {}; r(m); } }; });
  let fechadas = 0;
  let total = 0;
  let encerrado = false;
  let sobra = []; // o que não coube no disco (fica na memória)
  const acordar = new Set();
  w.onmessage = ({ data: m }) => {
    if (m.t === 'fechada') { fechadas = m.n; total = m.total; acordar.forEach((fn) => fn()); }
    if (m.t === 'erro') aoAviso(`⚠️ O PC está sem espaço: ${Math.round(m.preso / 1048576)} MB do vídeo estão só na memória. Libere espaço no disco.`);
    if (m.t === 'ok') aoAviso('');
    ouvir(m);
  };
  const abriu = esperarMsg(['aberto', 'falhou']);
  w.postMessage({ t: 'abrir', id });
  const r = await abriu;
  URL.revokeObjectURL(url);
  if (r.t === 'falhou') { w.terminate(); throw new Error(r.msg); }
  const pasta = await (await pastaRaiz()).getDirectoryHandle(id);
  const soltar = segurar(id);
  await anotar(id, { ...ficha, tipo, inicio: Date.now() });
  navigator.storage.persist?.().catch(() => {}); // pede ao navegador para não limpar sozinho

  let entrada = Promise.resolve();
  return {
    id,
    soltar,
    adicionar(blob) { entrada = entrada.then(async () => { const b = await blob.arrayBuffer(); w.postMessage({ t: 'dados', b }, [b]); }); },
    async fechar() {
      await entrada;
      const fim = esperarMsg(['fim']);
      w.postMessage({ t: 'fechar' });
      const m = await fim;
      total = m.total; fechadas = m.n; sobra = m.preso; encerrado = true;
      w.terminate();
      acordar.forEach((fn) => fn());
      return { total, completo: !sobra.length };
    },
    copiarPara: (arquivo, progresso) => copiarPara(pasta, arquivo, total, progresso),
    blob: async () => new Blob([await comoBlob(pasta, fechadas, tipo), ...sobra], { type: tipo }),
    // Leitura para o YouTube
    fonte: {
      encerrada: () => encerrado,
      total: () => total,
      pronto: () => (encerrado ? total : fechadas * PARTE),
      ler: (de, tamanho) => lerDe(pasta, de, tamanho),
      aoChegar: (fn) => { acordar.add(fn); return () => acordar.delete(fn); },
    },
  };
}

/** Reabre uma gravação que não terminou. */
export async function reabrirCofre(ficha) {
  const pasta = await (await pastaRaiz()).getDirectoryHandle(ficha.id);
  const { total, partes } = await medir(pasta);
  const soltar = segurar(ficha.id);
  return {
    id: ficha.id, soltar, total,
    copiarPara: (arquivo, progresso) => copiarPara(pasta, arquivo, total, progresso),
    blob: () => comoBlob(pasta, partes, ficha.tipo),
    fonte: { encerrada: () => true, total: () => total, pronto: () => total, ler: (de, tamanho) => lerDe(pasta, de, tamanho), aoChegar: () => () => {} },
  };
}

/** Fonte na memória (navegador sem o cofre): igual ao que era antes. */
export function fonteMemoria(tipo) {
  let partes = []; // { de, blob }
  let total = 0;
  let encerrado = false;
  const acordar = new Set();
  return {
    adicionar(blob) { partes.push({ de: total, blob }); total += blob.size; acordar.forEach((fn) => fn()); },
    encerrar() { encerrado = true; acordar.forEach((fn) => fn()); },
    encerrada: () => encerrado,
    total: () => total,
    pronto: () => total,
    async ler(de, tamanho) {
      partes = partes.filter((p) => p.de + p.blob.size > de); // o que já subiu sai da memória
      const saida = [];
      let falta = Math.min(tamanho, total - de);
      let pos = de;
      for (const p of partes) {
        if (falta <= 0) break;
        const b = p.blob.slice(pos - p.de, pos - p.de + falta);
        saida.push(b); falta -= b.size; pos += b.size;
      }
      return new Blob(saida, { type: tipo });
    },
    aoChegar: (fn) => { acordar.add(fn); return () => acordar.delete(fn); },
  };
}
