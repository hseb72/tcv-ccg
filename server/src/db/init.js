const db = require('./db');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');

// Execute schema (split by semicolons to run each statement)
schema.split(';').map(s => s.trim()).filter(Boolean).forEach(stmt => {
  db.prepare(stmt).run();
});

console.log('✅ Tables créées');

// Seed: demo cards
const DEMO_CARDS = [
  // Creatures
  { id: 'card_001', name: 'Soldat du Royaume', type: 'creature', cost: 1, attack: 1, defense: 0, hp: 2, effect_key: null, effect_params: null, rarity: 'common', description: 'Un soldat loyal et courageux.' },
  { id: 'card_002', name: 'Archer des Bois', type: 'creature', cost: 2, attack: 3, defense: 0, hp: 2, effect_key: null, effect_params: null, rarity: 'common', description: 'Attaque à distance.' },
  { id: 'card_003', name: 'Chevalier Blindé', type: 'creature', cost: 3, attack: 2, defense: 2, hp: 4, effect_key: null, effect_params: null, rarity: 'rare', description: 'Protège vos autres créatures.' },
  { id: 'card_004', name: 'Dragon Ancien', type: 'creature', cost: 7, attack: 6, defense: 1, hp: 8, effect_key: 'damage_all_enemies', effect_params: '{"amount":2}', rarity: 'legendary', description: 'Souffle de feu : inflige 2 dégâts à toutes les créatures ennemies à sa convocation.' },
  { id: 'card_005', name: 'Loup des Plaines', type: 'creature', cost: 2, attack: 2, defense: 0, hp: 3, effect_key: null, effect_params: null, rarity: 'common', description: 'Vitesse : peut attaquer dès sa convocation.' },
  { id: 'card_006', name: 'Golem de Pierre', type: 'creature', cost: 4, attack: 1, defense: 4, hp: 6, effect_key: null, effect_params: null, rarity: 'rare', description: 'Provocation : les ennemis doivent l\'attaquer en premier.' },
  { id: 'card_007', name: 'Esprit de la Forêt', type: 'creature', cost: 3, attack: 2, defense: 1, hp: 3, effect_key: null, effect_params: null, rarity: 'rare', description: 'Soins : régénère 1 HP à votre héros chaque tour.' },
  { id: 'card_008', name: 'Assassin des Ombres', type: 'creature', cost: 4, attack: 5, defense: 0, hp: 2, effect_key: null, effect_params: null, rarity: 'epic', description: 'Frappe mortelle : tue instantanément la cible.' },

  // Spells
  { id: 'card_009', name: 'Boule de Feu', type: 'spell', cost: 3, attack: 0, defense: 0, hp: 0, effect_key: 'damage_target', effect_params: '{"amount":4}', rarity: 'common', description: 'Inflige 4 dégâts à une cible.' },
  { id: 'card_010', name: 'Éclair Divin', type: 'spell', cost: 2, attack: 0, defense: 0, hp: 0, effect_key: 'damage_target', effect_params: '{"amount":3}', rarity: 'common', description: 'Inflige 3 dégâts à une cible.' },
  { id: 'card_011', name: 'Soin Sacré', type: 'spell', cost: 2, attack: 0, defense: 0, hp: 0, effect_key: 'heal_player', effect_params: '{"amount":4}', rarity: 'common', description: 'Restaure 4 HP à votre héros.' },
  { id: 'card_012', name: 'Vent de Tempête', type: 'spell', cost: 4, attack: 0, defense: 0, hp: 0, effect_key: 'damage_all_enemies', effect_params: '{"amount":2}', rarity: 'rare', description: 'Inflige 2 dégâts à toutes les créatures ennemies.' },
  { id: 'card_013', name: 'Résurrection', type: 'spell', cost: 5, attack: 0, defense: 0, hp: 0, effect_key: 'revive_card', effect_params: '{}', rarity: 'epic', description: 'Ramène la dernière créature morte dans votre main.' },
  { id: 'card_014', name: 'Silence', type: 'spell', cost: 2, attack: 0, defense: 0, hp: 0, effect_key: 'silence_target', effect_params: '{}', rarity: 'rare', description: 'Retire tous les effets d\'une créature ciblée.' },

  // Artifacts
  { id: 'card_015', name: 'Amulette de Force', type: 'artifact', cost: 2, attack: 0, defense: 0, hp: 0, effect_key: 'buff_attack', effect_params: '{"amount":2,"target":"friendly"}', rarity: 'common', description: '+2 ATK à une créature alliée.' },
  { id: 'card_016', name: 'Bouclier Runique', type: 'artifact', cost: 3, attack: 0, defense: 0, hp: 0, effect_key: 'buff_defense', effect_params: '{"amount":3,"target":"friendly"}', rarity: 'rare', description: '+3 DEF à une créature alliée.' },
  { id: 'card_017', name: 'Épée Légendaire', type: 'artifact', cost: 4, attack: 0, defense: 0, hp: 0, effect_key: 'equip_weapon', effect_params: '{"attack":3,"durability":2}', rarity: 'legendary', description: 'Votre héros gagne 3 ATK pendant 2 tours.' },
  { id: 'card_018', name: 'Cristal de Mana', type: 'artifact', cost: 1, attack: 0, defense: 0, hp: 0, effect_key: 'gain_mana', effect_params: '{"amount":2}', rarity: 'common', description: 'Gagnez immédiatement 2 mana.' },
];

