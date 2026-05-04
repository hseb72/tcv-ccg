import { io } from 'socket.io-client';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:3001';

export const socket = io(SERVER_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: 5,
  reconnectionDelay: 1000,
});

let _pendingToken = null;

// Envoie le token auth dès que la connexion est établie
socket.on('connect', () => {
  if (_pendingToken) {
    socket.emit('auth', { token: _pendingToken });
  }
});

export function connectSocket(token) {
  _pendingToken = token;
  if (socket.connected) {
    socket.emit('auth', { token });
  } else {
    socket.connect();
  }
}

export function disconnectSocket() {
  _pendingToken = null;
  socket.disconnect();
}
