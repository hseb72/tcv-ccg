import React, { useState, useEffect, useRef } from 'react';
import { socket, connectSocket } from '../socket';
import { useGameStore } from '../store/gameStore';

const API = '/api';

export default function Lobby({ onGameStart }) {
  const { token, user, setAuth, logout, inQueue, setInQueue, setGameId, setGameState } = useGameStore();

  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [decks, setDecks] = useState([]);
  const [selectedDeck, setSelectedDeck] = useState('');
  const [waitMsg, setWaitMsg] = useState('');
  const [socketReady, setSocketReady] = useState(false);

  const gameStartedRef = useRef(false);
  const onGameStartRef = useRef(onGameStart);
  onGameStartRef.current = onGameStart;

  // Connexion socket au montage si token présent
  useEffect(() => {
    if (token) {
      connectSocket(token);
      loadDecks();
    }
  }, []);

  // Listeners socket — montés une seule fois, stables
  useEffect(() => {
    function onAuthOk() {
      setSocketReady(true);
      setError('');
    }
    function onAuthError({ error }) {
      setSocketReady(false);
      setError('Erreur d\'authentification socket : ' + error);
    }
    function onServerError({ error }) {
      setInQueue(false);
      setError(error);
    }
    function onQueueWaiting({ message }) {
      setWaitMsg(message);
    }
    function onGameStart({ gameId }) {
      setGameId(gameId);
      gameStartedRef.current = false;
    }
    function onGameState(state) {
      const idx = state.myPlayerIndex ?? 0;
      setGameState(state, idx);
      if (!gameStartedRef.current) {
        gameStartedRef.current = true;
        onGameStartRef.current();
      }
    }

    socket.on('auth:ok', onAuthOk);
    socket.on('auth:error', onAuthError);
    socket.on('error', onServerError);
    socket.on('queue:waiting', onQueueWaiting);
    socket.on('game:start', onGameStart);
    socket.on('game:state', onGameState);

    // Si déjà connecté au montage
    if (socket.connected) setSocketReady(true);

    return () => {
      socket.off('auth:ok', onAuthOk);
      socket.off('auth:error', onAuthError);
      socket.off('error', onServerError);
      socket.off('queue:waiting', onQueueWaiting);
      socket.off('game:start', onGameStart);
      socket.off('game:state', onGameState);
    };
  }, []);

  async function loadDecks(overrideToken) {
    const t = overrideToken ?? token;
    if (!t) return;
    try {
      const res = await fetch(`${API}/decks`, {
        headers: { Authorization: `Bearer ${t}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      setDecks(data);
      if (data.length > 0) setSelectedDeck(data[0].id);
    } catch {}
  }

  async function handleAuth() {
    setError('');
    try {
      const res = await fetch(`${API}/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error || 'Erreur');
      setAuth(data.token, { id: data.userId, username: data.username });
      connectSocket(data.token);
      loadDecks(data.token);  // passer le token directement, pas via closure
    } catch {
      setError('Erreur réseau — le serveur est-il démarré ?');
    }
  }

  function joinQueue() {
    if (!selectedDeck) return setError('Sélectionnez un deck');
    if (!socketReady) return setError('Connexion au serveur en cours, réessayez dans un instant.');
    setError('');
    socket.emit('queue:join', { deckId: selectedDeck });
    setInQueue(true);
    setWaitMsg('Recherche d\'un adversaire...');
  }

  function leaveQueue() {
    socket.emit('queue:leave');
    setInQueue(false);
    setWaitMsg('');
  }

  // ── FORMULAIRE AUTH ─────────────────────────────────────────────
  if (!token) {
    return (
      <div style={centerStyle}>
        <div style={cardStyle}>
          <h1 style={{ fontSize: 26, marginBottom: 4, color: '#fff' }}>⚔️ CCG Game</h1>
          <p style={{ color: '#aaa', marginBottom: 20, fontSize: 13 }}>Jeu de cartes à collectionner</p>

          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <button onClick={() => setMode('login')}    style={tabBtn(mode === 'login')}>Connexion</button>
            <button onClick={() => setMode('register')} style={tabBtn(mode === 'register')}>Inscription</button>
          </div>

          <input
            placeholder="Nom d'utilisateur"
            value={username}
            onChange={e => setUsername(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAuth()}
            style={inputStyle}
          />
          <input
            type="password"
            placeholder="Mot de passe"
            value={password}
            onChange={e => setPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAuth()}
            style={inputStyle}
          />

          {error && <div style={errorStyle}>{error}</div>}

          <button onClick={handleAuth} style={primaryBtn}>
            {mode === 'login' ? 'Se connecter' : 'Créer un compte'}
          </button>

          <p style={{ color: '#444', fontSize: 11, marginTop: 12, textAlign: 'center' }}>
            Comptes démo : <strong style={{ color: '#666' }}>demo / demo123</strong> · <strong style={{ color: '#666' }}>demo2 / demo456</strong>
          </p>
        </div>
      </div>
    );
  }

  // ── LOBBY ────────────────────────────────────────────────────────
  return (
    <div style={centerStyle}>
      <div style={cardStyle}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 20 }}>👋</span>
            <span style={{ color: '#fff', fontWeight: 600 }}>{user?.username}</span>
            <span style={{
              width: 8, height: 8, borderRadius: '50%',
              background: socketReady ? '#2ecc71' : '#e74c3c',
              display: 'inline-block',
              title: socketReady ? 'Connecté' : 'Déconnecté',
            }} />
          </div>
          <button onClick={logout} style={{ background: 'none', border: 'none', color: '#666', cursor: 'pointer', fontSize: 12 }}>
            Déconnexion
          </button>
        </div>

        {!inQueue ? (
          <>
            <label style={{ color: '#aaa', fontSize: 13, marginBottom: 6 }}>Choisir un deck</label>
            {decks.length === 0 ? (
              <p style={{ color: '#666', fontSize: 13, margin: '8px 0 16px' }}>
                Aucun deck disponible.
              </p>
            ) : (
              <select
                value={selectedDeck}
                onChange={e => setSelectedDeck(e.target.value)}
                style={{ ...inputStyle, cursor: 'pointer' }}
              >
                {decks.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.total_cards} cartes)
                  </option>
                ))}
              </select>
            )}

            {error && <div style={errorStyle}>{error}</div>}

            <button
              onClick={joinQueue}
              style={{ ...primaryBtn, opacity: (!selectedDeck || decks.length === 0) ? 0.5 : 1 }}
              disabled={!selectedDeck || decks.length === 0}
            >
              🎮 Rejoindre une partie
            </button>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>⏳</div>
            <p style={{ color: '#ccc', marginBottom: 6, fontSize: 15 }}>{waitMsg}</p>
            <p style={{ color: '#555', marginBottom: 20, fontSize: 12 }}>
              Ouvrez un second onglet avec demo2 / demo456
            </p>
            <button onClick={leaveQueue} style={{ ...primaryBtn, background: '#444' }}>
              Annuler
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const centerStyle = {
  display: 'flex', alignItems: 'center', justifyContent: 'center',
  minHeight: '100vh', background: '#1a1a2e',
};
const cardStyle = {
  background: '#16213e',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 12, padding: 32, width: 360,
  display: 'flex', flexDirection: 'column', gap: 8,
};
const inputStyle = {
  width: '100%', padding: '10px 12px',
  background: '#0f3460',
  border: '1px solid rgba(255,255,255,0.15)',
  borderRadius: 6, color: '#fff', fontSize: 14, marginBottom: 8,
};
const primaryBtn = {
  width: '100%', padding: '12px',
  background: '#533483',
  border: 'none', borderRadius: 6,
  color: '#fff', fontSize: 15,
  cursor: 'pointer', fontWeight: 600, marginTop: 4,
};
const tabBtn = (active) => ({
  flex: 1, padding: '8px',
  background: active ? '#533483' : 'transparent',
  border: `1px solid ${active ? '#533483' : 'rgba(255,255,255,0.2)'}`,
  borderRadius: 6, color: active ? '#fff' : '#aaa',
  cursor: 'pointer', fontSize: 13,
});
const errorStyle = {
  background: 'rgba(192,57,43,0.2)',
  border: '1px solid rgba(192,57,43,0.5)',
  borderRadius: 6, padding: '8px 12px',
  color: '#e74c3c', fontSize: 13, marginBottom: 4,
};