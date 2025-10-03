// screens/OrderHistoryScreen.js
import React from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors, api, authHeader, formatPrice } from '../config/config';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

const AUTO_REFRESH_MS = 8000;

const STATUS_MESSAGES = {
  ordered: 'Order placed',
  processing: 'Order processing',
  packed: 'Order packed',
  shipped: 'Your order shipped',
  delivered: 'Order delivered',
};

export default function OrderHistoryScreen() {
  const [orders, setOrders] = React.useState([]);

  // Local in-app notifications for status updates
  // Each item: { id, orderId, status, createdAt, items, message, read, expanded }
  const [notifications, setNotifications] = React.useState([]);
  const [trayOpen, setTrayOpen] = React.useState(false);
  const unreadCount = React.useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const prevStatusRef = React.useRef(new Map());
  const firstLoadRef = React.useRef(true);
  const timerRef = React.useRef(null);

  const addUpdateNotification = (o, prevStatus, newStatus) => {
    const msg = STATUS_MESSAGES[newStatus] || `Status updated: ${newStatus}`;
    const createdAt = new Date().toISOString();
    setNotifications((prev) => [
      {
        id: `upd-${o.id}-${Date.now()}`,
        orderId: o.id,
        status: newStatus,
        createdAt,
        items: o.items || [],
        message: msg,
        read: false,
        expanded: false,
      },
      ...prev,
    ]);
    setTrayOpen(true);
  };

  const load = React.useCallback(async () => {
    try {
      const { data } = await api.get('/orders/history', await authHeader());
      const list = data || [];
      setOrders(list);

      // Detect status changes after first load
      const nextMap = new Map();
      for (const o of list) {
        nextMap.set(o.id, o.status);
      }

      if (!firstLoadRef.current) {
        for (const o of list) {
          const prevStatus = prevStatusRef.current.get(o.id);
          if (prevStatus && prevStatus !== o.status) {
            addUpdateNotification(o, prevStatus, o.status);
          }
        }
      } else {
        firstLoadRef.current = false;
      }

      prevStatusRef.current = nextMap;
    } catch {}
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      load();
      timerRef.current = setInterval(load, AUTO_REFRESH_MS);
      return () => {
        clearInterval(timerRef.current);
        timerRef.current = null;
      };
    }, [load])
  );

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };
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
      {/* In-app notification tray (order updates) */}
      {trayOpen && notifications.length > 0 && (
        <View style={styles.notifTray}>
          <View style={styles.notifHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="chatbubbles" size={18} color={Colors.primary} />
              <Text style={styles.notifHeaderTitle}>
                Order updates ({notifications.length})
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {unreadCount > 0 && (
                <Text style={[styles.notifHeaderAction, { opacity: 0.8 }]}>
                  {unreadCount} new
                </Text>
              )}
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
                  <Text style={styles.notifTitle}>{n.message}</Text>
                  <Text style={styles.notifSub}>
                    Order #{n.orderId} • {new Date(n.createdAt).toLocaleString()}
                  </Text>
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

      <FlatList
        data={orders}
        keyExtractor={(i) => String(i.id)}
        contentContainerStyle={{ padding: 12 }}
        renderItem={({ item: o }) => (
          <View style={styles.card}>
            <Text style={styles.heading}>Order #{o.id}</Text>
            <Text style={styles.meta}>
              Status: <Text style={styles.status}>{o.status}</Text>
            </Text>
            <Text style={styles.meta}>
              Total: <Text style={{ fontWeight: '700' }}>{formatPrice(o.total_price)}</Text>
            </Text>
            <Text style={styles.meta}>
              Placed: {new Date(o.created_at).toLocaleString()}
            </Text>

            {/* Products list */}
            {Array.isArray(o.items) && o.items.length > 0 && (
              <>
                <Text style={styles.itemsHeader}>Products</Text>
                <View style={styles.orderItems}>
                  {o.items.map((it) => (
                    <View key={`${o.id}-${it.id}`} style={styles.itemRow}>
                      <Text style={{ flex: 1 }}>
                        {it.name} x {it.quantity}
                      </Text>
                      <Text>{formatPrice(it.price)}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No orders yet.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },

  // Notification tray (Five Star Mini Market vibe)
  notifTray: {
    marginHorizontal: 12,
    marginTop: 12,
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

  card: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  heading: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  meta: { color: Colors.muted, marginBottom: 2 },
  status: { color: Colors.primaryDark, fontWeight: '700' },
  empty: { textAlign: 'center', color: Colors.muted, marginTop: 24 },

  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },

  // Items inside order cards
  itemsHeader: { marginTop: 8, marginBottom: 4, color: Colors.text, fontWeight: '700' },
  orderItems: { paddingTop: 4, borderTopWidth: 1, borderColor: Colors.border },
});