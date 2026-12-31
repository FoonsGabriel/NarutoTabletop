import { Component } from 'react';

/**
 * Se uma parte da tela der erro, mostra um aviso só nela em vez de deixar o site inteiro em branco.
 * nome: o que é essa parte ("a ficha", "o combate"…).
 */
export default class ProtecaoErro extends Component {
  state = { erro: null };

  static getDerivedStateFromError(erro) { return { erro }; }

  componentDidCatch(erro, info) { console.error('Erro na tela:', this.props.nome || '', erro, info?.componentStack); }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div role="alert" className="m-3 space-y-2 rounded-lg border border-red-800 bg-zinc-950 p-4 text-center text-sm text-zinc-100">
        <p className="font-bold">Deu um erro ao abrir {this.props.nome || 'esta parte'}.</p>
        <p className="break-words text-[11px] text-zinc-400">{String(this.state.erro?.message || this.state.erro)}</p>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={() => this.setState({ erro: null })} className="rounded bg-red-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-600">Tentar de novo</button>
          <button type="button" onClick={() => window.location.reload()} className="rounded border border-zinc-700 px-3 py-1.5 text-xs font-bold">Recarregar</button>
        </div>
      </div>
    );
  }
}
