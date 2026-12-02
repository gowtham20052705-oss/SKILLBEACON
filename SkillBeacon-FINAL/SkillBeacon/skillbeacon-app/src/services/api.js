import axios from 'axios';

// Default: the backend runs on port 5000 of whichever computer served this page.
// (localhost on the laptop; the laptop's Wi-Fi address if the site is opened from another device.)
const API_URL =
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:5000`;

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  },
  timeout: 10000
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('skillbeacon_token');

  if (token) {
    config.headers.Authorization =
      `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(
  response => response,
  error => {
    // A 401 on the sign-in / register forms just means "wrong password": show that message
    // instead of reloading the page. Any other 401 means the saved session expired.
    const requestUrl = String(error.config?.url || '');
    const isAuthForm = requestUrl.includes('/api/auth/');

    if (error.response?.status === 401 && !isAuthForm) {
      localStorage.removeItem(
        'skillbeacon_token'
      );

      localStorage.removeItem(
        'skillbeacon_user'
      );

      window.location.href = '/login';
    }

    return Promise.reject(error);
  }
);

export const registerUser = (data) =>
  api.post('/api/auth/register', data);

export const loginUser = (data) =>
  api.post('/api/auth/login', data);

export const getProfile = () =>
  api.get('/api/user/profile');

// Update the signed-in student's profile and skill preferences.
export const updateProfile = (data) =>
  api.put('/api/user/profile', data);

export const getZones = () =>
  api.get('/api/zones');

export const enterZoneApi = (usn, zone) =>
  api.post('/api/zones/enter', { usn, zone });

export const leaveZoneApi = (usn) =>
  api.post('/api/zones/leave', { usn });

export const getZoneUsers = (zone) =>
  api.get(`/api/zones/${zone}/users`);

export const getLeaderboard = () =>
  api.get('/api/users');

export default api;
export const getZoneMatches = (zone, usn) =>
  api.get(
    `/api/zones/${zone}/matches/${usn}`
  );