const insertCard = db.prepare(`
  INSERT OR IGNORE INTO cards (id, name, type, cost, attack, defense, hp, effect_key, effect_params, description, rarity)
  VALUES (@id, @name, @type, @cost, @attack, @defense, @hp, @effect_key, @effect_params, @description, @rarity)
`);

const insertMany = db.transaction((cards) => {
  for (const card of cards) insertCard.run(card);
});

insertMany(DEMO_CARDS);
console.log(`✅ ${DEMO_CARDS.length} cartes insérées`);

// Seed: demo users
const demoUserId = 'user_demo';
const demo2UserId = 'user_demo2';
db.prepare('INSERT OR IGNORE INTO users (id, username, password_hash) VALUES (?, ?, ?)').run(demoUserId, 'demo', 'hash_demo123');
db.prepare('INSERT OR IGNORE INTO users (id, username, password_hash) VALUES (?, ?, ?)').run(demo2UserId, 'demo2', 'hash_demo456');

// Seed: deck pour demo
const deckId = 'deck_demo';
db.prepare('INSERT OR IGNORE INTO decks (id, user_id, name) VALUES (?, ?, ?)').run(deckId, demoUserId, 'Deck Starter');
const deckCards = [
  { deck_id: deckId, card_id: 'card_001', quantity: 3 },
  { deck_id: deckId, card_id: 'card_002', quantity: 2 },
  { deck_id: deckId, card_id: 'card_003', quantity: 2 },
  { deck_id: deckId, card_id: 'card_005', quantity: 2 },
  { deck_id: deckId, card_id: 'card_006', quantity: 1 },
  { deck_id: deckId, card_id: 'card_009', quantity: 2 },
  { deck_id: deckId, card_id: 'card_010', quantity: 2 },
  { deck_id: deckId, card_id: 'card_011', quantity: 2 },
  { deck_id: deckId, card_id: 'card_015', quantity: 2 },
];

// Seed: deck pour demo2 (composition différente)
const deck2Id = 'deck_demo2';
db.prepare('INSERT OR IGNORE INTO decks (id, user_id, name) VALUES (?, ?, ?)').run(deck2Id, demo2UserId, 'Deck Agressif');
const deck2Cards = [
  { deck_id: deck2Id, card_id: 'card_002', quantity: 3 },
  { deck_id: deck2Id, card_id: 'card_005', quantity: 3 },
  { deck_id: deck2Id, card_id: 'card_008', quantity: 2 },
  { deck_id: deck2Id, card_id: 'card_009', quantity: 3 },
  { deck_id: deck2Id, card_id: 'card_010', quantity: 3 },
  { deck_id: deck2Id, card_id: 'card_012', quantity: 2 },
  { deck_id: deck2Id, card_id: 'card_018', quantity: 2 },
];

const insertDeckCard = db.prepare('INSERT OR IGNORE INTO deck_cards (deck_id, card_id, quantity) VALUES (@deck_id, @card_id, @quantity)');
db.transaction((cards) => { for (const c of cards) insertDeckCard.run(c); })(deckCards);
db.transaction((cards) => { for (const c of cards) insertDeckCard.run(c); })(deck2Cards);

// Vérification finale
const check1 = db.prepare('SELECT SUM(quantity) as total FROM deck_cards WHERE deck_id = ?').get(deckId);
const check2 = db.prepare('SELECT SUM(quantity) as total FROM deck_cards WHERE deck_id = ?').get(deck2Id);
console.log(`✅ Deck "Starter"  (demo)  : ${check1?.total ?? 0} cartes`);
console.log(`✅ Deck "Agressif" (demo2) : ${check2?.total ?? 0} cartes`);
console.log('\n🎮 Base de données prête !');
console.log('   Compte 1 : demo   / demo123');
console.log('   Compte 2 : demo2  / demo456');