// screens/SplashScreen.js
import React from 'react';
import { View, ActivityIndicator, StyleSheet, Image } from 'react-native';
import { Colors } from '../config/config';

export default function SplashScreen() {
  return (
    <View style={styles.container}>
      <Image
        source={{ uri: 'https://i.imgur.com/F0Gh2pE.png' }}
        style={{ width: 120, height: 120, marginBottom: 16 }}
      />
      <ActivityIndicator size="large" color={Colors.primary} />
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});