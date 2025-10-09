// components/ProductItem.js
import React, { useContext, useMemo, useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  Colors,
  formatPrice,
  api,
  authHeader,
  AuthContext,
  CartCountContext,
  CartStateContext,
} from '../config/config';

const CARD_GAP = 12;
const SCREEN_W = Dimensions.get('window').width;
const CARD_WIDTH = (SCREEN_W - CARD_GAP * 3) / 2;

// Derive a WebSocket URL from API base, fallback to localhost
function makeWsUrl(path = '/ws/products') {
  try {
    const base = api?.defaults?.baseURL || '';
    if (/^https:\/\//i.test(base)) return base.replace(/^https/i, 'wss') + path;
    if (/^http:\/\//i.test(base)) return base.replace(/^http/i, 'ws') + path;
  } catch {}
  return 'ws://localhost:5000' + path; // adjust if needed
}

export default function ProductItem({
  product,
  variant = 'grid',             // 'grid' for Home, 'row' for Cart
  qty: qtyOverride,              // if provided, we render passed qty (Cart)
  onInc,                         // optional override handlers (Cart)
  onDec,
  showSubtotal = false,          // for cart rows show subtotal on right
}) {
  const auth = useContext(AuthContext);
  const cartBadge = useContext(CartCountContext);
  const cartState = useContext(CartStateContext);

  const mrp = Number(product.mrp ?? product.price ?? 0);
  const price = Number(product.price ?? product.mrp ?? 0);
  const hasDiscount = mrp > 0 && price > 0 && price < mrp;
  const discountPct = hasDiscount ? Math.round(((mrp - price) / mrp) * 100) : 0;

  // Client-known stock, live-updated via WebSocket and optimistically on cart ops
  const [stock, setStock] = useState(Number(product.stock ?? 0));
  useEffect(() => {
    setStock(Number(product.stock ?? 0));
  }, [product.stock]);

  // Use global map unless an explicit qty is passed (e.g., Cart screen)
  const qtyFromGlobal = cartState.qtyByProductId[product.id] || 0;
  const qty = qtyOverride !== undefined ? qtyOverride : qtyFromGlobal;

  const [busy, setBusy] = useState(false);
  const cartItemIdRef = useRef(null);

  // Only allow adding from Home if:
  // - user logged in, not busy
  // - item in stock
  // - not already in cart (increase only from Cart page)
  const canAdd = !!auth.token && !busy && stock > 0 && qty === 0;

  const lineSubtotal = useMemo(() => price * qty, [price, qty]);

  // WebSocket: subscribe to product stock updates
  const wsRef = useRef(null);
  useEffect(() => {
    const url = makeWsUrl(`/ws/products?ids=${encodeURIComponent(product.id)}`);
    let ws;
    try {
      ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data || '{}');
          const pid = msg.id ?? msg.productId;
          const newStock = Number(msg.stock);
          if (pid === product.id && Number.isFinite(newStock)) {
            setStock(Math.max(0, newStock));
          }
        } catch {}
      };
    } catch {}
    return () => {
      try { wsRef.current?.close?.(); } catch {}
      wsRef.current = null;
    };
  }, [product.id]);

  // Find cart item id once (if needed)
  const ensureCartItemId = async () => {
    if (cartItemIdRef.current) return cartItemIdRef.current;
    const { data } = await api.get('/cart', await authHeader());
    const row = (data.items || []).find((it) => it.product_id === product.id);
    if (row) {
      cartItemIdRef.current = row.id;
      cartState.setCartSnapshot(data.items);
      return row.id;
    }
    return null;
  };

  const internalInc = async () => {
    // allow only when not in cart, has stock
    if (!canAdd) return;
    const prevQty = qty;
    try {
      setBusy(true);
      await api.post('/cart/add', { product_id: product.id, quantity: 1 }, await authHeader());
      // Optimistically adjust local cart qty + stock
      cartState.setQtyLocal(product.id, prevQty + 1);
      setStock((s) => Math.max(0, s - 1));
      await cartBadge.refresh();
      if (!cartItemIdRef.current) await ensureCartItemId();
    } catch (e) {
      // no-op
    } finally {
      setBusy(false);
    }
  };

  const internalDec = async () => {
    // Only used in Cart row variant; keep as-is
    if (!auth.token || busy) return;
    const prevQty = qty;
    if (prevQty <= 0) return;
    try {
      setBusy(true);
      const id = await ensureCartItemId();
      if (!id) return;

      if (prevQty <= 1) {
        await api.delete(`/cart/item/${id}`, await authHeader());
        cartState.setQtyLocal(product.id, 0);
        cartItemIdRef.current = null;
        setStock((s) => s + 1);
      } else {
        await api.put(`/cart/item/${id}`, { quantity: prevQty - 1 }, await authHeader());
        cartState.setQtyLocal(product.id, prevQty - 1);
        setStock((s) => s + 1);
      }
      await cartBadge.refresh();
    } catch (e) {
      // no-op
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    if (!canAdd) return;
    await internalInc();
  };

  const doInc = onInc || internalInc;
  const doDec = onDec || internalDec;

  const GridBody = (
    <>
      <Image source={{ uri: product.image_url }} style={styles.image} contentFit="cover" transition={200} />
      <View style={{ padding: 10 }}>
        <Text style={styles.name} numberOfLines={1}>{product.name}</Text>
        {!!product.details && <Text style={styles.details} numberOfLines={1}>{product.details}</Text>}

        <View style={styles.priceRow}>
          {hasDiscount ? (
            <>
              <Text style={styles.mrpStrike}>{formatPrice(mrp)}</Text>
              <Text style={styles.priceNow}>{formatPrice(price)}</Text>
              <View style={styles.badge}><Text style={styles.badgeText}>{discountPct}% OFF</Text></View>
            </>
          ) : (
            <Text style={styles.priceNow}>{formatPrice(price || mrp)}</Text>
          )}
        </View>

        {/* No stock text; only show Add/In cart/Out of stock states */}
        {qty > 0 ? (
          <View style={{ marginTop: 8, alignItems: 'center' }}>
            <View style={styles.inCartPill}>
              <Ionicons name="checkmark-circle" size={16} color="#16a34a" />
              <Text style={styles.inCartText}>In cart • Increase from Cart</Text>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={[
              styles.addBtn,
              (!auth.token || busy || stock <= 0) && { opacity: 0.6 },
              stock <= 0 && { backgroundColor: '#e5e7eb' },
            ]}
            onPress={handleAdd}
            disabled={!auth.token || busy || stock <= 0}
          >
            <Text style={[styles.addText, stock <= 0 && { color: Colors.muted }]}>
              {stock > 0 ? 'Add to cart' : 'Out of stock'}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </>
  );

  const RowBody = (
    <View style={styles.rowCard}>
      <Image source={{ uri: product.image_url }} style={styles.rowThumb} contentFit="cover" transition={200} />
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={styles.name} numberOfLines={1}>{product.name}</Text>
        {!!product.details && <Text style={styles.details} numberOfLines={1}>{product.details}</Text>}

        <View style={[styles.priceRow, { marginTop: 6 }]}>
          {hasDiscount ? (
            <>
              <Text style={styles.mrpStrike}>{formatPrice(mrp)}</Text>
              <Text style={styles.priceNow}>{formatPrice(price)}</Text>
              <View style={styles.badge}><Text style={styles.badgeText}>{discountPct}% OFF</Text></View>
            </>
          ) : (
            <Text style={styles.priceNow}>{formatPrice(price || mrp)}</Text>
          )}
        </View>

        <View style={styles.rowBottom}>
          <View style={styles.qtyRow}>
            <TouchableOpacity style={[styles.stepMini, busy && { opacity: 0.6 }]} onPress={doDec} disabled={busy}>
              <Ionicons name={qty > 1 ? 'remove' : 'trash-outline'} size={16} color={Colors.text} />
            </TouchableOpacity>
            <Text style={styles.qty}>{qty}</Text>
            <TouchableOpacity
              style={[styles.stepMini, busy && { opacity: 0.6 }]}
              onPress={doInc}
              disabled={busy /* stock check handled by server for cart updates */}
            >
              <Ionicons name="add" size={16} color={Colors.text} />
            </TouchableOpacity>
          </View>
          {showSubtotal && <Text style={styles.subtotal}>{formatPrice(lineSubtotal)}</Text>}
        </View>
      </View>
    </View>
  );

  return (
    <View style={variant === 'grid' ? styles.card : styles.rowWrapper}>
      {variant === 'grid' ? GridBody : RowBody}
    </View>
  );
}

const styles = StyleSheet.create({
  // grid
  card: {
    width: CARD_WIDTH,
    backgroundColor: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: CARD_GAP,
    marginHorizontal: CARD_GAP / 2,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  image: { width: '100%', height: 120, backgroundColor: '#f1f5f9' },
  name: { fontSize: 15, fontWeight: '700', color: Colors.text },
  details: { fontSize: 12, color: Colors.muted, marginTop: 2 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  mrpStrike: { color: Colors.muted, textDecorationLine: 'line-through' },
  priceNow: { color: Colors.primaryDark, fontWeight: '800' },
  badge: { backgroundColor: '#16a34a1A', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#16a34a', fontWeight: '800', fontSize: 12 },

  addBtn: { marginTop: 8, backgroundColor: Colors.primary, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  addText: { color: '#fff', fontWeight: '700' },

  inCartPill: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#f0fdf4',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  inCartText: { color: '#15803d', fontWeight: '700' },

  stepper: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 18, textAlign: 'center', fontWeight: '800', color: Colors.text },

  // row (cart)
  rowWrapper: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginHorizontal: 12, marginBottom: 10, padding: 12, position: 'relative' },
  rowCard: { flexDirection: 'row', alignItems: 'center' },
  rowThumb: { width: 70, height: 70, borderRadius: 8, marginRight: 10, backgroundColor: '#f1f5f9' },
  rowBottom: { marginTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepMini: { width: 30, height: 30, borderRadius: 8, backgroundColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  subtotal: { color: Colors.text, fontWeight: '700' },

  // Non-blocking snackbar overlay removed (no snackbar now)
});
