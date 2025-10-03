// screens/ProfileScreen.js
import React, { useContext, useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  Alert,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AuthContext, Colors, api, authHeader } from '../config/config';
import { useNavigation, useFocusEffect } from '@react-navigation/native';

export default function ProfileScreen() {
  const { signOut, userId, role } = useContext(AuthContext);
  const navigation = useNavigation();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');

  const [addresses, setAddresses] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  // Editing state for addresses: { [id]: { address_text } }
  const [editing, setEditing] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [updatingEmail, setUpdatingEmail] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      // Profile
      const { data: me } = await api.get('/user/me', await authHeader());
      setUsername(me.username || '');
      setEmail(me.email || '');

      // Addresses
      const { data: addrs } = await api.get('/user/addresses', await authHeader());
      setAddresses(addrs || []);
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
      // refresh when screen focuses (e.g., after adding address)
      load();
    }, [load])
  );

  const updateEmail = async () => {
    try {
      setUpdatingEmail(true);
      await api.put('/user/email', { email }, await authHeader());
      Alert.alert('Updated', 'Email updated');
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to update');
    } finally {
      setUpdatingEmail(false);
    }
  };

  const startEdit = (item) => {
    setEditing((prev) => ({ ...prev, [item.id]: { address_text: item.address_text } }));
  };
  const cancelEdit = (id) => {
    setEditing((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });
  };

  const saveAddress = async (id) => {
    const draft = editing[id];
    if (!draft) return;
    const txt = (draft.address_text || '').trim();
    if (!txt) {
      Alert.alert('Required', 'Address cannot be empty.');
      return;
    }
    try {
      setSavingId(id);
      // Requires a backend route: PUT /api/user/address/:id
      await api.put(`/user/address/${id}`, { address_text: txt }, await authHeader());
      // Optimistic update
      setAddresses((prev) => prev.map((a) => (a.id === id ? { ...a, address_text: txt } : a)));
      cancelEdit(id);
    } catch (e) {
      Alert.alert(
        'Error',
        e?.response?.data?.msg ||
          'Failed to update address. Ensure your backend has PUT /api/user/address/:id'
      );
    } finally {
      setSavingId(null);
    }
  };

  const deleteAddress = async (id) => {
    Alert.alert('Delete address', 'Are you sure you want to delete this address?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setDeletingId(id);
            // Requires a backend route: DELETE /api/user/address/:id
            await api.delete(`/user/address/${id}`, await authHeader());
            setAddresses((prev) => prev.filter((a) => a.id !== id));
          } catch (e) {
            Alert.alert(
              'Error',
              e?.response?.data?.msg ||
                'Failed to delete address. Ensure your backend has DELETE /api/user/address/:id'
            );
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  };

  const ListHeader = useMemo(
    () => (
      <View style={styles.headerContainer}>
        {/* Profile card */}
        <View style={styles.card}>
          {/* <Text style={styles.heading}>Profile</Text> */}
          <Text style={styles.meta}>User ID: {userId ?? '-'}</Text>
          <Text style={styles.meta}>Role: {role || 'user'}</Text>

          <Text style={styles.label}>Username</Text>
          <View style={styles.readonly}>
            <Text style={{ color: Colors.text, fontWeight: '600' }}>
              {username || '-'}
            </Text>
          </View>

          <Text style={styles.label}>Email</Text>
          <TextInput
            placeholder="you@example.com"
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <TouchableOpacity
            style={[styles.btn, updatingEmail && { opacity: 0.7 }]}
            onPress={updateEmail}
            disabled={updatingEmail}
          >
            <Text style={styles.btnText}>
              {updatingEmail ? 'Updating...' : 'Update Email'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Addresses header + add */}
        <View style={[styles.card, { marginBottom: 8 }]}>
          <View style={styles.addrHeaderRow}>
            <Text style={styles.heading}>Addresses</Text>
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => navigation.navigate('AddAddress')}
            >
              <Ionicons name="add" size={18} color="#fff" />
              <Text style={styles.addBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
          {addresses.length === 0 ? (
            <Text style={styles.empty}>No addresses yet.</Text>
          ) : null}
        </View>
      </View>
    ),
    [userId, role, username, email, updatingEmail, addresses.length, navigation]
  );

  const renderItem = ({ item }) => {
    const isEditing = !!editing[item.id];
    const draft = editing[item.id];

    return (
      <View style={styles.card}>
        {!isEditing ? (
          <>
            <Text style={{ color: '#111827', marginBottom: 8 }}>{item.address_text}</Text>
            <View style={styles.rowButtons}>
              <TouchableOpacity
                style={[styles.smallBtn, styles.smallBtnSecondary]}
                onPress={() => startEdit(item)}
              >
                <Ionicons name="create-outline" size={16} color={Colors.text} />
                <Text style={[styles.smallBtnText, { color: Colors.text }]}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: Colors.danger }]}
                onPress={() => deleteAddress(item.id)}
                disabled={deletingId === item.id}
              >
                <Ionicons
                  name="trash-outline"
                  size={16}
                  color="#fff"
                />
                <Text style={styles.smallBtnText}>
                  {deletingId === item.id ? 'Deleting...' : 'Delete'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.editLabel}>Edit Address</Text>
            <TextInput
              style={[styles.input, { minHeight: 70 }]}
              value={draft.address_text}
              onChangeText={(t) =>
                setEditing((prev) => ({ ...prev, [item.id]: { address_text: t } }))
              }
              multiline
            />
            <View style={styles.rowButtons}>
              <TouchableOpacity
                style={[styles.smallBtn, styles.smallBtnSecondary]}
                onPress={() => cancelEdit(item.id)}
                disabled={savingId === item.id}
              >
                <Ionicons name="close-circle-outline" size={16} color={Colors.text} />
                <Text style={[styles.smallBtnText, { color: Colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.smallBtn, { backgroundColor: Colors.primary }]}
                onPress={() => saveAddress(item.id)}
                disabled={savingId === item.id}
              >
                <Ionicons name="save-outline" size={16} color="#fff" />
                <Text style={styles.smallBtnText}>
                  {savingId === item.id ? 'Saving...' : 'Save'}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={addresses}
        keyExtractor={(i) => String(i.id)}
        ListHeaderComponent={ListHeader}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={load} />
        }
        contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
      />

      {/* Logout button pinned at bottom visually by being last inside list header, or keep here */}
      <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
        <TouchableOpacity
          style={[styles.btn, { backgroundColor: Colors.danger, marginTop: 8 }]}
          onPress={signOut}
        >
          <Text style={styles.btnText}>Logout</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },

  headerContainer: { marginBottom: 0 },

  card: {
    backgroundColor: '#fff',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },

  // Profile
  heading: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  meta: { color: Colors.muted, marginBottom: 4 },
  label: { color: Colors.muted, marginTop: 8, marginBottom: 6 },
  readonly: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: '#f8fafc',
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
  },
  btn: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  btnText: { color: '#fff', fontWeight: '700' },

  // Addresses
  addrHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addBtn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addBtnText: { color: '#fff', fontWeight: '700' },

  editLabel: { color: Colors.muted, marginBottom: 6 },

  rowButtons: { flexDirection: 'row', gap: 10, marginTop: 8 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  smallBtnSecondary: {
    backgroundColor: '#eef2ff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
  },
  smallBtnText: { color: '#fff', fontWeight: '700' },

  empty: { color: Colors.muted, textAlign: 'left', marginTop: 4 },
});