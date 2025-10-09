// screens/CartScreen.js
import React, { useCallback, useContext, useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Alert,
  Modal, Pressable, ActivityIndicator, Platform, ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import RazorpayCheckout from 'react-native-razorpay';
import {
  AuthContext,
  CartCountContext,
  Colors,
  api,
  authHeader,
  formatPrice,
} from '../config/config';
import { useFocusEffect, useNavigation } from '@react-navigation/native';

// Display info
const PAYEE_NAME = 'Five Star Mini Mart';

function productImageUrl(item) {
  const url = (item?.image_url || '').trim();
  if (url && /^https?:\/\//i.test(url)) return url;
  const keywords = encodeURIComponent((item?.name || 'grocery').toLowerCase().replace(/\s+/g, ','));
  return `https://source.unsplash.com/600x600/?${keywords}&sig=${item?.product_id || ''}`;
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

  // Invoice preview modal
  const [invoiceModal, setInvoiceModal] = useState(false);

  // Verifying overlay
  const [verifying, setVerifying] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState('Processing…');

  // Success overlay (green tick)
  const [successVisible, setSuccessVisible] = useState(false);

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
    if (newQty < 1) return;
    const prevItems = items;
    const idx = prevItems.findIndex((x) => x.id === ciId);
    if (idx === -1) return;
    const prev = prevItems[idx];

    const nextItems = [...prevItems];
    nextItems[idx] = { ...prev, quantity: newQty };
    setItems(nextItems);
    recomputeBill(nextItems);
    markUpdating(ciId, true);

    try {
      await api.put(`/cart/item/${ciId}`, { quantity: newQty }, await authHeader());
      cartCtx.refresh();
    } catch (e) {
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
      await loadCart();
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

  // COD order
  const placeOrder = async ({ method } = { method: 'cod' }) => {
    try {
      setVerifying(true);
      setVerificationMsg('Placing order…');

      const payload = {
        address_id: selectedAddress,
        payment_method: method,
      };

      await api.post('/cart/checkout', payload, await authHeader());

      setPaymentModal(false);
      setVerifying(false);

      await loadCart();
      cartCtx.refresh();

      // Green tick success overlay
      setSuccessVisible(true);
      setTimeout(() => setSuccessVisible(false), 1600);
    } catch (e) {
      setVerifying(false);
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to place order');
    }
  };

  // Razorpay payment (UPI via Razorpay Checkout)
  const startRazorpayPayment = async () => {
    setPaymentModal(false);
    setVerifying(true);
    setVerificationMsg('Creating payment…');

    try {
      // 1) Create Razorpay order on server
      const { data } = await api.post(
        '/cart/razorpay/create',
        { address_id: selectedAddress },
        await authHeader()
      );

      // 2) Open Razorpay Checkout
      setVerificationMsg('Opening Razorpay…');

      const options = {
        key: data.key_id,
        amount: String(data.amount), // in paise
        currency: data.currency || 'INR',
        name: PAYEE_NAME,
        description: 'Order payment',
        order_id: data.order_id,
        prefill: {
          name: data.prefill?.name || '',
          email: data.prefill?.email || '',
          contact: data.prefill?.contact || '',
        },
        theme: { color: Colors.primary },
        retry: { enabled: true, max_count: 1 },
      };

      const result = await RazorpayCheckout.open(options);
      // 3) Verify on server and place order
      setVerificationMsg('Verifying payment…');

      await api.post(
        '/cart/razorpay/verify',
        {
          address_id: selectedAddress,
          razorpay_order_id: result.razorpay_order_id,
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_signature: result.razorpay_signature,
        },
        await authHeader()
      );

      setVerifying(false);

      await loadCart();
      cartCtx.refresh();

      // Green tick success overlay
      setSuccessVisible(true);
      setTimeout(() => setSuccessVisible(false), 1600);
    } catch (e) {
      setVerifying(false);
      setPaymentModal(true);
      const msg =
        e?.description ||
        e?.error?.description ||
        e?.response?.data?.msg ||
        (typeof e === 'string' ? e : 'Payment cancelled or failed');
      Alert.alert('Payment', msg);
    }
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
      <Image source={{ uri: productImageUrl(item) }} style={styles.suggImg} contentFit="cover" />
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
                UPI (Razorpay)
              </Text>
            </TouchableOpacity>
          </View>

          {paymentMethod === 'upi' ? (
            <>
              <Text style={{ color: Colors.muted, marginBottom: 8 }}>
                Pay {formatPrice(totalPayable)} securely with Razorpay UPI.
              </Text>
              <TouchableOpacity style={styles.confirmBtn} onPress={startRazorpayPayment}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Pay with UPI</Text>
              </TouchableOpacity>
              <Text style={[styles.metaSmall, { marginTop: 6 }]}>
                You’ll be redirected to Razorpay and your UPI app to complete payment.
              </Text>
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
              <View style={[styles.confirmBtn, { backgroundColor: Colors.border }]}>
                <Text style={{ color: Colors.muted, fontWeight: '700' }}>Complete Payment</Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Invoice preview */}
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

      {/* Success overlay (green tick) */}
      {successVisible && (
        <View style={styles.successWrap}>
          <View style={styles.successCard}>
            <Ionicons name="checkmark-circle" size={84} color="#22c55e" />
            <Text style={styles.successTitle}>Order placed!</Text>
            <Text style={styles.successSub}>Thank you for shopping with {PAYEE_NAME}</Text>
            <TouchableOpacity style={styles.successBtn} onPress={() => setSuccessVisible(false)}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
            </TouchableOpacity>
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

  confirmBtn: { backgroundColor: Colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },

  // Invoice preview
  invRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  invDivider: { height: 1, backgroundColor: Colors.border, marginVertical: 8 },

  // Text helpers
  metaSmall: { color: Colors.muted, fontSize: 12 },

  // Verifying overlay
  verifyingWrap: { ...StyleSheet.absoluteFillObject, backgroundColor: '#00000033', alignItems: 'center', justifyContent: 'center' },
  verifyingCard: { backgroundColor: '#fff', padding: 16, borderRadius: 12, minWidth: 220, alignItems: 'center', borderWidth: 1, borderColor: Colors.border },

  // Success overlay
  successWrap: { ...StyleSheet.absoluteFillObject, backgroundColor: '#00000055', alignItems: 'center', justifyContent: 'center' },
  successCard: {
    backgroundColor: '#fff', padding: 18, borderRadius: 16, minWidth: 260, alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  successTitle: { marginTop: 10, fontSize: 18, fontWeight: '800', color: Colors.text },
  successSub: { marginTop: 4, color: Colors.muted, fontSize: 12 },
  successBtn: { marginTop: 12, backgroundColor: Colors.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
});