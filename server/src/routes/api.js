const express = require('express');
const router = express.Router();
const db = require('../db/db');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me';

// Auth middleware
function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'Token manquant' });
  try {
    req.user = jwt.verify(header.replace('Bearer ', ''), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token invalide' });
  }
}

// --- CARDS ---

// GET /api/cards — all cards
router.get('/cards', (req, res) => {
  const cards = db.prepare('SELECT * FROM cards ORDER BY cost, name').all();
  res.json(cards);
});

// GET /api/cards/:id
router.get('/cards/:id', (req, res) => {
  const card = db.prepare('SELECT * FROM cards WHERE id = ?').get(req.params.id);
  if (!card) return res.status(404).json({ error: 'Carte introuvable' });
  res.json(card);
});

// --- DECKS ---

// GET /api/decks — user's decks
router.get('/decks', auth, (req, res) => {
  const decks = db.prepare(`
    SELECT d.*, COUNT(dc.card_id) as card_types,
           SUM(dc.quantity) as total_cards
    FROM decks d
    LEFT JOIN deck_cards dc ON dc.deck_id = d.id
    WHERE d.user_id = ?
    GROUP BY d.id
  `).all(req.user.userId);
  res.json(decks);
});

// GET /api/decks/:id — deck with cards
router.get('/decks/:id', auth, (req, res) => {
  const deck = db.prepare('SELECT * FROM decks WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.userId);
  if (!deck) return res.status(404).json({ error: 'Deck introuvable' });

  const cards = db.prepare(`
    SELECT c.*, dc.quantity FROM cards c
    JOIN deck_cards dc ON dc.card_id = c.id
    WHERE dc.deck_id = ?
    ORDER BY c.cost, c.name
  `).all(req.params.id);

  res.json({ ...deck, cards });
});

// POST /api/decks — create deck
router.post('/decks', auth, (req, res) => {
  const { name, cards } = req.body;
  if (!name) return res.status(400).json({ error: 'Nom requis' });

  const id = uuidv4();
  db.prepare('INSERT INTO decks (id, user_id, name) VALUES (?, ?, ?)').run(id, req.user.userId, name);

  if (cards && Array.isArray(cards)) {
    const insertCard = db.prepare('INSERT OR REPLACE INTO deck_cards (deck_id, card_id, quantity) VALUES (?, ?, ?)');
    db.transaction(() => {
      for (const { cardId, quantity } of cards) {
        if (quantity > 0 && quantity <= 3) insertCard.run(id, cardId, quantity);
      }
    })();
  }

  res.status(201).json({ id, name, message: 'Deck créé' });
});

// PUT /api/decks/:id — update deck
router.put('/decks/:id', auth, (req, res) => {
  const { name, cards } = req.body;
  const deck = db.prepare('SELECT * FROM decks WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.userId);
  if (!deck) return res.status(404).json({ error: 'Deck introuvable' });

  if (name) {
    db.prepare('UPDATE decks SET name = ?, updated_at = strftime(\'%s\',\'now\') WHERE id = ?').run(name, deck.id);
  }

  if (cards && Array.isArray(cards)) {
    db.prepare('DELETE FROM deck_cards WHERE deck_id = ?').run(deck.id);
    const insertCard = db.prepare('INSERT INTO deck_cards (deck_id, card_id, quantity) VALUES (?, ?, ?)');
    db.transaction(() => {
      for (const { cardId, quantity } of cards) {
        if (quantity > 0 && quantity <= 3) insertCard.run(deck.id, cardId, quantity);
      }
    })();
  }

  res.json({ message: 'Deck mis à jour' });
});

// DELETE /api/decks/:id
router.delete('/decks/:id', auth, (req, res) => {
  const result = db.prepare('DELETE FROM decks WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.userId);
  if (!result.changes) return res.status(404).json({ error: 'Deck introuvable' });
  res.json({ message: 'Deck supprimé' });
});

module.exports = router;
