import React, { useEffect, useState, useRef, useCallback } from 'react';
import { socket } from '../socket';
import { useGameStore } from '../store/gameStore';
import Card from './Card';

export default function Board({ onReturn }) {
  const { gameState, playerIndex, selectedCard, setSelectedCard, setGameState, clearGame, setGameError, gameError } = useGameStore();

  const [log, setLog] = useState([]);
  const [gameOver, setGameOver] = useState(null);
  const startTurnSentRef = useRef(false);
  const prevPhaseRef = useRef(null);

  // Dérivés stables
  const myPlayer    = gameState?.players?.[playerIndex] ?? null;
  const oppPlayer   = gameState?.players?.[playerIndex != null ? 1 - playerIndex : 1] ?? null;
  const isMyTurn    = gameState != null && gameState.activePlayerIndex === playerIndex;
  const phase       = gameState?.phase ?? '';

  // ── SOCKET LISTENERS ─────────────────────────────────────────────
  useEffect(() => {
    function onState(state) {
      setGameState(state, state.myPlayerIndex ?? playerIndex);
      setLog(prev => {
        const newEntries = state.log?.slice(-20) ?? [];
        return newEntries;
      });
    }
    function onError({ error }) { setGameError(error); }
    function onForfeit({ message, winner }) { setGameOver({ message, winner, forfeit: true }); }

    socket.on('game:state', onState);
    socket.on('game:error', onError);
    socket.on('game:forfeit', onForfeit);
    return () => {
      socket.off('game:state', onState);
      socket.off('game:error', onError);
      socket.off('game:forfeit', onForfeit);
    };
  }, []);

  // ── FIN DE PARTIE ────────────────────────────────────────────────
  useEffect(() => {
    if (gameState?.status === 'finished' && gameState?.winner && !gameOver) {
      const winner = gameState.players?.find(p => p.id === gameState.winner);
      setGameOver({ winner: winner?.username, message: 'Fin de partie !' });
    }
  }, [gameState?.status, gameState?.winner]);

  // ── START TURN automatique ───────────────────────────────────────
  useEffect(() => {
    const phaseChanged = phase !== prevPhaseRef.current;
    prevPhaseRef.current = phase;

    if (isMyTurn && phase === 'draw' && phaseChanged && !startTurnSentRef.current) {
      startTurnSentRef.current = true;
      socket.emit('game:action', { type: 'START_TURN' });
    }
    if (phase !== 'draw') {
      startTurnSentRef.current = false;
    }
  }, [isMyTurn, phase]);

  // ── ACTIONS ──────────────────────────────────────────────────────
  const sendAction = useCallback((action) => {
    setGameError(null);
    socket.emit('game:action', action);
  }, []);

  function handleCardInHandClick(card) {
    if (!isMyTurn || phase !== 'main') return;
    if (card.cost > (myPlayer?.mana ?? 0)) return; // pas assez de mana

    if (selectedCard === card.instanceId) {
      // Deuxième clic : jouer directement si créature (pas besoin de cible)
      if (card.type === 'creature') {
        sendAction({ type: 'PLAY_CARD', instanceId: card.instanceId, target: null });
      } else {
        // Sort/artefact sans cible
        sendAction({ type: 'PLAY_CARD', instanceId: card.instanceId, target: null });
      }
      setSelectedCard(null);
    } else {
      setSelectedCard(card.instanceId);
    }
  }

  function handleMyCreatureClick(card) {
    if (!isMyTurn || phase !== 'main') return;
    const isHandSelected = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
    if (isHandSelected) {
      // Jouer le sort/artefact sur cette créature alliée
      sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, target: { instanceId: card.instanceId } });
      setSelectedCard(null);
    } else {
      // Sélectionner pour attaquer
      if (card.canAttack && !card.hasSummoningSickness) {
        setSelectedCard(selectedCard === card.instanceId ? null : card.instanceId);
      }
    }
  }

  function handleOppCreatureClick(card) {
    if (!isMyTurn || phase !== 'main' || !selectedCard) return;
    const isHandSelected = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
    const isBoardSelected = myPlayer?.board?.find(c => c.instanceId === selectedCard);

    if (isHandSelected) {
      // Sort/artefact sur créature ennemie
      sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, target: { instanceId: card.instanceId } });
    } else if (isBoardSelected) {
      // Attaque sur créature ennemie
      sendAction({ type: 'ATTACK', attackerId: selectedCard, targetType: 'creature', targetId: card.instanceId });
    }
    setSelectedCard(null);
  }

  function handleOppHeroClick() {
    if (!isMyTurn || phase !== 'main' || !selectedCard) return;
    const isHandSelected = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
    const isBoardSelected = myPlayer?.board?.find(c => c.instanceId === selectedCard);

    if (isHandSelected) {
      sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, target: { type: 'player' } });
    } else if (isBoardSelected) {
      sendAction({ type: 'ATTACK', attackerId: selectedCard, targetType: 'player' });
    }
    setSelectedCard(null);
  }

  function handleEndTurn() {
    setSelectedCard(null);
    sendAction({ type: 'END_TURN' });
  }

  // ── FIN DE PARTIE SCREEN ─────────────────────────────────────────
  if (gameOver) {
    const iWon = gameState?.players?.find(p => p.id === gameState?.winner)?.username === myPlayer?.username;
    return (
      <div style={{ ...centered, background: '#1a1a2e', flexDirection: 'column', gap: 16 }}>
        <div style={{ fontSize: 56 }}>{gameOver.forfeit ? '🏃' : iWon ? '🏆' : '💀'}</div>
        <h2 style={{ color: '#fff', fontSize: 24 }}>{gameOver.message}</h2>
        {gameOver.winner && (
          <p style={{ color: '#f39c12', fontSize: 18 }}>
            {gameOver.forfeit ? `${gameOver.winner} gagne` : `Vainqueur : ${gameOver.winner}`}
          </p>
        )}
        <button onClick={() => { clearGame(); onReturn?.(); }} style={btn('#27ae60')}>
          Retour au lobby
        </button>
      </div>
    );
  }

  if (!gameState) {
    return <div style={{ ...centered, background: '#1a1a2e', color: '#fff', fontSize: 18 }}>Chargement...</div>;
  }

  const canEndTurn = isMyTurn && phase === 'main';
  const selectedHandCard = myPlayer?.hand?.find(c => c.instanceId === selectedCard) ?? null;
  const selectedBoardCard = myPlayer?.board?.find(c => c.instanceId === selectedCard) ?? null;

  // Indicateur d'action contextuel
  let hint = '';
  if (!isMyTurn) hint = `Tour de ${oppPlayer?.username}…`;
  else if (phase === 'draw') hint = 'Pioche en cours…';
  else if (selectedHandCard) {
    if (selectedHandCard.type === 'creature') hint = `Recliquez pour poser "${selectedHandCard.name}", ou cliquez une cible ennemie si sort`;
    else hint = `Cliquez une cible (créature ou héros ennemi) pour jouer "${selectedHandCard.name}"`;
  } else if (selectedBoardCard) hint = `"${selectedBoardCard.name}" sélectionné — cliquez une cible ennemie pour attaquer`;
  else hint = 'Sélectionnez une carte en main ou une créature pour attaquer';

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#1a1a2e', overflow: 'hidden' }}>

      {/* ── PLATEAU ───────────────────────────────────────────── */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>

        {/* ZONE ADVERSE */}
        <PlayerArea
          player={oppPlayer}
          isOpponent
          canTarget={isMyTurn && phase === 'main' && !!selectedCard}
          onHeroClick={handleOppHeroClick}
          onCreatureClick={handleOppCreatureClick}
          selectedCard={selectedCard}
        />

        {/* BARRE DE STATUT */}
        <div style={{
          background: 'rgba(0,0,0,0.45)',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          padding: '6px 16px',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexShrink: 0,
        }}>
          <span style={{ color: '#888', fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {hint}
          </span>
          <span style={{ color: '#666', fontSize: 12, whiteSpace: 'nowrap' }}>
            Tour {gameState.turn}
          </span>
          <span style={{
            fontWeight: 700, fontSize: 13, whiteSpace: 'nowrap',
            color: isMyTurn ? '#2ecc71' : '#e74c3c',
          }}>
            {isMyTurn ? '✅ Votre tour' : `⏳ ${oppPlayer?.username}`}
          </span>
          <button
            onClick={handleEndTurn}
            disabled={!canEndTurn}
            style={btn('#c0392b', canEndTurn ? 1 : 0.35, '8px 16px')}
          >
            Fin de tour
          </button>
        </div>

        {/* ZONE JOUEUR */}
        <PlayerArea
          player={myPlayer}
          isOpponent={false}
          canTarget={false}
          onHeroClick={() => {}}
          onCreatureClick={handleMyCreatureClick}
          selectedCard={selectedCard}
          isMyTurn={isMyTurn}
          phase={phase}
        />

        {/* MAIN */}
        <div style={{
          background: 'rgba(0,0,0,0.3)',
          borderTop: '1px solid rgba(255,255,255,0.07)',
          padding: '10px 12px',
          display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap',
          minHeight: 148, alignItems: 'flex-end', flexShrink: 0,
        }}>
          {myPlayer?.hand?.length === 0 && (
            <span style={{ color: 'rgba(255,255,255,0.2)', alignSelf: 'center', fontSize: 14 }}>
              Main vide
            </span>
          )}
          {myPlayer?.hand?.map(card => (
            <Card
              key={card.instanceId}
              card={card}
              selected={selectedCard === card.instanceId}
              onClick={() => handleCardInHandClick(card)}
              disabled={!isMyTurn || phase !== 'main' || card.cost > (myPlayer?.mana ?? 0)}
            />
          ))}
        </div>

        {/* ERREUR */}
        {gameError && (
          <div style={{ background: '#c0392b', padding: '6px 16px', fontSize: 13, color: '#fff', flexShrink: 0 }}>
            ⚠️ {gameError}
          </div>
        )}
      </div>

      {/* ── JOURNAL ───────────────────────────────────────────── */}
      <div style={{
        width: 200, flexShrink: 0,
        background: 'rgba(0,0,0,0.4)',
        borderLeft: '1px solid rgba(255,255,255,0.08)',
        display: 'flex', flexDirection: 'column',
        padding: '12px 10px', gap: 3, overflowY: 'auto',
      }}>
        <div style={{ fontSize: 11, color: '#666', marginBottom: 6, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          Journal
        </div>
        {[...log].reverse().map((entry, i) => (
          <div key={i} style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', lineHeight: 1.4, paddingBottom: 4, borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
            <span style={{ color: 'rgba(255,255,255,0.25)', marginRight: 4 }}>T{entry.turn}</span>
            {entry.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── ZONE JOUEUR (héros + board) ──────────────────────────────────────
function PlayerArea({ player, isOpponent, canTarget, onHeroClick, onCreatureClick, selectedCard, isMyTurn, phase }) {
  if (!player) return <div style={{ flex: 1 }} />;

  const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
  const hpColor = hpPct > 50 ? '#27ae60' : hpPct > 25 ? '#f39c12' : '#e74c3c';
  const deckCount = typeof player.deck === 'number' ? player.deck : (player.deck?.length ?? 0);

  return (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column',
      padding: '8px 12px', gap: 6, minHeight: 0,
    }}>
      {/* Héros */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <div
          onClick={canTarget ? onHeroClick : undefined}
          style={{
            width: 52, height: 52, borderRadius: '50%', flexShrink: 0,
            background: isOpponent ? '#3d0000' : '#001a33',
            border: `2px solid ${canTarget ? '#e74c3c' : isOpponent ? '#5a1a1a' : '#1a3a5a'}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 22,
            cursor: canTarget ? 'pointer' : 'default',
            transition: 'border-color 0.15s, transform 0.1s',
            transform: canTarget ? 'scale(1.05)' : 'scale(1)',
          }}
          title={canTarget ? `Attaquer ${player.username}` : player.username}
        >
          {isOpponent ? '👑' : '🧙'}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: '#ccc', fontSize: 13, marginBottom: 3, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {player.username}
          </div>
          <div style={{ background: '#2a2a2a', borderRadius: 3, height: 8, overflow: 'hidden', width: '100%', maxWidth: 120 }}>
            <div style={{ width: `${hpPct}%`, height: '100%', background: hpColor, transition: 'width 0.3s' }} />
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 3 }}>
            <span style={{ color: hpColor, fontSize: 12 }}>❤️ {player.hp}/{player.maxHp}</span>
            <span style={{ color: '#7ec8e3', fontSize: 12 }}>💎 {player.mana}/{player.maxMana}</span>
            <span style={{ color: '#888', fontSize: 12 }}>🃏 {deckCount}</span>
          </div>
        </div>
      </div>

      {/* Board */}
      <div style={{
        flex: 1,
        background: isOpponent ? 'rgba(80,0,0,0.15)' : 'rgba(0,30,60,0.2)',
        border: '1px dashed rgba(255,255,255,0.08)',
        borderRadius: 8,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: 8, padding: 8, flexWrap: 'wrap',
        minHeight: 100,
      }}>
        {player.board?.length === 0 && (
          <span style={{ color: 'rgba(255,255,255,0.15)', fontSize: 12 }}>
            {isOpponent ? 'Zone adverse vide' : 'Votre zone'}
          </span>
        )}
        {player.board?.map(card => {
          const isSelected = selectedCard === card.instanceId;
          const attackable = !isOpponent && isMyTurn && phase === 'main' && card.canAttack && !card.hasSummoningSickness;
          const isTarget = isOpponent && !!selectedCard;
          return (
            <Card
              key={card.instanceId}
              card={card}
              onBoard
              selected={isSelected}
              canAttack={attackable}
              isTarget={isTarget}
              onClick={() => onCreatureClick(card)}
              disabled={false}
            />
          );
        })}
      </div>
    </div>
  );
}

// ── HELPERS ──────────────────────────────────────────────────────────
const centered = { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh' };

function btn(bg, opacity = 1, padding = '8px 20px') {
  return {
    background: bg, color: '#fff', border: 'none',
    borderRadius: 6, padding, fontSize: 13,
    cursor: opacity < 1 ? 'not-allowed' : 'pointer',
    fontWeight: 600, opacity,
  };
}
