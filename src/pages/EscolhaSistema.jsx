import { useEffect, useRef, useState } from 'react';
import { animar, reduzMovimento } from '../services/Animacoes';
import Configuracoes from '../components/Configuracoes';
import { useNavigate } from 'react-router-dom';
import { SISTEMAS } from '../sistemas/Sistemas';
import FundoSessaoZero from '../components/FundoSessaoZero';
import MenuSessao from '../components/MenuSessao';
import Chatbot from '../components/Chatbot';
import { IA_LIGADA } from '../services/IA';

/**
 * Escolha do sistema (PLANEJAMENTO-IA seção 10 — tela 2).
 * Shinobi no Sho disponível; Tormenta20 "em breve"; "Adicionar sistema" ainda não existe.
 * O visual definitivo (marca Sessão Zero) vem na etapa de design.
 */
export default function EscolhaSistema() {
  const navigate = useNavigate();
  const [aviso, setAviso] = useState('');
  const [chat, setChat] = useState(false); // chatbot de regras
  const playerId = localStorage.getItem('playerId');
  const playerName = localStorage.getItem('playerName');

  useEffect(() => {
    if (!playerId) navigate('/'); // sem login, volta para a tela de entrar
  }, [playerId, navigate]);

  // Animação de entrada: título escrito e as fichas dos sistemas caindo na mesa, uma de cada vez.
  const raiz = useRef(null);
  const [esperaAnimar] = useState(() => !reduzMovimento());
  useEffect(() => {
    let ctx = null;
    const mostrar = () => raiz.current?.classList.remove('sz-anim');
    const seguranca = setTimeout(mostrar, 3000);
    animar((gsap) => {
      if (!raiz.current) return;
      ctx = gsap.context(() => {
        gsap.timeline({ defaults: { ease: 'power3.out' } })
          .fromTo('[data-anim="titulo"]', { opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0)', duration: 0.7, clearProps: 'clipPath' })
          .fromTo('[data-anim="sistema"]', { opacity: 0, y: -40, rotate: (i) => (i % 2 ? 8 : -8) }, { opacity: 1, y: 0, rotate: (i) => (i % 2 ? 1 : -1), duration: 0.5, ease: 'back.out(1.6)', stagger: 0.12, clearProps: 'transform' }, '-=0.3');
      }, raiz);
      mostrar();
    });
    return () => { clearTimeout(seguranca); ctx?.revert(); };
  }, []);

  const sair = () => {
    localStorage.clear();
    navigate('/');
  };

  return (
    <FundoSessaoZero>
      <Configuracoes className="fixed right-3 top-3 z-20" />
      <div ref={raiz} className={`${esperaAnimar ? 'sz-anim ' : ''}mx-auto max-w-4xl px-5 py-6 sm:py-8`}>
        <header className="flex items-center gap-4">
          <MenuSessao tema="sz" itens={[
            // Só o Shinobi tem fichas por enquanto; com mais sistemas, esta tela lista as de todos.
            { id: 'fichas', icone: '📋', label: 'Minhas fichas', onClick: () => navigate('/fichas/shinobi') },
            ...(IA_LIGADA ? [{ id: 'chatbot', icone: '💬', label: 'Chatbot (dúvidas de regras)', onClick: () => setChat(true) }] : []),
            { id: 'sair', icone: '🚪', label: 'Sair', onClick: sair },
          ]} />
          <span className="sz-marcador -rotate-2 text-3xl text-sz-tinta">Sessão Zero</span>
          <span className="sz-selo text-base" aria-hidden="true">忍者</span>
        </header>

        <h1 data-anim="titulo" className="mt-10 text-3xl font-bold leading-tight sm:mt-14 sm:text-4xl">
          {playerName ? `${playerName}, qual sistema vamos jogar hoje?` : 'Qual sistema vamos jogar hoje?'}
        </h1>

        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {SISTEMAS.map((s, i) => (
            <button
              key={s.id}
              data-anim="sistema"
              type="button"
              disabled={!s.disponivel}
              onClick={() => navigate(`/lobby/${s.id}`)}
              aria-describedby={s.disponivel ? undefined : `breve-${s.id}`}
              className={`sz-ficha flex min-h-[10rem] flex-col px-6 pb-5 pt-4 text-left transition-transform ${i % 2 ? 'rotate-1' : '-rotate-1'} enabled:hover:-translate-y-1 enabled:hover:rotate-0 disabled:cursor-not-allowed disabled:opacity-70`}
            >
              <span className="flex h-9 items-end text-xl font-bold">{s.nome}</span>
              <span className="mt-4 text-[17px] leading-8 text-sz-suave">{s.resumo}</span>
              <span className="mt-auto pt-3">
                {s.disponivel
                  ? <span className="inline-block rounded-[3px] bg-sz-azul px-4 py-1.5 text-base font-bold uppercase tracking-wider text-[#fbf4e4] shadow-[0_3px_0_#7d1a14]">Jogar</span>
                  : <span id={`breve-${s.id}`} className="sz-marcador inline-block -rotate-2 text-xl text-sz-vermelho">Em breve</span>}
              </span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setAviso('Adicionar um sistema novo ainda não está disponível.')}
            className="flex min-h-[10rem] flex-col items-center justify-center rounded-[3px] border-[3px] border-dashed border-sz-verde/70 p-4 text-sz-suave transition-colors hover:border-sz-verde hover:text-sz-tinta"
          >
            <span className="sz-marcador text-4xl leading-none text-sz-verde">+</span>
            <span className="mt-2 text-base font-bold">Adicionar sistema</span>
          </button>
        </div>

        {aviso && (
          <p role="status" className="mt-6 max-w-md rounded-[3px] border-2 border-sz-vermelho/70 bg-sz-mapa px-3 py-2 text-[15px] text-sz-texto">{aviso}</p>
        )}
      </div>
      {chat && <Chatbot onClose={() => setChat(false)} />}
    </FundoSessaoZero>
  );
}
