import React, { useEffect, useState, useRef, useCallback } from 'react';
import { socket } from '../socket';
import { useGameStore } from '../store/gameStore';
import Card from './Card';

// Noms des 7 slots du board : colonne gauche, centre, droite
const SLOTS_LEFT   = ['L0','L1'];
const SLOTS_CENTER = ['C0','C1','C2'];
const SLOTS_RIGHT  = ['R0','R1'];
const ALL_SLOTS    = [...SLOTS_LEFT, ...SLOTS_CENTER, ...SLOTS_RIGHT];

// Dimensions carte (mm → px, ratio ~3.78px/mm pour affichage 63x88mm)
const CARD_W = 86;
const CARD_H = 120;

export default function Board({ onReturn }) {
  const { gameState, playerIndex, selectedCard, setSelectedCard, setGameState, clearGame, setGameError, gameError } = useGameStore();
  const [log, setLog]         = useState([]);
  const [gameOver, setGameOver] = useState(null);
  const [tokenModal, setTokenModal] = useState(null); // { slotIndex }
  const [dragCardId, setDragCardId] = useState(null); // instanceId de la carte draggée
  const startTurnSentRef = useRef(false);
  const prevPhaseRef     = useRef(null);

  const myPlayer  = gameState?.players?.[playerIndex] ?? null;
  const oppPlayer = gameState?.players?.[playerIndex != null ? 1 - playerIndex : 1] ?? null;
  const isMyTurn  = gameState != null && gameState.activePlayerIndex === playerIndex;
  const phase     = gameState?.phase ?? '';
  const centralZone = gameState?.centralZone ?? Array(6).fill({ card: null, token: null });

  // ── SOCKET ──────────────────────────────────────────────────────────────
  useEffect(() => {
    function onState(state) {
      setGameState(state, state.myPlayerIndex ?? playerIndex);
      setLog(state.log?.slice(-30) ?? []);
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

  useEffect(() => {
    if (gameState?.status === 'finished' && gameState?.winner && !gameOver) {
      const winner = gameState.players?.find(p => p.id === gameState.winner);
      setGameOver({ winner: winner?.username, message: 'Fin de partie !' });
    }
  }, [gameState?.status, gameState?.winner]);

  useEffect(() => {
    const phaseChanged = phase !== prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (isMyTurn && phase === 'draw' && phaseChanged && !startTurnSentRef.current) {
      startTurnSentRef.current = true;
      socket.emit('game:action', { type: 'START_TURN' });
    }
    if (phase !== 'draw') startTurnSentRef.current = false;
  }, [isMyTurn, phase]);

  const sendAction = useCallback((action) => {
    setGameError(null);
    socket.emit('game:action', action);
  }, []);

  // ── DRAG & DROP ──────────────────────────────────────────────────────────
  function handleDragStart(e, card) {
    if (!isMyTurn || phase !== 'main') { e.preventDefault(); return; }
    if (card.cost > (myPlayer?.mana ?? 0)) { e.preventDefault(); return; }
    setDragCardId(card.instanceId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', card.instanceId);
  }

  function handleDragEnd() { setDragCardId(null); }

  function handleDropOnSlot(e, slot) {
    e.preventDefault();
    const instanceId = e.dataTransfer.getData('text/plain');
    if (!instanceId) return;
    sendAction({ type: 'PLAY_CARD', instanceId, slot });
    setDragCardId(null);
  }

  function handleDragOver(e, slot) {
    // Accepter uniquement si slot vide
    const isOccupied = myPlayer?.boardSlots?.[slot] !== null && myPlayer?.boardSlots?.[slot] !== undefined;
    if (!isOccupied && dragCardId) e.preventDefault();
  }

  // ── CLICS ────────────────────────────────────────────────────────────────
  function handleHandCardClick(card) {
    if (!isMyTurn || phase !== 'main') return;
    if (card.cost > (myPlayer?.mana ?? 0)) return;
    setSelectedCard(selectedCard === card.instanceId ? null : card.instanceId);
  }

  function handleSlotClick(slot, card) {
    if (!isMyTurn || phase !== 'main') return;
    if (card) {
      // Carte alliée : sélectionner pour attaque ou buff
      const handSel = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
      if (handSel) {
        sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, target: { instanceId: card.instanceId } });
        setSelectedCard(null);
      } else {
        setSelectedCard(selectedCard === card.instanceId ? null : card.instanceId);
      }
    } else if (selectedCard) {
      // Slot vide + carte sélectionnée en main → poser
      const handSel = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
      if (handSel && handSel.type === 'creature') {
        sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, slot });
        setSelectedCard(null);
      }
    }
  }

  function handleOppSlotClick(card) {
    if (!isMyTurn || phase !== 'main' || !selectedCard) return;
    const handSel  = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
    const boardSel = ALL_SLOTS.map(s => myPlayer?.boardSlots?.[s]).find(c => c?.instanceId === selectedCard);
    if (handSel)  sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, target: { instanceId: card.instanceId } });
    else if (boardSel) sendAction({ type: 'ATTACK', attackerId: selectedCard, targetType: 'creature', targetId: card.instanceId });
    setSelectedCard(null);
  }

  function handleOppHeroClick() {
    if (!isMyTurn || phase !== 'main' || !selectedCard) return;
    const handSel  = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
    const boardSel = ALL_SLOTS.map(s => myPlayer?.boardSlots?.[s]).find(c => c?.instanceId === selectedCard);
    if (handSel)   sendAction({ type: 'PLAY_CARD', instanceId: selectedCard, target: { type: 'player' } });
    else if (boardSel) sendAction({ type: 'ATTACK', attackerId: selectedCard, targetType: 'player' });
    setSelectedCard(null);
  }

  // ── JETONS ───────────────────────────────────────────────────────────────
  function handleCentralSlotClick(slotIndex) {
    const slot = centralZone[slotIndex];
    if (!isMyTurn) return;
    if (!slot.token) {
      // Placer un jeton
      setTokenModal({ slotIndex });
    } else if (slot.token.ownerId === myPlayer?.id) {
      // Révéler ou retirer son propre jeton
      if (!slot.token.revealed) {
        sendAction({ type: 'REVEAL_TOKEN', slotIndex });
      } else {
        sendAction({ type: 'REMOVE_TOKEN', slotIndex });
      }
    }
  }

  function placeToken(slotIndex, value) {
    sendAction({ type: 'PLACE_TOKEN', slotIndex, value });
    setTokenModal(null);
  }

  // ── FIN DE PARTIE ────────────────────────────────────────────────────────
  if (gameOver) {
    const iWon = myPlayer && gameState?.winner === myPlayer.id;
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', background:'#0a0e1a', flexDirection:'column', gap:16 }}>
        <div style={{ fontSize:56 }}>{gameOver.forfeit ? '🏃' : iWon ? '🏆' : '💀'}</div>
        <h2 style={{ color:'#fff', fontSize:24 }}>{gameOver.message}</h2>
        {gameOver.winner && <p style={{ color:'#f39c12', fontSize:18 }}>Vainqueur : {gameOver.winner}</p>}
        <button onClick={() => { clearGame(); onReturn?.(); }} style={btnStyle('#27ae60')}>Retour au lobby</button>
      </div>
    );
  }

  if (!gameState) {
    return <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', background:'#0a0e1a', color:'#fff' }}>Chargement…</div>;
  }

  const canEndTurn   = isMyTurn && phase === 'main';
  const canTarget    = isMyTurn && phase === 'main' && !!selectedCard;
  const selHandCard  = myPlayer?.hand?.find(c => c.instanceId === selectedCard);
  const hint = !isMyTurn ? `Tour de ${oppPlayer?.username}…`
    : phase === 'draw'  ? 'Pioche en cours…'
    : selHandCard?.type === 'creature' ? `Glissez "${selHandCard.name}" sur un emplacement, ou cliquez-le`
    : selHandCard       ? `Cliquez une cible pour jouer "${selHandCard.name}"`
    : selectedCard      ? 'Cliquez une cible ennemie pour attaquer'
    : 'Sélectionnez une carte ou glissez-la sur le plateau';

  return (
    <div style={{ display:'flex', height:'100vh', background:'#0a0e1a', overflow:'hidden', fontFamily:'Georgia,serif' }}>

      {/* ══════════ PLATEAU ══════════ */}
      <div style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0, overflow:'hidden' }}>

        {/* ZONE ADVERSE */}
        <PlayerZone
          player={oppPlayer}
          isOpponent
          canTarget={canTarget}
          selectedCard={selectedCard}
          onSlotClick={handleOppSlotClick}
          onHeroClick={handleOppHeroClick}
          isMyTurn={isMyTurn}
          phase={phase}
          onDragOver={() => {}}
          onDrop={() => {}}
        />

        {/* ZONE CENTRALE — 6 terrains partagés */}
        <CentralZone
          slots={centralZone}
          myPlayerId={myPlayer?.id}
          isMyTurn={isMyTurn}
          onSlotClick={handleCentralSlotClick}
        />

        {/* BARRE STATUT */}
        <div style={{
          background:'linear-gradient(90deg,#0d1520,#111c2e,#0d1520)',
          borderTop:'1px solid rgba(180,150,80,0.15)',
          borderBottom:'1px solid rgba(180,150,80,0.15)',
          padding:'4px 14px', display:'flex', alignItems:'center', gap:10, flexShrink:0,
        }}>
          <span style={{ color:'#777', fontSize:11, flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{hint}</span>
          <span style={{ color:'rgba(180,150,80,0.5)', fontSize:11 }}>Tour {gameState.turn}</span>
          <span style={{ fontSize:12, fontWeight:700, color: isMyTurn ? '#2ecc71' : '#e74c3c' }}>
            {isMyTurn ? '✅ Votre tour' : `⏳ ${oppPlayer?.username}`}
          </span>
          <button onClick={() => { setSelectedCard(null); sendAction({ type:'END_TURN' }); }}
            disabled={!canEndTurn}
            style={btnStyle('#7a2a1a', canEndTurn ? 1 : 0.3, '5px 12px', 11)}>
            Fin de tour
          </button>
        </div>

        {/* MA ZONE */}
        <PlayerZone
          player={myPlayer}
          isOpponent={false}
          canTarget={false}
          selectedCard={selectedCard}
          onSlotClick={handleSlotClick}
          onHeroClick={() => {}}
          isMyTurn={isMyTurn}
          phase={phase}
          onDragOver={handleDragOver}
          onDrop={handleDropOnSlot}
          dragCardId={dragCardId}
        />

        {/* MA MAIN */}
        <div style={{
          background:'linear-gradient(180deg,#0d1520,#080c14)',
          borderTop:'1px solid rgba(180,150,80,0.1)',
          padding:'8px 12px 10px',
          display:'flex', gap:6, justifyContent:'center', flexWrap:'wrap',
          minHeight:196, alignItems:'flex-end', flexShrink:0,
        }}>
          {myPlayer?.hand?.length === 0 && (
            <span style={{ color:'rgba(255,255,255,0.15)', alignSelf:'center', fontSize:13 }}>Main vide</span>
          )}
          {myPlayer?.hand?.map(card => {
            const affordable = card.cost <= (myPlayer?.mana ?? 0);
            const isDragging = dragCardId === card.instanceId;
            return (
              <div
                key={card.instanceId}
                draggable={isMyTurn && phase === 'main' && affordable}
                onDragStart={e => handleDragStart(e, card)}
                onDragEnd={handleDragEnd}
                style={{ opacity: isDragging ? 0.4 : 1, transition:'opacity .15s' }}
              >
                <Card
                  card={card}
                  selected={selectedCard === card.instanceId}
                  onClick={() => handleHandCardClick(card)}
                  disabled={!isMyTurn || phase !== 'main' || !affordable}
                />
              </div>
            );
          })}
        </div>

        {gameError && (
          <div style={{ background:'#6a1a1a', padding:'4px 14px', fontSize:12, color:'#ffcccc', flexShrink:0 }}>
            ⚠️ {gameError}
          </div>
        )}
      </div>

      {/* ══════════ JOURNAL ══════════ */}
      <div style={{
        width:175, flexShrink:0,
        background:'rgba(0,0,0,0.5)',
        borderLeft:'1px solid rgba(180,150,80,0.1)',
        display:'flex', flexDirection:'column',
        padding:'10px 8px', gap:2, overflowY:'auto',
      }}>
        <div style={{ fontSize:9, color:'rgba(180,150,80,0.4)', marginBottom:5, letterSpacing:'1px', textTransform:'uppercase', fontFamily:'sans-serif' }}>Journal</div>
        {[...log].reverse().map((e, i) => (
          <div key={i} style={{ fontSize:9.5, color:'rgba(255,255,255,0.4)', lineHeight:1.4, paddingBottom:3, borderBottom:'1px solid rgba(255,255,255,0.04)', fontFamily:'sans-serif' }}>
            <span style={{ color:'rgba(180,150,80,0.35)', marginRight:3 }}>T{e.turn}</span>{e.msg}
          </div>
        ))}
      </div>

      {/* MODAL JETON */}
      {tokenModal && (
        <TokenModal
          slotIndex={tokenModal.slotIndex}
          onPlace={placeToken}
          onClose={() => setTokenModal(null)}
        />
      )}
    </div>
  );
}

