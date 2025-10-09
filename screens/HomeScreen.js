// screens/HomeScreen.js
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Modal,
  Pressable,
  Animated,
  RefreshControl,
  Platform,
  useWindowDimensions,
  Keyboard,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AuthContext,
  CartCountContext,
  AddressContext,
  Colors,
  api,
  authHeader,
} from '../config/config';
import CategoryNav from '../components/CategoryNav';
import ProductItem from '../components/ProductItem';

// Config
const EXTRA_HEADER_PAD = 2; // 1 or 2 for header extra padding
const BASE_HEADER_H = 64;
const HEADER_H = BASE_HEADER_H + EXTRA_HEADER_PAD;
const SEARCH_H = 52;
const CATS_H = 52;

export default function HomeScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();

  // Responsive content width (prevents over-stretch on web/tablet)
  const CONTENT_MAX_W = Platform.select({ web: 1120, default: 980 });
  const contentW = Math.min(winW, CONTENT_MAX_W);

  // Android 3-button navbar safe gap (when insets.bottom is 0)
  const bottomNavFallback = Platform.OS === 'android' && insets.bottom === 0 ? 24 : 0;
  const bottomSafeGap = insets.bottom + bottomNavFallback;

  // Dynamic banner width
  const bannerWidth = contentW - 24;

  // Responsive columns
  const numCols = useMemo(() => {
    if (contentW >= 1024) return 4;
    if (contentW >= 768) return 3;
    return 2;
  }, [contentW]);

  // Calculate product card width (keeps your existing paddings)
  const containerPad = 8; // outer product container
  const rowPad = 4;       // inner row horizontal pad
  const availableW = contentW - (containerPad * 2) - (rowPad * 2);
  const cardW = Math.floor(availableW / numCols);

  const { token } = useContext(AuthContext);
  const cartCtx = useContext(CartCountContext);
  const addressCtx = useContext(AddressContext);

  const [banners, setBanners] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  const [q, setQ] = useState('');
  const [selectedCat, setSelectedCat] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const [addrModal, setAddrModal] = useState(false);
  const [addresses, setAddresses] = useState([]);

  // Banner auto-slide
  const bannerRef = useRef(null);
  const [bannerIndex, setBannerIndex] = useState(0);

  // Scroll + sticky behavior
  const scrollY = useRef(new Animated.Value(0)).current;
  const headerTranslateY = scrollY.interpolate({
    inputRange: [0, HEADER_H],
    outputRange: [0, -HEADER_H],
    extrapolate: 'clamp',
  });

  // Measure sticky block to avoid overlap (but keep it tight)
  const [fixedBlockHeight, setFixedBlockHeight] = useState(SEARCH_H + CATS_H);

  // Top filler (2px) to avoid notch/camera gap
  const topFillerH = insets.top + 2;

  // Bottom tab hide/show with hysteresis
  const lastToggleYRef = useRef(0);
  const tabHiddenRef = useRef(false);
  const parentNav = navigation.getParent?.();

  const toggleTabBar = (hide) => {
    if (!parentNav) return;
    if (hide && !tabHiddenRef.current) {
      tabHiddenRef.current = true;
      parentNav.setOptions({ tabBarStyle: { display: 'none' } });
    } else if (!hide && tabHiddenRef.current) {
      tabHiddenRef.current = false;
      parentNav.setOptions({ tabBarStyle: undefined });
    }
  };

  const onScrollDir = useCallback((e) => {
    const y = e.nativeEvent.contentOffset.y || 0;
    const HIDE_AFTER = 90;
    const SHOW_AFTER = 60;
    const NEAR_TOP = 12;

    if (!tabHiddenRef.current) {
      if (y > lastToggleYRef.current + HIDE_AFTER) {
        toggleTabBar(true);
        lastToggleYRef.current = y;
      }
    } else {
      if (lastToggleYRef.current - y > SHOW_AFTER || y < NEAR_TOP) {
        toggleTabBar(false);
        lastToggleYRef.current = y;
      }
    }
  }, [parentNav]);

  const onScroll = Animated.event(
    [{ nativeEvent: { contentOffset: { y: scrollY } } }],
    { useNativeDriver: true, listener: onScrollDir }
  );

  // Data loading
  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [bRes, cRes, pRes] = await Promise.all([
        api.get('/banners'),
        api.get('/categories'),
        api.get('/products'),
      ]);
      setBanners(bRes.data || []);
      setCategories(cRes.data || []);
      setProducts(pRes.data || []);
    } catch (e) {
      console.log(e);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const loadAddresses = useCallback(async () => {
    if (!token) return;
    try {
      const { data } = await api.get('/user/addresses', await authHeader());
      setAddresses(data || []);

      if (addressCtx.activeAddressId) return;

      const idStored = await AsyncStorage.getItem('activeAddressId');
      const idNum = idStored ? Number(idStored) : null;
      if (idNum && data.some((a) => a.id === idNum)) {
        const found = data.find((a) => a.id === idNum);
        await addressCtx.setActiveAddress(found);
        return;
      }
      if (data?.length) {
        await addressCtx.setActiveAddress(data[0]);
      }
    } catch (e) {
      console.log(e);
    }
  }, [token, addressCtx]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  // Auto-slide banners every 5s
  useEffect(() => {
    if (banners.length < 2) return;
    const id = setInterval(() => {
      setBannerIndex((prev) => {
        const next = (prev + 1) % banners.length;
        try {
          bannerRef.current?.scrollToIndex({ index: next, animated: true });
        } catch {
          bannerRef.current?.scrollToOffset({ offset: next * bannerWidth, animated: true });
        }
        return next;
      });
    }, 5000);
    return () => clearInterval(id);
  }, [banners.length, bannerWidth]);

  const onBannerMomentumEnd = (e) => {
    const x = e.nativeEvent.contentOffset.x || 0;
    setBannerIndex(Math.round(x / bannerWidth));
  };

  const filtered = useMemo(() => {
    const text = q.trim().toLowerCase();
    return (products || []).filter((p) => {
      const catOk = selectedCat ? p.category_id === selectedCat : true;
      const qOk = text ? (p.name + ' ' + (p.details || '')).toLowerCase().includes(text) : true;
      return catOk && qOk;
    });
  }, [products, q, selectedCat]);

  const onAdd = async (product) => {
    if (!token) {
      navigation.navigate('Auth');
      return;
    }
    try {
      await api.post('/cart/add', { product_id: product.id, quantity: 1 }, await authHeader());
      await cartCtx.refresh(); // silent badge update
    } catch {}
  };

  // Build N-column rows
  const rows = useMemo(() => {
    const arr = [];
    for (let i = 0; i < filtered.length; i += numCols) {
      arr.push(filtered.slice(i, i + numCols));
    }
    return arr;
  }, [filtered, numCols]);

  // Sticky block (Search + Category) directly under header, no gap
  const StickyBlock = (
    <View
      style={[
        styles.stickyBlock,
        { paddingTop: 0, alignSelf: 'center', width: '100%', maxWidth: CONTENT_MAX_W },
      ]}
      onLayout={(e) => setFixedBlockHeight(e.nativeEvent.layout.height)}
    >
      <View style={[styles.searchRow, { marginTop: 0 }]}>
        <Ionicons name="search-outline" size={18} color={Colors.muted} />
        <TextInput
          placeholder="Search for groceries, snacks..."
          value={q}
          onChangeText={setQ}
          style={styles.searchInput}
          clearButtonMode="while-editing"
        />
        {q.length > 0 && (
          <TouchableOpacity onPress={() => setQ('')}>
            <Ionicons name="close-circle" size={18} color={Colors.muted} />
          </TouchableOpacity>
        )}
      </View>

      <CategoryNav
        categories={categories}
        selectedId={selectedCat}
        onSelect={setSelectedCat}
      />
    </View>
  );

  const showFloatingCart = tabHiddenRef.current;

  return (
    <View style={styles.container}>
      {/* 2px top filler in header color; absolutely positioned (no white gap) */}
      <View style={[styles.topFiller, { height: topFillerH }]} />

      <Animated.ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingBottom: 24 + bottomSafeGap + (showFloatingCart ? 56 : 0),
        }}
        stickyHeaderIndices={[1]} // 0: brand header, 1: sticky block
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        {/* 0) Collapsing brand header */}
        <Animated.View style={[styles.brandWrap, { transform: [{ translateY: headerTranslateY }] }]}>
          <View style={styles.brandRow}>
            <Ionicons name="cart" size={18} color="#fff" />
            <Text style={styles.brand}>FIVE STAR MINI MART</Text>
          </View>
          <TouchableOpacity
            style={styles.addrInline}
            onPress={() => (token ? setAddrModal(true) : navigation.navigate('Auth'))}
          >
            <Ionicons name="home-outline" size={16} color="#e6f0ff" />
            <Text numberOfLines={1} style={styles.addrText}>
              {addressCtx.activeAddressText
                ? addressCtx.activeAddressText
                : token
                ? 'Set location'
                : 'Login to set address'}
            </Text>
            <Ionicons name="chevron-down" size={16} color="#e6f0ff" />
          </TouchableOpacity>
        </Animated.View>

        {/* 1) Sticky Search + CategoryNav (no space under header) */}
        {StickyBlock}

        {/* 2) Banners */}
        <View
          style={{
            paddingHorizontal: 12,
            marginTop: 8,
            alignSelf: 'center',
            width: '100%',
            maxWidth: CONTENT_MAX_W,
          }}
        >
          <Animated.FlatList
            ref={bannerRef}
            data={banners}
            keyExtractor={(i) => String(i.id)}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToAlignment="start"
            decelerationRate="fast"
            pagingEnabled
            snapToInterval={bannerWidth}
            onMomentumScrollEnd={onBannerMomentumEnd}
            getItemLayout={(_, index) => ({
              length: bannerWidth,
              offset: bannerWidth * index,
              index,
            })}
            renderItem={({ item }) => (
              <View style={[styles.bannerCard, { width: bannerWidth }]}>
                <Image
                  source={{ uri: item.image_url }}
                  style={styles.bannerImage}
                  contentFit="cover"
                  transition={200}
                />
                <View style={styles.bannerOverlay}>
                  <Text style={styles.bannerTitle}>Fresh Groceries</Text>
                  <Text style={styles.bannerSub}>Delivered in 10 minutes</Text>
                  <TouchableOpacity style={styles.ctaBtn}>
                    <Text style={styles.ctaText}>Shop Now</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
            ListEmptyComponent={
              <View style={[styles.bannerCard, styles.bannerEmpty, { width: bannerWidth }]}>
                <Text style={{ color: Colors.muted }}>No banners</Text>
              </View>
            }
          />
          {banners.length > 1 && (
            <View style={styles.dotsRow}>
              {banners.map((_, i) => (
                <View key={i} style={[styles.dot, i === bannerIndex && styles.dotActive]} />
              ))}
            </View>
          )}
        </View>

        {/* 3) Section header */}
        <View
          style={[
            styles.sectionHeader,
            { alignSelf: 'center', width: '100%', maxWidth: CONTENT_MAX_W },
          ]}
        >
          <Text style={styles.sectionTitle}>Popular Items</Text>
          <TouchableOpacity onPress={() => { setSelectedCat(null); setQ(''); }}>
            <Text style={styles.viewAll}>View All</Text>
          </TouchableOpacity>
        </View>

        {/* 4) Responsive grid */}
        <View
          style={{
            paddingHorizontal: containerPad,
            alignSelf: 'center',
            width: '100%',
            maxWidth: CONTENT_MAX_W,
          }}
        >
          {rows.length === 0 ? (
            <Text style={styles.empty}>No products found.</Text>
          ) : (
            rows.map((row, idx) => (
              <View key={`row-${idx}`} style={[styles.rowWrap, { paddingHorizontal: rowPad }]}>
                {row.map((item, jdx) => (
                  <View key={`item-${idx}-${jdx}`} style={{ width: cardW }}>
                    <ProductItem product={item} onAdd={onAdd} />
                  </View>
                ))}
                {/* Fillers to keep last row aligned */}
                {row.length < numCols &&
                  Array.from({ length: numCols - row.length }).map((_, k) => (
                    <View key={`spacer-${idx}-${k}`} style={{ width: cardW }} />
                  ))}
              </View>
            ))
          )}
        </View>
      </Animated.ScrollView>

      {/* Address picker as bottom sheet, safe above nav bar */}
      <Modal visible={addrModal} transparent animationType="slide" onRequestClose={() => setAddrModal(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setAddrModal(false)} />
          <View style={[styles.modalCard, { paddingBottom: 12 + bottomSafeGap }]}>
            <Text style={styles.modalTitle}>Select Address</Text>
            {(addresses || []).map((a) => (
              <TouchableOpacity
                key={a.id}
                style={[
                  styles.addrRow,
                  addressCtx.activeAddressId === a.id && { borderColor: Colors.primary },
                ]}
                onPress={async () => { await addressCtx.setActiveAddress(a); }}
              >
                <Text style={{ color: Colors.text }}>{a.address_text}</Text>
              </TouchableOpacity>
            ))}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <TouchableOpacity
                onPress={() => {
                  setAddrModal(false);
                  navigation.navigate('AddAddress');
                }}
              >
                <Text style={{ color: Colors.primary }}>+ Add new address</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.closeBtn} onPress={() => setAddrModal(false)}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Floating cart while tab is hidden; keep above Android nav bar */}
      {showFloatingCart && (
        <TouchableOpacity
          style={[styles.fab, { bottom: 20 + bottomSafeGap }]}
          onPress={() => navigation.navigate('Cart')}
          activeOpacity={0.9}
        >
          <Ionicons name="cart" size={20} color="#fff" />
          {cartCtx?.count > 0 && (
            <View style={styles.fabBadge}>
              <Text style={styles.fabBadgeText}>{cartCtx.count > 99 ? '99+' : cartCtx.count}</Text>
            </View>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },

  // Top 2px filler in header color (prevents notch/camera gap)
  topFiller: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: Colors.primary, zIndex: 50 },

  // Brand header
  brandWrap: {
    backgroundColor: Colors.primary,
    paddingTop: 60 + EXTRA_HEADER_PAD, // 1–2px tighter
    paddingBottom: 12,
    paddingHorizontal: 14,
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { color: '#fff', fontWeight: '800', fontSize: 16, letterSpacing: 0.2 },
  addrInline: { marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addrText: { color: '#e6f0ff', flex: 1 },

  // Sticky Search + Categories — note marginTop: 0 to remove white space
  stickyBlock: { backgroundColor: Colors.bg },
  searchRow: {
    marginTop: 0, // important: remove white space between header and search
    marginHorizontal: 5,
    marginBottom: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#fff',
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  searchInput: { flex: 1 },

  // Banners
  bannerCard: {
    height: 160,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 10,
  },
  bannerImage: { width: '100%', height: '100%' },
  bannerEmpty: { alignItems: 'center', justifyContent: 'center' },
  bannerOverlay: { position: 'absolute', left: 12, top: 12, right: 12 },
  bannerTitle: { color: '#fff', fontWeight: '800', fontSize: 16, textShadowColor: '#0008', textShadowRadius: 6 },
  bannerSub: { color: '#fff', marginTop: 2, textShadowColor: '#0008', textShadowRadius: 6 },
  ctaBtn: { alignSelf: 'flex-start', marginTop: 10, backgroundColor: '#22c55e', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  ctaText: { color: '#fff', fontWeight: '700' },
  dotsRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 6 },
  dot: { width: 6, height: 6, borderRadius: 6, backgroundColor: '#cbd5e1' },
  dotActive: { backgroundColor: '#22c55e', width: 16 },

  // Products header
  sectionHeader: { paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: Colors.text },
  viewAll: { color: '#16a34a', fontWeight: '700' },

  // Grid
  rowWrap: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 4 },
  empty: { textAlign: 'center', color: Colors.muted, marginTop: 24, marginBottom: 16 },

  // Modal root/bottom-sheet
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: '#00000055' },
  modalCard: {
    backgroundColor: '#fff',
    padding: 16,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    maxHeight: '70%',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  addrRow: { borderWidth: 1, borderColor: Colors.border, padding: 10, borderRadius: 10, marginBottom: 8 },
  closeBtn: { backgroundColor: Colors.primary, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },

  // Floating cart FAB
  fab: {
    position: 'absolute',
    right: 16,
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: Colors.primary,
    alignItems: 'center', justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 },
  },
  fabBadge: {
    position: 'absolute',
    right: -4, top: -4,
    minWidth: 18, height: 18, paddingHorizontal: 4,
    borderRadius: 9, backgroundColor: '#ef4444',
    alignItems: 'center', justifyContent: 'center',
  },
  fabBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
});