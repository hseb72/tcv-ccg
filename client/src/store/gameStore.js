import { create } from 'zustand';

export const useGameStore = create((set, get) => ({
  // Auth
  token: localStorage.getItem('ccg_token') || null,
  user: JSON.parse(localStorage.getItem('ccg_user') || 'null'),

  setAuth: (token, user) => {
    localStorage.setItem('ccg_token', token);
    localStorage.setItem('ccg_user', JSON.stringify(user));
    set({ token, user });
  },
  logout: () => {
    localStorage.removeItem('ccg_token');
    localStorage.removeItem('ccg_user');
    set({ token: null, user: null, gameState: null, gameId: null, playerIndex: null });
  },

  // Lobby / queue
  inQueue: false,
  setInQueue: (v) => set({ inQueue: v }),

  // Active game
  gameId: null,
  gameState: null,
  playerIndex: null,
  selectedCard: null,  // instanceId of selected card in hand
  gameError: null,

  setGameId: (id) => set({ gameId: id }),
  setGameState: (state, playerIndex) => set({ gameState: state, playerIndex }),
  setSelectedCard: (instanceId) => set({ selectedCard: instanceId }),
  setGameError: (err) => set({ gameError: err }),
  clearGame: () => set({ gameId: null, gameState: null, playerIndex: null, selectedCard: null }),
}));
