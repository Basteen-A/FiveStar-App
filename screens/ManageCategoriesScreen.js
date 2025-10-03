// screens/ManageCategoriesScreen.js
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, api, authHeader } from '../config/config';

export default function ManageCategoriesScreen() {
  const [categories, setCategories] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  // Add form
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [adding, setAdding] = useState(false);

  // Editing
  const [editing, setEditing] = useState({}); // { [id]: { name, description } }
  const [savingId, setSavingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Search
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const { data } = await api.get('/admin/categories', await authHeader());
      setCategories(data || []);
    } catch (e) {
      console.log(e);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const text = q.trim().toLowerCase();
    if (!text) return categories;
    return categories.filter(
      (c) =>
        c.name?.toLowerCase().includes(text) ||
        (c.description || '').toLowerCase().includes(text)
    );
  }, [categories, q]);

  const resetAddForm = () => {
    setName('');
    setDesc('');
  };

  const addCategory = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Name required', 'Please enter a category name.');
      return;
    }
    try {
      setAdding(true);
      await api.post(
        '/admin/categories',
        { name: trimmed, description: desc?.trim() || null },
        await authHeader()
      );
      resetAddForm();
      await load();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to add');
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (item) => {
    setEditing((prev) => ({
      ...prev,
      [item.id]: { name: item.name, description: item.description || '' },
    }));
  };
  const cancelEdit = (id) => {
    setEditing((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });
  };

  const updateCategory = async (id) => {
    const data = editing[id];
    if (!data) return;
    const trimmedName = data.name.trim();
    try {
      if (!trimmedName) {
        Alert.alert('Name required', 'Please enter a category name.');
        return;
      }
      setSavingId(id);
      await api.put(
        `/admin/categories/${id}`,
        { name: trimmedName, description: data.description?.trim() || null },
        await authHeader()
      );
      // Update local list optimistically
      setCategories((prev) =>
        prev.map((c) => (c.id === id ? { ...c, name: trimmedName, description: data.description } : c))
      );
      cancelEdit(id);
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to update');
    } finally {
      setSavingId(null);
    }
  };

  const deleteCategory = async (id) => {
    Alert.alert('Delete category', 'Are you sure you want to delete this category?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setDeletingId(id);
            await api.delete(`/admin/categories/${id}`, await authHeader());
            setCategories((prev) => prev.filter((c) => c.id !== id));
          } catch (e) {
            Alert.alert('Error', e?.response?.data?.msg || 'Cannot delete (has products?)');
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  };

  const renderItem = ({ item }) => {
    const isEditing = !!editing[item.id];
    const draft = editing[item.id];

    return (
      <View style={styles.card}>
        {!isEditing ? (
          <>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <View style={styles.actions}>
                <TouchableOpacity style={styles.iconBtn} onPress={() => startEdit(item)}>
                  <Ionicons name="create-outline" size={18} color={Colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => deleteCategory(item.id)}
                  disabled={deletingId === item.id}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={deletingId === item.id ? Colors.muted : Colors.danger}
                  />
                </TouchableOpacity>
              </View>
            </View>
            {item.description ? (
              <Text style={styles.descText}>{item.description}</Text>
            ) : (
              <Text style={styles.descMuted}>No description</Text>
            )}
          </>
        ) : (
          <>
            <Text style={styles.editLabel}>Edit Category</Text>
            <TextInput
              style={styles.input}
              value={draft.name}
              onChangeText={(t) =>
                setEditing((prev) => ({ ...prev, [item.id]: { ...prev[item.id], name: t } }))
              }
              placeholder="Name"
              returnKeyType="next"
            />
            <TextInput
              style={styles.input}
              value={draft.description}
              onChangeText={(t) =>
                setEditing((prev) => ({ ...prev, [item.id]: { ...prev[item.id], description: t } }))
              }
              placeholder="Description (optional)"
            />
            <View style={styles.rowButtons}>
              <TouchableOpacity
                style={[styles.btn, styles.btnSecondary]}
                onPress={() => cancelEdit(item.id)}
                disabled={savingId === item.id}
              >
                <Text style={[styles.btnText, { color: Colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, savingId === item.id && { opacity: 0.7 }]}
                onPress={() => updateCategory(item.id)}
                disabled={savingId === item.id}
              >
                <Text style={styles.btnText}>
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
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.bg }}
      behavior={Platform.select({ ios: 'padding' })}
    >
      <View style={styles.container}>
        {/* Header */}
        <Text style={styles.title}>Manage Categories</Text>
        <Text style={styles.subtitle}>Create, edit or remove categories used when adding products.</Text>

        {/* Search */}
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={18} color={Colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search categories..."
            value={q}
            onChangeText={setQ}
            clearButtonMode="while-editing"
          />
          {q.length > 0 && (
            <TouchableOpacity onPress={() => setQ('')}>
              <Ionicons name="close-circle" size={18} color={Colors.muted} />
            </TouchableOpacity>
          )}
        </View>

        {/* Add Category Card */}
        <View style={styles.addCard}>
          <View style={styles.addHeader}>
            <Ionicons name="pricetags-outline" size={18} color={Colors.primary} />
            <Text style={styles.addTitle}>New Category</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder="Name (required)"
            value={name}
            onChangeText={setName}
            returnKeyType="next"
          />
          <TextInput
            style={styles.input}
            placeholder="Description (optional)"
            value={desc}
            onChangeText={setDesc}
            returnKeyType="done"
            onSubmitEditing={addCategory}
          />
          <View style={styles.rowButtons}>
            <TouchableOpacity
              style={[styles.btn, styles.btnSecondary]}
              onPress={resetAddForm}
              disabled={adding}
            >
              <Text style={[styles.btnText, { color: Colors.text }]}>Reset</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, (!name.trim() || adding) && { opacity: 0.7 }]}
              onPress={addCategory}
              disabled={!name.trim() || adding}
            >
              <Text style={styles.btnText}>{adding ? 'Adding...' : 'Add Category'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* List */}
        <FlatList
          data={filtered}
          keyExtractor={(i) => String(i.id)}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
          ListEmptyComponent={<Text style={styles.empty}>No categories</Text>}
          contentContainerStyle={{ paddingBottom: 18 }}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, backgroundColor: Colors.bg },
  title: { fontSize: 20, fontWeight: '800', color: Colors.text, marginTop: 6 },
  subtitle: { color: Colors.muted, marginBottom: 8 },

  searchRow: {
    marginTop: 8,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: '#fff',
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1 },

  addCard: {
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
  },
  addHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  addTitle: { fontWeight: '700', color: Colors.text },

  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },

  btn: {
    backgroundColor: Colors.primary,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    flex: 1,
  },
  btnSecondary: {
    backgroundColor: '#eef2ff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
  },
  btnText: { color: '#fff', fontWeight: '700' },
  rowButtons: { flexDirection: 'row', gap: 10, marginTop: 4 },

  card: {
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: Colors.text },
  actions: { flexDirection: 'row' },
  iconBtn: { padding: 6 },
  descText: { color: Colors.text, marginTop: 6 },
  descMuted: { color: Colors.muted, marginTop: 6, fontStyle: 'italic' },

  empty: { textAlign: 'center', color: Colors.muted, marginTop: 12 },
});