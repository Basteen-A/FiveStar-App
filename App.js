// App.js
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { StatusBar } from 'expo-status-bar';
import MainNavigator from './MainNavigator';
import {
  AuthContext,
  CartCountContext,
  AddressContext,
  CartStateContext,
  clearAuth,
  getAuth,
  saveAuth,
  fetchCartCount,
  loadActiveAddressFromStorage,
  saveActiveAddressToStorage,
} from './config/config';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function App() {
  const [bootstrapping, setBootstrapping] = useState(true);
  const [token, setToken] = useState(null);
  const [role, setRole] = useState(null);
  const [userId, setUserId] = useState(null);

  // badge
  const [cartCount, setCartCount] = useState(0);

  // address
  const [activeAddressId, setActiveAddressId] = useState(null);
  const [activeAddressText, setActiveAddressText] = useState('');

  // global cart qty map + version ticker for re-render
  const [qtyByProductId, setQtyByProductId] = useState({});
  const [cartVersion, setCartVersion] = useState(0);

  const refreshCartCount = useCallback(async () => {
    if (!token) {
      setCartCount(0);
      return;
    }
    const c = await fetchCartCount();
    setCartCount(c);
  }, [token]);

  useEffect(() => {
    (async () => {
      const stored = await getAuth();
      if (stored.token) {
        setToken(stored.token);
        setRole(stored.role);
        setUserId(stored.userId);
      }
      const addr = await loadActiveAddressFromStorage();
      if (addr) {
        setActiveAddressId(addr.activeAddressId);
        setActiveAddressText(addr.activeAddressText);
      }
      setBootstrapping(false);
    })();
  }, []);

  useEffect(() => {
    refreshCartCount();
  }, [refreshCartCount]);

  const authValue = useMemo(
    () => ({
      bootstrapping,
      token,
      role,
      userId,
      signIn: async ({ token: t, role: r, userId: uid }) => {
        await saveAuth({ token: t, role: r, userId: uid });
        setToken(t);
        setRole(r);
        setUserId(uid);
        // reset map after login
        setQtyByProductId({});
        setCartVersion((v) => v + 1);
        refreshCartCount();
      },
      signOut: async () => {
        await clearAuth();
        setToken(null);
        setRole(null);
        setUserId(null);
        setCartCount(0);
        setQtyByProductId({});
        setCartVersion((v) => v + 1);
      },
    }),
    [bootstrapping, token, role, userId, refreshCartCount]
  );

  const cartValue = useMemo(
    () => ({
      count: cartCount,
      refresh: refreshCartCount,
    }),
    [cartCount, refreshCartCount]
  );

  const addressValue = useMemo(
    () => ({
      activeAddressId,
      activeAddressText,
      setActiveAddress: async (addr) => {
        setActiveAddressId(addr?.id ?? null);
        setActiveAddressText(addr?.address_text ?? '');
        await saveActiveAddressToStorage(addr);
      },
      hydrateActiveAddress: async () => {
        const a = await loadActiveAddressFromStorage();
        setActiveAddressId(a.activeAddressId);
        setActiveAddressText(a.activeAddressText);
      },
    }),
    [activeAddressId, activeAddressText]
  );

  const cartStateValue = useMemo(
    () => ({
      version: cartVersion,
      qtyByProductId,
      setCartSnapshot: (items = []) => {
        const map = {};
        for (const it of items) {
          map[it.product_id] = Number(it.quantity) || 0;
        }
        setQtyByProductId(map);
        setCartVersion((v) => v + 1);
      },
      setQtyLocal: (productId, qty) => {
        setQtyByProductId((prev) => {
          if ((prev[productId] || 0) === qty) return prev;
          return { ...prev, [productId]: qty };
        });
        setCartVersion((v) => v + 1);
      },
      clear: () => {
        setQtyByProductId({});
        setCartVersion((v) => v + 1);
      },
    }),
    [cartVersion, qtyByProductId]
  );

  return (
    <SafeAreaProvider>
      <AuthContext.Provider value={authValue}>
        <CartCountContext.Provider value={cartValue}>
          <AddressContext.Provider value={addressValue}>
            <CartStateContext.Provider value={cartStateValue}>
              <StatusBar style="dark" />
              <MainNavigator />
            </CartStateContext.Provider>
          </AddressContext.Provider>
        </CartCountContext.Provider>
      </AuthContext.Provider>
    </SafeAreaProvider>
  );
}