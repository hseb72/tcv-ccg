const { v4: uuidv4 } = require('uuid');
const { TERRAIN_TYPES } = require('./terrains');

const MAX_HAND         = 8;
const STARTING_HP      = 20;
const STARTING_HAND    = 4;
const BOARD_SLOT_NAMES = ['L0','L1','C0','C1','C2','R0','R1'];

// Chaque joueur reçoit exactement ces 5 types de terrain
const PLAYER_TERRAIN_POOL = ['plaine','foret','foret','village','montagne'];

// Les 5 emplacements alloués à chaque joueur :
//   1 dans sa propre zone (PT0..PT3, excluant PT3 réservé à la Ville)
//   2 dans la zone centrale (CT0..CT5)
//   2 dans la zone adverse (OPT0..OPT3, vue depuis l'adversaire = PT0..PT3)
// PT3 reste vide (prévu pour la Ville, non implémentée ici)

class GameState {
  constructor(player1, player2, deck1, deck2) {
    this.id                = uuidv4();
    this.createdAt         = Date.now();
    this.status            = 'playing';
    this.winner            = null;
    this.turn              = 1;
    this.activePlayerIndex = 0;
    this.phase             = 'draw';

    this.players = [
      this._initPlayer(player1, deck1),
      this._initPlayer(player2, deck2),
    ];

    // Zone centrale partagée : 6 slots, chacun peut avoir un terrain + un jeton
    this.centralTerrainSlots = Array.from({ length: 6 }, (_, i) => ({
      slotId:  `CT${i}`,
      terrain: null,
      ownedBy: null,
      token:   null,
    }));

    this.log = [];

    // Placement automatique des terrains pour les deux joueurs
    this._placeAllTerrains();
  }

  _initPlayer(playerInfo, deckCards) {
    const deck = this._shuffleDeck([...deckCards]);
    const hand = deck.splice(0, STARTING_HAND).map(c => this._instanceCard(c));
    return {
      id:         playerInfo.id,
      username:   playerInfo.username,
      hp:         STARTING_HP,
      maxHp:      STARTING_HP,
      mana:       0,
      maxMana:    0,
      hand,
      deck:       deck.map(c => this._instanceCard(c)),
      boardSlots: Object.fromEntries(BOARD_SLOT_NAMES.map(n => [n, null])),
      graveyard:  [],
      weapon:     null,
      // 4 slots terrain dans sa propre zone (PT0..PT3)
      // PT3 = emplacement ville (réservé, peut rester vide pour l'instant)
      ownTerrainSlots: {
        PT0: { slotId:'PT0', terrain:null, ownedBy:null },
        PT1: { slotId:'PT1', terrain:null, ownedBy:null },
        PT2: { slotId:'PT2', terrain:null, ownedBy:null },
        PT3: { slotId:'PT3', terrain:null, ownedBy:null },  // réservé ville
      },
    };
  }

