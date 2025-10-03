// screens/OrdersScreen.js
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  RefreshControl,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, api, authHeader, formatPrice } from '../config/config';
import { useFocusEffect } from '@react-navigation/native';

const STATUSES = ['ordered', 'processing', 'packed', 'shipped', 'delivered'];
const AUTO_REFRESH_MS = 8000; // poll every 8s

export default function OrdersScreen() {
  const [orders, setOrders] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  // In-app notifications for new orders
  // Each item: { id, orderId, createdAt, username, items, read, expanded }
  const [notifications, setNotifications] = useState([]);
  const [trayOpen, setTrayOpen] = useState(false);
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  // Track seen order IDs so we only notify on new ones
  const knownIdsRef = useRef(new Set());
  const firstLoadRef = useRef(true);
  const timerRef = useRef(null);

  // Date filters
  const [range, setRange] = useState('all'); // 'all' | 'today' | '7d' | 'month' | 'custom'
  const [from, setFrom] = useState(''); // YYYY-MM-DD
  const [to, setTo] = useState('');   // YYYY-MM-DD

  const addOrderNotifications = (newOrders) => {
    if (!newOrders?.length) return;
    const shaped = newOrders.map((o) => ({
      id: `ord-${o.id}-${Date.now()}`,
      orderId: o.id,
      createdAt: o.created_at,
      username: o.username,
      items: o.items || [],
      read: false,
      expanded: false,
    }));
    setNotifications((prev) => [...shaped, ...prev]);
    setTrayOpen(true);
  };

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await api.get('/admin/orders', await authHeader());
      const list = data || [];
      setOrders(list);

      // New orders detection
      const currentIds = new Set(list.map((o) => o.id));
      if (!firstLoadRef.current) {
        const newlyAdded = list.filter((o) => !knownIdsRef.current.has(o.id));
        if (newlyAdded.length > 0) {
          addOrderNotifications(newlyAdded);
        }
      } else {
        firstLoadRef.current = false;
      }
      knownIdsRef.current = currentIds;
    } catch (e) {
      console.log(e);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      // Start polling when screen is focused
      timerRef.current = setInterval(() => {
        load();
      }, AUTO_REFRESH_MS);
      return () => {
        clearInterval(timerRef.current);
        timerRef.current = null;
      };
    }, [load])
  );

  const updateStatus = async (id, status) => {
    try {
      await api.put(`/admin/orders/${id}`, { status }, await authHeader());
      load();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to update');
    }
  };

  // Helpers: date filtering and grouping
  const ymd = (d) => {
    const dt = new Date(d);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const parseYmd = (s) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const [y, m, d] = s.split('-').map((n) => parseInt(n, 10));
    const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
    return isNaN(dt.getTime()) ? null : dt;
  };

  const getRangeDates = useMemo(() => {
    const now = new Date();
    const todayStr = ymd(now);
    const startOfToday = parseYmd(todayStr);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    if (range === 'today') {
      return { start: startOfToday, end: new Date(startOfToday.getFullYear(), startOfToday.getMonth(), startOfToday.getDate(), 23, 59, 59, 999) };
    }
    if (range === '7d') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      return { start, end };
    }
    if (range === 'month') {
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      return { start: startOfMonth, end };
    }
    if (range === 'custom') {
      const s = parseYmd(from);
      const e = parseYmd(to);
      if (s && e) {
        const end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999);
        return { start: s, end };
      }
      return { start: null, end: null };
    }
    return { start: null, end: null };
  }, [range, from, to]);

  const filtered = useMemo(() => {
    const { start, end } = getRangeDates;
    let arr = orders.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (start && end) {
      arr = arr.filter((o) => {
        const t = new Date(o.created_at).getTime();
        return t >= start.getTime() && t <= end.getTime();
      });
    }
    // Build a list with date headers
    const out = [];
    let lastDate = '';
    for (const o of arr) {
      const d = ymd(o.created_at);
      if (d !== lastDate) {
        out.push({ type: 'header', key: `h-${d}`, date: d });
        lastDate = d;
      }
      out.push({ type: 'order', key: `o-${o.id}`, data: o });
    }
    return out;
  }, [orders, getRangeDates]);

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const RangeChip = ({ label, value }) => (
    <TouchableOpacity
      style={[styles.chip, range === value && styles.chipActive]}
      onPress={() => setRange(value)}
    >
      <Text style={[styles.chipText, range === value && styles.chipTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const renderItem = ({ item }) => {
    if (item.type === 'header') {
      return (
        <View style={styles.dateHeader}>
          <Text style={styles.dateHeaderText}>{item.date}</Text>
        </View>
      );
    }

    const o = item.data;
    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.heading}>Order #{o.id}</Text>
          <Text style={styles.metaSmall}>
            {new Date(o.created_at).toLocaleString()}
          </Text>
        </View>
        <Text style={styles.meta}>User: {o.username}</Text>
        <Text style={styles.meta}>Address: {o.address_text}</Text>
        <Text style={styles.meta}>Total: {formatPrice(o.total_price)}</Text>
        <Text style={styles.meta}>Status: {o.status}</Text>

        <View style={styles.items}>
          {o.items?.map((it) => (
            <View key={it.id} style={styles.itemRow}>
              <Text style={{ flex: 1 }}>
                {it.name} x {it.quantity}
              </Text>
              <Text>{formatPrice(it.price)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.statusRow}>
          {STATUSES.map((s) => (
            <TouchableOpacity
              key={s}
              style={[
                styles.statusBtn,
                o.status === s && { backgroundColor: Colors.primary },
              ]}
              onPress={() => updateStatus(o.id, s)}
            >
              <Text
                style={[
                  styles.statusText,
                  o.status === s && { color: '#fff' },
                ]}
              >
                {s}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  const keyExtractor = (item) => item.key;

  const toggleExpand = (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, expanded: !n.expanded, read: true } : n))
    );
  };
  const dismissOne = (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };
  const clearAll = () => setNotifications([]);

  return (
    <View style={styles.container}>
      {/* Top row: Title + bell with badge */}
      <View style={styles.topRow}>
        <Text style={styles.title}>All Orders</Text>
        <TouchableOpacity
          style={styles.bellWrap}
          onPress={() => {
            setTrayOpen((t) => !t);
            markAllRead();
          }}
        >
          <Ionicons name="notifications-outline" size={22} color={Colors.text} />
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* Admin in-app notification tray (new orders) */}
      {trayOpen && notifications.length > 0 && (
        <View style={styles.notifTray}>
          <View style={styles.notifHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="notifications" size={18} color={Colors.primary} />
              <Text style={styles.notifHeaderTitle}>
                New orders ({notifications.length})
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity onPress={markAllRead}>
                <Text style={styles.notifHeaderAction}>Mark read</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setTrayOpen(false)}>
                <Ionicons name="chevron-up" size={20} color={Colors.text} />
              </TouchableOpacity>
              <TouchableOpacity onPress={clearAll}>
                <Ionicons name="close" size={20} color={Colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          {notifications.map((n) => (
            <View key={n.id} style={[styles.notifCard, !n.read && styles.notifCardUnread]}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.notifTitle}>New order received</Text>
                  <Text style={styles.notifSub}>
                    Order #{n.orderId} • {new Date(n.createdAt).toLocaleString()}
                  </Text>
                  <Text style={styles.notifSub}>Customer: {n.username}</Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TouchableOpacity onPress={() => toggleExpand(n.id)} style={{ padding: 6 }}>
                    <Ionicons
                      name={n.expanded ? 'chevron-up' : 'chevron-down'}
                      size={20}
                      color={Colors.primaryDark || Colors.primary}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => dismissOne(n.id)} style={{ padding: 6 }}>
                    <Ionicons name="close-outline" size={20} color={Colors.muted} />
                  </TouchableOpacity>
                </View>
              </View>

              {n.expanded && (
                <View style={styles.notifItems}>
                  {n.items?.length ? (
                    n.items.map((it) => (
                      <View key={`${n.id}-${it.id}`} style={styles.itemRow}>
                        <Text style={{ flex: 1 }}>
                          {it.name} x {it.quantity}
                        </Text>
                        <Text>{formatPrice(it.price)}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.meta}>No items found.</Text>
                  )}
                </View>
              )}
            </View>
          ))}
        </View>
      )}

      {/* Date filters */}
      <View style={styles.filters}>
        <RangeChip label="All" value="all" />
        <RangeChip label="Today" value="today" />
        <RangeChip label="Last 7 days" value="7d" />
        <RangeChip label="This month" value="month" />
        <RangeChip label="Custom" value="custom" />
      </View>

      {range === 'custom' && (
        <View style={styles.customRow}>
          <TextInput
            placeholder="From (YYYY-MM-DD)"
            style={styles.input}
            value={from}
            onChangeText={setFrom}
            autoCapitalize="none"
          />
          <TextInput
            placeholder="To (YYYY-MM-DD)"
            style={styles.input}
            value={to}
            onChangeText={setTo}
            autoCapitalize="none"
          />
          <TouchableOpacity style={styles.applyBtn} onPress={load}>
            <Text style={styles.applyText}>Apply</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={keyExtractor}
        contentContainerStyle={{ padding: 12, paddingBottom: 18 }}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={load} />
        }
        ListEmptyComponent={<Text style={styles.empty}>No orders</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    justifyContent: 'space-between',
  },
  title: { fontSize: 18, fontWeight: '800', color: Colors.text },
  bellWrap: { padding: 6 },
  badge: {
    position: 'absolute',
    right: 2,
    top: 0,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },

  // Notification tray styles (Five Star Mini Market look & feel)
  notifTray: {
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  notifHeader: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#F7F8FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  notifHeaderTitle: { fontWeight: '800', color: Colors.text },
  notifHeaderAction: { color: Colors.primaryDark || Colors.primary, fontWeight: '700' },
  notifCard: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: Colors.border },
  notifCardUnread: { backgroundColor: '#F0F7FF' },
  notifTitle: { fontWeight: '700', color: Colors.primaryDark || Colors.primary, marginBottom: 2 },
  notifSub: { color: Colors.muted },
  notifItems: { paddingTop: 8, marginTop: 6, borderTopWidth: 1, borderColor: Colors.border },

  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.text, fontWeight: '600' },
  chipTextActive: { color: '#fff' },

  customRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  applyBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyText: { color: '#fff', fontWeight: '700' },

  dateHeader: {
    marginTop: 6,
    marginBottom: 6,
    paddingHorizontal: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#e2e8f0',
    borderRadius: 8,
  },
  dateHeaderText: { color: '#334155', fontWeight: '700', paddingVertical: 2, paddingHorizontal: 6 },

  card: {
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 16, fontWeight: '700' },
  meta: { color: Colors.muted, marginBottom: 2 },
  metaSmall: { color: Colors.muted, fontSize: 12 },
  items: { paddingTop: 8, marginTop: 6, borderTopWidth: 1, borderColor: Colors.border },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },

  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  statusBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#eef2ff' },
  statusText: { color: Colors.primary, fontWeight: '700' },

  empty: { textAlign: 'center', color: Colors.muted, marginTop: 16 },
});