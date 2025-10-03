// screens/ManageBannersScreen.js
import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, Image, TextInput, TouchableOpacity, Alert } from 'react-native';
import { Colors, api, authHeader } from '../config/config';

export default function ManageBannersScreen() {
  const [banners, setBanners] = useState([]);
  const [imageUrl, setImageUrl] = useState('');

  const load = async () => {
    try {
      const { data } = await api.get('/admin/banners', await authHeader());
      setBanners(data);
    } catch {}
  };
  useEffect(() => {
    load();
  }, []);

  const addBanner = async () => {
    if (!imageUrl) return;
    try {
      await api.post('/admin/banners', { image_url: imageUrl }, await authHeader());
      setImageUrl('');
      load();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to add');
    }
  };

  const updateBanner = async (id, url) => {
    try {
      await api.put(`/admin/banners/${id}`, { image_url: url }, await authHeader());
      load();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to update');
    }
  };

  const deleteBanner = async (id) => {
    try {
      await api.delete(`/admin/banners/${id}`, await authHeader());
      load();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to delete');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.addRow}>
        <TextInput
          style={styles.input}
          placeholder="Image URL"
          value={imageUrl}
          onChangeText={setImageUrl}
        />
        <TouchableOpacity style={styles.btn} onPress={addBanner}>
          <Text style={styles.btnText}>Add</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={banners}
        keyExtractor={(i) => String(i.id)}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Image source={{ uri: item.image_url }} style={styles.img} />
            <TextInput
              style={styles.input}
              value={item.image_url}
              onChangeText={(t) => (item.image_url = t)}
              onEndEditing={() => updateBanner(item.id, item.image_url)}
            />
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: Colors.danger }]}
              onPress={() => deleteBanner(item.id)}
            >
              <Text style={styles.btnText}>Delete</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No banners</Text>}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, padding: 12, backgroundColor: Colors.bg },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  btn: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: '#fff', fontWeight: '700' },
  card: {
    backgroundColor: '#fff',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  img: { width: '100%', height: 120, borderRadius: 8, marginBottom: 8 },
  empty: { textAlign: 'center', color: Colors.muted, marginTop: 12 },
});