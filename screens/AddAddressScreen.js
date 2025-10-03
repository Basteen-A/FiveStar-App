// screens/AddAddressScreen.js
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Linking,
  Platform,
  Dimensions,
} from 'react-native';
import * as Location from 'expo-location';
import MapView, { Marker } from 'react-native-maps';
import { Colors, api, authHeader } from '../config/config';

const DEFAULT_REGION = {
  latitude: 20.5937,
  longitude: 78.9629,
  latitudeDelta: 8,
  longitudeDelta: 8,
};

export default function AddAddressScreen({ navigation }) {
  // Optional structured fields
  const [flat, setFlat] = useState('');
  const [street, setStreet] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');

  // Reverse geocoded display (optional)
  const [derivedAddress, setDerivedAddress] = useState('');

  // Map and location
  const [marker, setMarker] = useState(null); // { latitude, longitude }
  const mapRef = useRef(null);

  // Loading states
  const [loading, setLoading] = useState(false);
  const [locLoading, setLocLoading] = useState(false);
  const [servicesOn, setServicesOn] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const enabled = await Location.hasServicesEnabledAsync();
        setServicesOn(enabled);
        if (!enabled) return;

        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        // Try last known (fast)
        const last = await Location.getLastKnownPositionAsync();
        if (last?.coords) {
          const coords = {
            latitude: last.coords.latitude,
            longitude: last.coords.longitude,
          };
          setMarker(coords);
          animateTo(coords, 0.05);
          fetchReverseAddress(coords);
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  const animateTo = (coords, delta = 0.01) => {
    mapRef.current?.animateToRegion(
      {
        latitude: coords.latitude,
        longitude: coords.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta,
      },
      400
    );
  };

  // Timed getCurrentPosition (prevents hanging)
  const getCurrentPositionTimed = async (accuracy = Location.Accuracy.Balanced) => {
    return Promise.race([
      Location.getCurrentPositionAsync({ accuracy }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000)),
    ]);
  };

  const useCurrentLocation = async () => {
    try {
      setLocLoading(true);

      const enabled = await Location.hasServicesEnabledAsync();
      setServicesOn(enabled);
      if (!enabled) {
        Alert.alert('Location disabled', 'Enable location services to detect your location.', [
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
          { text: 'OK' },
        ]);
        return;
      }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission denied', 'Location permission is required.');
        return;
      }

      // 1) Last known (fast), else 2) Current (timed)
      const last = await Location.getLastKnownPositionAsync();
      let coords;
      if (last?.coords) {
        coords = { latitude: last.coords.latitude, longitude: last.coords.longitude };
      } else {
        const pos = await getCurrentPositionTimed(Location.Accuracy.Balanced);
        coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }

      setMarker(coords);
      animateTo(coords, 0.01);
      fetchReverseAddress(coords);
    } catch (e) {
      const msg =
        e?.message === 'timeout'
          ? 'Location timed out. Try again near a window or turn on GPS.'
          : 'Failed to get location';
      Alert.alert('Error', msg);
    } finally {
      setLocLoading(false);
    }
  };

  const fetchReverseAddress = async ({ latitude, longitude }) => {
    try {
      const results = await Location.reverseGeocodeAsync({ latitude, longitude });
      const a = results?.[0];
      if (!a) return;

      // Best-effort mapping
      const pieces = [
        a.name, // house/flat
        a.street,
        a.district || a.subregion,
        a.city || a.subregion || a.region,
        a.postalCode,
      ]
        .filter(Boolean)
        .join(', ');
      setDerivedAddress(pieces);

      // Pre-fill fields only if empty (so we don't overwrite user's text)
      setFlat((v) => v || a.name || '');
      setStreet((v) => v || a.street || '');
      setLandmark((v) => v || a.district || a.subregion || '');
      setCity((v) => v || a.city || a.subregion || a.region || '');
      setPincode((v) => v || a.postalCode || '');
    } catch {
      // ignore
    }
  };

  const buildAddressText = () => {
    const typed = [flat, street, landmark, city, pincode].map((s) => (s || '').trim());
    const filled = typed.filter(Boolean);
    if (filled.length > 0) return filled.join(', ');
    if (derivedAddress) return derivedAddress;
    if (marker) return `Dropped pin: ${marker.latitude.toFixed(5)}, ${marker.longitude.toFixed(5)}`;
    return '';
  };

  // Relaxed validation: only location is mandatory
  const validate = () => {
    if (!marker?.latitude || !marker?.longitude) {
      return 'Please set your location by tapping the map or using current location.';
    }
    // Optional checks (you can uncomment if you want minimum)
    // const pin = pincode.trim();
    // if (pin && !/^\d{6}$/.test(pin)) return 'Pincode must be 6 digits';
    return null;
  };

  const saveAddress = async () => {
    const err = validate();
    if (err) {
      Alert.alert('Missing details', err);
      return;
    }
    const address_text = buildAddressText();
    if (!address_text) {
      Alert.alert('Missing details', 'Unable to build an address label. Please type a short label or use Detect.');
      return;
    }

    try {
      setLoading(true);
      await api.post(
        '/user/address',
        {
          address_text,
          latitude: marker.latitude,
          longitude: marker.longitude,
        },
        await authHeader()
      );
      Alert.alert('Saved', 'Address added');
      navigation.goBack();
    } catch (e) {
      Alert.alert('Error', e?.response?.data?.msg || 'Failed to save address');
    } finally {
      setLoading(false);
    }
  };

  const onMapPress = (e) => {
    const coords = e.nativeEvent.coordinate;
    setMarker(coords);
    animateTo(coords, 0.01);
    fetchReverseAddress(coords);
  };

  return (
    <View style={styles.container}>
      {!servicesOn && (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            Location services are off. Turn them on to auto-detect your location.
          </Text>
          <TouchableOpacity style={styles.warnBtn} onPress={() => Linking.openSettings()}>
            <Text style={styles.warnBtnText}>Open Settings</Text>
          </TouchableOpacity>
        </View>
      )}

      <Text style={styles.title}>Add Address</Text>
      <Text style={styles.subtitle}>
        Type details (optional) or just drop a pin / use current location.
      </Text>

      {/* Optional fields */}
      <TextInput
        style={styles.input}
        placeholder="Flat / House (optional)"
        value={flat}
        onChangeText={setFlat}
      />
      <TextInput
        style={styles.input}
        placeholder="Street (optional)"
        value={street}
        onChangeText={setStreet}
      />
      <TextInput
        style={styles.input}
        placeholder="Landmark (optional)"
        value={landmark}
        onChangeText={setLandmark}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder="City (optional)"
          value={city}
          onChangeText={setCity}
        />
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder="Pincode (optional)"
          keyboardType="number-pad"
          maxLength={6}
          value={pincode}
          onChangeText={(t) => setPincode(t.replace(/[^\d]/g, '').slice(0, 6))}
        />
      </View>

      {/* Map (uncontrolled for reliability; rounded corners on Android too) */}
      <View style={styles.mapWrap}>
        {locLoading ? (
          <ActivityIndicator color={Colors.primary} />
        ) : (
          <MapView
            ref={mapRef}
            style={styles.map}
            initialRegion={DEFAULT_REGION}
            onPress={onMapPress}
          >
            {marker && (
              <Marker
                coordinate={marker}
                draggable
                onDragEnd={(e) => {
                  const coords = e.nativeEvent.coordinate;
                  setMarker(coords);
                  fetchReverseAddress(coords);
                }}
              />
            )}
          </MapView>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TouchableOpacity
          style={[styles.locBtn, locLoading && { opacity: 0.7 }]}
          onPress={useCurrentLocation}
          disabled={locLoading}
        >
          <Text style={styles.locBtnText}>
            {locLoading ? 'Detecting…' : 'Use current location'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.detectBtn, !marker && { opacity: 0.6 }]}
          onPress={() =>
            marker ? fetchReverseAddress(marker) : Alert.alert('Set pin', 'Tap on the map first.')
          }
          disabled={!marker}
        >
          <Text style={styles.detectBtnText}>Detect from pin</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.saveBtn, (loading || !marker) && { opacity: 0.7 }]}
        onPress={saveAddress}
        disabled={loading || !marker}
      >
        <Text style={{ color: '#fff', fontWeight: '700' }}>
          {loading ? 'Saving…' : 'Save Address'}
        </Text>
      </TouchableOpacity>

      {/* Preview */}
      <Text style={styles.previewLabel}>Will be saved as:</Text>
      <Text style={styles.previewText} numberOfLines={2}>
        {buildAddressText() || '—'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, backgroundColor: Colors.bg },
  title: { fontSize: 18, fontWeight: '800', color: Colors.text },
  subtitle: { color: Colors.muted, marginBottom: 12 },

  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },

  mapWrap: {
    height: Math.max(300, Math.round(Dimensions.get('window').height * 0.34)),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
    overflow: Platform.OS === 'ios' ? 'hidden' : 'visible', // Android often ignores overflow for MapView
    backgroundColor: '#eef2ff',
  },
  map: {
    flex: 1,
    borderRadius: 12, // helps Android rounded corners
  },

  locBtn: {
    flex: 1,
    backgroundColor: '#eef2ff',
    borderWidth: 1,
    borderColor: '#c7d2fe',
    padding: 12,
    borderRadius: 10,
  },
  locBtnText: { color: Colors.primary, fontWeight: '600', textAlign: 'center' },

  detectBtn: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    borderRadius: 10,
  },
  detectBtnText: { color: Colors.text, fontWeight: '600', textAlign: 'center' },

  saveBtn: {
    marginTop: 10,
    backgroundColor: Colors.primary,
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
  },

  warn: {
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    padding: 10,
    borderRadius: 10,
    marginBottom: 8,
  },
  warnText: { color: '#9a3412' },
  warnBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#fb923c',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  warnBtnText: { color: '#fff', fontWeight: '700' },

  previewLabel: { marginTop: 10, color: Colors.muted },
  previewText: { color: Colors.text, fontWeight: '600', marginTop: 4 },
});