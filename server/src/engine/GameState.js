const { v4: uuidv4 } = require('uuid');

const PHASES = ['draw', 'main', 'combat', 'end'];
const MAX_HAND = 8;
const MAX_BOARD = 6;
const STARTING_HP = 20;
const STARTING_HAND = 4;

class GameState {
  constructor(player1, player2, deck1, deck2) {
    this.id = uuidv4();
    this.createdAt = Date.now();
    this.status = 'playing'; // playing | finished
    this.winner = null;

    this.turn = 1;
    this.activePlayerIndex = 0;
    this.phase = 'draw';

    this.players = [
      this._initPlayer(player1, deck1),
      this._initPlayer(player2, deck2),
    ];

    this.log = [];
  }

  _initPlayer(playerInfo, deckCards) {
    const deck = this._shuffleDeck([...deckCards]);
    const hand = deck.splice(0, STARTING_HAND).map(c => this._instanceCard(c));
    return {
      id: playerInfo.id,
      username: playerInfo.username,
      hp: STARTING_HP,
      maxHp: STARTING_HP,
      mana: 0,
      maxMana: 0,
      hand,
      deck: deck.map(c => this._instanceCard(c)),
      board: [],
      graveyard: [],
      weapon: null,
    };
  }

  _instanceCard(cardDef) {
    return {
      instanceId: uuidv4(),
      ...cardDef,
      currentHp: cardDef.hp || 0,
      currentAttack: cardDef.attack || 0,
      currentDefense: cardDef.defense || 0,
      canAttack: false,
      hasSummoningSickness: true,
      silenced: false,
      buffs: [],
    };
  }

