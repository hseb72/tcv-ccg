const GameState = require('../engine/GameState');
const db = require('../db/db');

// In-memory store of active games
const activeGames = new Map();   // gameId -> GameState
const waitingPlayers = new Map(); // socketId -> { player, deckId }

function getPlayerDecks(userId, deckId) {
  // Vérifie que le deck existe et appartient au joueur
  const deck = db.prepare('SELECT * FROM decks WHERE id = ?').get(deckId);
  if (!deck) {
    console.warn(`[queue] Deck introuvable: ${deckId}`);
    return null;
  }
  if (deck.user_id !== userId) {
    console.warn(`[queue] Deck ${deckId} appartient à ${deck.user_id}, pas à ${userId}`);
    return null;
  }

  const cards = db.prepare(`
    SELECT c.*, dc.quantity FROM cards c
    JOIN deck_cards dc ON dc.card_id = c.id
    WHERE dc.deck_id = ?
  `).all(deckId);

  // Expand by quantity
  const expanded = [];
  for (const card of cards) {
    for (let i = 0; i < card.quantity; i++) expanded.push({ ...card });
  }
  console.log(`[queue] Deck ${deckId} pour ${userId}: ${expanded.length} cartes`);
  return expanded;
}

function setupGameSocket(io) {
  io.on('connection', (socket) => {
    console.log(`🔌 Client connecté: ${socket.id}`);

    // --- AUTHENTICATE ---
    socket.on('auth', ({ token }) => {
      try {
        const jwt = require('jsonwebtoken');
        const payload = jwt.verify(token, process.env.JWT_SECRET || 'dev_secret_change_me');
        socket.user = { id: payload.userId, username: payload.username };
        socket.emit('auth:ok', { username: socket.user.username });
        console.log(`✅ Auth: ${socket.user.username}`);
      } catch {
        socket.emit('auth:error', { error: 'Token invalide' });
      }
    });

    // --- JOIN QUEUE ---
    socket.on('queue:join', ({ deckId }) => {
      if (!socket.user) return socket.emit('error', { error: 'Non authentifié' });

      const cards = getPlayerDecks(socket.user.id, deckId);
      if (!cards) {
        return socket.emit('error', { error: 'Deck introuvable. Rechargez la page.' });
      }
      if (cards.length < 10) {
        return socket.emit('error', { error: `Deck trop petit (${cards.length} cartes, minimum 10).` });
      }

      // Check if already waiting (same socket)
      if (waitingPlayers.has(socket.id)) return;

      // Block same userId already in queue
      const alreadyInQueue = Array.from(waitingPlayers.values()).some(
        w => w.player.id === socket.user.id
      );
      if (alreadyInQueue) {
        return socket.emit('error', { error: 'Vous êtes déjà en file d\'attente dans un autre onglet.' });
      }

      // Block same userId already in a game
      const alreadyInGame = Array.from(activeGames.values()).some(
        g => g.status === 'playing' && g.players.some(p => p.id === socket.user.id)
      );
      if (alreadyInGame) {
        return socket.emit('error', { error: 'Vous avez déjà une partie en cours dans un autre onglet.' });
      }

      if (waitingPlayers.size > 0) {
        // Match with first waiting player
        const entries = Array.from(waitingPlayers.entries());
        const [waitingSocketId, waitingData] = entries[0];
        waitingPlayers.delete(waitingSocketId);

        const waitingSocket = io.sockets.sockets.get(waitingSocketId);
        if (!waitingSocket) {
          waitingPlayers.set(socket.id, { player: socket.user, deckId, cards });
          return;
        }

        // Create game
        const game = new GameState(
          waitingData.player, socket.user,
          waitingData.cards, cards
        );
        activeGames.set(game.id, game);

        // Both players join the game room
        waitingSocket.join(game.id);
        socket.join(game.id);
        waitingSocket.gameId = game.id;
        socket.gameId = game.id;
        waitingSocket.playerIndex = 0;
        socket.playerIndex = 1;

        // Notify both players
        io.to(game.id).emit('game:start', { gameId: game.id });
        sendGameState(io, game);

        console.log(`🎮 Partie créée: ${game.id} (${waitingData.player.username} vs ${socket.user.username})`);
      } else {
        waitingPlayers.set(socket.id, { player: socket.user, deckId, cards });
        socket.emit('queue:waiting', { message: 'En attente d\'un adversaire...' });
        console.log(`⏳ ${socket.user.username} rejoint la file`);
      }
    });

    // --- LEAVE QUEUE ---
    socket.on('queue:leave', () => {
      waitingPlayers.delete(socket.id);
      socket.emit('queue:left');
    });

    // --- GAME ACTION ---
    socket.on('game:action', (action) => {
      if (!socket.gameId) return socket.emit('error', { error: 'Pas de partie en cours' });

      const game = activeGames.get(socket.gameId);
      if (!game) return socket.emit('error', { error: 'Partie introuvable' });

      const result = game.applyAction(action, socket.playerIndex);
      if (!result.ok) {
        return socket.emit('game:error', { error: result.error });
      }

      sendGameState(io, game);

      if (game.status === 'finished') {
        handleGameOver(game);
      }
    });

    // --- DISCONNECT ---
    socket.on('disconnect', () => {
      console.log(`❌ Déconnexion: ${socket.id}`);
      waitingPlayers.delete(socket.id);

      if (socket.gameId) {
        const game = activeGames.get(socket.gameId);
        if (game && game.status === 'playing') {
          // Opponent wins by forfeit
          const winnerIndex = 1 - socket.playerIndex;
          game.winner = game.players[winnerIndex]?.id;
          game.status = 'finished';
          io.to(socket.gameId).emit('game:forfeit', {
            message: `${socket.user?.username || 'Adversaire'} s'est déconnecté`,
            winner: game.players[winnerIndex]?.username,
          });
          handleGameOver(game);
        }
      }
    });
  });
}

function sendGameState(io, game) {
  const room = io.sockets.adapter.rooms.get(game.id);
  if (!room) return;

  for (const socketId of room) {
    const sock = io.sockets.sockets.get(socketId);
    if (sock && sock.playerIndex !== undefined) {
      sock.emit('game:state', game.toPlayerView(sock.playerIndex));
    }
  }
}

function handleGameOver(game) {
  // Save to DB
  try {
    db.prepare(`
      INSERT INTO game_logs (id, player1_id, player2_id, winner_id, turns, log_data)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      game.id,
      game.players[0].id,
      game.players[1].id,
      game.winner,
      game.turn,
      JSON.stringify(game.log)
    );
  } catch (e) {
    console.error('Erreur sauvegarde partie:', e);
  }

  // Clean up after 30s
  setTimeout(() => activeGames.delete(game.id), 30000);
}

module.exports = { setupGameSocket };