/** Abre a janela ⚙️ Configurações numa aba (o botão ⚙️ da tela é quem escuta). Ex.: abrirConfiguracoes('gravacao'). */
export const abrirConfiguracoes = (aba) => window.dispatchEvent(new CustomEvent('vtt:abrir-config', { detail: aba }));
