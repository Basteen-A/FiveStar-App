// components/ProductItem.js
import React, { useContext, useMemo, useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Modal } from 'react-native';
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

export default function ProductItem({
  product,
  variant = 'grid',             // 'grid' for Home, 'row' for Cart
  qty: qtyOverride,               // if provided, we render passed qty (Cart)
  onInc,                          // optional override handlers (Cart)
  onDec,
  showSubtotal = false,           // for cart rows show subtotal on right
}) {
  const auth = useContext(AuthContext);
  const cartBadge = useContext(CartCountContext);
  const cartState = useContext(CartStateContext);

  const mrp = Number(product.mrp ?? product.price ?? 0);
  const price = Number(product.price ?? product.mrp ?? 0);
  const hasDiscount = mrp > 0 && price > 0 && price < mrp;
  const discountPct = hasDiscount ? Math.round(((mrp - price) / mrp) * 100) : 0;

  // Use global map unless an explicit qty is passed (e.g., Cart)
  const qtyFromGlobal = cartState.qtyByProductId[product.id] || 0;
  const qty = qtyOverride !== undefined ? qtyOverride : qtyFromGlobal;

  const [busy, setBusy] = useState(false);
  const cartItemIdRef = useRef(null);

  const lineSubtotal = useMemo(() => price * qty, [price, qty]);

  // Snackbar states
  const [snackVisible, setSnackVisible] = useState(false);
  const [snackText, setSnackText] = useState('');
  const [undoSeconds, setUndoSeconds] = useState(0);
  const snackTimerRef = useRef(null);
  const snackIntervalRef = useRef(null);
  const pendingUndoRef = useRef(null); // holds async undo function

  useEffect(() => {
    return () => {
      // cleanup timers on unmount
      if (snackTimerRef.current) clearTimeout(snackTimerRef.current);
      if (snackIntervalRef.current) clearInterval(snackIntervalRef.current);
    };
  }, []);

  const openSnack = (text, onUndo) => {
    // Clear any previous timers/snacks
    if (snackTimerRef.current) clearTimeout(snackTimerRef.current);
    if (snackIntervalRef.current) clearInterval(snackIntervalRef.current);

    setSnackText(text);
    setSnackVisible(true);
    setUndoSeconds(3);
    pendingUndoRef.current = onUndo;

    // Countdown display
    snackIntervalRef.current = setInterval(() => {
      setUndoSeconds((s) => {
        if (s <= 1) {
          clearInterval(snackIntervalRef.current);
          snackIntervalRef.current = null;
        }
        return s - 1;
      });
    }, 1000);

    // Auto-dismiss after 3 seconds
    snackTimerRef.current = setTimeout(() => {
      setSnackVisible(false);
      pendingUndoRef.current = null;
      if (snackIntervalRef.current) {
        clearInterval(snackIntervalRef.current);
        snackIntervalRef.current = null;
      }
    }, 3000);
  };

  const handleUndo = async () => {
    if (snackTimerRef.current) clearTimeout(snackTimerRef.current);
    if (snackIntervalRef.current) clearInterval(snackIntervalRef.current);
    setSnackVisible(false);

    const fn = pendingUndoRef.current;
    pendingUndoRef.current = null;
    if (typeof fn === 'function') {
      try {
        await fn();
      } catch {}
    }
  };

  // Find cart item id once (if needed)
  const ensureCartItemId = async () => {
    if (cartItemIdRef.current) return cartItemIdRef.current;
    const { data } = await api.get('/cart', await authHeader());
    const row = (data.items || []).find((it) => it.product_id === product.id);
    if (row) {
      cartItemIdRef.current = row.id;
      // snapshot map too
      cartState.setCartSnapshot(data.items);
      return row.id;
    }
    return null;
  };

  const internalInc = async () => {
    if (!auth.token || busy || product.stock <= 0) return;
    const prevQty = qty; // capture previous qty for UNDO
    try {
      setBusy(true);
      await api.post('/cart/add', { product_id: product.id, quantity: 1 }, await authHeader());
      cartState.setQtyLocal(product.id, prevQty + 1);
      await cartBadge.refresh();
      if (!cartItemIdRef.current) await ensureCartItemId();

      // Show snackbar with UNDO for 3 seconds
      openSnack(`${product.name} added to cart`, async () => {
        // Undo action: revert to previous quantity
        try {
          const id = cartItemIdRef.current || (await ensureCartItemId());
          if (!id) return;
          if (prevQty <= 0) {
            // item was newly created; delete it
            await api.delete(`/cart/item/${id}`, await authHeader());
            cartState.setQtyLocal(product.id, 0);
            cartItemIdRef.current = null;
          } else {
            // revert to prev quantity
            await api.put(`/cart/item/${id}`, { quantity: prevQty }, await authHeader());
            cartState.setQtyLocal(product.id, prevQty);
          }
          await cartBadge.refresh();
        } catch {}
      });
    } catch (e) {
      // silent
    } finally {
      setBusy(false);
    }
  };

  const internalDec = async () => {
    if (!auth.token || busy) return;
    try {
      setBusy(true);
      const id = await ensureCartItemId();
      if (!id) return;
      if (qty <= 1) {
        await api.delete(`/cart/item/${id}`, await authHeader());
        cartState.setQtyLocal(product.id, 0);
        cartItemIdRef.current = null;
      } else {
        await api.put(`/cart/item/${id}`, { quantity: qty - 1 }, await authHeader());
        cartState.setQtyLocal(product.id, qty - 1);
      }
      await cartBadge.refresh();
    } catch (e) {
      // silent
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async () => {
    if (!auth.token || busy || product.stock <= 0) return;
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

        {qty > 0 ? (
          <View style={styles.stepper}>
            <TouchableOpacity style={[styles.stepBtn, busy && { opacity: 0.6 }]} onPress={doDec} disabled={busy}>
              <Ionicons name="remove" size={18} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.qty}>{qty}</Text>
            <TouchableOpacity style={[styles.stepBtn, busy && { opacity: 0.6 }]} onPress={doInc} disabled={busy}>
              <Ionicons name="add" size={18} color="#fff" />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.addBtn, (!auth.token || busy || product.stock <= 0) && { opacity: 0.6 }]}
            onPress={handleAdd}
            disabled={!auth.token || busy || product.stock <= 0}
          >
            <Text style={styles.addText}>{product.stock > 0 ? 'Add' : 'Out of stock'}</Text>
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
            <TouchableOpacity style={[styles.stepMini, busy && { opacity: 0.6 }]} onPress={doInc} disabled={busy}>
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

      {/* Snackbar modal */}
      <Modal transparent visible={snackVisible} animationType="fade">
        <View style={styles.snackOverlay} pointerEvents="box-none">
          <View style={styles.snackBar}>
            <Ionicons name="checkmark-circle" size={18} color="#fff" style={{ marginRight: 8 }} />
            <Text style={styles.snackText} numberOfLines={1}>{snackText}</Text>
            <TouchableOpacity onPress={handleUndo} style={{ marginLeft: 12 }}>
              <Text style={styles.snackAction}>UNDO{undoSeconds > 0 ? ` (${undoSeconds})` : ''}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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

  stepper: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 32, height: 32, borderRadius: 8, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 18, textAlign: 'center', fontWeight: '800', color: Colors.text },

  // row (cart)
  rowWrapper: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: Colors.border, marginHorizontal: 12, marginBottom: 10, padding: 12 },
  rowCard: { flexDirection: 'row', alignItems: 'center' },
  rowThumb: { width: 70, height: 70, borderRadius: 8, marginRight: 10, backgroundColor: '#f1f5f9' },
  rowBottom: { marginTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepMini: { width: 30, height: 30, borderRadius: 8, backgroundColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  subtotal: { color: Colors.text, fontWeight: '700' },

  // Snackbar
  snackOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
    backgroundColor: 'transparent',
  },
  snackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    elevation: 4,
  },
  snackText: { flex: 1, color: '#fff', fontWeight: '600' },
  snackAction: { color: '#60a5fa', fontWeight: '800' },
});