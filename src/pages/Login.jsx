import { useEffect, useRef, useState } from 'react';
import { supabase } from '../services/supabase/client';
import { useNavigate } from 'react-router-dom';
import FundoSessaoZero from '../components/FundoSessaoZero';
import { animar, reduzMovimento } from '../services/Animacoes';
import Configuracoes from '../components/Configuracoes';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  // Animação de entrada (só visual): o pergaminho se abre, o nome aparece a pincel e o selo é carimbado.
  const raiz = useRef(null);
  const carimbo = useRef(null);
  const [esperaAnimar] = useState(() => !reduzMovimento());
  useEffect(() => {
    let vivo = true;
    let ctx = null;
    const mostrar = () => raiz.current?.classList.remove('sz-anim');
    const seguranca = setTimeout(mostrar, 4000); // se o GSAP não carregar, mostra tudo assim mesmo
    // Espera as fontes carregarem (senão a animação roda com a tela ainda em branco).
    const fontes = document.fonts?.ready ?? Promise.resolve();
    Promise.race([fontes, new Promise((r) => setTimeout(r, 1500))]).then(() => animar((gsap) => {
      if (!vivo || !raiz.current) return;
      ctx = gsap.context(() => {
        gsap.timeline({ defaults: { ease: 'power3.out' }, delay: 0.15 })
          .fromTo('[data-anim="ficha"]', { clipPath: 'inset(0 0 100% 0)', opacity: 1 }, { clipPath: 'inset(0 0 0% 0)', duration: 1.3, ease: 'power2.inOut', clearProps: 'clipPath' }, 0)
          .fromTo('[data-anim="nome"]', { opacity: 0, x: -30, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, x: 0, clipPath: 'inset(0 0% 0 0)', duration: 1.1, clearProps: 'clipPath' }, 0.2)
          .fromTo('[data-anim="selo"]', { opacity: 0, scale: 2.4, rotate: 10 }, { opacity: 1, scale: 1, rotate: -3, duration: 0.35, ease: 'back.out(2.5)' })
          .fromTo('[data-anim="traco"]', { opacity: 1, scaleX: 0, transformOrigin: 'left center' }, { scaleX: 1, duration: 0.5 }, '-=0.1')
          .fromTo('[data-anim="texto"]', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.12 }, '-=0.2');
      }, raiz);
      mostrar(); // o GSAP já escondeu o que vai entrar: pode tirar o "esconder" do CSS
    }));
    return () => { vivo = false; clearTimeout(seguranca); ctx?.revert(); };
  }, []);

  // Selo carimbado no botão ao enviar (não atrasa o login).
  const carimbar = () => animar((gsap) => {
    if (!carimbo.current) return;
    gsap.timeline()
      .fromTo(carimbo.current, { opacity: 0, scale: 2.6, rotate: 14 }, { opacity: 1, scale: 1, rotate: -8, duration: 0.3, ease: 'power4.in' })
      .to(carimbo.current, { opacity: 0, duration: 0.4, delay: 0.8 });
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    carimbar();
    setLoading(true);
    setError('');

    const formattedName = username.trim();

    try {
      if (isLogin) {
        // Busca o jogador direto na tabela
        const { data, error } = await supabase
          .from('players')
          .select('*')
          .eq('username', formattedName)
          .eq('password', password)
          .single();

        if (error || !data) throw new Error('Nome ou senha incorretos.');
        
        // Salva o ID do jogador no navegador pra usar no Lobby/Mapa
        localStorage.setItem('playerId', data.id);
        localStorage.setItem('playerName', data.username);
        
        navigate('/lobby');
      } else {
        // Verifica se o nome já existe
        const { data: existingUser } = await supabase
          .from('players')
          .select('id')
          .eq('username', formattedName)
          .single();

        if (existingUser) throw new Error('Esse nome já está em uso!');

        // Insere o novo jogador
        const { error } = await supabase
          .from('players')
          .insert([{ username: formattedName, password }]);

        if (error) throw error;
        
        alert('Conta criada! Pode entrar.');
        setIsLogin(true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Visual Sessão Zero (mapa de batalha + ficha pautada). A lógica acima não mudou.
  const inputClass = 'w-full rounded-[3px] border-2 border-[#cdb68a] bg-[#fffaf0] px-3 py-2.5 text-[17px] text-sz-tinta placeholder:text-[#a8916c] focus:border-sz-azul focus:outline-none';

  return (
    <FundoSessaoZero>
      <Configuracoes className="fixed right-3 top-3 z-20" />
      <div ref={raiz} className={`${esperaAnimar ? 'sz-anim ' : ''}mx-auto grid min-h-screen max-w-5xl items-center gap-10 px-5 py-10 md:grid-cols-[1.15fr_1fr] md:gap-14 md:px-8`}>
        {/* Apresentação: o nome escrito no mapa */}
        <div>
          <div className="flex items-end gap-4">
            <h1 data-anim="nome" className="sz-marcador -rotate-2 text-[64px] leading-[0.9] text-sz-tinta sm:text-[96px] lg:text-[112px]">
              Sessão<br />Zero
            </h1>
            <span data-anim="selo" className="sz-selo mb-2 text-2xl sm:text-3xl" aria-hidden="true">忍者</span>
          </div>
          <div data-anim="traco" className="mt-4 h-[5px] w-64 rounded-full bg-gradient-to-r from-sz-vermelho to-sz-vermelho/0" aria-hidden="true" />
          <p data-anim="texto" className="mt-3 text-sm font-bold uppercase tracking-[0.35em] text-sz-suave">Mesa virtual de RPG</p>
          <p data-anim="texto" className="mt-6 max-w-[30ch] text-lg leading-relaxed text-sz-tinta/80 sm:text-xl">
            Monte sua mesa, chame seus amigos e jogue.
          </p>
        </div>

        {/* Ficha de entrada */}
        <div data-anim="ficha" className="sz-ficha w-full max-w-md rotate-1 justify-self-center px-6 pb-6 pt-5 md:justify-self-end sm:px-7">
          <div className="flex h-8 items-end gap-5" role="tablist" aria-label="Entrar ou criar conta">
            {[[true, 'Entrar'], [false, 'Criar conta']].map(([modo, rotulo]) => (
              <button key={rotulo} type="button" role="tab" aria-selected={isLogin === modo}
                onClick={() => { setIsLogin(modo); setError(''); }}
                className={`border-b-[3px] pb-0.5 text-lg font-bold transition-colors ${isLogin === modo ? 'border-sz-azul text-sz-tinta' : 'border-transparent text-slate-500 hover:text-sz-tinta'}`}>
                {rotulo}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <label htmlFor="sz-nome" className="mb-1 block text-sm font-bold">Nome do jogador</label>
              <input
                id="sz-nome"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={inputClass}
                placeholder="Ex.: Sasuke"
                autoComplete="username"
              />
            </div>

            <div>
              <label htmlFor="sz-senha" className="mb-1 block text-sm font-bold">Senha</label>
              <input
                id="sz-senha"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
              />
            </div>

            {error && <p role="alert" className="rounded-[3px] border-2 border-sz-vermelho bg-white px-3 py-2 text-sm font-bold text-[#b42328]">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="relative w-full rounded-[3px] bg-sz-azul px-4 py-3 text-lg font-bold uppercase tracking-wider text-[#fbf4e4] shadow-[0_4px_0_#7d1a14] transition-colors hover:bg-[#931f18] disabled:opacity-60"
            >
              {loading ? 'Carregando…' : (isLogin ? 'Entrar' : 'Criar conta')}
              <span ref={carimbo} aria-hidden="true" className="sz-selo pointer-events-none absolute -right-3 -top-4 bg-[#fbf4e4] text-base opacity-0">忍</span>
            </button>
          </form>

          <p className="mt-4 text-[15px] text-slate-600">
            {isLogin ? 'Primeira vez? ' : 'Já tem conta? '}
            <button type="button" onClick={() => { setIsLogin(!isLogin); setError(''); }} className="font-bold text-sz-azul underline underline-offset-2 hover:text-[#7d1a14]">
              {isLogin ? 'Criar uma conta' : 'Entrar'}
            </button>
          </p>
        </div>
      </div>
    </FundoSessaoZero>
  );
}
