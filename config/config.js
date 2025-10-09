// config/config.js
import axios from 'axios';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';

// Set your backend URL here for Expo Go on a real device (same Wi‑Fi)
// Example: http://192.168.1.23:5000
const HARDCODED_HOST = 'https://54.243.111.184:5000';

// Emulator defaults (used if HARDCODED_HOST is empty string '')
const DEFAULT_HOST =
  Platform.OS === 'android' ? 'https://10.0.2.2:5000' : 'https://localhost:5000';

// Final API base
export const API_URL = HARDCODED_HOST || DEFAULT_HOST;

// Axios instance
export const api = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 12000,
});

// Attach Authorization header from AsyncStorage
export async function authHeader(extra = {}) {
  const token = await AsyncStorage.getItem('token');
  return {
    ...extra,
    headers: {
      ...(extra.headers || {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
}


export const CartCountContext = React.createContext({
  count: 0,          // total items
  map: {},           // { [productId]: { qty, id } }
  refresh: async () => {}, // refetch cart from server
  patch: () => {},         // patch one product locally { productId, qty, id }
});

// Optional helper to fetch cart
export async function fetchCartFull(authHeaderFn) {
  try {
    const cfg = await authHeaderFn();
    const { data } = await api.get('/cart', cfg);
    return data; // { items, total }
  } catch {
    return { items: [], total: 0 };
  }
}
// Auth storage helpers
export async function saveAuth({ token, role, userId }) {
  await AsyncStorage.multiSet([
    ['token', token],
    ['role', role],
    ['userId', String(userId)],
  ]);
}
export async function clearAuth() {
  await AsyncStorage.multiRemove(['token', 'role', 'userId']);
}
export async function getAuth() {
  const [[, token], [, role], [, userId]] = await AsyncStorage.multiGet([
    'token',
    'role',
    'userId',
  ]);
  return { token, role, userId: userId ? Number(userId) : null };
}

// Theme
export const Colors = {
  primary: '#2b6cb0',
  primaryDark: '#1a4f86',
  accent: '#f59e0b',
  bg: '#f8fafc',
  card: '#ffffff',
  text: '#0f172a',
  muted: '#64748b',
  danger: '#ef4444',
  success: '#16a34a',
  border: '#e2e8f0',
};

// Google OAuth Client IDs (Expo)
// Tip: For Expo Go, expoClientId and webClientId should be the Web client ID.
// Replace these with your actual IDs from Google Cloud Console.
export const GOOGLE_IDS = {
  expoClientId:
    '944997745376-c29uhjl63jujcn4bvlc0pkr4gnadbt1c.apps.googleusercontent.com',
  webClientId:
    '944997745376-c29uhjl63jujcn4bvlc0pkr4gnadbt1c.apps.googleusercontent.com',
  androidClientId:
    '944997745376-c29uhjl63jujcn4bvlc0pkr4gnadbt1c.apps.googleusercontent.com',
  // If you plan to build for iOS with EAS, set this to your iOS client ID:
  iosClientId: 'YOUR_IOS_CLIENT_ID.apps.googleusercontent.com',
};

// Contexts
export const AuthContext = React.createContext(null);

// Cart badge context (used by tabs)

// Helpers
export async function fetchCartCount() {
  try {
    const cfg = await authHeader();
    const { data } = await api.get('/cart/count', cfg);
    return data?.count || 0;
  } catch {
    return 0;
  }
}

export const AddressContext = React.createContext({
  activeAddressId: null,
  activeAddressText: '',
  setActiveAddress: async (_addr) => {},
  hydrateActiveAddress: async () => {},
});

export async function saveActiveAddressToStorage(addr) {
  if (!addr) return;
  await AsyncStorage.multiSet([
    ['activeAddressId', String(addr.id)],
    ['activeAddressText', addr.address_text || ''],
  ]);
}
export async function loadActiveAddressFromStorage() {
  const [[, id], [, text]] = await AsyncStorage.multiGet([
    'activeAddressId',
    'activeAddressText',
  ]);
  return {
    activeAddressId: id ? Number(id) : null,
    activeAddressText: text || '',
  };

  
}


export const CartStateContext = React.createContext({
  version: 0,
  qtyByProductId: {},           // { [productId]: number }
  setCartSnapshot: () => {},    // items => map qtys
  setQtyLocal: () => {},        // (productId, qty) => void
  clear: () => {},
});

// useful formatter
export const formatPrice = (n) => `₹${(Math.round(Number(n) * 100) / 100).toFixed(2)}`;
