// components/Footer.js
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../config/config';

export default function Footer() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>© {new Date().getFullYear()} Basteen @copy right;2025</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.card,
  },
  text: { color: Colors.muted, fontSize: 12 },
});