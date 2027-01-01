import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Login from './pages/Login.jsx';
import { aplicarTema } from './services/Tema';
import ProtecaoErro from './components/ProtecaoErro.jsx';
import AvisoGravacao from './components/AvisoGravacao.jsx';
import DicaPergaminho from './components/DicaPergaminho.jsx';

// Tema claro/escuro escolhido (guardado no navegador) vale desde a primeira tela.
aplicarTema();

// A sala (mapa, PixiJS, fichas) é o pedaço pesado: só baixa quando alguém entra nela.
// Assim a tela de login abre rápido, principalmente no celular.
const EscolhaSistema = lazy(() => import('./pages/EscolhaSistema.jsx'));
const Lobby = lazy(() => import('./pages/Lobby.jsx'));
const Room = lazy(() => import('./pages/Room.jsx'));
const MinhasFichas = lazy(() => import('./pages/MinhasFichas.jsx'));
const EditarFicha = lazy(() => import('./pages/EditarFicha.jsx'));

function Carregando() {
  return (
    <div className="flex h-screen items-center justify-center bg-zinc-950 text-zinc-300">
      <p className="animate-pulse text-xl font-bold text-zinc-300">Carregando…</p>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ProtecaoErro nome="esta página">
      <Suspense fallback={<Carregando />}>
        <Routes>
          <Route path="/" element={<Login />} />
          {/* Depois do login: escolher o sistema; cada sistema tem o seu lobby de mesas. */}
          <Route path="/lobby" element={<EscolhaSistema />} />
          <Route path="/lobby/:sistema" element={<Lobby />} />
          <Route path="/room/:id" element={<Room />} />
          {/* Fichas fora da mesa */}
          <Route path="/fichas/:sistema" element={<MinhasFichas />} />
          <Route path="/fichas/:sistema/:fichaId" element={<EditarFicha />} />
        </Routes>
      </Suspense>
      </ProtecaoErro>
      {/* Dica de pergaminho (tooltip do Canva) em todas as telas, só com mouse. */}
      <DicaPergaminho />
      <AvisoGravacao />
    </BrowserRouter>
  );
}

export default App;
