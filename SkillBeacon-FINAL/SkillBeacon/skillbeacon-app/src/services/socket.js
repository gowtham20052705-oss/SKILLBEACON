import { io } from 'socket.io-client';

const SOCKET_URL =
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:5000`;

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(SOCKET_URL, {
      auth: {
        token: localStorage.getItem('skillbeacon_token'),
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
    });

    socket.on('connect', () => {
      console.log(
        '✅ Socket connected:',
        socket.id
      );
    });

    socket.on('disconnect', () => {
      console.log(
        '🔴 Socket disconnected'
      );
    });

    socket.on(
      'connect_error',
      error => {
        console.error(
          '❌ Socket error:',
          error.message
        );
      }
    );
  }

  return socket;
}

export function identifyUser(usn) {
  getSocket().emit(
    'identify',
    { usn }
  );
}

export function enterZone(zone) {
  getSocket().emit(
    'update_location',
    { zone }
  );
}

export function requestMatches(zone) {
  getSocket().emit(
    'request_matches',
    { zone }
  );
}

export function leaveZone() {
  getSocket().emit(
    'leave_zone'
  );
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}