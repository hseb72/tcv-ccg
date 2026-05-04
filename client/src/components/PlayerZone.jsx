import React from 'react';
import Card from './Card';

export default function PlayerZone({ player, isOpponent, isMyTurn, selectedCard, onCreatureClick, onHeroClick, isMe }) {
  if (!player) return null;

  const hpPct = Math.max(0, (player.hp / player.maxHp) * 100);
  const hpColor = hpPct > 50 ? '#27ae60' : hpPct > 25 ? '#f39c12' : '#e74c3c';

  return (
    <div style={{
      display: 'flex',
      flexDirection: isOpponent ? 'column' : 'column-reverse',
      gap: 8,
      padding: '8px 16px',
    }}>
      {/* Hero zone */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {/* Avatar / Hero */}
        <div
          onClick={!isOpponent && isMyTurn && selectedCard ? onHeroClick : undefined}
          style={{
            width: 56, height: 56,
            background: isOpponent ? '#5d0000' : '#003366',
            border: `2px solid ${isOpponent && isMyTurn && selectedCard ? '#e74c3c' : '#555'}`,
            borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 24, cursor: (!isOpponent && isMyTurn && selectedCard) ? 'pointer' : 'default',
            transition: 'border-color 0.2s',
          }}
          title={isOpponent ? `Attaquer ${player.username}` : player.username}
        >
          {isOpponent ? '👑' : '🧙'}
        </div>

        {/* HP bar */}
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, marginBottom: 3, color: '#ccc' }}>
            <strong style={{ color: '#fff' }}>{player.username}</strong>
            {isMe && <span style={{ color: '#aaa', marginLeft: 6 }}>(vous)</span>}
          </div>
          <div style={{ background: '#333', borderRadius: 4, height: 10, overflow: 'hidden', width: 120 }}>
            <div style={{ width: `${hpPct}%`, height: '100%', background: hpColor, transition: 'width 0.3s' }} />
          </div>
          <div style={{ fontSize: 11, color: '#ccc', marginTop: 2 }}>
            ❤️ {player.hp}/{player.maxHp}
          </div>
        </div>

        {/* Mana */}
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 11, color: '#7ec8e3' }}>
            💎 {player.mana}/{player.maxMana}
          </div>
          <div style={{ fontSize: 11, color: '#aaa' }}>
            🃏 {typeof player.deck === 'number' ? player.deck : player.deck?.length ?? 0}
          </div>
        </div>
      </div>

      {/* Board */}
      <div style={{
        minHeight: 110,
        background: 'rgba(255,255,255,0.04)',
        border: '1px dashed rgba(255,255,255,0.1)',
        borderRadius: 8,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 8,
        flexWrap: 'wrap',
      }}>
        {player.board?.length === 0 && (
          <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: 13 }}>
            {isOpponent ? 'Zone adverse' : 'Votre zone'}
          </span>
        )}
        {player.board?.map(card => (
          <Card
            key={card.instanceId}
            card={card}
            onBoard
            canAttack={!isOpponent && card.canAttack && !card.hasSummoningSickness && isMyTurn}
            selected={selectedCard === card.instanceId}
            onClick={() => onCreatureClick(card, isOpponent)}
            disabled={false}
          />
        ))}
      </div>
    </div>
  );
}