  // ── PLACEMENT AUTOMATIQUE DES TERRAINS ──────────────────────────────────
  // Règles fixes :
  //   CT2 + CT3 → plaines sans propriétaire
  //   PT3 de chaque joueur → ville (propriétaire = ce joueur)
  //   Joueur 0 : pool aléatoire sur PT2, PT0+PT1 adverses, CT4+CT5
  //   Joueur 1 : pool aléatoire sur PT2, PT0+PT1 adverses, CT0+CT1
  _placeAllTerrains() {
    // 1. Plaines fixes CT2 et CT3
    this.centralTerrainSlots[2] = { slotId:'CT2', terrain: this._makeTerrainCard('plaine','ct2'), ownedBy:null, token:null };
    this.centralTerrainSlots[3] = { slotId:'CT3', terrain: this._makeTerrainCard('plaine','ct3'), ownedBy:null, token:null };
    this._log('Plaines fixes placées en CT2 et CT3');

    // 2. Ville fixe sur PT3 de chaque joueur
    for (let pi = 0; pi < 2; pi++) {
      const p    = this.players[pi];
      const ville = this._makeTerrainCard('ville', `p${pi}t3`);
      p.ownTerrainSlots['PT3'] = { slotId:'PT3', terrain: ville, ownedBy: p.id };
      this._applyTerrainOnPlace(ville, pi);
      this._log(`${p.username} : Ville → PT3`);
    }

    // 3. Slots fixes par joueur pour les 5 terrains aléatoires
    const CONFIG = [
      { own:'PT2', oppSlots:['PT0','PT1'], centralIdxs:[4,5] }, // joueur 0
      { own:'PT2', oppSlots:['PT0','PT1'], centralIdxs:[0,1] }, // joueur 1
    ];

    for (let pi = 0; pi < 2; pi++) {
      const p   = this.players[pi];
      const opp = this.players[1 - pi];
      const cfg = CONFIG[pi];

      // Pool : plaine, forêt×2, village, montagne — mélangé
      const pool = this._shuffleDeck(
        PLAYER_TERRAIN_POOL.map((type, i) => this._makeTerrainCard(type, `p${pi}r${i}`))
      );
      let idx = 0;

      // PT2 propre
      p.ownTerrainSlots[cfg.own] = { slotId:cfg.own, terrain:pool[idx], ownedBy:p.id };
      this._applyTerrainOnPlace(pool[idx], pi);
      this._log(`${p.username} : ${pool[idx].name} → ${cfg.own}`);
      idx++;

      // PT0 + PT1 de l'adversaire
      cfg.oppSlots.forEach(slotId => {
        opp.ownTerrainSlots[slotId] = { slotId, terrain:pool[idx], ownedBy:p.id };
        this._applyTerrainOnPlace(pool[idx], pi);
        this._log(`${p.username} : ${pool[idx].name} → adverse ${slotId}`);
        idx++;
      });

      // CT4+CT5 (joueur 0) ou CT0+CT1 (joueur 1)
      cfg.centralIdxs.forEach(ci => {
        this.centralTerrainSlots[ci] = { slotId:`CT${ci}`, terrain:pool[idx], ownedBy:p.id, token:null };
        this._applyTerrainOnPlace(pool[idx], pi);
        this._log(`${p.username} : ${pool[idx].name} → CT${ci}`);
        idx++;
      });
    }
  }

  _makeTerrainCard(type, playerIndex) {
    const def = TERRAIN_TYPES[type];
    return {
      instanceId:  uuidv4(),
      terrainType: type,
      name:        def.name,
      emoji:       def.emoji,
      color:       def.color,
      bg:          def.bg,
      description: def.description,
      effect:      def.effect,
      type:        'terrain',
    };
  }

  _instanceCard(cardDef) {
    return {
      instanceId:           uuidv4(),
      ...cardDef,
      currentHp:            cardDef.hp      || 0,
      currentAttack:        cardDef.attack   || 0,
      currentDefense:       cardDef.defense  || 0,
      canAttack:            false,
      hasSummoningSickness: true,
      silenced:             false,
      buffs:                [],
      slot:                 null,
    };
  }

