const { v4: uuidv4 } = require('uuid');

const MAX_HAND        = 8;
const MAX_BOARD_SLOTS = 7;   // 7 positions : L0,L1 | C0,C1,C2 | R0,R1
const MAX_CENTRAL     = 6;   // 6 terrains centraux partagés avec jetons
const STARTING_HP     = 20;
const STARTING_HAND   = 4;

// Noms des 7 slots du board joueur (colonne-rang)
const BOARD_SLOT_NAMES = ['L0','L1','C0','C1','C2','R0','R1'];

class GameState {
  constructor(player1, player2, deck1, deck2) {
    this.id = uuidv4();
    this.createdAt = Date.now();
    this.status = 'playing';
    this.winner = null;
    this.turn = 1;
    this.activePlayerIndex = 0;
    this.phase = 'draw';

    this.players = [
      this._initPlayer(player1, deck1),
      this._initPlayer(player2, deck2),
    ];

    // Zone centrale partagée : 6 terrains avec jetons (index 0-5)
    // Chaque slot : { card: null, token: null }
    // token : { value: 1-6, ownerId: userId, revealed: false }
    this.centralZone = Array.from({ length: 6 }, () => ({ card: null, token: null }));

    this.log = [];
  }

  _initPlayer(playerInfo, deckCards) {
    const deck = this._shuffleDeck([...deckCards]);
    const hand = deck.splice(0, STARTING_HAND).map(c => this._instanceCard(c));
    return {
      id:       playerInfo.id,
      username: playerInfo.username,
      hp:       STARTING_HP,
      maxHp:    STARTING_HP,
      mana:     0,
      maxMana:  0,
      hand,
      deck:     deck.map(c => this._instanceCard(c)),
      // Board : objet indexé par nom de slot pour les positions nommées
      boardSlots: Object.fromEntries(BOARD_SLOT_NAMES.map(n => [n, null])),
      // graveyard : dernière carte défaussée visible en haut
      graveyard: [],
      weapon:   null,
    };
  }

  _instanceCard(cardDef) {
    return {
      instanceId:       uuidv4(),
      ...cardDef,
      currentHp:        cardDef.hp     || 0,
      currentAttack:    cardDef.attack  || 0,
      currentDefense:   cardDef.defense || 0,
      canAttack:        false,
      hasSummoningSickness: true,
      silenced:         false,
      buffs:            [],
      slot:             null,   // nom du slot où la carte est placée
    };
  }

  _shuffleDeck(deck) {
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  // ── GETTERS ──────────────────────────────────────────────────────────────
  get activePlayer()   { return this.players[this.activePlayerIndex]; }
  get inactivePlayer() { return this.players[1 - this.activePlayerIndex]; }

  // ── SÉRIALISATION ─────────────────────────────────────────────────────────
  toJSON() {
    return {
      id:                this.id,
      status:            this.status,
      winner:            this.winner,
      turn:              this.turn,
      activePlayerIndex: this.activePlayerIndex,
      phase:             this.phase,
      centralZone:       this.centralZone.map(s => ({ ...s })),
      players: this.players.map(p => ({
        ...p,
        hand:       [...p.hand],
        deck:       [...p.deck],
        graveyard:  [...p.graveyard],
        boardSlots: { ...p.boardSlots },
      })),
      log: this.log.slice(-20),
    };
  }

  toPlayerView(playerIndex) {
    const state = this.toJSON();
    const oppIdx = 1 - playerIndex;
    state.myPlayerIndex = playerIndex;

    // Masquer la main adverse
    state.players[oppIdx] = {
      ...state.players[oppIdx],
      hand: state.players[oppIdx].hand.map(() => ({ instanceId: 'hidden', name: '???', type: 'hidden' })),
      deck: state.players[oppIdx].deck.length,
    };
    state.players[playerIndex] = {
      ...state.players[playerIndex],
      deck: state.players[playerIndex].deck.length,
    };

    // Masquer la valeur des jetons adverses non révélés
    state.centralZone = state.centralZone.map(slot => {
      if (!slot.token) return slot;
      const isOwn = slot.token.ownerId === state.players[playerIndex].id;
      if (!isOwn && !slot.token.revealed) {
        return { ...slot, token: { ...slot.token, value: null } };
      }
      return slot;
    });

    return state;
  }

  // ── DISPATCHER ───────────────────────────────────────────────────────────
  applyAction(action, playerIndex) {
    if (this.status !== 'playing') return { ok: false, error: 'Game is over' };
    if (playerIndex !== this.activePlayerIndex) return { ok: false, error: 'Not your turn' };

    switch (action.type) {
      case 'START_TURN':      return this._actionStartTurn();
      case 'PLAY_CARD':       return this._actionPlayCard(action, playerIndex);
      case 'ATTACK':          return this._actionAttack(action, playerIndex);
      case 'END_TURN':        return this._actionEndTurn();
      case 'PLACE_TOKEN':     return this._actionPlaceToken(action, playerIndex);
      case 'REVEAL_TOKEN':    return this._actionRevealToken(action, playerIndex);
      case 'REMOVE_TOKEN':    return this._actionRemoveToken(action, playerIndex);
      default: return { ok: false, error: `Unknown action: ${action.type}` };
    }
  }

  _log(msg) {
    this.log.push({ turn: this.turn, phase: this.phase, msg, ts: Date.now() });
  }

  // ── START TURN ───────────────────────────────────────────────────────────
  _actionStartTurn() {
    const p = this.activePlayer;
    p.maxMana = Math.min(p.maxMana + 1, 10);
    p.mana    = p.maxMana;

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
      p.hp -= 1;
      this._log(`${p.username} subit 1 dégât de fatigue (deck vide)`);
    }

    // Lever le malus d'invocation
    BOARD_SLOT_NAMES.forEach(slot => {
      if (p.boardSlots[slot]) {
        p.boardSlots[slot].hasSummoningSickness = false;
        p.boardSlots[slot].canAttack = true;
      }
    });

    this.phase = 'main';
    this._checkWinCondition();
    return { ok: true };
  }

