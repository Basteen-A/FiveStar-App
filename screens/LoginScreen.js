// screens/LoginScreen.js
import React, { useContext, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import { AuthContext, Colors, api, GOOGLE_IDS } from '../config/config';

WebBrowser.maybeCompleteAuthSession();

export default function LoginScreen() {
  const { signIn } = useContext(AuthContext);

  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [pendingGoogle, setPendingGoogle] = useState(false);
  const [errors, setErrors] = useState({});
  const [showCreateBanner, setShowCreateBanner] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  // Use IDs from config (no UI changes)
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    expoClientId: GOOGLE_IDS.expoClientId,
    iosClientId: GOOGLE_IDS.iosClientId,
    androidClientId: GOOGLE_IDS.androidClientId,
    webClientId: GOOGLE_IDS.webClientId,
  });

  const validate = () => {
    const e = {};
    const u = username.trim();

    if (!u) e.username = 'Username is required';
    else if (u.length < 3) e.username = 'At least 3 characters';

    if (!password) e.password = 'Password is required';
    else if (password.length < 6 || !/\d/.test(password)) {
      e.password = 'Use 6+ chars with numbers';
    }

    if (mode === 'signup') {
      if (!confirmPassword) e.confirmPassword = 'Confirm your password';
      else if (confirmPassword !== password) e.confirmPassword = 'Passwords do not match';
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const onSubmit = async () => {
    if (!validate()) return;
    try {
      setPending(true);
      const u = username.trim();

      if (mode === 'signup') {
        await api.post('/auth/signup', { username: u, password });
        Alert.alert('Success', 'Account created. You can log in now.');
        setMode('login');
        setConfirmPassword('');
        setPassword('');
        setErrors({});
        return;
      }

      const { data } = await api.post('/auth/login', { username: u, password });
      await signIn({ token: data.token, role: data.role, userId: data.userId });
    } catch (err) {
      const msg = err?.response?.data?.msg || 'Failed';
      Alert.alert('Error', msg);
      if (/not found|no account/i.test(msg)) setShowCreateBanner(true);
      if (/username.*taken/i.test(msg)) {
        setErrors((prev) => ({ ...prev, username: 'Username already taken' }));
      }
    } finally {
      setPending(false);
    }
  };

  const onGoogle = async () => {
    try {
      setPendingGoogle(true);
      const res = await promptAsync(); // uses Expo proxy in Expo Go
      if (res.type !== 'success') return;

      const idToken = res.params?.id_token;
      if (!idToken) throw new Error('No Google id_token returned');

      const { data } = await api.post('/auth/google', { idToken });
      await signIn({ token: data.token, role: data.role, userId: data.userId });
    } catch (err) {
      Alert.alert('Google Sign-In Error', err?.message || 'Something went wrong');
    } finally {
      setPendingGoogle(false);
    }
  };

  const switchMode = () => {
    setMode(mode === 'login' ? 'signup' : 'login');
    setErrors({});
    if (mode === 'login') setShowCreateBanner(false);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.select({ ios: 'padding' })} style={styles.container}>
      <Text style={styles.title}>FIVE STAR MINI MARKET</Text>
      <View style={styles.card}>
        <Text style={styles.heading}>
          {mode === 'login' ? 'Welcome Back' : 'Create Your Account'}
        </Text>
        <Text style={styles.subheading}>
          {mode === 'login'
            ? 'Log in to continue shopping and managing your orders.'
            : 'Join us to enjoy a faster, personalized experience.'}
        </Text>

        {mode === 'login' && showCreateBanner && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              No account found. Please create an account with us to continue.
            </Text>
            <TouchableOpacity onPress={() => setMode('signup')}>
              <Text style={styles.bannerCta}>Create account</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.inputGroup}>
          <TextInput
            placeholder="Username"
            value={username}
            onChangeText={(v) => {
              setUsername(v);
              if (errors.username) setErrors({ ...errors, username: undefined });
            }}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            style={[styles.input, errors.username && styles.inputError]}
          />
          {errors.username ? <Text style={styles.errorText}>{errors.username}</Text> : null}
        </View>

        <View style={styles.inputGroup}>
          <View style={styles.passwordWrapper}>
            <TextInput
              ref={passwordRef}
              placeholder="Password"
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                if (errors.password) setErrors({ ...errors, password: undefined });
              }}
              style={[styles.input, styles.inputWithToggle, errors.password && styles.inputError]}
              returnKeyType={mode === 'signup' ? 'next' : 'done'}
              onSubmitEditing={() => (mode === 'signup' ? confirmRef.current?.focus() : onSubmit())}
            />
            <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.toggle}>
              <Text style={styles.toggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
            </Pressable>
          </View>
          {errors.password ? <Text style={styles.errorText}>{errors.password}</Text> : null}
          {mode === 'signup' && (
            <Text style={styles.hint}>Use at least 8 characters with letters and numbers.</Text>
          )}
        </View>

        {mode === 'signup' && (
          <View style={styles.inputGroup}>
            <View style={styles.passwordWrapper}>
              <TextInput
                ref={confirmRef}
                placeholder="Confirm password"
                secureTextEntry={!showConfirmPassword}
                value={confirmPassword}
                onChangeText={(v) => {
                  setConfirmPassword(v);
                  if (errors.confirmPassword) setErrors({ ...errors, confirmPassword: undefined });
                }}
                style={[
                  styles.input,
                  styles.inputWithToggle,
                  errors.confirmPassword && styles.inputError,
                ]}
                returnKeyType="done"
                onSubmitEditing={onSubmit}
              />
              <Pressable onPress={() => setShowConfirmPassword((s) => !s)} style={styles.toggle}>
                <Text style={styles.toggleText}>{showConfirmPassword ? 'Hide' : 'Show'}</Text>
              </Pressable>
            </View>
            {errors.confirmPassword ? (
              <Text style={styles.errorText}>{errors.confirmPassword}</Text>
            ) : null}
          </View>
        )}

        <TouchableOpacity
          style={[styles.button, (pending || pendingGoogle) && { opacity: 0.7 }]}
          onPress={onSubmit}
          disabled={pending || pendingGoogle}
        >
          {pending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>{mode === 'login' ? 'Login' : 'Sign Up'}</Text>
          )}
        </TouchableOpacity>

        <View style={styles.orRow}>
          <View style={styles.line} />
          <Text style={styles.orText}>or</Text>
          <View style={styles.line} />
        </View>

        <TouchableOpacity
          style={[styles.googleButton, (!request || pending || pendingGoogle) && { opacity: 0.8 }]}
          onPress={onGoogle}
          disabled={!request || pending || pendingGoogle}
        >
          {pendingGoogle ? (
            <ActivityIndicator color={Colors.text} />
          ) : (
            <Text style={styles.googleText}>Continue with Google</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={switchMode} disabled={pending || pendingGoogle}>
          <Text style={styles.switch}>
            {mode === 'login'
              ? "Don't have an account? Sign up"
              : 'Already have an account? Login'}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.legal}>By continuing, you agree to our Terms & Privacy Policy.</Text>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg, justifyContent: 'center', padding: 16 },
  title: {
    fontSize: 28, fontWeight: '800', color: Colors.primaryDark, textAlign: 'center', marginBottom: 16,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  heading: { fontSize: 20, fontWeight: '700', marginBottom: 4, color: Colors.text },
  subheading: { fontSize: 13, color: Colors.muted, marginBottom: 12 },
  banner: {
    backgroundColor: '#E6F4FF',
    borderColor: '#BBDFFF',
    borderWidth: 1,
    padding: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  bannerText: { color: Colors.text, marginBottom: 6 },
  bannerCta: { color: Colors.primary, fontWeight: '700' },
  inputGroup: { marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
  },
  inputError: { borderColor: '#EA4335' },
  errorText: { color: '#EA4335', marginTop: 6, fontSize: 12 },
  hint: { color: Colors.muted, fontSize: 12, marginTop: 6 },
  passwordWrapper: { position: 'relative' },
  inputWithToggle: { paddingRight: 60 },
  toggle: { position: 'absolute', right: 10, top: 10, padding: 6 },
  toggleText: { color: Colors.muted, fontWeight: '600' },
  button: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  buttonText: { color: '#fff', fontWeight: '700' },
  orRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 12 },
  line: { flex: 1, height: 1, backgroundColor: Colors.border },
  orText: { marginHorizontal: 8, color: Colors.muted, fontSize: 12 },
  googleButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  googleText: { fontWeight: '700', color: Colors.text },
  switch: { color: Colors.muted, marginTop: 12, textAlign: 'center' },
  legal: { color: Colors.muted, textAlign: 'center', fontSize: 11, marginTop: 12 },
});