  _shuffleDeck(deck) {
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  get activePlayer()   { return this.players[this.activePlayerIndex]; }
  get inactivePlayer() { return this.players[1 - this.activePlayerIndex]; }

  // ── SÉRIALISATION ─────────────────────────────────────────────────────────
  toJSON() {
    return {
      id:                  this.id,
      status:              this.status,
      winner:              this.winner,
      turn:                this.turn,
      activePlayerIndex:   this.activePlayerIndex,
      phase:               this.phase,
      centralTerrainSlots: this.centralTerrainSlots.map(s => ({ ...s })),
      players: this.players.map(p => ({
        ...p,
        hand:            [...p.hand],
        deck:            [...p.deck],
        graveyard:       [...p.graveyard],
        boardSlots:      { ...p.boardSlots },
        ownTerrainSlots: { ...p.ownTerrainSlots },
      })),
      log: this.log.slice(-20),
    };
  }

  toPlayerView(playerIndex) {
    const state  = this.toJSON();
    const oppIdx = 1 - playerIndex;
    state.myPlayerIndex = playerIndex;

    // Masquer main adverse
    state.players[oppIdx] = {
      ...state.players[oppIdx],
      hand: state.players[oppIdx].hand.map(() => ({ instanceId:'hidden', name:'???', type:'hidden' })),
      deck: state.players[oppIdx].deck.length,
    };
    state.players[playerIndex] = {
      ...state.players[playerIndex],
      deck: state.players[playerIndex].deck.length,
    };

    // Masquer valeur des jetons adverses non révélés
    state.centralTerrainSlots = state.centralTerrainSlots.map(slot => {
      if (!slot.token) return slot;
      const isOwn = slot.token.ownerId === state.players[playerIndex].id;
      if (!isOwn && !slot.token.revealed) {
        return { ...slot, token: { ...slot.token, value: null } };
      }
      return slot;
    });

    return state;
  }

  // ── DISPATCHER ────────────────────────────────────────────────────────────
  applyAction(action, playerIndex) {
    if (this.status !== 'playing') return { ok:false, error:'Partie non active' };
    if (playerIndex !== this.activePlayerIndex) return { ok:false, error:'Ce n\'est pas votre tour' };

    switch (action.type) {
      case 'START_TURN':   return this._actionStartTurn();
      case 'PLAY_CARD':    return this._actionPlayCard(action, playerIndex);
      case 'ATTACK':       return this._actionAttack(action, playerIndex);
      case 'END_TURN':     return this._actionEndTurn();
      case 'PLACE_TOKEN':  return this._actionPlaceToken(action, playerIndex);
      case 'REVEAL_TOKEN': return this._actionRevealToken(action, playerIndex);
      case 'REMOVE_TOKEN': return this._actionRemoveToken(action, playerIndex);
      default: return { ok:false, error:`Action inconnue : ${action.type}` };
    }
  }

  _log(msg) {
    this.log.push({ turn:this.turn, phase:this.phase, msg, ts:Date.now() });
  }

  // ── EFFETS TERRAIN ON_PLACE ───────────────────────────────────────────────
  _applyTerrainOnPlace(card, ownerIndex) {
    if (card.effect?.trigger !== 'on_place') return;
    const owner = this.players[ownerIndex];
    switch (card.effect.key) {
      case 'bonus_mana_max':
        owner.maxMana = Math.min(owner.maxMana + card.effect.params.amount, 10);
        break;
    }
  }

  // Effets terrain actifs au début du tour
  _applyStartTurnTerrainEffects(playerIndex) {
    const p = this.players[playerIndex];

    const allSlots = [
      ...Object.values(p.ownTerrainSlots),
      ...this.centralTerrainSlots,
      ...Object.values(this.players[1 - playerIndex].ownTerrainSlots),
    ];

    for (const slot of allSlots) {
      if (!slot.terrain || slot.ownedBy !== p.id) continue;
      const eff = slot.terrain.effect;
      if (!eff || eff.trigger !== 'start_turn') continue;

      switch (eff.key) {
        case 'heal_player':
          p.hp = Math.min(p.hp + eff.params.amount, p.maxHp);
          this._log(`${slot.terrain.name} : ${p.username} récupère ${eff.params.amount} HP`);
          break;
        case 'heal_creatures_in_zone':
          BOARD_SLOT_NAMES.forEach(s => {
            if (p.boardSlots[s]) {
              p.boardSlots[s].currentHp = Math.min(
                p.boardSlots[s].currentHp + eff.params.amount,
                p.boardSlots[s].hp
              );
            }
          });
          this._log(`${slot.terrain.name} : membres de ${p.username} régénèrent ${eff.params.amount} HP`);
          break;
      }
    }
  }

  // Effet forêt sur les créatures invoquées
  _applyForestEffect(playerIndex) {
    const p = this.players[playerIndex];
    const allSlots = [
      ...Object.values(p.ownTerrainSlots),
      ...this.centralTerrainSlots,
      ...Object.values(this.players[1 - playerIndex].ownTerrainSlots),
    ];
    return allSlots.some(s => s.terrain?.terrainType === 'foret' && s.ownedBy === p.id);
  }

  // ── START TURN ────────────────────────────────────────────────────────────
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
      this._log(`${p.username} subit 1 dégât de fatigue`);
    }

    BOARD_SLOT_NAMES.forEach(s => {
      if (p.boardSlots[s]) {
        p.boardSlots[s].hasSummoningSickness = false;
        p.boardSlots[s].canAttack = true;
      }
    });

