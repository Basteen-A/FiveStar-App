// screens/CartScreen.js
import React, { useCallback, useContext, useRef, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Alert,
  Modal, Pressable, ActivityIndicator, AppState, Linking, Platform, ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import {
  AuthContext,
  CartCountContext,
  Colors,
  api,
  authHeader,
  formatPrice,
} from '../config/config';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
// Optional: only used to open intents; fallback to Linking if unavailable
import * as IntentLauncher from 'expo-intent-launcher';

const PAYEE_UPI_ID = 'chijaijayanth9896@okaxis';
const PAYEE_NAME = 'Five Star Mini Mart';

const VERIFY_INTERVAL_MS = 500;    // poll every 0.5s as requested
const VERIFY_TIMEOUT_MS = 30000;   // stop after 30s

const KNOWN_UPI_APPS = [
  { key: 'gpay',   label: 'Google Pay', scheme: 'tez://upi/pay',       icon: 'logo-google' },
  { key: 'phonepe',label: 'PhonePe',    scheme: 'phonepe://upi/pay',   icon: 'phone-portrait-outline' },
  { key: 'paytm',  label: 'Paytm',      scheme: 'paytmmp://pay',       icon: 'card-outline' },
  { key: 'bhim',   label: 'BHIM',       scheme: 'bhim://upi/pay',      icon: 'cash-outline' },
  { key: 'amazon', label: 'Amazon Pay', scheme: 'amazonpay://upi',     icon: 'cart-outline' },
  { key: 'cred',   label: 'CRED',       scheme: 'cred://upi/pay',      icon: 'diamond-outline' },
];

function buildUpiUri({ amount, tr, note }) {
  const params = new URLSearchParams({
    pa: PAYEE_UPI_ID,
    pn: PAYEE_NAME,
    am: String(amount),
    cu: 'INR',
    tn: note || 'Order payment',
    tr: tr,
  }).toString();
  return `upi://pay?${params}`;
}
function productImageUrl(item) {
  const url = (item?.image_url || '').trim();
  if (url && /^https?:\/\//i.test(url)) return url;
  const keywords = encodeURIComponent((item?.name || 'grocery').toLowerCase().replace(/\s+/g, ','));
  return `https://source.unsplash.com/600x600/?${keywords}&sig=${item?.product_id || ''}`;
}
async function detectTxnFromClipboard() {
  try {
    const text = (await Clipboard.getStringAsync()) || '';
    const tagHit = /(utr|txn|transaction)/i.test(text);
    const idHit = text.match(/[A-Z0-9]{12,18}/i);
    if ((tagHit || idHit) && idHit) return idHit[0];
    return null;
  } catch {
    return null;
  }
}
function sleep(ms) {
  return new Promise((res) => setTimeout(res, ms));
}

export default function CartScreen() {
  const { token } = useContext(AuthContext);
  const cartCtx = useContext(CartCountContext);
  const navigation = useNavigation();

  const [items, setItems] = useState([]);
  const [loadingCart, setLoadingCart] = useState(true);

  // Bill summary
  const [totalMrp, setTotalMrp] = useState(0);
  const [totalDiscount, setTotalDiscount] = useState(0);
  const [totalPayable, setTotalPayable] = useState(0);

  // Address state
  const [addresses, setAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [addressModal, setAddressModal] = useState(false);

  // Payment modal/state
  const [paymentModal, setPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('cod'); // 'cod' | 'upi'

  // Invoice preview modal (billing format option)
  const [invoiceModal, setInvoiceModal] = useState(false);

  // UPI apps discovery + flow
  const [upiApps, setUpiApps] = useState([]);
  const [scanningApps, setScanningApps] = useState(false);
  const [paymentRef, setPaymentRef] = useState(null);
  const [txnId, setTxnId] = useState(null);

  // UPI flow tracking
  const awaitingUpiRef = useRef(false);
  const appStateRef = useRef(AppState.currentState);
  const appStateSubRef = useRef(null);

  // Verification overlay
  const [verifying, setVerifying] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState('Processing…');

  // Suggestions
  const [popular, setPopular] = useState([]);
  const [loadingPopular, setLoadingPopular] = useState(false);

  // Track updating rows to disable +/- while waiting
  const [updatingIds, setUpdatingIds] = useState(new Set());

  // Compute bill summary
  const recomputeBill = useCallback((arr) => {
    let mrpSum = 0;
    let payable = 0;
    for (const it of arr) {
      const mrp = Number(it.mrp ?? it.price ?? 0);
      const price = Number(it.price ?? mrp);
      const qty = Number(it.quantity || 0);
      mrpSum += mrp * qty;
      payable += price * qty;
    }
    setTotalMrp(mrpSum);
    setTotalPayable(payable);
    setTotalDiscount(Math.max(0, mrpSum - payable));
  }, []);

  const loadCart = useCallback(async () => {
    if (!token) return;
    try {
      setLoadingCart(true);
      const { data } = await api.get('/cart', await authHeader());
      const arr = data.items || [];
      setItems(arr);
      recomputeBill(arr);
    } catch {
    } finally {
      setLoadingCart(false);
    }
  }, [token, recomputeBill]);

  const loadAddresses = useCallback(async () => {
    try {
      const { data } = await api.get('/user/addresses', await authHeader());
      setAddresses(data || []);
      if (!selectedAddress && data?.length) setSelectedAddress(data[0].id);
    } catch {}
  }, [selectedAddress]);

  const loadPopular = useCallback(async (cartItems = []) => {
    try {
      setLoadingPopular(true);
      const { data: products } = await api.get('/products');
      const inCartIds = new Set(cartItems.map((it) => it.product_id));
      const list = (products || [])
        .filter((p) => p.stock > 0 && !inCartIds.has(p.id))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 12);
      setPopular(list);
    } catch {
    } finally {
      setLoadingPopular(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        await loadCart();
        await loadAddresses();
      })();
      cartCtx.refresh();
    }, [loadCart, loadAddresses, cartCtx])
  );

  useEffect(() => {
    loadPopular(items);
  }, [items, loadPopular]);

  useEffect(() => {
    return () => {
      appStateSubRef.current?.remove?.();
    };
  }, []);

  // Discover installed UPI apps when payment modal opens
  useEffect(() => {
    if (paymentModal && paymentMethod === 'upi' && Platform.OS === 'android') {
      (async () => {
        try {
          setScanningApps(true);
          const found = [];
          for (const app of KNOWN_UPI_APPS) {
            try {
              const ok = await Linking.canOpenURL(app.scheme);
              if (ok) found.push(app);
            } catch {}
          }
          // Always include generic handler as fallback
          found.push({ key: 'generic', label: 'Other UPI App', scheme: 'upi://pay', icon: 'apps-outline' });
          setUpiApps(found);
        } finally {
          setScanningApps(false);
        }
      })();
    }
  }, [paymentModal, paymentMethod]);

  const markUpdating = (id, on) => {
    setUpdatingIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  // Optimistic qty update
  const updateQty = async (ciId, newQty) => {
    if (newQty < 1) return; // use removeItem for 0
    const prevItems = items;
    const idx = prevItems.findIndex((x) => x.id === ciId);
    if (idx === -1) return;
    const prev = prevItems[idx];

    // Optimistic
    const nextItems = [...prevItems];
    nextItems[idx] = { ...prev, quantity: newQty };
    setItems(nextItems);
    recomputeBill(nextItems);
    markUpdating(ciId, true);

    try {
      await api.put(`/cart/item/${ciId}`, { quantity: newQty }, await authHeader());
      cartCtx.refresh();
    } catch (e) {
      // Revert on failure
      setItems(prevItems);
      recomputeBill(prevItems);
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to update quantity');
    } finally {
      markUpdating(ciId, false);
    }
  };

  const removeItem = async (ciId) => {
    const prevItems = items;
    const nextItems = prevItems.filter((x) => x.id !== ciId);
    setItems(nextItems);
    recomputeBill(nextItems);
    markUpdating(ciId, true);
    try {
      await api.delete(`/cart/item/${ciId}`, await authHeader());
      cartCtx.refresh();
    } catch (e) {
      setItems(prevItems);
      recomputeBill(prevItems);
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to remove');
    } finally {
      markUpdating(ciId, false);
    }
  };

  const addSuggested = async (productId) => {
    try {
      await api.post('/cart/add', { product_id: productId, quantity: 1 }, await authHeader());
      await loadCart(); // fetch id/mrp/price
      cartCtx.refresh();
    } catch (e) {}
  };

  // Require address before payment
  const ensureAddressThenPay = () => {
    if (!items.length) {
      Alert.alert('Empty cart', 'Please add items to cart.');
      return;
    }
    if (addresses.length === 0) {
      Alert.alert('No address', 'Please add an address first.', [
        { text: 'Cancel' },
        { text: 'Add Address', onPress: () => navigation.navigate('AddAddress') },
      ]);
      return;
    }
    if (!selectedAddress) {
      setAddressModal(true);
      return;
    }
    setPaymentMethod('cod');
    setPaymentModal(true);
  };

  // Place order (supports COD or verified UPI)
  const placeOrder = async ({ method, tr, txnId: txn } = { method: 'cod' }) => {
    try {
      setVerifying(true);
      setVerificationMsg('Placing order…');

      const payload = {
        address_id: selectedAddress,
        payment: { method, tr: tr || null, txn_id: txn || null },
      };

      await api.post('/cart/checkout', payload, await authHeader());

      setPaymentModal(false);
      setVerifying(false);
      awaitingUpiRef.current = false;
      setPaymentRef(null);
      setTxnId(null);

      await loadCart();
      cartCtx.refresh();
      Alert.alert('Order placed', 'Your order has been placed successfully.');
    } catch (e) {
      setVerifying(false);
      awaitingUpiRef.current = false;
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to place order');
    }
  };

  // Verification flow (server-based, every 500ms; fallback to clipboard)
  const verifyPayment = async (tr) => {
    if (!tr) return;
    setVerificationMsg('Verifying UPI payment…');
    setVerifying(true);

    const start = Date.now();
    let success = false;
    let foundTxn = null;

    while (Date.now() - start < VERIFY_TIMEOUT_MS) {
      try {
        const { data } = await api.get(
          `/payments/verify-upi?tr=${encodeURIComponent(tr)}`,
          await authHeader()
        );
        const st = (data?.status || '').toLowerCase();
        if (st === 'success') {
          foundTxn = data?.txnId || data?.txn_id || null;
          success = true;
          break;
        }
        if (st === 'failed') {
          break;
        }
        // else pending -> continue
      } catch {
        // ignore, try fallback below and continue
      }

      // Best-effort fallback: try to read UTR
      const utr = await detectTxnFromClipboard();
      if (utr) {
        foundTxn = utr;
        // Let server confirm next loop; do not auto-success without server if available
      }

      await sleep(VERIFY_INTERVAL_MS);
    }

    if (success) {
      setTxnId(foundTxn);
      // Auto-place order
      await placeOrder({ method: 'upi', tr, txnId: foundTxn || tr });
      return;
    }

    setVerifying(false);
    awaitingUpiRef.current = false;
    setPaymentModal(true);
    Alert.alert(
      'Payment not completed',
      'We could not verify your UPI payment. You can try again or choose Cash on Delivery.'
    );
  };

  // App foreground listener to trigger verification after returning from UPI app
  const handleAppStateChange = async (nextState) => {
    if (appStateRef.current.match(/inactive|background/) && nextState === 'active') {
      if (awaitingUpiRef.current && paymentRef) {
        // Start verification immediately on return
        verifyPayment(paymentRef);
      }
    }
    appStateRef.current = nextState;
  };

  const startUpiPayment = async (app) => {
    if (Platform.OS !== 'android') {
      Alert.alert('UPI unsupported', 'UPI apps are available on Android.');
      return;
    }
    const appObj = upiApps.find((a) => a.key === app) || upiApps.find((a) => a.key === 'generic');
    if (!appObj) {
      Alert.alert('No UPI app found', 'Please install a UPI app or choose COD.');
      return;
    }

    const ref = `FSM-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)
      .toString()
      .padStart(4, '0')}`;
    setPaymentRef(ref);

    const upiUri = buildUpiUri({ amount: totalPayable, tr: ref, note: `Order payment (${ref})` });
    const target = appObj.scheme === 'upi://pay'
      ? upiUri
      : upiUri.replace('upi://pay', appObj.scheme);

    try {
      const canOpen = await Linking.canOpenURL(target);
      const urlToOpen = canOpen ? target : upiUri;

      awaitingUpiRef.current = true;
      setPaymentModal(false);
      setVerificationMsg('Waiting for UPI app…');

      appStateSubRef.current?.remove?.();
      appStateSubRef.current = AppState.addEventListener('change', handleAppStateChange);

      // Try IntentLauncher; fallback to Linking
      if (Platform.OS === 'android' && IntentLauncher?.startActivityAsync) {
        try {
          await IntentLauncher.startActivityAsync(IntentLauncher.ActivityAction.VIEW, { data: urlToOpen });
        } catch {
          await Linking.openURL(urlToOpen);
        }
      } else {
        await Linking.openURL(urlToOpen);
      }

      // Safety net: if user returns immediately, verification will begin via app state.
      // If they never left, bump modal back after a small delay so they can retry.
      setTimeout(async () => {
        if (awaitingUpiRef.current && appStateRef.current === 'active' && paymentRef === ref) {
          // Begin verification anyway
          verifyPayment(ref);
        }
      }, 2000);
    } catch (e) {
      awaitingUpiRef.current = false;
      setVerifying(false);
      appStateSubRef.current?.remove?.();
      Alert.alert('Error', 'Could not open the selected UPI app.');
    }
  };

  const copyUpiId = async () => {
    await Clipboard.setStringAsync(PAYEE_UPI_ID);
    Alert.alert('UPI ID copied', 'UPI ID copied to clipboard.');
  };

  const renderItem = ({ item }) => {
    const mrp = Number(item.mrp ?? item.price ?? 0);
    const price = Number(item.price ?? mrp);
    const hasDiscount = mrp > 0 && price > 0 && price < mrp;
    const discountPct = hasDiscount ? Math.round(((mrp - price) / mrp) * 100) : 0;

    const lineTotal = price * item.quantity;

    const updating = updatingIds.has(item.id);

    return (
      <View style={styles.row}>
        <Image source={{ uri: productImageUrl(item) }} style={styles.thumb} contentFit="cover" transition={200} />
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          {!!item.details && <Text style={styles.details} numberOfLines={1}>{item.details}</Text>}

          <View style={styles.priceLineWrap}>
            {hasDiscount ? (
              <>
                <Text style={styles.mrpStrike}>{formatPrice(mrp)}</Text>
                <Text style={styles.priceNow}>{formatPrice(price)}</Text>
                <View style={styles.badge}><Text style={styles.badgeText}>{discountPct}% OFF</Text></View>
              </>
            ) : (
              <Text style={styles.priceNow}>{formatPrice(price)}</Text>
            )}
          </View>

          <View style={styles.qtyLine}>
            <View style={styles.qtyRow}>
              <TouchableOpacity style={[styles.qtyBtn, updating && { opacity: 0.6 }]} onPress={() => {
                if (item.quantity > 1) updateQty(item.id, item.quantity - 1);
                else removeItem(item.id);
              }} disabled={updating}>
                <Ionicons name={item.quantity > 1 ? 'remove' : 'trash-outline'} size={16} color={Colors.text} />
              </TouchableOpacity>
              <Text style={styles.qty}>{item.quantity}</Text>
              <TouchableOpacity style={[styles.qtyBtn, updating && { opacity: 0.6 }]} onPress={() => updateQty(item.id, item.quantity + 1)} disabled={updating}>
                <Ionicons name="add" size={16} color={Colors.text} />
              </TouchableOpacity>
            </View>

            <Text style={styles.subtotal}>{formatPrice(lineTotal)}</Text>
          </View>
        </View>
      </View>
    );
  };

  const renderPopularCard = ({ item }) => (
    <View style={styles.suggCard}>
      <Image source={{ uri: item.image_url }} style={styles.suggImg} contentFit="cover" />
      <Text style={styles.suggName} numberOfLines={1}>{item.name}</Text>
      {!!item.details && <Text style={styles.suggDetails} numberOfLines={1}>{item.details}</Text>}
      <View style={styles.suggRow}>
        <Text style={styles.suggPrice}>{formatPrice(Number(item.price ?? item.mrp ?? 0))}</Text>
        <TouchableOpacity style={styles.suggAdd} onPress={() => addSuggested(item.id)}>
          <Ionicons name="add" size={16} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );

  if (!token) {
    return (
      <View style={styles.center}>
        <Text>Please login to view your cart.</Text>
        <TouchableOpacity style={[styles.ctaBtn, { marginTop: 12 }]} onPress={() => navigation.navigate('Auth')}>
          <Text style={styles.ctaText}>Login</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Address bar */}
      <View style={styles.locationCard}>
        <Ionicons name="location-outline" size={18} color={Colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.deliverLabel}>Deliver to</Text>
          <Text numberOfLines={1} style={styles.addressText}>
            {selectedAddress
              ? addresses.find((a) => a.id === selectedAddress)?.address_text
              : addresses.length ? 'Select your address' : 'Add an address'}
          </Text>
        </View>
        <TouchableOpacity style={styles.locationBtn} onPress={() => setAddressModal(true)}>
          <Text style={styles.locationBtnText}>{selectedAddress ? 'Change' : 'Set'}</Text>
        </TouchableOpacity>
      </View>

      {/* Cart items */}
      {loadingCart ? (
        <View style={{ padding: 12 }}>
          <View style={[styles.row, { opacity: 0.5 }]} />
          <View style={[styles.row, { opacity: 0.5 }]} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => String(i.id)}
          contentContainerStyle={{ padding: 12 }}
          renderItem={renderItem}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Image
                source={{ uri: 'https://images.unsplash.com/photo-1518509562904-8f4d9b5d7c5f?w=800&q=60&auto=format' }}
                style={styles.emptyImg}
                contentFit="cover"
              />
              <Text style={styles.emptyTitle}>Your cart is empty</Text>
              <Text style={styles.emptyText}>Browse popular items and add to cart.</Text>
              <TouchableOpacity style={styles.ctaBtn} onPress={() => navigation.navigate('Home')}>
                <Text style={styles.ctaText}>Continue Shopping</Text>
              </TouchableOpacity>
            </View>
          }
          ListFooterComponent={
            items.length > 0 ? (
              <>
                {/* Bill summary */}
                <View style={styles.billCard}>
                  <View style={styles.billRow}>
                    <Text style={styles.billLabel}>MRP</Text>
                    <Text style={styles.mrpStrike}>{formatPrice(totalMrp)}</Text>
                  </View>
                  <View style={styles.billRow}>
                    <Text style={styles.billLabel}>Discount</Text>
                    <Text style={styles.discount}>{totalDiscount > 0 ? `- ${formatPrice(totalDiscount)}` : formatPrice(0)}</Text>
                  </View>
                  <View style={[styles.billRow, { marginTop: 6 }]}>
                    <Text style={styles.billTotalLabel}>Total</Text>
                    <Text style={styles.billTotal}>{formatPrice(totalPayable)}</Text>
                  </View>
                </View>

                {/* Suggestions */}
                <View style={styles.suggHeader}>
                  <Text style={styles.suggTitle}>Most Popular</Text>
                  <TouchableOpacity onPress={() => navigation.navigate('Home')}>
                    <Text style={{ color: Colors.primary, fontWeight: '600' }}>View All</Text>
                  </TouchableOpacity>
                </View>
                {loadingPopular ? (
                  <ActivityIndicator style={{ marginVertical: 8 }} color={Colors.primary} />
                ) : (
                  <FlatList
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    data={popular}
                    keyExtractor={(p) => String(p.id)}
                    renderItem={renderPopularCard}
                    contentContainerStyle={{ paddingVertical: 8 }}
                  />
                )}
                <View style={{ height: 8 }} />
                {/* Continue Shopping */}
                <TouchableOpacity style={styles.continueBtn} onPress={() => navigation.navigate('Home')}>
                  <Ionicons name="bag-outline" size={18} color={Colors.primary} />
                  <Text style={styles.continueText}>Continue Shopping</Text>
                </TouchableOpacity>
              </>
            ) : null
          }
        />
      )}

      {/* Checkout bar */}
      <View style={styles.checkoutBar}>
        <View>
          <Text style={{ color: Colors.muted }}>Total</Text>
          <Text style={styles.total}>{formatPrice(totalPayable)}</Text>
        </View>
        <TouchableOpacity
          style={[styles.checkoutBtn, !(items.length && selectedAddress) && styles.checkoutBtnDisabled]}
          disabled={!(items.length && selectedAddress)}
          onPress={ensureAddressThenPay}
        >
          <Text style={styles.checkoutText}>{items.length && selectedAddress ? 'Checkout' : 'Select address'}</Text>
        </TouchableOpacity>
      </View>

      {/* Address modal */}
      <Modal visible={addressModal} transparent animationType="slide">
        <Pressable style={styles.modalBackdrop} onPress={() => setAddressModal(false)} />
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Select Address</Text>
          <ScrollView style={{ maxHeight: 300 }}>
            {addresses.map((a) => (
              <TouchableOpacity
                key={a.id}
                style={[styles.addrRow, selectedAddress === a.id && { borderColor: Colors.primary }]}
                onPress={() => setSelectedAddress(a.id)}
              >
                <Text style={{ color: Colors.text }}>{a.address_text}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
            <TouchableOpacity
              onPress={() => {
                setAddressModal(false);
                navigation.navigate('AddAddress');
              }}
            >
              <Text style={{ color: Colors.primary }}>+ Add new address</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.closeBtn} onPress={() => setAddressModal(false)}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Payment modal */}
      <Modal visible={paymentModal} transparent animationType="slide">
        <Pressable style={styles.modalBackdrop} onPress={() => setPaymentModal(false)} />
        <View style={styles.modalCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.modalTitle}>Select Payment Method</Text>
            <TouchableOpacity onPress={() => setInvoiceModal(true)}>
              <Text style={{ color: Colors.primary, fontWeight: '700' }}>View Bill</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.radioRow}>
            <TouchableOpacity
              style={[styles.radioBtn, paymentMethod === 'cod' && styles.radioBtnActive]}
              onPress={() => setPaymentMethod('cod')}
            >
              <Text style={[styles.radioText, paymentMethod === 'cod' && styles.radioTextActive]}>
                Cash on Delivery
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.radioBtn, paymentMethod === 'upi' && styles.radioBtnActive]}
              onPress={() => setPaymentMethod('upi')}
            >
              <Text style={[styles.radioText, paymentMethod === 'upi' && styles.radioTextActive]}>
                UPI (GPay/PhonePe/Paytm…)
              </Text>
            </TouchableOpacity>
          </View>

          {paymentMethod === 'upi' ? (
            <>
              <Text style={{ color: Colors.muted, marginBottom: 8 }}>
                Pay {formatPrice(totalPayable)} to {PAYEE_UPI_ID}
              </Text>

              {Platform.OS === 'android' ? (
                <>
                  {scanningApps ? (
                    <ActivityIndicator color={Colors.primary} />
                  ) : (
                    <View style={styles.upiGrid}>
                      {upiApps.map((app) => (
                        <TouchableOpacity key={app.key} style={styles.upiBtn} onPress={() => startUpiPayment(app.key)}>
                          <Ionicons name={app.icon} size={18} color="#fff" />
                          <Text style={styles.appBtnText}>{app.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
                    <TouchableOpacity onPress={copyUpiId}>
                      <Text style={{ color: Colors.primary, fontWeight: '700' }}>Copy UPI ID</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setPaymentMethod('cod')}>
                      <Text style={{ color: Colors.muted }}>Use COD instead</Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.metaSmall, { marginTop: 6 }]}>
                    We auto-verify your payment securely within seconds before placing your order.
                  </Text>
                </>
              ) : (
                <Text style={styles.metaSmall}>UPI apps are available on Android. Please choose COD.</Text>
              )}
            </>
          ) : (
            <Text style={styles.metaSmall}>COD: Pay at delivery. Order will be placed immediately.</Text>
          )}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
            <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: Colors.border }]} onPress={() => setPaymentModal(false)}>
              <Text style={{ color: Colors.text, fontWeight: '700' }}>Cancel</Text>
            </TouchableOpacity>
            {paymentMethod === 'cod' ? (
              <TouchableOpacity
                style={[styles.confirmBtn]}
                onPress={() => placeOrder({ method: 'cod' })}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Place Order</Text>
              </TouchableOpacity>
            ) : (
              // For UPI we auto-place after verification; no manual place button
              <View style={[styles.confirmBtn, { backgroundColor: Colors.border }]}>
                <Text style={{ color: Colors.muted, fontWeight: '700' }}>Complete in UPI app</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Invoice preview (billing format) */}
      <Modal visible={invoiceModal} transparent animationType="slide">
        <Pressable style={styles.modalBackdrop} onPress={() => setInvoiceModal(false)} />
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Invoice Preview</Text>
          <ScrollView style={{ maxHeight: 360 }}>
            {items.map((it) => {
              const mrp = Number(it.mrp ?? it.price ?? 0);
              const price = Number(it.price ?? mrp);
              return (
                <View key={it.id} style={styles.invRow}>
                  <Text style={{ flex: 1, color: Colors.text }}>{it.name} x {it.quantity}</Text>
                  <Text style={{ color: Colors.text, fontWeight: '700' }}>{formatPrice(price * it.quantity)}</Text>
                </View>
              );
            })}
            <View style={styles.invDivider} />
            <View style={styles.invRow}>
              <Text style={styles.billLabel}>MRP</Text>
              <Text style={styles.mrpStrike}>{formatPrice(totalMrp)}</Text>
            </View>
            <View style={styles.invRow}>
              <Text style={styles.billLabel}>Discount</Text>
              <Text style={styles.discount}>{totalDiscount > 0 ? `- ${formatPrice(totalDiscount)}` : formatPrice(0)}</Text>
            </View>
            <View style={[styles.invRow, { marginTop: 6 }]}>
              <Text style={styles.billTotalLabel}>Total</Text>
              <Text style={styles.billTotal}>{formatPrice(totalPayable)}</Text>
            </View>
            <Text style={[styles.metaSmall, { marginTop: 8 }]}>
              Bill to: {selectedAddress ? addresses.find((a) => a.id === selectedAddress)?.address_text : 'Select address'}
            </Text>
          </ScrollView>
          <TouchableOpacity style={[styles.closeBtn, { alignSelf: 'flex-end', marginTop: 10 }]} onPress={() => setInvoiceModal(false)}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* Verifying overlay */}
      {verifying && (
        <View style={styles.verifyingWrap}>
          <View style={styles.verifyingCard}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={{ marginTop: 10, fontWeight: '700', color: Colors.text }}>{verificationMsg}</Text>
            <Text style={{ marginTop: 4, color: Colors.muted, fontSize: 12 }}>Please don’t close the app</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const CARD_W = 140;

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { flex: 1, backgroundColor: Colors.bg },

  // Address bar
  locationCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    margin: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deliverLabel: { color: Colors.muted, fontSize: 12 },
  addressText: { color: Colors.text, fontWeight: '600' },
  locationBtn: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: Colors.primary, borderRadius: 8 },
  locationBtnText: { color: '#fff', fontWeight: '700' },

  // Cart item row
  row: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
    alignItems: 'center',
    marginHorizontal: 12,
  },
  thumb: { width: 70, height: 70, borderRadius: 8, marginRight: 10, backgroundColor: '#f1f5f9' },
  name: { fontWeight: '700', color: Colors.text },
  details: { color: Colors.muted, fontSize: 12, marginTop: 2 },

  priceLineWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  mrpStrike: { color: Colors.muted, textDecorationLine: 'line-through' },
  priceNow: { color: Colors.primaryDark, fontWeight: '800' },
  badge: { backgroundColor: '#16a34a1A', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#16a34a', fontWeight: '800', fontSize: 12 },

  qtyLine: { marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  qtyBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  qty: { fontWeight: '700' },

  subtotal: { color: Colors.text, fontWeight: '700' },

  // Checkout bar
  checkoutBar: {
    padding: 12, borderTopWidth: 1, borderColor: Colors.border, backgroundColor: '#fff',
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  total: { fontSize: 18, color: Colors.text, fontWeight: '800' },
  checkoutBtn: { backgroundColor: Colors.primary, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10, marginRight: 12 },
  checkoutBtnDisabled: { backgroundColor: Colors.border },
  checkoutText: { color: '#fff', fontWeight: '700' },

  // Bill summary
  billCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border, borderRadius: 12, marginHorizontal: 12, marginBottom: 12, padding: 12 },
  billRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  billLabel: { color: Colors.muted },
  discount: { color: '#16a34a', fontWeight: '800' },
  billTotalLabel: { color: Colors.text, fontWeight: '800' },
  billTotal: { color: Colors.text, fontWeight: '800', fontSize: 16 },

  // Suggestions
  suggHeader: { marginTop: 8, marginHorizontal: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  suggTitle: { fontSize: 16, fontWeight: '800', color: Colors.text },
  suggCard: { width: CARD_W, backgroundColor: '#fff', borderWidth: 1, borderColor: Colors.border, borderRadius: 12, marginHorizontal: 8, paddingBottom: 10, overflow: 'hidden' },
  suggImg: { width: '100%', height: 100, backgroundColor: '#f1f5f9' },
  suggName: { fontWeight: '700', color: Colors.text, marginTop: 8, marginHorizontal: 8 },
  suggDetails: { fontSize: 12, color: Colors.muted, marginHorizontal: 8, marginTop: 2 },
  suggRow: { marginTop: 8, paddingHorizontal: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  suggPrice: { color: Colors.primaryDark, fontWeight: '800' },
  suggAdd: { backgroundColor: Colors.primary, width: 26, height: 26, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },

  // Empty
  emptyWrap: { alignItems: 'center', padding: 16 },
  emptyImg: { width: '100%', height: 140, borderRadius: 8, marginBottom: 10, backgroundColor: '#f1f5f9' },
  emptyTitle: { fontWeight: '800', color: Colors.text, fontSize: 16 },
  emptyText: { color: Colors.muted, marginTop: 4, marginBottom: 10 },
  ctaBtn: { backgroundColor: Colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  ctaText: { color: '#fff', fontWeight: '700' },

  // Modals
  modalBackdrop: { flex: 1, backgroundColor: '#00000055' },
  modalCard: { backgroundColor: '#fff', padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  modalTitle: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  addrRow: { borderWidth: 1, borderColor: Colors.border, padding: 10, borderRadius: 10, marginBottom: 8 },
  closeBtn: { backgroundColor: Colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },

  radioRow: { flexDirection: 'row', gap: 8, marginVertical: 4 },
  radioBtn: { flex: 1, borderWidth: 1, borderColor: Colors.border, padding: 10, borderRadius: 10, alignItems: 'center' },
  radioBtnActive: { backgroundColor: '#eef2ff', borderColor: Colors.primary },
  radioText: { color: Colors.text, fontWeight: '600' },
  radioTextActive: { color: Colors.primary },

  upiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  upiBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.primary, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10 },

  confirmBtn: { backgroundColor: Colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },

  // Invoice preview
  invRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  invDivider: { height: 1, backgroundColor: Colors.border, marginVertical: 8 },

  // Text helpers
  metaSmall: { color: Colors.muted, fontSize: 12 },

  // Verifying overlay
  verifyingWrap: { ...StyleSheet.absoluteFillObject, backgroundColor: '#00000033', alignItems: 'center', justifyContent: 'center' },
  verifyingCard: { backgroundColor: '#fff', padding: 16, borderRadius: 12, minWidth: 220, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },
});