  _shuffleDeck(deck) {
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  // --- GETTERS ---
  get activePlayer() { return this.players[this.activePlayerIndex]; }
  get inactivePlayer() { return this.players[1 - this.activePlayerIndex]; }

  toJSON() {
    return {
      id: this.id,
      status: this.status,
      winner: this.winner,
      turn: this.turn,
      activePlayerIndex: this.activePlayerIndex,
      phase: this.phase,
      players: this.players.map(p => ({
        ...p,
        hand: [...p.hand],
        deck: [...p.deck],
        board: [...p.board],
        graveyard: [...p.graveyard],
      })),
      log: this.log.slice(-20),
    };
  }

  // Hide opponent hand from a player's perspective
  toPlayerView(playerIndex) {
    const state = this.toJSON();  // already a deep copy — safe to mutate
    const opponentIndex = 1 - playerIndex;
    state.myPlayerIndex = playerIndex;
    state.players[opponentIndex] = {
      ...state.players[opponentIndex],
      hand: state.players[opponentIndex].hand.map(() => ({ instanceId: 'hidden', name: '???', type: 'hidden' })),
      deck: state.players[opponentIndex].deck.length,
    };
    state.players[playerIndex] = {
      ...state.players[playerIndex],
      deck: state.players[playerIndex].deck.length,
    };
    return state;
  }

  // --- ACTION DISPATCHER ---
  applyAction(action, playerIndex) {
    if (this.status !== 'playing') return { ok: false, error: 'Game is over' };
    if (playerIndex !== this.activePlayerIndex) return { ok: false, error: 'Not your turn' };

    switch (action.type) {
      case 'START_TURN': return this._actionStartTurn();
      case 'PLAY_CARD':  return this._actionPlayCard(action, playerIndex);
      case 'ATTACK':     return this._actionAttack(action, playerIndex);
      case 'END_TURN':   return this._actionEndTurn();
      default:           return { ok: false, error: `Unknown action: ${action.type}` };
    }
  }

  _log(message) {
    this.log.push({ turn: this.turn, phase: this.phase, msg: message, ts: Date.now() });
  }

  // --- START TURN ---
  _actionStartTurn() {
    const p = this.activePlayer;

    // Increase mana
    p.maxMana = Math.min(p.maxMana + 1, 10);
    p.mana = p.maxMana;

    // Draw a card
    if (p.deck.length > 0) {
      const drawn = p.deck.shift();
      if (p.hand.length < MAX_HAND) {
        p.hand.push(drawn);
        this._log(`${p.username} pioche ${drawn.name}`);
      } else {
        p.graveyard.push(drawn);
        this._log(`${p.username} brûle ${drawn.name} (main pleine)`);
      }
    } else {
      // Fatigue
      p.hp -= 1;
      this._log(`${p.username} subit 1 dégât de fatigue (deck vide)`);
    }

    // Remove summoning sickness from board creatures
    p.board.forEach(c => { c.hasSummoningSickness = false; c.canAttack = true; });

    this.phase = 'main';
    this._checkWinCondition();
    return { ok: true };
  }

  // --- PLAY CARD ---
  _actionPlayCard(action, playerIndex) {
    const p = this.players[playerIndex];
    const cardIdx = p.hand.findIndex(c => c.instanceId === action.instanceId);
    if (cardIdx === -1) return { ok: false, error: 'Card not in hand' };

    const card = p.hand[cardIdx];
    if (p.mana < card.cost) return { ok: false, error: 'Not enough mana' };
    if (card.type === 'creature' && p.board.length >= MAX_BOARD) return { ok: false, error: 'Board full' };

    p.mana -= card.cost;
    p.hand.splice(cardIdx, 1);

    if (card.type === 'creature') {
      card.hasSummoningSickness = true;
      card.canAttack = false;
      p.board.push(card);
      this._log(`${p.username} joue la créature ${card.name}`);
      this._applyEffect(card, 'on_play', action.target, playerIndex);
    } else if (card.type === 'spell' || card.type === 'artifact') {
      this._log(`${p.username} joue ${card.name}`);
      this._applyEffect(card, 'cast', action.target, playerIndex);
      p.graveyard.push(card);
    }

    this._checkWinCondition();
    return { ok: true };
  }

  // --- ATTACK ---
  _actionAttack(action, playerIndex) {
    const attacker = this.activePlayer.board.find(c => c.instanceId === action.attackerId);
    if (!attacker) return { ok: false, error: 'Attacker not found' };
    if (!attacker.canAttack || attacker.hasSummoningSickness) return { ok: false, error: 'Creature cannot attack' };

    attacker.canAttack = false;

    if (action.targetType === 'player') {
      const targetPlayer = this.inactivePlayer;
      targetPlayer.hp -= attacker.currentAttack;
      this._log(`${attacker.name} attaque ${targetPlayer.username} pour ${attacker.currentAttack} dégâts`);
    } else if (action.targetType === 'creature') {
      const defender = this.inactivePlayer.board.find(c => c.instanceId === action.targetId);
      if (!defender) return { ok: false, error: 'Target not found' };
      this._resolveCombat(attacker, defender, playerIndex);
    }

    this._cleanDeadCreatures();
    this._checkWinCondition();
    return { ok: true };
  }

  _resolveCombat(attacker, defender, attackerPlayerIndex) {
    const atkDmg = Math.max(0, attacker.currentAttack - defender.currentDefense);
    const defDmg = Math.max(0, defender.currentAttack - attacker.currentDefense);

    defender.currentHp -= atkDmg;
    attacker.currentHp -= defDmg;

    this._log(`${attacker.name} (${attacker.currentAttack} ATK) vs ${defender.name} → ${atkDmg}/${defDmg} dégâts`);
  }

  _cleanDeadCreatures() {
    for (const p of this.players) {
      const dead = p.board.filter(c => c.currentHp <= 0);
      dead.forEach(c => {
        p.graveyard.push(c);
        this._log(`${c.name} est mort`);
      });
      p.board = p.board.filter(c => c.currentHp > 0);
    }
  }

  // --- END TURN ---
  _actionEndTurn() {
    this._log(`${this.activePlayer.username} termine son tour`);
    this.activePlayerIndex = 1 - this.activePlayerIndex;
    this.phase = 'draw';  // next player must draw
    this.turn++;
    return { ok: true };
  }

  // --- EFFECTS ENGINE ---
  _applyEffect(card, trigger, target, playerIndex) {
    if (!card.effect_key) return;
    const params = card.effect_params ? JSON.parse(card.effect_params) : {};
    const caster = this.players[playerIndex];
    const opponent = this.players[1 - playerIndex];

    switch (card.effect_key) {
      case 'damage_target': {
        if (target?.type === 'player') {
          opponent.hp -= params.amount;
          this._log(`${card.name} inflige ${params.amount} dégâts à ${opponent.username}`);
        } else if (target?.instanceId) {
          const t = opponent.board.find(c => c.instanceId === target.instanceId);
          if (t) { t.currentHp -= params.amount; this._log(`${card.name} inflige ${params.amount} dégâts à ${t.name}`); }
        }
        break;
      }
      case 'damage_all_enemies': {
        opponent.board.forEach(c => { c.currentHp -= params.amount; });
        this._log(`${card.name} inflige ${params.amount} dégâts à toutes les créatures ennemies`);
        this._cleanDeadCreatures();
        break;
      }
      case 'heal_player': {
        caster.hp = Math.min(caster.hp + params.amount, caster.maxHp);
        this._log(`${card.name} soigne ${caster.username} de ${params.amount} HP`);
        break;
      }
      case 'buff_attack': {
        if (target?.instanceId) {
          const t = caster.board.find(c => c.instanceId === target.instanceId);
          if (t) { t.currentAttack += params.amount; this._log(`${t.name} gagne +${params.amount} ATK`); }
        }
        break;
      }
      case 'buff_defense': {
        if (target?.instanceId) {
          const t = caster.board.find(c => c.instanceId === target.instanceId);
          if (t) { t.currentDefense += params.amount; this._log(`${t.name} gagne +${params.amount} DEF`); }
        }
        break;
      }
      case 'gain_mana': {
        caster.mana = Math.min(caster.mana + params.amount, caster.maxMana);
        this._log(`${caster.username} gagne ${params.amount} mana`);
        break;
      }
      case 'silence_target': {
        if (target?.instanceId) {
          const t = opponent.board.find(c => c.instanceId === target.instanceId);
          if (t) {
            t.silenced = true;
            t.currentAttack = t.attack;
            t.currentDefense = t.defense;
            t.buffs = [];
            this._log(`${t.name} est réduit au silence`);
          }
        }
        break;
      }
    }
  }

  // --- WIN CONDITION ---
  _checkWinCondition() {
    for (const p of this.players) {
      if (p.hp <= 0) {
        this.status = 'finished';
        const winner = this.players.find(x => x.id !== p.id);
        this.winner = winner?.id || null;
        this._log(`💀 ${p.username} est vaincu ! ${winner?.username} gagne !`);
        return;
      }
    }
  }
}

module.exports = GameState;