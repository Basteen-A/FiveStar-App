// MainNavigator.js
import React, { useContext } from 'react';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { AuthContext, CartCountContext, Colors } from './config/config';

import HomeScreen from './screens/HomeScreen';
import CartScreen from './screens/CartScreen';
import ProfileScreen from './screens/ProfileScreen';
import OrderHistoryScreen from './screens/OrderHistoryScreen';
import AdminPanelScreen from './screens/AdminPanelScreen';
import ManageBannersScreen from './screens/ManageBannersScreen';
import ManageCategoriesScreen from './screens/ManageCategoriesScreen';
import ManageProductsScreen from './screens/ManageProductsScreen';
import OrdersScreen from './screens/OrdersScreen';
import LoginScreen from './screens/LoginScreen';
import SplashScreen from './screens/SplashScreen';
import AddAddressScreen from './screens/AddAddressScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function AppTabs({ role }) {
  const { count } = useContext(CartCountContext);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerTitleAlign: 'center',
        headerTitleStyle: { letterSpacing: 1, fontWeight: '800', color: Colors.text },
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.muted,
        tabBarStyle: { height: 60, paddingBottom: 6, paddingTop: 6 },
        tabBarIcon: ({ color, size, focused }) => {
          const map = {
            Home: focused ? 'home' : 'home-outline',
            Cart: focused ? 'cart' : 'cart-outline',
            Orders: focused ? 'list' : 'list-outline',
            Profile: focused ? 'person' : 'person-outline',
            Admin: focused ? 'settings' : 'settings-outline',
          };
          return <Ionicons name={map[route.name]} size={22} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          headerShown: false,
        }}
      />
      <Tab.Screen
        name="Cart"
        component={CartScreen}
        options={{
          headerTitle: 'Cart',
          tabBarBadge: count > 0 ? count : undefined,
        }}
      />
      <Tab.Screen
        name="Orders"
        component={OrderHistoryScreen}
        options={{ headerTitle: 'Orders' }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ headerTitle: 'Profile' }}
      />
      {role === 'admin' ? (
        <Tab.Screen
          name="Admin"
          component={AdminPanelScreen}
          options={{ headerTitle: 'Admin' }}
        />
      ) : null}
    </Tab.Navigator>
  );
}

export default function MainNavigator() {
  const auth = useContext(AuthContext);

  const navTheme = {
    ...DefaultTheme,
    colors: { ...DefaultTheme.colors, background: Colors.bg },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {auth.bootstrapping ? (
          <Stack.Screen name="Splash" component={SplashScreen} />
        ) : auth.token ? (
          <>
            <Stack.Screen name="Main">
              {() => <AppTabs role={auth.role} />}
            </Stack.Screen>
            <Stack.Screen
              name="AddAddress"
              component={AddAddressScreen}
              options={{ headerShown: true, title: 'Add Address' }}
            />
            <Stack.Screen
              name="ManageBanners"
              component={ManageBannersScreen}
              options={{ headerShown: true, title: 'Manage Banners' }}
            />
            <Stack.Screen
              name="ManageCategories"
              component={ManageCategoriesScreen}
              options={{ headerShown: true, title: 'Manage Categories' }}
            />
            <Stack.Screen
              name="ManageProducts"
              component={ManageProductsScreen}
              options={{ headerShown: true, title: 'Manage Products' }}
            />
            <Stack.Screen
              name="AdminOrders"
              component={OrdersScreen}
              options={{ headerShown: true, title: 'All Orders' }}
            />
            
          </>
        ) : (
          <Stack.Screen name="Auth" component={LoginScreen} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}