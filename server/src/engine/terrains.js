const TERRAIN_TYPES = {
  plaine: {
    name: 'Plaine', emoji: '🌾', color: '#c8b850',
    bg: 'linear-gradient(160deg,#4a5020,#2a3010)',
    description: 'Étendue herbeuse et fertile. Les membres récupèrent plus vite.',
    effect: { trigger: 'start_turn', key: 'heal_creatures_in_zone', params: { amount: 1 } },
  },
  foret: {
    name: 'Forêt', emoji: '🌲', color: '#408040',
    bg: 'linear-gradient(160deg,#203820,#101808)',
    description: 'Bois dense. Les membres invoqués ici peuvent attaquer immédiatement.',
    effect: { trigger: 'on_place_creature', key: 'no_summoning_sickness', params: {} },
  },
  village: {
    name: 'Village', emoji: '🏘️', color: '#c09050',
    bg: 'linear-gradient(160deg,#483820,#281808)',
    description: 'Refuge paisible. Le propriétaire récupère 2 HP au début de son tour.',
    effect: { trigger: 'start_turn', key: 'heal_player', params: { amount: 2 } },
  },
  montagne: {
    name: 'Montagne', emoji: '⛰️', color: '#909898',
    bg: 'linear-gradient(160deg,#384040,#181c1c)',
    description: 'Sommets escarpés. Les membres gagnent +1 DEF lors de leur invocation.',
    effect: { trigger: 'on_place_creature', key: 'buff_defense_in_zone', params: { amount: 1 } },
  },
  ville: {
    name: 'Ville', emoji: '🏰', color: '#8090a0',
    bg: 'linear-gradient(160deg,#303848,#181e28)',
    description: 'Centre de pouvoir. Le propriétaire gagne +1 mana max.',
    effect: { trigger: 'on_place', key: 'bonus_mana_max', params: { amount: 1 } },
  },
};

module.exports = { TERRAIN_TYPES };