// ── ZONE JOUEUR ──────────────────────────────────────────────────────────────
function PlayerZone({ player, isOpponent, canTarget, selectedCard, onSlotClick, onHeroClick, isMyTurn, phase, onDragOver, onDrop, dragCardId }) {
  if (!player) return <div style={{ flex:1, minHeight:0 }} />;

  const deckCount      = typeof player.deck === 'number' ? player.deck : (player.deck?.length ?? 0);
  const graveyardCount = player.graveyard?.length ?? 0;
  const topGraveyard   = player.graveyard?.[player.graveyard.length - 1] ?? null;

  return (
    <div style={{
      flex:1, display:'flex',
      flexDirection: isOpponent ? 'column-reverse' : 'column',
      padding:'5px 8px', gap:4, minHeight:0, overflow:'hidden',
    }}>
      {/* LIGNE TERRAINS */}
      <div style={{ display:'flex', gap:5, justifyContent:'center', flexShrink:0 }}>
        <TerrainSlot /><TerrainSlot />
        <div style={{ width:20 }} />
        <TerrainSlot /><TerrainSlot />
      </div>

      {/* LIGNE PRINCIPALE */}
      <div style={{ flex:1, display:'flex', gap:5, alignItems:'center', minHeight:0, overflow:'hidden' }}>

        {/* RESSOURCES */}
        <div style={{ display:'flex', flexDirection:'column', gap:3, flexShrink:0 }}>
          {[0,1,2,3].map(i => <ResourceSlot key={i} />)}
        </div>

        {/* BOARD 3 COLONNES */}
        <div style={{ flex:1, display:'flex', gap:5, justifyContent:'center', alignItems:'center' }}>
          <BoardColumn
            slots={SLOTS_LEFT} boardSlots={player.boardSlots}
            isOpponent={isOpponent} canTarget={canTarget}
            selectedCard={selectedCard}
            onSlotClick={onSlotClick}
            isMyTurn={isMyTurn} phase={phase}
            onDragOver={onDragOver} onDrop={onDrop}
            dragCardId={dragCardId}
          />
          <BoardColumn
            slots={SLOTS_CENTER} boardSlots={player.boardSlots}
            isOpponent={isOpponent} canTarget={canTarget}
            selectedCard={selectedCard}
            onSlotClick={onSlotClick}
            isMyTurn={isMyTurn} phase={phase}
            isCentral
            onDragOver={onDragOver} onDrop={onDrop}
            dragCardId={dragCardId}
          />
          <BoardColumn
            slots={SLOTS_RIGHT} boardSlots={player.boardSlots}
            isOpponent={isOpponent} canTarget={canTarget}
            selectedCard={selectedCard}
            onSlotClick={onSlotClick}
            isMyTurn={isMyTurn} phase={phase}
            onDragOver={onDragOver} onDrop={onDrop}
            dragCardId={dragCardId}
          />
        </div>

        {/* HÉROS + PIOCHE + DÉFAUSSE */}
        <div style={{ display:'flex', flexDirection:'column', gap:5, flexShrink:0, alignItems:'center' }}>
          <HeroCard player={player} isOpponent={isOpponent} canTarget={canTarget} onHeroClick={onHeroClick} />
          <div style={{ display:'flex', gap:4 }}>
            <PileCard label="Pioche" count={deckCount} color="#1a3050" icon="🂠" />
            <PileCard label="Défausse" count={graveyardCount} topCard={topGraveyard} color="#301818" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ── COLONNE BOARD ─────────────────────────────────────────────────────────────
function BoardColumn({ slots, boardSlots, isOpponent, canTarget, selectedCard, onSlotClick, isMyTurn, phase, isCentral, onDragOver, onDrop, dragCardId }) {
  // Les cartes de la colonne centrale sont posées à l'horizontale
  // → le slot prend les dimensions inversées : largeur = CARD_H, hauteur = CARD_W
  const slotW = isCentral ? CARD_H : CARD_W;
  const slotH = isCentral ? CARD_W : CARD_H;

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:4, alignItems:'center' }}>
      {slots.map(slot => {
        const card = boardSlots?.[slot] ?? null;
        const isSelected  = card && selectedCard === card.instanceId;
        const attackable  = card && !isOpponent && isMyTurn && phase === 'main' && card.canAttack && !card.hasSummoningSickness;
        const isTarget    = card && canTarget && isOpponent;
        const isDragOver  = !isOpponent && !card && !!dragCardId;

        return (
          <div
            key={slot}
            onDragOver={e => onDragOver(e, slot)}
            onDrop={e => onDrop(e, slot)}
            onClick={() => card ? onSlotClick(card.instanceId ? card : slot, card) : onSlotClick(slot, null)}
            style={{
              width: slotW,
              height: slotH,
              borderRadius:8,
              border: isDragOver
                ? '2px dashed #2ecc71'
                : '1px dashed rgba(180,150,80,0.15)',
              background: isDragOver
                ? 'rgba(46,204,113,0.08)'
                : isOpponent ? 'rgba(80,20,20,0.07)' : 'rgba(20,40,80,0.07)',
              display:'flex', alignItems:'center', justifyContent:'center',
              cursor: !card && !isOpponent && isMyTurn ? 'copy' : 'default',
              position:'relative', transition:'border-color .15s, background .15s',
              overflow: 'hidden',
            }}
          >
            {card
              ? <Card card={card} onBoard horizontal={isCentral} selected={isSelected} canAttack={attackable} isTarget={isTarget} onClick={() => {}} />
              : <span style={{ fontSize:9, color:'rgba(180,150,80,0.18)', fontFamily:'sans-serif', userSelect:'none' }}>
                  {isOpponent ? '' : slot}
                </span>
            }
            {attackable && (
              <div style={{ position:'absolute', top:-12, left:'50%', transform:'translateX(-50%)', fontSize:8, color:'#2ecc71', fontFamily:'sans-serif', whiteSpace:'nowrap' }}>
                ▲ attaque
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── ZONE CENTRALE ─────────────────────────────────────────────────────────────
function CentralZone({ slots, myPlayerId, isMyTurn, onSlotClick }) {
  return (
    <div style={{
      background:'linear-gradient(90deg,#080c14,#0d1824,#080c14)',
      borderTop:'1px solid rgba(30,160,120,0.15)',
      borderBottom:'1px solid rgba(30,160,120,0.15)',
      padding:'6px 16px',
      display:'flex', justifyContent:'center', alignItems:'center', gap:8, flexShrink:0,
    }}>
      <span style={{ fontSize:9, color:'rgba(30,160,120,0.4)', fontFamily:'sans-serif', marginRight:4, letterSpacing:'0.5px' }}>ZONE CENTRALE</span>
      {slots.map((slot, i) => (
        <CentralSlot
          key={i}
          index={i}
          slot={slot}
          myPlayerId={myPlayerId}
          isMyTurn={isMyTurn}
          onClick={() => onSlotClick(i)}
        />
      ))}
    </div>
  );
}

function CentralSlot({ index, slot, myPlayerId, isMyTurn, onClick }) {
  const token    = slot?.token;
  const isOwn    = token?.ownerId === myPlayerId;
  const revealed = token?.revealed;
  const canAct   = isMyTurn;

  return (
    <div
      onClick={canAct ? onClick : undefined}
      title={
        !token       ? 'Placer un jeton'
        : isOwn && !revealed ? 'Cliquer pour révéler'
        : isOwn && revealed  ? 'Cliquer pour retirer'
        : revealed   ? `Jeton adverse : ${token.value}`
        : 'Jeton adverse (caché)'
      }
      style={{
        width: CARD_W,
        height: CARD_H,
        borderRadius:8,
        border:`1px solid ${token ? (isOwn ? 'rgba(180,150,80,0.5)' : 'rgba(180,80,80,0.4)') : 'rgba(30,160,120,0.2)'}`,
        background: token
          ? isOwn
            ? 'rgba(100,80,20,0.2)'
            : 'rgba(100,20,20,0.15)'
          : 'rgba(20,80,60,0.1)',
        display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4,
        cursor: canAct ? 'pointer' : 'default',
        transition:'border-color .15s, background .15s',
        position:'relative',
        userSelect:'none',
      }}
    >
      {/* Label de slot */}
      <span style={{ position:'absolute', top:4, left:0, right:0, textAlign:'center', fontSize:8, color:'rgba(30,160,120,0.3)', fontFamily:'sans-serif' }}>
        Terrain {index + 1}
      </span>

      {!token ? (
        <span style={{ fontSize:11, color:'rgba(30,160,120,0.25)', fontFamily:'sans-serif' }}>+ jeton</span>
      ) : (
        <>
          {/* Jeton */}
          <div style={{
            width:48, height:48, borderRadius:'50%',
            background: isOwn
              ? 'radial-gradient(circle at 35% 35%,#e0c060,#8a7010)'
              : 'radial-gradient(circle at 35% 35%,#c04040,#601010)',
            border:`2px solid ${isOwn ? '#c0a030' : '#a03030'}`,
            display:'flex', alignItems:'center', justifyContent:'center',
            boxShadow:'0 2px 8px rgba(0,0,0,0.4)',
          }}>
            {revealed || isOwn ? (
              <span style={{ fontSize:22, fontWeight:700, color:'#fff', fontFamily:'sans-serif', textShadow:'0 1px 3px rgba(0,0,0,0.6)' }}>
                {token.value}
              </span>
            ) : (
              <span style={{ fontSize:18, color:'rgba(255,255,255,0.4)' }}>?</span>
            )}
          </div>
          <span style={{ fontSize:8, color: isOwn ? 'rgba(180,150,80,0.5)' : 'rgba(180,80,80,0.4)', fontFamily:'sans-serif' }}>
            {isOwn
              ? revealed ? 'Cliquer : retirer' : 'Cliquer : révéler'
              : revealed ? 'Révélé' : 'Caché'}
          </span>
        </>
      )}
    </div>
  );
}

// ── MODAL JETON ───────────────────────────────────────────────────────────────
function TokenModal({ slotIndex, onPlace, onClose }) {
  return (
    <div style={{
      position:'fixed', inset:0, background:'rgba(0,0,0,0.7)',
      display:'flex', alignItems:'center', justifyContent:'center', zIndex:100,
    }} onClick={onClose}>
      <div style={{
        background:'#1a2030', border:'1px solid rgba(180,150,80,0.3)',
        borderRadius:12, padding:'20px 24px', minWidth:280,
      }} onClick={e => e.stopPropagation()}>
        <div style={{ color:'#c8a040', fontSize:14, marginBottom:16, fontFamily:'Georgia,serif' }}>
          Choisir la valeur du jeton — Terrain {slotIndex + 1}
        </div>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', justifyContent:'center' }}>
          {[1,2,3,4,5,6].map(v => (
            <button key={v} onClick={() => onPlace(slotIndex, v)} style={{
              width:48, height:48, borderRadius:'50%',
              background:'radial-gradient(circle at 35% 35%,#e0c060,#8a7010)',
              border:'2px solid #c0a030', color:'#fff', fontSize:20,
              fontWeight:700, cursor:'pointer', fontFamily:'sans-serif',
            }}>{v}</button>
          ))}
        </div>
        <button onClick={onClose} style={{ marginTop:14, background:'none', border:'none', color:'#666', cursor:'pointer', fontSize:12, fontFamily:'sans-serif', width:'100%' }}>
          Annuler
        </button>
      </div>
    </div>
  );
}

// ── SLOTS DÉCORATIFS ──────────────────────────────────────────────────────────
function TerrainSlot() {
  return (
    <div style={{
      width:CARD_W, height:50, borderRadius:6,
      border:'1px dashed rgba(30,160,120,0.2)',
      background:'rgba(20,80,60,0.08)',
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>
      <span style={{ fontSize:8, color:'rgba(30,160,120,0.25)', fontFamily:'sans-serif' }}>Terrain</span>
    </div>
  );
}

function ResourceSlot() {
  return (
    <div style={{
      width:54, height:40, borderRadius:5,
      border:'1px dashed rgba(80,160,80,0.2)',
      background:'rgba(20,60,20,0.1)',
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>
      <span style={{ fontSize:7, color:'rgba(80,160,80,0.25)', fontFamily:'sans-serif' }}>Ressource</span>
    </div>
  );
}

// ── HÉROS ─────────────────────────────────────────────────────────────────────
function HeroCard({ player, isOpponent, canTarget, onHeroClick }) {
  const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));
  const hpColor = hpPct > 50 ? '#27ae60' : hpPct > 25 ? '#f39c12' : '#e74c3c';
  return (
    <div onClick={canTarget ? onHeroClick : undefined} style={{
      width:72, height:96, borderRadius:8,
      background: isOpponent ? 'linear-gradient(160deg,#3a1a0a,#200a00)' : 'linear-gradient(160deg,#0a1a2a,#001020)',
      border:`2px solid ${canTarget ? '#e74c3c' : isOpponent ? 'rgba(180,80,40,0.4)' : 'rgba(180,150,80,0.35)'}`,
      cursor: canTarget ? 'pointer' : 'default',
      display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'space-between',
      padding:'6px 4px', transition:'border-color .15s, transform .1s',
      transform: canTarget ? 'scale(1.04)' : 'scale(1)', flexShrink:0,
    }}>
      <span style={{ fontSize:28 }}>{isOpponent ? '👑' : '🧙'}</span>
      <div style={{ width:'100%', padding:'0 3px' }}>
        <div style={{ background:'rgba(0,0,0,0.4)', borderRadius:2, height:5, overflow:'hidden', marginBottom:2 }}>
          <div style={{ width:`${hpPct}%`, height:'100%', background:hpColor, transition:'width .3s' }} />
        </div>
        <div style={{ textAlign:'center', fontSize:9, color:hpColor, fontFamily:'sans-serif' }}>{player.hp}/{player.maxHp}</div>
        <div style={{ textAlign:'center', fontSize:8, color:'rgba(180,150,80,0.6)', fontFamily:'sans-serif' }}>💎 {player.mana}/{player.maxMana}</div>
        <div style={{ textAlign:'center', fontSize:7.5, color:'rgba(255,255,255,0.35)', fontFamily:'sans-serif', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{player.username}</div>
      </div>
    </div>
  );
}

// ── PIOCHE / DÉFAUSSE ─────────────────────────────────────────────────────────
function PileCard({ label, count, topCard, color, icon }) {
  return (
    <div style={{
      width: CARD_W * 0.55, height: CARD_H * 0.55,
      borderRadius:6, background: color,
      border:'1px solid rgba(255,255,255,0.08)',
      display:'flex', flexDirection:'column',
      alignItems:'center', justifyContent:'center', gap:2,
      position:'relative', overflow:'hidden',
    }}>
      {topCard && topCard.type !== 'hidden' ? (
        // Afficher la miniature de la dernière carte défaussée
        <div style={{ transform:'scale(0.5)', transformOrigin:'center', position:'absolute', pointerEvents:'none' }}>
          <Card card={topCard} onBoard />
        </div>
      ) : (
        <span style={{ fontSize:icon ? 18 : 14, color:'rgba(255,255,255,0.3)' }}>{icon || '🃏'}</span>
      )}
      <span style={{ fontSize:14, fontWeight:700, color:'rgba(255,255,255,0.6)', fontFamily:'sans-serif', zIndex:1 }}>{count}</span>
      <span style={{ fontSize:7, color:'rgba(255,255,255,0.3)', fontFamily:'sans-serif', zIndex:1 }}>{label}</span>
    </div>
  );
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function btnStyle(bg, opacity = 1, padding = '8px 20px', fontSize = 13) {
  return { background:bg, color:'#fff', border:'none', borderRadius:6, padding, fontSize, cursor: opacity < 1 ? 'not-allowed' : 'pointer', fontWeight:600, opacity };
}