    this._applyStartTurnTerrainEffects(this.activePlayerIndex);
    this.phase = 'main';
    this._checkWinCondition();
    return { ok:true };
  }

  // ── PLAY CARD ─────────────────────────────────────────────────────────────
  _actionPlayCard(action, playerIndex) {
    const p       = this.players[playerIndex];
    const cardIdx = p.hand.findIndex(c => c.instanceId === action.instanceId);
    if (cardIdx === -1) return { ok:false, error:'Carte introuvable en main' };

    const card = p.hand[cardIdx];
    if (p.mana < card.cost) return { ok:false, error:'Mana insuffisant' };

    p.mana -= card.cost;
    p.hand.splice(cardIdx, 1);

    if (card.type === 'creature') {
      const slot = action.slot || this._firstFreeSlot(p);
      if (!slot) return { ok:false, error:'Plateau plein' };
      if (p.boardSlots[slot] !== null) return { ok:false, error:`Slot ${slot} déjà occupé` };

      card.hasSummoningSickness = true;
      card.canAttack = false;
      // Forêt : pas de malus d'invocation
      if (this._applyForestEffect(playerIndex)) {
        card.hasSummoningSickness = false;
        card.canAttack = true;
        this._log(`Forêt : ${card.name} peut attaquer immédiatement`);
      }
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
    return { ok:true };
  }

  _firstFreeSlot(player) {
    return BOARD_SLOT_NAMES.find(s => player.boardSlots[s] === null) || null;
  }

  // ── ATTACK ────────────────────────────────────────────────────────────────
  _actionAttack(action, playerIndex) {
    const attacker = this._findOnBoard(this.activePlayer, action.attackerId);
    if (!attacker) return { ok:false, error:'Attaquant introuvable' };
    if (!attacker.canAttack || attacker.hasSummoningSickness)
      return { ok:false, error:'Ce membre ne peut pas attaquer' };

    attacker.canAttack = false;

    if (action.targetType === 'player') {
      this.inactivePlayer.hp -= attacker.currentAttack;
      this._log(`${attacker.name} attaque ${this.inactivePlayer.username} pour ${attacker.currentAttack}`);
    } else if (action.targetType === 'creature') {
      const defender = this._findOnBoard(this.inactivePlayer, action.targetId);
      if (!defender) return { ok:false, error:'Cible introuvable' };
      this._resolveCombat(attacker, defender);
    }

    this._cleanDeadCreatures();
    this._checkWinCondition();
    return { ok:true };
  }

  _findOnBoard(player, instanceId) {
    for (const s of BOARD_SLOT_NAMES) {
      if (player.boardSlots[s]?.instanceId === instanceId) return player.boardSlots[s];
    }
    return null;
  }

  _resolveCombat(a, d) {
    const atkDmg = Math.max(0, a.currentAttack - d.currentDefense);
    const defDmg = Math.max(0, d.currentAttack - a.currentDefense);
    d.currentHp -= atkDmg;
    a.currentHp -= defDmg;
    this._log(`${a.name} vs ${d.name} → ${atkDmg}/${defDmg}`);
  }

  _cleanDeadCreatures() {
    for (const p of this.players) {
      for (const s of BOARD_SLOT_NAMES) {
        const c = p.boardSlots[s];
        if (c && c.currentHp <= 0) {
          p.graveyard.push(c);
          p.boardSlots[s] = null;
          this._log(`${c.name} est éliminé`);
        }
      }
    }
  }

  // ── END TURN ──────────────────────────────────────────────────────────────
  _actionEndTurn() {
    this._log(`${this.activePlayer.username} termine son tour`);
    this.activePlayerIndex = 1 - this.activePlayerIndex;
    this.phase = 'draw';
    this.turn++;
    return { ok:true };
  }

  // ── JETONS ────────────────────────────────────────────────────────────────
  _actionPlaceToken({ slotIndex, value }, playerIndex) {
    if (slotIndex < 0 || slotIndex > 5) return { ok:false, error:'Slot invalide' };
    if (value < 1 || value > 6)         return { ok:false, error:'Valeur 1-6 uniquement' };
    if (this.centralTerrainSlots[slotIndex].token)
      return { ok:false, error:'Slot déjà occupé par un jeton' };
    this.centralTerrainSlots[slotIndex].token = { value, ownerId:this.players[playerIndex].id, revealed:false };
    this._log(`${this.players[playerIndex].username} pose un jeton sur CT${slotIndex}`);
    return { ok:true };
  }

  _actionRevealToken({ slotIndex }, playerIndex) {
    const slot = this.centralTerrainSlots[slotIndex];
    if (!slot?.token) return { ok:false, error:'Pas de jeton ici' };
    if (slot.token.ownerId !== this.players[playerIndex].id) return { ok:false, error:'Ce jeton ne vous appartient pas' };
    slot.token.revealed = true;
    this._log(`${this.players[playerIndex].username} révèle son jeton : ${slot.token.value}`);
    return { ok:true };
  }

  _actionRemoveToken({ slotIndex }, playerIndex) {
    const slot = this.centralTerrainSlots[slotIndex];
    if (!slot?.token) return { ok:false, error:'Pas de jeton ici' };
    if (slot.token.ownerId !== this.players[playerIndex].id) return { ok:false, error:'Ce jeton ne vous appartient pas' };
    slot.token = null;
    this._log(`${this.players[playerIndex].username} retire son jeton`);
    return { ok:true };
  }

  // ── EFFETS CARTES ─────────────────────────────────────────────────────────
  _applyEffect(card, trigger, target, playerIndex) {
    if (!card.effect_key) return;
    const params   = card.effect_params ? JSON.parse(card.effect_params) : {};
    const caster   = this.players[playerIndex];
    const opponent = this.players[1 - playerIndex];

    switch (card.effect_key) {
      case 'damage_target':
        if (target?.type === 'player') {
          opponent.hp -= params.amount;
          this._log(`${card.name} inflige ${params.amount} à ${opponent.username}`);
        } else if (target?.instanceId) {
          const t = this._findOnBoard(opponent, target.instanceId);
          if (t) { t.currentHp -= params.amount; this._log(`${card.name} inflige ${params.amount} à ${t.name}`); }
        }
        break;
      case 'damage_all_enemies':
        BOARD_SLOT_NAMES.forEach(s => { if (opponent.boardSlots[s]) opponent.boardSlots[s].currentHp -= params.amount; });
        this._cleanDeadCreatures();
        this._log(`${card.name} inflige ${params.amount} à toutes les créatures`);
        break;
      case 'heal_player':
        caster.hp = Math.min(caster.hp + params.amount, caster.maxHp);
        this._log(`${card.name} soigne ${caster.username} de ${params.amount}`);
        break;
      case 'buff_attack':
        if (target?.instanceId) {
          const t = this._findOnBoard(caster, target.instanceId);
          if (t) { t.currentAttack += params.amount; this._log(`${t.name} +${params.amount} ATK`); }
        }
        break;
      case 'buff_defense':
        if (target?.instanceId) {
          const t = this._findOnBoard(caster, target.instanceId);
          if (t) { t.currentDefense += params.amount; this._log(`${t.name} +${params.amount} DEF`); }
        }
        break;
      case 'gain_mana':
        caster.mana = Math.min(caster.mana + params.amount, caster.maxMana);
        this._log(`${caster.username} gagne ${params.amount} mana`);
        break;
      case 'silence_target':
        if (target?.instanceId) {
          const t = this._findOnBoard(opponent, target.instanceId);
          if (t) {
            t.silenced = true; t.currentAttack = t.attack;
            t.currentDefense = t.defense; t.buffs = [];
            this._log(`${t.name} réduit au silence`);
          }
        }
        break;
    }
  }

  // ── WIN CONDITION ─────────────────────────────────────────────────────────
  _checkWinCondition() {
    for (const p of this.players) {
      if (p.hp <= 0) {
        this.status = 'finished';
        this.winner = this.players.find(x => x.id !== p.id)?.id || null;
        this._log(`💀 ${p.username} est vaincu !`);
        return;
      }
    }
  }
}

module.exports = GameState;