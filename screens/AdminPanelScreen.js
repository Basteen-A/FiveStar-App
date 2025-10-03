// screens/AdminPanelScreen.js
import React, { useContext } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Colors } from '../config/config';
import { useNavigation } from '@react-navigation/native';
import { AuthContext } from '../config/config';

export default function AdminPanelScreen() {
  const { role } = useContext(AuthContext);
  const nav = useNavigation();

  if (role !== 'admin') {
    return (
      <View style={styles.center}>
        <Text style={{ color: Colors.muted }}>Admin access required.</Text>
      </View>
    );
  }

  const Card = ({ title, onPress }) => (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <Text style={styles.cardTitle}>{title}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Admin Dashboard</Text>
      <Card title="Manage Banners" onPress={() => nav.navigate('ManageBanners')} />
      <Card title="Manage Categories" onPress={() => nav.navigate('ManageCategories')} />
      <Card title="Manage Products" onPress={() => nav.navigate('ManageProducts')} />
      <Card title="All Orders" onPress={() => nav.navigate('AdminOrders')} />
    </View>
  );
}
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1, padding: 16, backgroundColor: Colors.bg },
  title: { fontSize: 20, fontWeight: '800', marginBottom: 12, color: Colors.text },
  card: {
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: Colors.primaryDark },
});