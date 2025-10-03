// screens/ManageProductsScreen.js
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Pressable,
  SectionList,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Colors, api, authHeader, formatPrice } from '../config/config';
import { useNavigation } from '@react-navigation/native';

const emptyProduct = {
  name: '',
  details: '',
  mrp: '',         // new
  price: '',       // optional
  category_id: '',
  image_url: '',
  stock: '',
};

export default function ManageProductsScreen() {
  const navigation = useNavigation();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  // Search/filter
  const [q, setQ] = useState('');
  const [selectedCat, setSelectedCat] = useState(null); // null => All

  // Add/Edit form modal
  const [formVisible, setFormVisible] = useState(false);
  const [formMode, setFormMode] = useState('add'); // 'add' | 'edit'
  const [form, setForm] = useState({ ...emptyProduct });
  const [saving, setSaving] = useState(false);

  // Category picker inside form
  const [catModalOpen, setCatModalOpen] = useState(false);

  // Deleting state
  const [deletingId, setDeletingId] = useState(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const [pRes, cRes] = await Promise.all([
        api.get('/admin/products', await authHeader()),
        api.get('/admin/categories', await authHeader()),
      ]);
      setProducts(pRes.data || []);
      setCategories(cRes.data || []);
    } catch (e) {
      console.log(e);
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const catNameById = useCallback(
    (id) => categories.find((c) => c.id === Number(id))?.name || `#${id || '-'}`,
    [categories]
  );

  const filteredProducts = useMemo(() => {
    const text = q.trim().toLowerCase();
    const bySearch = (p) => {
      if (!text) return true;
      const blob = `${p.name} ${p.details || ''} ${p.category_name || catNameById(p.category_id)}`.toLowerCase();
      return blob.includes(text);
    };
    const byCat = (p) => (selectedCat ? p.category_id === selectedCat : true);
    return products.filter((p) => bySearch(p) && byCat(p));
  }, [products, q, selectedCat, catNameById]);

  const sections = useMemo(() => {
    if (selectedCat) {
      const cat = categories.find((c) => c.id === selectedCat);
      const items = filteredProducts.filter((p) => p.category_id === selectedCat);
      return items.length ? [{ title: cat?.name || `#${selectedCat}`, category_id: selectedCat, data: items }] : [];
    }
    const map = new Map();
    for (const c of categories) map.set(c.id, { title: c.name, category_id: c.id, data: [] });
    for (const p of filteredProducts) {
      const sec = map.get(p.category_id);
      if (sec) sec.data.push(p);
    }
    return [...map.values()].filter((s) => s.data.length > 0);
  }, [filteredProducts, categories, selectedCat]);

  // Add/Edit handlers
  const openAdd = (categoryId = null) => {
    setFormMode('add');
    setForm({ ...emptyProduct, category_id: categoryId ? String(categoryId) : '' });
    setFormVisible(true);
  };

  const openEdit = (p) => {
    setFormMode('edit');
    setForm({
      id: p.id,
      name: p.name,
      details: p.details || '',
      mrp: String(p.mrp ?? p.price ?? ''),        // fallback
      price: p.price !== null && p.price !== undefined ? String(p.price) : '',
      category_id: String(p.category_id),
      image_url: p.image_url || '',
      stock: String(p.stock),
    });
    setFormVisible(true);
  };

  const validateForm = (f) => {
    if (!f.name.trim()) return 'Name is required';
    if (!f.mrp || isNaN(Number(f.mrp)) || Number(f.mrp) <= 0) return 'Enter a valid MRP';
    if (f.price && (isNaN(Number(f.price)) || Number(f.price) <= 0)) return 'Enter a valid price or leave blank';
    if (!f.category_id || isNaN(Number(f.category_id))) return 'Select a category';
    if (f.stock === '' || isNaN(Number(f.stock)) || Number(f.stock) < 0) return 'Enter a valid stock';
    if (!f.image_url.trim()) return 'Image URL is required';
    return null;
  };

  const submitForm = async () => {
    const err = validateForm(form);
    if (err) { Alert.alert('Missing fields', err); return; }

    // If price is blank, use mrp as price
    const payload = {
      name: form.name.trim(),
      details: form.details?.trim() || null,
      mrp: Number(form.mrp),
      price: form.price ? Number(form.price) : Number(form.mrp),
      category_id: Number(form.category_id),
      image_url: form.image_url.trim(),
      stock: Number(form.stock),
    };

    try {
      setSaving(true);
      if (formMode === 'add') {
        await api.post('/admin/products', payload, await authHeader());
      } else {
        await api.put(`/admin/products/${form.id}`, payload, await authHeader());
      }
      setFormVisible(false);
      await load();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (id) => {
    Alert.alert('Delete product', 'Are you sure you want to delete this product?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setDeletingId(id);
            await api.delete(`/admin/products/${id}`, await authHeader());
            setProducts((prev) => prev.filter((p) => p.id !== id));
          } catch (e) {
            Alert.alert('Error', e?.response?.data?.msg || 'Failed to delete');
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  };

  const changeStock = async (p, delta) => {
    const newStock = Math.max(0, Number(p.stock) + delta);
    try {
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stock: newStock } : x)));
      await api.put(
        `/admin/products/${p.id}`,
        {
          name: p.name,
          details: p.details || null,
          mrp: Number(p.mrp ?? p.price),
          price: Number(p.price ?? p.mrp ?? 0),
          category_id: Number(p.category_id),
          image_url: p.image_url,
          stock: Number(newStock),
        },
        await authHeader()
      );
    } catch {
      load();
    }
  };

  const SectionHeader = ({ section }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{section.title}</Text>
      <TouchableOpacity style={styles.addMini} onPress={() => openAdd(section.category_id)}>
        <Ionicons name="add" size={18} color="#fff" />
        <Text style={styles.addMiniText}>Add</Text>
      </TouchableOpacity>
    </View>
  );

  const ProductRow = ({ item }) => {
    const mrp = Number(item.mrp ?? item.price ?? 0);
    const price = Number(item.price ?? item.mrp ?? 0);
    const hasDiscount = mrp > 0 && price > 0 && price < mrp;
    const discountPct = hasDiscount ? Math.round(((mrp - price) / mrp) * 100) : 0;

    return (
      <View style={styles.card}>
        <View style={styles.rowHeader}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
          <View style={styles.actions}>
            <TouchableOpacity style={styles.iconBtn} onPress={() => openEdit(item)}>
              <Ionicons name="create-outline" size={18} color={Colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => deleteProduct(item.id)}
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
        <View style={styles.rowBody}>
          <Image
            source={item.image_url ? { uri: item.image_url } : null}
            style={styles.thumb}
            contentFit="cover"
            transition={200}
          />
          <View style={{ flex: 1 }}>
            {!!item.details && <Text style={styles.meta}>{item.details}</Text>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              {hasDiscount ? (
                <>
                  <Text style={styles.mrpStrike}>{formatPrice(mrp)}</Text>
                  <Text style={styles.priceNow}>{formatPrice(price)}</Text>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{discountPct}% OFF</Text>
                  </View>
                </>
              ) : (
                <Text style={styles.priceNow}>{formatPrice(price || mrp)}</Text>
              )}
            </View>
            <View style={styles.stockRow}>
              <Text style={styles.meta}>Stock:</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => changeStock(item, -1)}>
                <Ionicons name="remove" size={16} color={Colors.text} />
              </TouchableOpacity>
              <Text style={styles.stockVal}>{item.stock}</Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => changeStock(item, +1)}>
                <Ionicons name="add" size={16} color={Colors.text} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    );
  };

  const CategoryChips = () => (
    <View style={styles.chipsRow}>
      <Chip label="All" active={selectedCat === null} onPress={() => setSelectedCat(null)} />
      {categories.map((c) => (
        <Chip key={c.id} label={c.name} active={selectedCat === c.id} onPress={() => setSelectedCat(c.id)} />
      ))}
      <TouchableOpacity style={styles.manageCat} onPress={() => navigation.navigate('ManageCategories')}>
        <Ionicons name="settings-outline" size={16} color={Colors.primary} />
        <Text style={{ color: Colors.primary, marginLeft: 4, fontWeight: '600' }}>Categories</Text>
      </TouchableOpacity>
    </View>
  );

  const Chip = ({ label, active, onPress }) => (
    <TouchableOpacity onPress={onPress} style={[styles.chip, active && styles.chipActive]} activeOpacity={0.9}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: Colors.bg }} behavior={Platform.select({ ios: 'padding' })}>
      <View style={styles.container}>
        <Text style={styles.title}>Manage Products</Text>
        <Text style={styles.subtitle}>Add, edit, or delete products. Filter by category or search.</Text>

        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={18} color={Colors.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name, details, category..."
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
        <CategoryChips />

        <TouchableOpacity style={styles.quickAdd} onPress={() => openAdd(selectedCat || undefined)}>
          <Ionicons name="add-circle" size={18} color="#fff" />
          <Text style={styles.quickAddText}>Add Product</Text>
        </TouchableOpacity>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 16 }} color={Colors.primary} />
        ) : (
          <SectionList
            sections={sections}
            keyExtractor={(item) => String(item.id)}
            renderItem={({ item }) => <ProductRow item={item} />}
            renderSectionHeader={SectionHeader}
            stickySectionHeadersEnabled
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
            ListEmptyComponent={<Text style={styles.empty}>No products</Text>}
            contentContainerStyle={{ paddingBottom: 18 }}
          />
        )}
      </View>

      {/* Form modal */}
      <Modal visible={formVisible} transparent animationType="slide">
        <Pressable style={styles.modalBackdrop} onPress={() => !saving && setFormVisible(false)} />
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>{formMode === 'add' ? 'Add Product' : 'Edit Product'}</Text>

          <View style={styles.formRow}>
            <Image source={form.image_url ? { uri: form.image_url } : null} style={styles.preview} contentFit="cover" />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <TextInput style={styles.input} placeholder="Name (required)" value={form.name} onChangeText={(t) => setForm((f) => ({ ...f, name: t }))} />
              <TextInput style={styles.input} placeholder="Details (optional)" value={form.details} onChangeText={(t) => setForm((f) => ({ ...f, details: t }))} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="MRP"
              keyboardType="decimal-pad"
              value={String(form.mrp)}
              onChangeText={(t) => setForm((f) => ({ ...f, mrp: t }))}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Price (optional)"
              keyboardType="decimal-pad"
              value={String(form.price)}
              onChangeText={(t) => setForm((f) => ({ ...f, price: t }))}
            />
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={[styles.inputBtn, { flex: 1 }]} onPress={() => setCatModalOpen(true)} disabled={saving}>
              <Ionicons name="pricetag-outline" size={16} color={Colors.primary} />
              <Text style={styles.inputBtnText} numberOfLines={1}>
                {form.category_id ? catNameById(form.category_id) : 'Choose category'}
              </Text>
            </TouchableOpacity>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Stock"
              keyboardType="numeric"
              value={String(form.stock)}
              onChangeText={(t) => setForm((f) => ({ ...f, stock: t }))}
            />
          </View>

          <TextInput
            style={[styles.input, { width: '100%' }]}
            placeholder="Image URL (https...)"
            value={form.image_url}
            onChangeText={(t) => setForm((f) => ({ ...f, image_url: t }))}
            autoCapitalize="none"
          />

          <View style={styles.rowButtons}>
            <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={() => setFormVisible(false)} disabled={saving}>
              <Text style={[styles.btnText, { color: Colors.text }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, saving && { opacity: 0.7 }]} onPress={submitForm} disabled={saving}>
              <Text style={styles.btnText}>{saving ? 'Saving...' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Category picker modal */}
      <Modal visible={catModalOpen} transparent animationType="slide">
        <Pressable style={styles.modalBackdrop} onPress={() => setCatModalOpen(false)} />
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Select Category</Text>
          <SectionList
            sections={[{ title: 'Categories', data: categories }]}
            keyExtractor={(i) => String(i.id)}
            renderItem={({ item }) => (
              <TouchableOpacity
                onPress={() => {
                  setForm((f) => ({ ...f, category_id: String(item.id) }));
                  setCatModalOpen(false);
                }}
                style={styles.catRow}
              >
                <Text style={{ color: Colors.text }}>{item.name}</Text>
                {!!item.description && (
                  <Text style={{ color: Colors.muted, fontSize: 12 }} numberOfLines={1}>
                    {item.description}
                  </Text>
                )}
              </TouchableOpacity>
            )}
            renderSectionHeader={() => <View />}
            ListEmptyComponent={<Text style={{ color: Colors.muted }}>No categories found</Text>}
          />
          <TouchableOpacity style={styles.closeBtn} onPress={() => setCatModalOpen(false)}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Close</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, backgroundColor: Colors.bg },
  title: { fontSize: 20, fontWeight: '800', color: Colors.text, marginTop: 6 },
  subtitle: { color: Colors.muted, marginBottom: 8 },

  searchRow: {
    marginTop: 8,
    marginBottom: 8,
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

  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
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
  manageCat: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: 14, borderWidth: 1, borderColor: Colors.primary, backgroundColor: '#fff',
    marginLeft: 4,
  },

  quickAdd: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginBottom: 8,
  },
  quickAddText: { color: '#fff', fontWeight: '700' },

  card: {
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: Colors.text, flex: 1, paddingRight: 8 },
  actions: { flexDirection: 'row' },
  iconBtn: { padding: 6 },

  rowBody: { flexDirection: 'row', gap: 12, marginTop: 8, alignItems: 'center' },
  thumb: { width: 70, height: 70, borderRadius: 8, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: Colors.border },

  meta: { color: Colors.muted, marginBottom: 4 },
  mrpStrike: { color: Colors.muted, textDecorationLine: 'line-through' },
  priceNow: { color: Colors.primaryDark, fontWeight: '800' },
  badge: { backgroundColor: '#16a34a1A', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#16a34a', fontWeight: '800', fontSize: 12 },

  stockRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  stepBtn: { width: 28, height: 28, borderRadius: 8, backgroundColor: Colors.border, alignItems: 'center', justifyContent: 'center' },
  stockVal: { fontWeight: '800', minWidth: 18, textAlign: 'center' },

  // Section header
  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 4, paddingVertical: 6,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: Colors.text },
  addMini: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.primary, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  addMiniText: { color: '#fff', fontWeight: '700', marginLeft: 4 },

  // Modal shared
  modalBackdrop: { flex: 1, backgroundColor: '#00000055' },
  modalCard: { backgroundColor: '#fff', padding: 16, borderTopLeftRadius: 12, borderTopRightRadius: 12, maxHeight: '80%' },
  modalTitle: { fontSize: 16, fontWeight: '700', marginBottom: 10 },

  // Form inside modal
  formRow: { flexDirection: 'row', alignItems: 'center' },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  inputBtn: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: 10,
    backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 10,
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8,
  },
  inputBtnText: { color: Colors.text, flex: 1 },

  rowButtons: { flexDirection: 'row', gap: 10, marginTop: 6 },
  btn: { backgroundColor: Colors.primary, paddingVertical: 10, borderRadius: 10, alignItems: 'center', flex: 1 },
  btnSecondary: { backgroundColor: '#eef2ff', borderWidth: 1, borderColor: '#c7d2fe' },
  btnText: { color: '#fff', fontWeight: '700' },

  empty: { textAlign: 'center', color: Colors.muted, marginTop: 12 },
});