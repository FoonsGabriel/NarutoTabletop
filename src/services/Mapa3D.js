// 🧊 Mapa em 3D ou 2D: escolha de cada aparelho (começa em 2D, que é mais leve).
// Quem muda avisa a mesa pelo 'vtt:config', como as outras configurações.

const CHAVE = 'vtt_mapa_3d';

export const mapa3DLigado = () => { try { return localStorage.getItem(CHAVE) === '1'; } catch { return false; } };

export function definirMapa3D(ligado) {
  try { localStorage.setItem(CHAVE, ligado ? '1' : '0'); } catch { /* só não lembra */ }
  window.dispatchEvent(new CustomEvent('vtt:config', { detail: { mapa3d: Boolean(ligado) } }));
}
