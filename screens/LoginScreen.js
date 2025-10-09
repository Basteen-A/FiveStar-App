// screens/LoginScreen.js
import React, { useContext, useRef, useState, useEffect } from 'react';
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
  ScrollView,
  Keyboard,
} from 'react-native';
import { AuthContext, Colors, api } from '../config/config';

// Firebase (client SDK)
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from 'firebase/auth';
// Put your Firebase web config in this file
import { firebaseWebConfig } from '../config/firebase.client';

const fbApp = initializeApp(firebaseWebConfig);
const fbAuth = getAuth(fbApp);

export default function LoginScreen() {
  const { signIn } = useContext(AuthContext);

  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false); // hide submit when keyboard is open

  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  // Detect keyboard (mobile)
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const validate = () => {
    const e = {};
    const em = email.trim();

    if (!em) e.email = 'Email is required';
    else if (!emailRegex.test(em)) e.email = 'Enter a valid email';

    if (!password) e.password = 'Password is required';
    else if (password.length < 8) e.password = 'Use at least 8 characters';

    if (mode === 'signup') {
      if (!confirmPassword) e.confirmPassword = 'Confirm your password';
      else if (confirmPassword !== password) e.confirmPassword = 'Passwords do not match';
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const exchangeFirebaseToken = async () => {
    const idToken = await fbAuth.currentUser.getIdToken(true);
    const { data } = await api.post('/auth/firebase', { idToken });
    await signIn({ token: data.token, role: data.role, userId: data.userId });
  };

  const onSubmit = async () => {
    if (!validate()) return;
    try {
      setPending(true);
      const em = email.trim();

      if (mode === 'signup') {
        await createUserWithEmailAndPassword(fbAuth, em, password);
        await exchangeFirebaseToken();
        return;
      }

      await signInWithEmailAndPassword(fbAuth, em, password);
      await exchangeFirebaseToken();
    } catch (err) {
      const code = err?.code || '';
      let msg = err?.message || 'Failed';
      if (code === 'auth/invalid-email') msg = 'Invalid email address';
      if (code === 'auth/user-not-found') msg = 'No account found for this email';
      if (code === 'auth/wrong-password') msg = 'Incorrect password';
      if (code === 'auth/email-already-in-use') msg = 'Email already in use';
      if (code === 'auth/too-many-requests') msg = 'Too many attempts. Try again later';
      Alert.alert('Error', msg);
    } finally {
      setPending(false);
    }
  };

  const onForgotPassword = async () => {
    const em = email.trim();
    if (!emailRegex.test(em)) {
      Alert.alert('Enter your email', 'Please enter a valid email to reset your password.');
      return;
    }
    try {
      setResetSending(true);
      // You can optionally pass actionCodeSettings here if you want a specific continue URL
      await sendPasswordResetEmail(fbAuth, em);
      Alert.alert('Email sent', `We sent a password reset link to ${em}. Check your inbox.`);
    } catch (err) {
      const code = err?.code || '';
      let msg = err?.message || 'Could not send reset email';
      if (code === 'auth/invalid-email') msg = 'Invalid email address';
      if (code === 'auth/user-not-found') msg = 'No account found for this email';
      Alert.alert('Error', msg);
    } finally {
      setResetSending(false);
    }
  };

  const switchMode = () => {
    setMode(mode === 'login' ? 'signup' : 'login');
    setErrors({});
    setConfirmPassword('');
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.select({ ios: 'padding' })}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>FIVE STAR MINI MARKET</Text>

        <View
          style={[
            styles.card,
            // Responsive width on web without changing your existing styles
            Platform.OS === 'web' && { maxWidth: 480, alignSelf: 'center', width: '100%' },
          ]}
        >
          <Text style={styles.heading}>
            {mode === 'login' ? 'Welcome Back' : 'Create Your Account'}
          </Text>
          <Text style={styles.subheading}>
            {mode === 'login'
              ? 'Log in with your email to continue shopping and managing your orders.'
              : 'Sign up with your email. Your username will be generated from your email.'}
          </Text>

          {/* Email */}
          <View style={styles.inputGroup}>
            <TextInput
              placeholder="Email"
              value={email}
              onChangeText={(v) => {
                setEmail(v);
                if (errors.email) setErrors({ ...errors, email: undefined });
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              style={[styles.input, errors.email && styles.inputError]}
            />
            {errors.email ? <Text style={styles.errorText}>{errors.email}</Text> : null}
          </View>

          {/* Password */}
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
                onSubmitEditing={() =>
                  mode === 'signup' ? confirmRef.current?.focus() : onSubmit()
                }
              />
              <Pressable onPress={() => setShowPassword((s) => !s)} style={styles.toggle}>
                <Text style={styles.toggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </Pressable>
            </View>
            {errors.password ? <Text style={styles.errorText}>{errors.password}</Text> : null}

            {/* Forgot password (login only) */}
            {mode === 'login' && (
              <TouchableOpacity
                onPress={onForgotPassword}
                disabled={resetSending || pending}
                style={{ alignSelf: 'flex-end', marginTop: 8 }}
              >
                {resetSending ? (
                  <ActivityIndicator size="small" color={Colors.muted} />
                ) : (
                  <Text style={{ color: Colors.primary, fontWeight: '700' }}>
                    Forgot password?
                  </Text>
                )}
              </TouchableOpacity>
            )}

            {mode === 'signup' && <Text style={styles.hint}>Use at least 8 characters.</Text>}
          </View>

          {/* Confirm password (signup only) */}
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
                    if (errors.confirmPassword)
                      setErrors({ ...errors, confirmPassword: undefined });
                  }}
                  style={[
                    styles.input,
                    styles.inputWithToggle,
                    errors.confirmPassword && styles.inputError,
                  ]}
                  returnKeyType="done"
                  onSubmitEditing={onSubmit}
                />
                <Pressable
                  onPress={() => setShowConfirmPassword((s) => !s)}
                  style={styles.toggle}
                >
                  <Text style={styles.toggleText}>
                    {showConfirmPassword ? 'Hide' : 'Show'}
                  </Text>
                </Pressable>
              </View>
              {errors.confirmPassword ? (
                <Text style={styles.errorText}>{errors.confirmPassword}</Text>
              ) : null}
            </View>
          )}

          {/* Submit (hidden when keyboard is open on mobile) */}
          {!keyboardVisible && (
            <TouchableOpacity
              style={[styles.button, (pending || resetSending) && { opacity: 0.7 }]}
              onPress={onSubmit}
              disabled={pending || resetSending}
            >
              {pending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>
                  {mode === 'login' ? 'Login' : 'Sign Up'}
                </Text>
              )}
            </TouchableOpacity>
          )}

          {/* Switch mode */}
          <TouchableOpacity onPress={switchMode} disabled={pending || resetSending}>
            <Text style={styles.switch}>
              {mode === 'login'
                ? "Don't have an account? Sign up"
                : 'Already have an account? Login'}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.legal}>
          By continuing, you agree to our Terms & Privacy Policy.
        </Text>
      </ScrollView>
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
  switch: { color: Colors.muted, marginTop: 12, textAlign: 'center' },
  legal: { color: Colors.muted, textAlign: 'center', fontSize: 11, marginTop: 12 },
});