  // ── PLAY CARD (avec slot nommé depuis drag & drop) ───────────────────────
  _actionPlayCard(action, playerIndex) {
    const p      = this.players[playerIndex];
    const cardIdx = p.hand.findIndex(c => c.instanceId === action.instanceId);
    if (cardIdx === -1) return { ok: false, error: 'Carte introuvable en main' };

    const card = p.hand[cardIdx];
    if (p.mana < card.cost) return { ok: false, error: 'Mana insuffisant' };

    p.mana -= card.cost;
    p.hand.splice(cardIdx, 1);

    if (card.type === 'creature') {
      const slot = action.slot || this._firstFreeSlot(p);
      if (!slot) return { ok: false, error: 'Plateau plein' };
      if (p.boardSlots[slot] !== null) return { ok: false, error: `Slot ${slot} déjà occupé` };
      card.hasSummoningSickness = true;
      card.canAttack = false;
      card.slot = slot;
      p.boardSlots[slot] = card;
      this._log(`${p.username} place ${card.name} en ${slot}`);
      this._applyEffect(card, 'on_play', action.target, playerIndex);
    } else {
      this._log(`${p.username} joue ${card.name}`);
      this._applyEffect(card, 'cast', action.target, playerIndex);
      p.graveyard.push(card);
    }

    this._checkWinCondition();
    return { ok: true };
  }

  _firstFreeSlot(player) {
    return BOARD_SLOT_NAMES.find(s => player.boardSlots[s] === null) || null;
  }

  // ── ATTACK ───────────────────────────────────────────────────────────────
  _actionAttack(action, playerIndex) {
    const attacker = this._findOnBoard(this.activePlayer, action.attackerId);
    if (!attacker)                     return { ok: false, error: 'Attaquant introuvable' };
    if (!attacker.canAttack || attacker.hasSummoningSickness)
                                       return { ok: false, error: 'Ce membre ne peut pas attaquer' };

    attacker.canAttack = false;

    if (action.targetType === 'player') {
      this.inactivePlayer.hp -= attacker.currentAttack;
      this._log(`${attacker.name} attaque ${this.inactivePlayer.username} pour ${attacker.currentAttack}`);
    } else if (action.targetType === 'creature') {
      const defender = this._findOnBoard(this.inactivePlayer, action.targetId);
      if (!defender) return { ok: false, error: 'Cible introuvable' };
      this._resolveCombat(attacker, defender);
    }

    this._cleanDeadCreatures();
    this._checkWinCondition();
    return { ok: true };
  }

  _findOnBoard(player, instanceId) {
    for (const slot of BOARD_SLOT_NAMES) {
      if (player.boardSlots[slot]?.instanceId === instanceId) return player.boardSlots[slot];
    }
    return null;
  }

  _resolveCombat(attacker, defender) {
    const atkDmg = Math.max(0, attacker.currentAttack - defender.currentDefense);
    const defDmg = Math.max(0, defender.currentAttack - attacker.currentDefense);
    defender.currentHp -= atkDmg;
    attacker.currentHp -= defDmg;
    this._log(`${attacker.name} vs ${defender.name} → ${atkDmg}/${defDmg} dégâts`);
  }

