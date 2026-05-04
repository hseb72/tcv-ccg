import React, { useState } from 'react';
import Lobby from './components/Lobby';
import Board from './components/Board';
import { useGameStore } from './store/gameStore';

export default function App() {
  const { clearGame } = useGameStore();
  const [screen, setScreen] = useState('lobby');

  function handleReturnToLobby() {
    clearGame();
    setScreen('lobby');
  }

  return (
    <>
      {screen === 'lobby' && <Lobby onGameStart={() => setScreen('game')} />}
      {screen === 'game'  && <Board onReturn={handleReturnToLobby} />}
    </>
  );
}