  _cleanDeadCreatures() {
    for (const p of this.players) {
      for (const slot of BOARD_SLOT_NAMES) {
        const card = p.boardSlots[slot];
        if (card && card.currentHp <= 0) {
          p.graveyard.push(card);
          p.boardSlots[slot] = null;
          this._log(`${card.name} est éliminé`);
        }
      }
    }
  }

  // ── END TURN ─────────────────────────────────────────────────────────────
  _actionEndTurn() {
    this._log(`${this.activePlayer.username} termine son tour`);
    this.activePlayerIndex = 1 - this.activePlayerIndex;
    this.phase = 'draw';
    this.turn++;
    return { ok: true };
  }

  // ── JETONS ZONE CENTRALE ─────────────────────────────────────────────────
  _actionPlaceToken(action, playerIndex) {
    const { slotIndex, value } = action;
    if (slotIndex < 0 || slotIndex > 5) return { ok: false, error: 'Slot central invalide' };
    if (value < 1 || value > 6)         return { ok: false, error: 'Valeur de jeton 1-6 uniquement' };
    if (this.centralZone[slotIndex].token) return { ok: false, error: 'Slot déjà occupé par un jeton' };

    const playerId = this.players[playerIndex].id;
    this.centralZone[slotIndex].token = { value, ownerId: playerId, revealed: false };
    this._log(`${this.players[playerIndex].username} place un jeton en zone centrale ${slotIndex + 1}`);
    return { ok: true };
  }

  _actionRevealToken(action, playerIndex) {
    const { slotIndex } = action;
    const slot = this.centralZone[slotIndex];
    if (!slot?.token)                                        return { ok: false, error: 'Pas de jeton ici' };
    if (slot.token.ownerId !== this.players[playerIndex].id) return { ok: false, error: 'Ce jeton ne vous appartient pas' };
    slot.token.revealed = true;
    this._log(`${this.players[playerIndex].username} révèle son jeton : ${slot.token.value}`);
    return { ok: true };
  }

  _actionRemoveToken(action, playerIndex) {
    const { slotIndex } = action;
    const slot = this.centralZone[slotIndex];
    if (!slot?.token)                                        return { ok: false, error: 'Pas de jeton ici' };
    if (slot.token.ownerId !== this.players[playerIndex].id) return { ok: false, error: 'Ce jeton ne vous appartient pas' };
    slot.token = null;
    this._log(`${this.players[playerIndex].username} retire son jeton`);
    return { ok: true };
  }

  // ── EFFETS ───────────────────────────────────────────────────────────────
  _applyEffect(card, trigger, target, playerIndex) {
    if (!card.effect_key) return;
    const params  = card.effect_params ? JSON.parse(card.effect_params) : {};
    const caster  = this.players[playerIndex];
    const opponent = this.players[1 - playerIndex];

    switch (card.effect_key) {
      case 'damage_target': {
        if (target?.type === 'player') {
          opponent.hp -= params.amount;
          this._log(`${card.name} inflige ${params.amount} dégâts à ${opponent.username}`);
        } else if (target?.instanceId) {
          const t = this._findOnBoard(opponent, target.instanceId);
          if (t) { t.currentHp -= params.amount; this._log(`${card.name} inflige ${params.amount} à ${t.name}`); }
        }
        break;
      }
      case 'damage_all_enemies': {
        BOARD_SLOT_NAMES.forEach(s => {
          if (opponent.boardSlots[s]) opponent.boardSlots[s].currentHp -= params.amount;
        });
        this._log(`${card.name} inflige ${params.amount} à toutes les créatures ennemies`);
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
          const t = this._findOnBoard(caster, target.instanceId);
          if (t) { t.currentAttack += params.amount; this._log(`${t.name} +${params.amount} ATK`); }
        }
        break;
      }
      case 'buff_defense': {
        if (target?.instanceId) {
          const t = this._findOnBoard(caster, target.instanceId);
          if (t) { t.currentDefense += params.amount; this._log(`${t.name} +${params.amount} DEF`); }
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
          const t = this._findOnBoard(opponent, target.instanceId);
          if (t) {
            t.silenced = true; t.currentAttack = t.attack; t.currentDefense = t.defense; t.buffs = [];
            this._log(`${t.name} est réduit au silence`);
          }
        }
        break;
      }
    }
  }

  // ── WIN CONDITION ─────────────────────────────────────────────────────────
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