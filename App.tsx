import React, { useEffect, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  StatusBar,
  Animated,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
  Modal,
  BackHandler,
  PermissionsAndroid,
  RefreshControl,
} from 'react-native';
import AsyncStorage from './sqliteStorage';
import NetInfo from '@react-native-community/netinfo';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from '@react-native-firebase/auth';
import {
  getMessaging,
  requestPermission,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  getInitialNotification,
} from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, EventType } from '@notifee/react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';

const API_URL = 'http://localhost:5000';
const SHARP_CATEGORIES = [
  'General Support',
  'Billing & Payments',
  'Technical Issue',
  'Account & Login',
  'Hardware / Device',
  'Other',
] as const;

const STORAGE_KEY = '@sharp_crm_storage_key_v1';
const LAST_CUSTOMER_FORM_KEY = '@sharp_crm_last_customer_form_key_v1';
const LAST_AGENT_FORM_KEY = '@sharp_crm_last_agent_form_key_v1';
const SAVED_CUSTOMERS_KEY = '@sharp_crm_saved_customers_v1';
const SAVED_AGENTS_KEY = '@sharp_crm_saved_agents_v1';
const ACTIVE_SESSION_KEY = '@sharp_crm_active_session_v1';

type UserRole = 'customer' | 'agent';
type PriorityType = 'Low' | 'Medium' | 'High';
type CategoryType = (typeof SHARP_CATEGORIES)[number];
type TicketStatus = 'Open' | 'On Progress' | 'Closed';

interface UserProfile {
  role: UserRole;
  name: string;
  email: string;
  phone?: string;
  agentId?: string;
}

interface AgentInfo {
  name: string;
  agentId: string;
  email: string;
  phone?: string;
  acceptedAt: number;
}

interface FeedbackInfo {
  rating: number;
  comment: string;
  submittedAt: number;
}

interface Ticket {
  id: string;
  title: string;
  description: string;
  priority: PriorityType;
  category: CategoryType;
  photos?: string[];
  createdAt: number;
  updatedAt: number;
  status: TicketStatus;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  assignedAgent?: AgentInfo;
  price?: number;
  agentRemarks?: string;
  paid?: boolean;
  paymentMethod?: 'UPI' | 'Card';
  paymentDetail?: string;
  transactionId?: string;
  feedback?: FeedbackInfo;
}

function formatTimestamp(ts?: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function generateNextSequentialTicketId(existingTickets: Ticket[]): string {
  let maxNum = 1000;
  existingTickets.forEach(t => {
    const match = /^SHP-(\d+)$/.exec(t.id);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num >= 1000 && num < 99999 && num > maxNum) {
        maxNum = num;
      }
    }
  });
  return `SHP-${maxNum + 1}`;
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.88)).current;

  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [activeProfile, setActiveProfile] = useState<UserProfile | null>(null);

  const [custIsRegister, setCustIsRegister] = useState(false);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPassword, setCustPassword] = useState('');
  const [custRememberedHint, setCustRememberedHint] = useState(false);

  const [agentIsRegister, setAgentIsRegister] = useState(false);
  const [agentName, setAgentName] = useState('');
  const [agentId, setAgentId] = useState('');
  const [agentPhone, setAgentPhone] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [agentPassword, setAgentPassword] = useState('');
  const [agentRememberedHint, setAgentRememberedHint] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<PriorityType>('Medium');
  const [category, setCategory] = useState<CategoryType>('General Support');
  const [photos, setPhotos] = useState<string[]>([]);

  const [priceInput, setPriceInput] = useState('');
  const [remarksInput, setRemarksInput] = useState('');

  const [paymentModalVisible, setPaymentModalVisible] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'Card'>('UPI');
  const [upiId, setUpiId] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');

  const [rating, setRating] = useState<number>(5);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);
  useEffect(() => {
    const onBackPress = () => {
      if (previewPhoto) {
        setPreviewPhoto(null);
        return true;
      }
      if (paymentModalVisible) {
        setPaymentModalVisible(false);
        return true;
      }
      if (showCreateForm) {
        setShowCreateForm(false);
        return true;
      }
      if (activeTicketId) {
        setActiveTicketId(null);
        return true;
      }
      if (activeProfile) {
        setActiveProfile(null);
        return true;
      }
      if (selectedRole === 'customer' && custIsRegister) {
        setCustIsRegister(false);
        return true;
      }
      if (selectedRole === 'agent' && agentIsRegister) {
        setAgentIsRegister(false);
        return true;
      }
      if (selectedRole) {
        setSelectedRole(null);
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [
    previewPhoto,
    paymentModalVisible,
    showCreateForm,
    activeTicketId,
    activeProfile,
    selectedRole,
    custIsRegister,
    agentIsRegister,
  ]);
  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.spring(scaleAnim, { toValue: 1, friction: 6, useNativeDriver: true }),
    ]).start();
    bootstrapApp();
    setupNotifications();
    const unsubNet = NetInfo.addEventListener(state => setIsOnline(Boolean(state.isConnected)));
    const splashTimer = setTimeout(() => setShowSplash(false), 2000);
    return () => {
      clearTimeout(splashTimer);
      unsubNet();
    };
  }, []);

  useEffect(() => {
    if (!activeProfile) return;
    registerDeviceFcm(activeProfile);
    fetchSharedTickets();
    const interval = setInterval(() => fetchSharedTickets(), 5000);
    return () => clearInterval(interval);
  }, [activeProfile, isOnline]);

  const setupNotifications = async () => {
    try {
      if (Platform.OS === 'android' && Platform.Version >= 33) {
        await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      }
      await notifee.createChannel({
        id: 'sharp_crm_alerts',
        name: 'SHARP-CRM Alerts',
        importance: AndroidImportance.HIGH,
        sound: 'default',
      });
      const msg = getMessaging();
      onMessage(msg, async remoteMessage => {
        const nTitle = remoteMessage.notification?.title || 'SHARP-CRM Update';
        const nBody = remoteMessage.notification?.body || 'Tap to view ticket details.';
        const tId = (remoteMessage.data?.ticketId as string) || '';
        await notifee.displayNotification({
          title: nTitle,
          body: nBody,
          data: { ticketId: tId },
          android: {
            channelId: 'sharp_crm_alerts',
            importance: AndroidImportance.HIGH,
            pressAction: { id: 'default' },
          },
        });
        fetchSharedTickets();
      });
      onNotificationOpenedApp(msg, remoteMessage => {
        const tId = remoteMessage.data?.ticketId as string;
        if (tId) fetchSharedTickets().then(() => setActiveTicketId(tId));
      });
      const initial = await getInitialNotification(msg);
      if (initial?.data?.ticketId) setActiveTicketId(initial.data.ticketId as string);
      notifee.onForegroundEvent(({ type, detail }) => {
        if (type === EventType.PRESS && detail.notification?.data?.ticketId) {
          const tId = String(detail.notification.data.ticketId);
          fetchSharedTickets().then(() => setActiveTicketId(tId));
        }
      });
    } catch (e) {}
  };

  const triggerLocalBannerNotification = async (nTitle: string, nBody: string, ticketId: string) => {
    try {
      await notifee.displayNotification({
        title: nTitle,
        body: nBody,
        data: { ticketId },
        android: {
          channelId: 'sharp_crm_alerts',
          importance: AndroidImportance.HIGH,
          pressAction: { id: 'default' },
        },
      });
    } catch (e) {}
  };

  const registerDeviceFcm = async (profile: UserProfile) => {
    try {
      const msg = getMessaging();
      await requestPermission(msg);
      const fcmToken = await getToken(msg);
      if (fcmToken) {
        await fetch(`${API_URL}/devices/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: profile.email,
            role: profile.role,
            agentId: profile.agentId || null,
            name: profile.name,
            phone: profile.phone,
            fcmToken,
          }),
        });
      }
    } catch (e) {}
  };

  const bootstrapApp = async () => {
    try {
      const rawTickets = await AsyncStorage.getItem(STORAGE_KEY);
      if (rawTickets) setTickets(JSON.parse(rawTickets));
      const lastCustRaw = await AsyncStorage.getItem(LAST_CUSTOMER_FORM_KEY);
      if (lastCustRaw) {
        const c = JSON.parse(lastCustRaw);
        setCustName(c.name || '');
        setCustPhone(c.phone || '');
        setCustEmail(c.email || '');
        setCustRememberedHint(true);
      }
      const lastAgentRaw = await AsyncStorage.getItem(LAST_AGENT_FORM_KEY);
      if (lastAgentRaw) {
        const a = JSON.parse(lastAgentRaw);
        setAgentName(a.name || '');
        setAgentId(a.agentId || '');
        setAgentPhone(a.phone || '');
        setAgentEmail(a.email || '');
        setAgentRememberedHint(true);
      }
      const sessionRaw = await AsyncStorage.getItem(ACTIVE_SESSION_KEY);
      if (sessionRaw) setActiveProfile(JSON.parse(sessionRaw));
    } catch (e) {}
  };

  const saveTicketsLocally = async (list: Ticket[]) => {
    setTickets(list);
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  };

  const fetchSharedTickets = async () => {
    if (!isOnline) return;
    try {
      const res = await fetch(`${API_URL}/tickets`);
      const data = await res.json();
      if (data.success && Array.isArray(data.tickets)) {
        const mergedMap = new Map<string, Ticket>();
        tickets.forEach(t => mergedMap.set(t.id, t));
        data.tickets.forEach((serverT: Ticket) => {
          const localT = mergedMap.get(serverT.id);
          if (localT && activeProfile) {
            const isMine =
              activeProfile.role === 'agent'
                ? !serverT.assignedAgent || serverT.assignedAgent.email === activeProfile.email
                : serverT.customerEmail === activeProfile.email;
            if (isMine && (serverT.updatedAt || 0) > (localT.updatedAt || 0)) {
              if (localT.status !== serverT.status) {
                triggerLocalBannerNotification(
                  `Ticket ${serverT.status} (${serverT.id})`,
                  `"${serverT.title}" is now ${serverT.status}.`,
                  serverT.id,
                );
              } else if (!localT.price && serverT.price) {
                triggerLocalBannerNotification(
                  `Price Quote: ₹${serverT.price} (${serverT.id})`,
                  `Service estimate received for "${serverT.title}".`,
                  serverT.id,
                );
              } else if (!localT.paid && serverT.paid) {
                triggerLocalBannerNotification(
                  `Payment Received (${serverT.id})`,
                  `Customer paid ₹${serverT.price} for "${serverT.title}".`,
                  serverT.id,
                );
              }
            }
          }
          if (!localT || (serverT.updatedAt || 0) >= (localT.updatedAt || 0)) {
            mergedMap.set(serverT.id, serverT);
          }
        });
        const merged = Array.from(mergedMap.values()).sort((a, b) => b.createdAt - a.createdAt);
        await saveTicketsLocally(merged);
      }
    } catch (e) {}
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const rawTickets = await AsyncStorage.getItem(STORAGE_KEY);
      if (rawTickets) setTickets(JSON.parse(rawTickets));
      await fetchSharedTickets();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCustomerAuth = async () => {
    const cleanEmail = custEmail.trim().toLowerCase();
    const cleanName = custName.trim();
    const cleanPhone = custPhone.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return;
    }
    if (custPassword.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters.');
      return;
    }
    try {
      const rawMap = await AsyncStorage.getItem(SAVED_CUSTOMERS_KEY);
      const savedCustomers: Record<string, any> = rawMap ? JSON.parse(rawMap) : {};
      if (custIsRegister) {
        if (!cleanName) {
          Alert.alert('Name Required', 'Please enter your full name.');
          return;
        }
        if (!/^[0-9+\-\s]{7,15}$/.test(cleanPhone)) {
          Alert.alert('Invalid Phone', 'Please enter a valid phone number.');
          return;
        }
        if (isOnline) {
          try {
            await createUserWithEmailAndPassword(getAuth(), cleanEmail, custPassword);
          } catch (fbErr: any) {
            if (fbErr?.code !== 'auth/email-already-in-use') throw fbErr;
          }
        }
        savedCustomers[cleanEmail] = {
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          password: custPassword,
        };
        await AsyncStorage.setItem(SAVED_CUSTOMERS_KEY, JSON.stringify(savedCustomers));
        await AsyncStorage.setItem(
          LAST_CUSTOMER_FORM_KEY,
          JSON.stringify({ name: cleanName, phone: cleanPhone, email: cleanEmail }),
        );
        const profile: UserProfile = {
          role: 'customer',
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
        };
        await AsyncStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(profile));
        setActiveProfile(profile);
        setCustPassword('');
        setCustRememberedHint(true);
      } else {
        const storedRecord = savedCustomers[cleanEmail];
        if (storedRecord && storedRecord.password !== custPassword) {
          Alert.alert('Incorrect Password', 'Please enter the exact password you registered with.');
          return;
        }
        if (isOnline) {
          try {
            await signInWithEmailAndPassword(getAuth(), cleanEmail, custPassword);
          } catch (fbErr: any) {
            if (!storedRecord) {
              Alert.alert('Sign In Failed', fbErr.message || 'Account not found. Please register first.');
              return;
            }
          }
        } else if (!storedRecord) {
          Alert.alert('Account Not Found', 'Please register your customer account first.');
          return;
        }
        const resolvedName = storedRecord?.name || cleanName || cleanEmail.split('@')[0];
        const resolvedPhone = storedRecord?.phone || cleanPhone || '';
        await AsyncStorage.setItem(
          LAST_CUSTOMER_FORM_KEY,
          JSON.stringify({ name: resolvedName, phone: resolvedPhone, email: cleanEmail }),
        );
        const profile: UserProfile = {
          role: 'customer',
          name: resolvedName,
          phone: resolvedPhone,
          email: cleanEmail,
        };
        await AsyncStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(profile));
        setActiveProfile(profile);
        setCustPassword('');
        setCustRememberedHint(true);
      }
    } catch (err: any) {
      Alert.alert('Authentication Error', err.message || 'Unable to sign in');
    }
  };

  const handleAgentAuth = async () => {
    const cleanAgentName = agentName.trim();
    const cleanAgentId = agentId.trim().toUpperCase();
    const cleanAgentPhone = agentPhone.trim();
    const cleanAgentEmail = agentEmail.trim().toLowerCase();
    if (!cleanAgentName) {
      Alert.alert('Agent Name Required', 'Please enter your full name.');
      return;
    }
    if (!/^AGT\d+$/.test(cleanAgentId)) {
      Alert.alert('Invalid Agent ID', 'Agent ID must be AGT followed by numbers (e.g., AGT001).');
      return;
    }
    if (!/^[0-9+\-\s]{7,15}$/.test(cleanAgentPhone)) {
      Alert.alert('Contact Number Required', 'Please enter a valid 10-digit agent contact number.');
      return;
    }
    if (!/^[a-z0-9._%+-]+@sharp\.com$/.test(cleanAgentEmail)) {
      Alert.alert('Invalid Agent Email', 'Email must be in the format agentname@sharp.com.');
      return;
    }
    if (agentPassword.length < 6) {
      Alert.alert('Invalid Password', 'Password must be at least 6 characters.');
      return;
    }
    try {
      const rawMap = await AsyncStorage.getItem(SAVED_AGENTS_KEY);
      const savedAgents: Record<string, any> = rawMap ? JSON.parse(rawMap) : {};
      if (agentIsRegister) {
        if (isOnline) {
          try {
            await createUserWithEmailAndPassword(getAuth(), cleanAgentEmail, agentPassword);
          } catch (fbErr: any) {
            if (fbErr?.code !== 'auth/email-already-in-use') throw fbErr;
          }
        }
        savedAgents[cleanAgentEmail] = {
          name: cleanAgentName,
          agentId: cleanAgentId,
          phone: cleanAgentPhone,
          email: cleanAgentEmail,
          password: agentPassword,
        };
        await AsyncStorage.setItem(SAVED_AGENTS_KEY, JSON.stringify(savedAgents));
        await AsyncStorage.setItem(
          LAST_AGENT_FORM_KEY,
          JSON.stringify({
            name: cleanAgentName,
            agentId: cleanAgentId,
            phone: cleanAgentPhone,
            email: cleanAgentEmail,
          }),
        );
        const profile: UserProfile = {
          role: 'agent',
          name: cleanAgentName,
          agentId: cleanAgentId,
          phone: cleanAgentPhone,
          email: cleanAgentEmail,
        };
        await AsyncStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(profile));
        setActiveProfile(profile);
        setAgentPassword('');
        setAgentRememberedHint(true);
      } else {
        const storedAgent = savedAgents[cleanAgentEmail];
        if (storedAgent) {
          if (storedAgent.agentId !== cleanAgentId) {
            Alert.alert('Agent ID Mismatch', `Registered Agent ID is ${storedAgent.agentId}.`);
            return;
          }
          if (storedAgent.password !== agentPassword) {
            Alert.alert('Incorrect Password', 'Please enter the exact password you registered with.');
            return;
          }
        }
        if (isOnline) {
          try {
            await signInWithEmailAndPassword(getAuth(), cleanAgentEmail, agentPassword);
          } catch (fbErr: any) {
            if (!storedAgent) {
              Alert.alert('Sign In Failed', fbErr.message || 'Agent not found. Please register first.');
              return;
            }
          }
        } else if (!storedAgent) {
          Alert.alert('Agent Not Found', 'Please register your Sharp Agent account first.');
          return;
        }
        const resolvedPhone = cleanAgentPhone || storedAgent?.phone || '';
        await AsyncStorage.setItem(
          LAST_AGENT_FORM_KEY,
          JSON.stringify({
            name: storedAgent?.name || cleanAgentName,
            agentId: cleanAgentId,
            phone: resolvedPhone,
            email: cleanAgentEmail,
          }),
        );
        const profile: UserProfile = {
          role: 'agent',
          name: storedAgent?.name || cleanAgentName,
          agentId: cleanAgentId,
          phone: resolvedPhone,
          email: cleanAgentEmail,
        };
        await AsyncStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(profile));
        setActiveProfile(profile);
        setAgentPassword('');
        setAgentRememberedHint(true);
      }
    } catch (err: any) {
      Alert.alert('Authentication Error', err.message || 'Unable to sign in');
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(getAuth());
    } catch (e) {}
    await AsyncStorage.removeItem(ACTIVE_SESSION_KEY);
    const prevRole = activeProfile?.role || null;
    setActiveProfile(null);
    setActiveTicketId(null);
    setSelectedRole(prevRole);
    setCustPassword('');
    setAgentPassword('');
  };

  const handleTakePhoto = async () => {
    try {
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Camera Permission', 'Allow camera permission to capture issue photos.');
          return;
        }
      }
      const res = await launchCamera({
        mediaType: 'photo',
        quality: 0.5,
        includeBase64: true,
        maxWidth: 900,
        maxHeight: 900,
      });
      if (res.assets && res.assets.length > 0) {
        const added = res.assets
          .map(a => (a.base64 ? `data:${a.type || 'image/jpeg'};base64,${a.base64}` : a.uri))
          .filter(Boolean) as string[];
        setPhotos(prev => [...prev, ...added]);
      }
    } catch (e: any) {
      Alert.alert('Camera Error', e.message || 'Unable to open camera');
    }
  };

  const handlePickGallery = async () => {
    try {
      const res = await launchImageLibrary({
        mediaType: 'photo',
        selectionLimit: 6,
        quality: 0.5,
        includeBase64: true,
        maxWidth: 900,
        maxHeight: 900,
      });
      if (res.assets && res.assets.length > 0) {
        const added = res.assets
          .map(a => (a.base64 ? `data:${a.type || 'image/jpeg'};base64,${a.base64}` : a.uri))
          .filter(Boolean) as string[];
        setPhotos(prev => [...prev, ...added]);
      }
    } catch (e: any) {
      Alert.alert('Gallery Error', e.message || 'Unable to open gallery');
    }
  };

  const submitCustomerTicket = async () => {
    if (!activeProfile) return;
    if (!title.trim()) {
      Alert.alert('Title Required', 'Please enter a title for your issue.');
      return;
    }
    const now = Date.now();
    const sequentialId = generateNextSequentialTicketId(tickets);
    const newTicket: Ticket = {
      id: sequentialId,
      title: title.trim(),
      description: description.trim(),
      priority,
      category,
      photos,
      createdAt: now,
      updatedAt: now,
      status: 'Open',
      customerName: activeProfile.name,
      customerEmail: activeProfile.email,
      customerPhone: activeProfile.phone || '',
    };
    const nextList = [newTicket, ...tickets];
    await saveTicketsLocally(nextList);
    setTitle('');
    setDescription('');
    setPhotos([]);
    setShowCreateForm(false);
    await triggerLocalBannerNotification(
      `Ticket Submitted (${newTicket.id})`,
      `"${newTicket.title}" is now Open and sent to Sharp Support Agents.`,
      newTicket.id,
    );
    if (isOnline) {
      try {
        await fetch(`${API_URL}/tickets/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newTicket),
        });
      } catch (e) {}
    }
  };

  const acceptTicketAsAgent = async (ticket: Ticket) => {
    if (!activeProfile || activeProfile.role !== 'agent') return;
    const assignedAgent: AgentInfo = {
      name: activeProfile.name,
      agentId: activeProfile.agentId || 'AGT001',
      email: activeProfile.email,
      phone: activeProfile.phone,
      acceptedAt: Date.now(),
    };
    const updatedTicket: Ticket = {
      ...ticket,
      status: 'On Progress',
      assignedAgent,
      updatedAt: Date.now(),
    };
    await saveTicketsLocally(tickets.map(t => (t.id === ticket.id ? updatedTicket : t)));
    await triggerLocalBannerNotification(
      `Ticket Accepted • ${ticket.id}`,
      `${assignedAgent.name} (${assignedAgent.agentId}) accepted "${ticket.title}". Status: On Progress.`,
      ticket.id,
    );
    if (isOnline) {
      try {
        const res = await fetch(`${API_URL}/tickets/${ticket.id}/accept`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            agentName: assignedAgent.name,
            agentId: assignedAgent.agentId,
            agentEmail: assignedAgent.email,
            agentPhone: assignedAgent.phone,
          }),
        });
        const data = await res.json();
        if (!res.ok && data.error) {
          Alert.alert('Notice', data.error);
          fetchSharedTickets();
        }
      } catch (e) {}
    }
  };

  const setTicketPriceAsAgent = async (ticket: Ticket) => {
    const parsed = parseFloat(priceInput);
    if (isNaN(parsed) || parsed <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid service charge in ₹.');
      return;
    }
    const updatedTicket: Ticket = {
      ...ticket,
      price: parsed,
      agentRemarks: remarksInput.trim() || ticket.agentRemarks || '',
      updatedAt: Date.now(),
    };
    await saveTicketsLocally(tickets.map(t => (t.id === ticket.id ? updatedTicket : t)));
    setPriceInput('');
    setRemarksInput('');
    await triggerLocalBannerNotification(
      `Service Price Set: ₹${parsed.toFixed(0)}`,
      `Quote of ₹${parsed.toFixed(0)} sent to ${ticket.customerName}.`,
      ticket.id,
    );
    if (isOnline) {
      try {
        await fetch(`${API_URL}/tickets/${ticket.id}/set-price`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ price: parsed, remarks: updatedTicket.agentRemarks }),
        });
      } catch (e) {}
    }
  };

  const confirmCustomerPayment = async (ticket: Ticket) => {
    if (paymentMethod === 'UPI') {
      if (!upiId.trim() || !upiId.includes('@')) {
        Alert.alert('Invalid UPI ID', 'Enter a valid UPI ID (e.g., dhanya@okicici).');
        return;
      }
    } else {
      if (cardNumber.replace(/\s/g, '').length < 12 || !cardExpiry.includes('/') || cardCvv.length < 3) {
        Alert.alert('Invalid Card Details', 'Enter a valid Card Number, Expiry (MM/YY), and CVV.');
        return;
      }
    }
    const detailLabel =
      paymentMethod === 'UPI'
        ? `UPI (${upiId.trim()})`
        : `Card ending •••• ${cardNumber.replace(/\s/g, '').slice(-4)}`;
    const receiptNo = `RCPT-${ticket.id.replace('SHP-', '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const updatedTicket: Ticket = {
      ...ticket,
      paid: true,
      paymentMethod,
      paymentDetail: detailLabel,
      transactionId: receiptNo,
      updatedAt: Date.now(),
    };
    await saveTicketsLocally(tickets.map(t => (t.id === ticket.id ? updatedTicket : t)));
    setPaymentModalVisible(false);
    setUpiId('');
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    await triggerLocalBannerNotification(
      `Payment Successful • ₹${(ticket.price || 0).toFixed(0)}`,
      `Paid via ${detailLabel} (${receiptNo}). Agent notified.`,
      ticket.id,
    );
    if (isOnline) {
      try {
        await fetch(`${API_URL}/tickets/${ticket.id}/pay`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ method: paymentMethod, paymentDetail: detailLabel }),
        });
      } catch (e) {}
    }
  };

  const closeTicketAsAgent = async (ticket: Ticket) => {
    if (!ticket.paid) {
      Alert.alert('Payment Pending', 'Customer must complete payment before closing this ticket.');
      return;
    }
    const updatedTicket: Ticket = {
      ...ticket,
      status: 'Closed',
      updatedAt: Date.now(),
    };
    await saveTicketsLocally(tickets.map(t => (t.id === ticket.id ? updatedTicket : t)));
    await triggerLocalBannerNotification(
      `Ticket Closed (${ticket.id})`,
      `"${ticket.title}" is now Closed. Customer can now rate & review.`,
      ticket.id,
    );
    if (isOnline) {
      try {
        await fetch(`${API_URL}/tickets/${ticket.id}/close`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (e) {}
    }
  };

  const submitCustomerFeedback = async (ticket: Ticket) => {
    const fb: FeedbackInfo = {
      rating,
      comment: feedbackComment.trim() || 'Great support experience!',
      submittedAt: Date.now(),
    };
    const updatedTicket: Ticket = {
      ...ticket,
      feedback: fb,
      updatedAt: Date.now(),
    };
    await saveTicketsLocally(tickets.map(t => (t.id === ticket.id ? updatedTicket : t)));
    setFeedbackComment('');
    await triggerLocalBannerNotification(
      `Feedback Submitted (${rating}★)`,
      `Thank you for rating ${ticket.assignedAgent?.name || 'Sharp Support'}!`,
      ticket.id,
    );
    if (isOnline) {
      try {
        await fetch(`${API_URL}/tickets/${ticket.id}/feedback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rating: fb.rating, comment: fb.comment }),
        });
      } catch (e) {}
    }
  };

  if (showSplash) {
    return (
      <SafeAreaView style={styles.splashContainer}>
        <StatusBar barStyle="light-content" />
        <Animated.View
          style={[styles.splashContent, { opacity: fadeAnim, transform: [{ scale: scaleAnim }] }]}>
          <View style={styles.logoBadge}>
            <Text style={styles.logoIcon}>S</Text>
          </View>
          <Text style={styles.splashBrand}>SHARP-CRM</Text>
        </Animated.View>
      </SafeAreaView>
    );
  }

  if (!activeProfile && !selectedRole) {
    return (
      <SafeAreaView style={styles.authContainer}>
        <StatusBar barStyle="light-content" />
        <Text style={styles.brand}>SHARP-CRM</Text>
        <Text style={styles.subtitle}>Select Your Portal</Text>
        <TouchableOpacity style={styles.roleCard} onPress={() => setSelectedRole('customer')}>
          <View style={styles.roleRow}>
            <View>
              <View style={[styles.roleBadge, { backgroundColor: '#0284C7' }]}>
                <Text style={styles.roleBadgeText}>CUSTOMER</Text>
              </View>
              <Text style={styles.roleTitle}>Customer Portal</Text>
            </View>
            <Text style={styles.roleArrow}>›</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity style={styles.roleCard} onPress={() => setSelectedRole('agent')}>
          <View style={styles.roleRow}>
            <View>
              <View style={[styles.roleBadge, { backgroundColor: '#16A34A' }]}>
                <Text style={styles.roleBadgeText}>AGENT</Text>
              </View>
              <Text style={styles.roleTitle}>Sharp Agent Portal</Text>
            </View>
            <Text style={styles.roleArrow}>›</Text>
          </View>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (!activeProfile && selectedRole === 'customer') {
    return (
      <SafeAreaView style={styles.authContainer}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <TouchableOpacity style={styles.backBtn} onPress={() => setSelectedRole(null)}>
              <Text style={styles.backBtnText}>← Back</Text>
            </TouchableOpacity>
            <Text style={styles.brand}>SHARP-CRM</Text>
            <Text style={styles.portalTag}>CUSTOMER ACCOUNT</Text>
            <Text style={styles.subtitle}>
              {custIsRegister ? 'Create Your Customer Account' : 'Sign In to Continue'}
            </Text>
            {custRememberedHint && !custIsRegister && (
              <View style={styles.rememberBanner}>
                <Text style={styles.rememberText}>
                  Saved account details loaded. Enter your password to continue.
                </Text>
              </View>
            )}
            {(custIsRegister || custName.length > 0) && (
              <TextInput
                style={styles.input}
                placeholder="Full Name"
                placeholderTextColor="#94A3B8"
                value={custName}
                onChangeText={setCustName}
              />
            )}
            {(custIsRegister || custPhone.length > 0) && (
              <TextInput
                style={styles.input}
                placeholder="Phone Number"
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={custPhone}
                onChangeText={setCustPhone}
              />
            )}
            <TextInput
              style={styles.input}
              placeholder="Email ID"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              keyboardType="email-address"
              value={custEmail}
              onChangeText={setCustEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              value={custPassword}
              onChangeText={setCustPassword}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCustomerAuth}>
              <Text style={styles.primaryBtnText}>
                {custIsRegister ? 'Register & Sign In' : 'Sign In'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCustIsRegister(!custIsRegister)}>
              <Text style={styles.switchText}>
                {custIsRegister ? 'Already registered? Sign In' : 'New customer? Create an Account'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  if (!activeProfile && selectedRole === 'agent') {
    return (
      <SafeAreaView style={styles.authContainer}>
        <StatusBar barStyle="light-content" />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <TouchableOpacity style={styles.backBtn} onPress={() => setSelectedRole(null)}>
              <Text style={styles.backBtnText}>← Back</Text>
            </TouchableOpacity>
            <Text style={styles.brand}>SHARP-CRM</Text>
            <Text style={[styles.portalTag, { color: '#4ADE80' }]}>SHARP AGENT PORTAL</Text>
            <Text style={styles.subtitle}>
              {agentIsRegister ? 'Register Agent Profile' : 'Agent Sign In'}
            </Text>
            {agentRememberedHint && !agentIsRegister && (
              <View style={styles.rememberBanner}>
                <Text style={styles.rememberText}>
                  Saved agent details loaded. Enter your password to continue.
                </Text>
              </View>
            )}
            <TextInput
              style={styles.input}
              placeholder="Agent Name"
              placeholderTextColor="#94A3B8"
              value={agentName}
              onChangeText={setAgentName}
            />
            <TextInput
              style={styles.input}
              placeholder="Agent ID (e.g., AGT001)"
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              value={agentId}
              onChangeText={t => setAgentId(t.toUpperCase())}
            />
            <TextInput
              style={styles.input}
              placeholder="Agent Contact Phone Number"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
              value={agentPhone}
              onChangeText={setAgentPhone}
            />
            <TextInput
              style={styles.input}
              placeholder="Agent Email (agentname@sharp.com)"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              keyboardType="email-address"
              value={agentEmail}
              onChangeText={setAgentEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              value={agentPassword}
              onChangeText={setAgentPassword}
            />
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#16A34A' }]}
              onPress={handleAgentAuth}>
              <Text style={styles.primaryBtnText}>
                {agentIsRegister ? 'Register & Sign In' : 'Sign In'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setAgentIsRegister(!agentIsRegister)}>
              <Text style={styles.switchText}>
                {agentIsRegister ? 'Already registered? Sign In' : 'New agent? Register Account'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const isAgent = activeProfile?.role === 'agent';
  const activeTicket = tickets.find(t => t.id === activeTicketId) || null;

  if (activeTicket) {
    const statusColor =
      activeTicket.status === 'Open'
        ? '#D97706'
        : activeTicket.status === 'On Progress'
        ? '#2563EB'
        : '#16A34A';
    return (
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="light-content" />
        <View style={styles.header}>
          <TouchableOpacity onPress={() => setActiveTicketId(null)}>
            <Text style={styles.backHeaderBtn}>← Tickets</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{activeTicket.id}</Text>
          <View style={[styles.statusPill, { backgroundColor: statusColor }]}>
            <Text style={styles.statusPillText}>{activeTicket.status}</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <View style={styles.detailCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.categoryChip}>{activeTicket.category}</Text>
              <Text
                style={[
                  styles.priorityChip,
                  activeTicket.priority === 'High' && { backgroundColor: '#FEE2E2', color: '#B91C1C' },
                ]}>
                {activeTicket.priority} Priority
              </Text>
            </View>
            <Text style={styles.detailTitle}>{activeTicket.title}</Text>
            {!!activeTicket.description && (
              <Text style={styles.detailDesc}>{activeTicket.description}</Text>
            )}
            <Text style={styles.timestampText}>
              Submitted on {formatTimestamp(activeTicket.createdAt)}
            </Text>
            <View style={styles.divider} />
            <Text style={styles.subHeading}>Customer Details</Text>
            <Text style={styles.infoLine}>Name: {activeTicket.customerName}</Text>
            {!!activeTicket.customerPhone && (
              <Text style={styles.infoLine}>Phone: {activeTicket.customerPhone}</Text>
            )}
            <Text style={styles.infoLine}>Email: {activeTicket.customerEmail}</Text>
            {activeTicket.photos && activeTicket.photos.length > 0 && (
              <>
                <View style={styles.divider} />
                <Text style={styles.subHeading}>
                  Attached Photos ({activeTicket.photos.length})
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                  {activeTicket.photos.map((uri, idx) => (
                    <TouchableOpacity key={idx} onPress={() => setPreviewPhoto(uri)}>
                      <Image source={{ uri }} style={styles.thumbImage} />
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}
          </View>

          {activeTicket.assignedAgent ? (
            <View style={styles.detailCard}>
              <Text style={styles.subHeading}>Assigned Sharp Service Agent</Text>
              <Text style={styles.agentNameBig}>{activeTicket.assignedAgent.name}</Text>
              <Text style={styles.infoLine}>Agent ID: {activeTicket.assignedAgent.agentId}</Text>
              <Text style={styles.infoLine}>Email: {activeTicket.assignedAgent.email}</Text>
              {!!activeTicket.assignedAgent.phone && (
                <Text style={styles.infoLine}>Contact: {activeTicket.assignedAgent.phone}</Text>
              )}
              <Text style={styles.timestampText}>
                Accepted on {formatTimestamp(activeTicket.assignedAgent.acceptedAt)}
              </Text>
            </View>
          ) : (
            <View style={styles.detailCard}>
              <Text style={styles.subHeading}>Agent Assignment</Text>
              <Text style={styles.infoLine}>
                {isAgent
                  ? 'This ticket is Open and waiting for an agent to accept.'
                  : 'Your ticket is Open. A Sharp Support Agent will accept it shortly.'}
              </Text>
              {isAgent && (
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: '#16A34A', marginTop: 12 }]}
                  onPress={() => acceptTicketAsAgent(activeTicket)}>
                  <Text style={styles.actionBtnText}>Accept Ticket & Start Work</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {activeTicket.assignedAgent && (
            <View style={styles.detailCard}>
              <Text style={styles.subHeading}>Service Estimate & Billing</Text>
              {typeof activeTicket.price === 'number' && activeTicket.price > 0 ? (
                <>
                  <Text style={styles.priceHighlight}>₹{activeTicket.price.toFixed(0)}</Text>
                  {!!activeTicket.agentRemarks && (
                    <Text style={styles.infoLine}>Notes: {activeTicket.agentRemarks}</Text>
                  )}
                  {activeTicket.paid ? (
                    <View style={styles.paidBox}>
                      <Text style={styles.paidBoxTitle}>PAYMENT COMPLETED</Text>
                      <Text style={styles.paidBoxSub}>
                        {activeTicket.paymentDetail} • Receipt ID: {activeTicket.transactionId}
                      </Text>
                    </View>
                  ) : !isAgent ? (
                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: '#2563EB', marginTop: 12 }]}
                      onPress={() => setPaymentModalVisible(true)}>
                      <Text style={styles.actionBtnText}>
                        Pay ₹{activeTicket.price.toFixed(0)} via UPI / Card
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <Text style={styles.pendingPayNote}>
                      Waiting for customer payment via UPI or Card...
                    </Text>
                  )}
                </>
              ) : isAgent ? (
                <View style={{ marginTop: 8 }}>
                  <TextInput
                    style={styles.formInput}
                    placeholder="Enter Service Amount (₹)"
                    placeholderTextColor="#64748B"
                    keyboardType="numeric"
                    value={priceInput}
                    onChangeText={setPriceInput}
                  />
                  <TextInput
                    style={styles.formInput}
                    placeholder="Diagnosis / Spare Part Remarks (Optional)"
                    placeholderTextColor="#64748B"
                    value={remarksInput}
                    onChangeText={setRemarksInput}
                  />
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#2563EB' }]}
                    onPress={() => setTicketPriceAsAgent(activeTicket)}>
                    <Text style={styles.actionBtnText}>Send Price Quote to Customer</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.infoLine}>
                  Your assigned agent is inspecting the issue and will share the service quote soon.
                </Text>
              )}
              {isAgent && activeTicket.paid && activeTicket.status !== 'Closed' && (
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: '#0F172A', marginTop: 14 }]}
                  onPress={() => closeTicketAsAgent(activeTicket)}>
                  <Text style={styles.actionBtnText}>Mark Issue Resolved & Close Ticket</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {activeTicket.status === 'Closed' && (
            <View style={styles.detailCard}>
              <Text style={styles.subHeading}>Customer Rating & Feedback</Text>
              {activeTicket.feedback ? (
                <View style={styles.feedbackDoneBox}>
                  <Text style={styles.starsDisplay}>
                    {'★'.repeat(activeTicket.feedback.rating)}
                    {'☆'.repeat(5 - activeTicket.feedback.rating)} ({activeTicket.feedback.rating}/5)
                  </Text>
                  <Text style={styles.infoLine}>{activeTicket.feedback.comment}</Text>
                  <Text style={styles.timestampText}>
                    Submitted {formatTimestamp(activeTicket.feedback.submittedAt)}
                  </Text>
                </View>
              ) : !isAgent ? (
                <View style={{ marginTop: 8 }}>
                  <View style={styles.starRow}>
                    {[1, 2, 3, 4, 5].map(num => (
                      <TouchableOpacity key={num} onPress={() => setRating(num)}>
                        <Text style={[styles.starBtn, rating >= num && styles.starBtnActive]}>★</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={styles.formInput}
                    placeholder="Share your feedback on the service..."
                    placeholderTextColor="#64748B"
                    value={feedbackComment}
                    onChangeText={setFeedbackComment}
                  />
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#16A34A' }]}
                    onPress={() => submitCustomerFeedback(activeTicket)}>
                    <Text style={styles.actionBtnText}>Submit Rating & Feedback</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.infoLine}>Awaiting customer rating and feedback.</Text>
              )}
            </View>
          )}
        </ScrollView>

        <Modal visible={paymentModalVisible} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalBox}>
              <Text style={styles.modalTitle}>SHARP Pay Gateway (Demo)</Text>
              <Text style={styles.modalAmount}>
                Amount Payable: ₹{(activeTicket.price || 0).toFixed(0)}
              </Text>
              <View style={styles.tabRow}>
                <TouchableOpacity
                  style={[styles.payTab, paymentMethod === 'UPI' && styles.payTabActive]}
                  onPress={() => setPaymentMethod('UPI')}>
                  <Text style={[styles.payTabText, paymentMethod === 'UPI' && styles.payTabTextActive]}>
                    UPI ID
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.payTab, paymentMethod === 'Card' && styles.payTabActive]}
                  onPress={() => setPaymentMethod('Card')}>
                  <Text style={[styles.payTabText, paymentMethod === 'Card' && styles.payTabTextActive]}>
                    Credit / Debit Card
                  </Text>
                </TouchableOpacity>
              </View>
              {paymentMethod === 'UPI' ? (
                <TextInput
                  style={styles.formInput}
                  placeholder="Enter UPI ID (e.g., name@okicici)"
                  placeholderTextColor="#64748B"
                  autoCapitalize="none"
                  value={upiId}
                  onChangeText={setUpiId}
                />
              ) : (
                <>
                  <TextInput
                    style={styles.formInput}
                    placeholder="Card Number (16 digits)"
                    placeholderTextColor="#64748B"
                    keyboardType="numeric"
                    maxLength={19}
                    value={cardNumber}
                    onChangeText={setCardNumber}
                  />
                  <View style={{ flexDirection: 'row' }}>
                    <TextInput
                      style={[styles.formInput, { flex: 1, marginRight: 8 }]}
                      placeholder="MM/YY"
                      placeholderTextColor="#64748B"
                      maxLength={5}
                      value={cardExpiry}
                      onChangeText={setCardExpiry}
                    />
                    <TextInput
                      style={[styles.formInput, { flex: 1 }]}
                      placeholder="CVV"
                      placeholderTextColor="#64748B"
                      keyboardType="numeric"
                      secureTextEntry
                      maxLength={4}
                      value={cardCvv}
                      onChangeText={setCardCvv}
                    />
                  </View>
                </>
              )}
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: '#16A34A', marginTop: 8 }]}
                onPress={() => confirmCustomerPayment(activeTicket)}>
                <Text style={styles.actionBtnText}>Pay ₹{(activeTicket.price || 0).toFixed(0)} Now</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ marginTop: 12, alignItems: 'center' }}
                onPress={() => setPaymentModalVisible(false)}>
                <Text style={{ color: '#64748B', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal visible={Boolean(previewPhoto)} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            {previewPhoto && (
              <Image
                source={{ uri: previewPhoto }}
                style={{ width: '92%', height: '70%', borderRadius: 12 }}
                resizeMode="contain"
              />
            )}
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: '#2563EB', marginTop: 16, width: 160 }]}
              onPress={() => setPreviewPhoto(null)}>
              <Text style={styles.actionBtnText}>Close Photo</Text>
            </TouchableOpacity>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  const visibleTickets = isAgent
    ? tickets
    : tickets.filter(t => t.customerEmail === activeProfile?.email);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>SHARP-CRM</Text>
          <Text style={styles.headerSub}>
            {isAgent
              ? `${activeProfile?.name} • ${activeProfile?.agentId}`
              : `Welcome, ${activeProfile?.name}`}
          </Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {!isAgent && (
        <View style={{ paddingHorizontal: 12, paddingTop: 12 }}>
          <TouchableOpacity
            style={styles.newTicketBannerBtn}
            onPress={() => setShowCreateForm(!showCreateForm)}>
            <Text style={styles.newTicketBannerText}>
              {showCreateForm ? '✕ Close Ticket Form' : '+ Raise a New Support Ticket'}
            </Text>
          </TouchableOpacity>
          {showCreateForm && (
            <ScrollView style={styles.createCard} nestedScrollEnabled>
              <Text style={styles.sectionTitle}>New Service Request</Text>
              <TextInput
                style={styles.formInput}
                placeholder="Issue Title (e.g., Sharp POS Printer Paper Jam)"
                placeholderTextColor="#64748B"
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={[styles.formInput, { height: 68, textAlignVertical: 'top' }]}
                placeholder="Describe the issue in detail..."
                placeholderTextColor="#64748B"
                multiline
                value={description}
                onChangeText={setDescription}
              />
              <Text style={styles.fieldLabel}>Priority Level</Text>
              <View style={styles.chipRow}>
                {(['Low', 'Medium', 'High'] as PriorityType[]).map(p => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.pill, priority === p && styles.pillActive]}
                    onPress={() => setPriority(p)}>
                    <Text style={[styles.pillText, priority === p && styles.pillTextActive]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Sharp Product / Issue Category</Text>
              <View style={styles.catWrap}>
                {SHARP_CATEGORIES.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.catPill, category === cat && styles.pillActive]}
                    onPress={() => setCategory(cat)}>
                    <Text style={[styles.pillText, category === cat && styles.pillTextActive]}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Attachments (Camera or Gallery)</Text>
              <View style={styles.photoBtnRow}>
                <TouchableOpacity style={styles.mediaBtn} onPress={handleTakePhoto}>
                  <Text style={styles.mediaBtnText}>📷 Take Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.mediaBtn} onPress={handlePickGallery}>
                  <Text style={styles.mediaBtnText}>🖼️ Choose from Gallery</Text>
                </TouchableOpacity>
              </View>
              {photos.length > 0 && (
                <ScrollView horizontal style={{ marginVertical: 8 }}>
                  {photos.map((uri, i) => (
                    <View key={i} style={{ marginRight: 8 }}>
                      <Image source={{ uri }} style={styles.miniThumb} />
                      <TouchableOpacity
                        style={styles.removePhotoBtn}
                        onPress={() => setPhotos(photos.filter((_, idx) => idx !== i))}>
                        <Text style={{ color: '#FFF', fontSize: 10, fontWeight: '800' }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              )}
              <TouchableOpacity style={styles.submitTicketBtn} onPress={submitCustomerTicket}>
                <Text style={styles.submitTicketBtnText}>Submit Ticket</Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </View>
      )}

      <FlatList
        data={visibleTickets}
        keyExtractor={item => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={['#2563EB']}
            tintColor="#2563EB"
          />
        }
        contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
        ListHeaderComponent={
          <Text style={styles.listHeader}>
            {isAgent
              ? `All Customer Tickets (${visibleTickets.length})`
              : `My Support Tickets (${visibleTickets.length})`}
          </Text>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {isAgent
              ? 'No customer tickets available yet.'
              : 'No tickets raised yet. Tap "+ Raise a New Support Ticket" above.'}
          </Text>
        }
        renderItem={({ item }) => {
          const badgeBg =
            item.status === 'Open'
              ? '#FEF3C7'
              : item.status === 'On Progress'
              ? '#DBEAFE'
              : '#DCFCE7';
          const badgeColor =
            item.status === 'Open'
              ? '#B45309'
              : item.status === 'On Progress'
              ? '#1D4ED8'
              : '#15803D';
          return (
            <TouchableOpacity
              style={styles.ticketCard}
              activeOpacity={0.85}
              onPress={() => setActiveTicketId(item.id)}>
              <View style={styles.rowBetween}>
                <Text style={styles.ticketIdLabel}>
                  {item.id} • {item.category}
                </Text>
                <View style={[styles.statusTag, { backgroundColor: badgeBg }]}>
                  <Text style={[styles.statusTagText, { color: badgeColor }]}>{item.status}</Text>
                </View>
              </View>
              <Text style={styles.ticketTitle}>{item.title}</Text>
              <Text style={styles.ticketMeta}>
                {isAgent ? `Customer: ${item.customerName} • ` : ''}
                {item.priority} Priority • {formatTimestamp(item.createdAt)}
              </Text>
              {item.assignedAgent && (
                <Text style={styles.agentAssignedLine}>
                  Assigned Agent: {item.assignedAgent.name} ({item.assignedAgent.agentId})
                </Text>
              )}
              <View style={styles.cardFooterRow}>
                {typeof item.price === 'number' && item.price > 0 ? (
                  <Text style={styles.cardPrice}>
                    Quote: ₹{item.price.toFixed(0)} {item.paid ? '• PAID' : '• Payment Due'}
                  </Text>
                ) : (
                  <Text style={styles.cardActionHint}>Tap to view details →</Text>
                )}
                {isAgent && item.status === 'Open' && (
                  <TouchableOpacity
                    style={styles.quickAcceptBtn}
                    onPress={() => acceptTicketAsAgent(item)}>
                    <Text style={styles.quickAcceptText}>Accept</Text>
                  </TouchableOpacity>
                )}
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  splashContainer: { flex: 1, backgroundColor: '#090D16', justifyContent: 'center', alignItems: 'center', padding: 24 },
  splashContent: { alignItems: 'center' },
  logoBadge: { width: 84, height: 84, borderRadius: 22, backgroundColor: '#2563EB', justifyContent: 'center', alignItems: 'center', marginBottom: 18 },
  logoIcon: { fontSize: 44, fontWeight: '900', color: '#FFFFFF' },
  splashBrand: { fontSize: 36, fontWeight: '900', color: '#38BDF8', letterSpacing: 1.5 },
  authContainer: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0F172A' },
  brand: { fontSize: 32, fontWeight: '800', color: '#38BDF8', textAlign: 'center', marginBottom: 4 },
  portalTag: { fontSize: 12, fontWeight: '800', color: '#38BDF8', textAlign: 'center', letterSpacing: 1.2, marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#94A3B8', textAlign: 'center', marginBottom: 22 },
  roleCard: { backgroundColor: '#1E293B', borderRadius: 14, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: '#334155' },
  roleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roleBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, marginBottom: 8 },
  roleBadgeText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  roleTitle: { color: '#F8FAFC', fontSize: 18, fontWeight: '700' },
  roleArrow: { color: '#38BDF8', fontSize: 28, fontWeight: '600' },
  backBtn: { alignSelf: 'flex-start', marginBottom: 14 },
  backBtnText: { color: '#38BDF8', fontSize: 14, fontWeight: '600' },
  rememberBanner: { backgroundColor: '#1E3A8A', padding: 10, borderRadius: 8, marginBottom: 12, borderWidth: 1, borderColor: '#3B82F6' },
  rememberText: { color: '#DBEAFE', fontSize: 12, textAlign: 'center' },
  input: { backgroundColor: '#1E293B', color: '#F8FAFC', borderRadius: 10, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#334155' },
  primaryBtn: { backgroundColor: '#2563EB', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
  switchText: { color: '#38BDF8', textAlign: 'center', marginTop: 18, fontSize: 14 },
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  header: { backgroundColor: '#0F172A', paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { color: '#38BDF8', fontSize: 20, fontWeight: '800' },
  headerSub: { color: '#CBD5E1', fontSize: 12, marginTop: 2 },
  backHeaderBtn: { color: '#38BDF8', fontSize: 15, fontWeight: '700' },
  logoutBtn: { backgroundColor: '#334155', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  logoutText: { color: '#F8FAFC', fontSize: 12, fontWeight: '600' },
  newTicketBannerBtn: { backgroundColor: '#2563EB', paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
  newTicketBannerText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  createCard: { backgroundColor: '#FFF', marginTop: 10, padding: 14, borderRadius: 12, maxHeight: 430, elevation: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 10 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 6, marginBottom: 6 },
  formInput: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, color: '#0F172A', marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  catWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  pill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: '#E2E8F0' },
  catPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#E2E8F0' },
  pillActive: { backgroundColor: '#0F172A' },
  pillText: { fontSize: 12, color: '#334155', fontWeight: '600' },
  pillTextActive: { color: '#FFF' },
  photoBtnRow: { flexDirection: 'row', gap: 10, marginBottom: 6 },
  mediaBtn: { flex: 1, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#93C5FD', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  mediaBtnText: { color: '#1D4ED8', fontWeight: '700', fontSize: 12 },
  miniThumb: { width: 64, height: 64, borderRadius: 8 },
  removePhotoBtn: { position: 'absolute', top: -4, right: -4, backgroundColor: '#DC2626', width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  submitTicketBtn: { backgroundColor: '#16A34A', paddingVertical: 13, borderRadius: 10, alignItems: 'center', marginTop: 8, marginBottom: 8 },
  submitTicketBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  listHeader: { fontSize: 14, fontWeight: '800', color: '#334155', marginBottom: 8 },
  empty: { textAlign: 'center', color: '#64748B', marginTop: 32, fontSize: 14 },
  ticketCard: { backgroundColor: '#FFF', padding: 14, borderRadius: 12, marginBottom: 10, elevation: 1 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ticketIdLabel: { fontSize: 11, fontWeight: '700', color: '#64748B' },
  statusTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusTagText: { fontSize: 11, fontWeight: '800' },
  ticketTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A', marginTop: 4 },
  ticketMeta: { color: '#475569', fontSize: 12, marginTop: 4 },
  agentAssignedLine: { color: '#1D4ED8', fontSize: 12, fontWeight: '600', marginTop: 4 },
  cardFooterRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  cardPrice: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  cardActionHint: { fontSize: 12, fontWeight: '600', color: '#2563EB' },
  quickAcceptBtn: { backgroundColor: '#16A34A', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 6 },
  quickAcceptText: { color: '#FFF', fontWeight: '700', fontSize: 12 },
  detailCard: { backgroundColor: '#FFF', padding: 16, borderRadius: 12, marginBottom: 12, elevation: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  statusPillText: { color: '#FFF', fontWeight: '800', fontSize: 12 },
  categoryChip: { backgroundColor: '#E0F2FE', color: '#0369A1', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  priorityChip: { backgroundColor: '#F1F5F9', color: '#334155', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  detailTitle: { fontSize: 19, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  detailDesc: { fontSize: 14, color: '#334155', marginTop: 6, lineHeight: 20 },
  timestampText: { fontSize: 11, color: '#64748B', marginTop: 8 },
  divider: { height: 1, backgroundColor: '#E2E8F0', marginVertical: 12 },
  subHeading: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 6 },
  infoLine: { fontSize: 13, color: '#334155', marginBottom: 3 },
  thumbImage: { width: 96, height: 96, borderRadius: 10, marginRight: 10 },
  agentNameBig: { fontSize: 16, fontWeight: '800', color: '#1D4ED8', marginBottom: 4 },
  priceHighlight: { fontSize: 28, fontWeight: '900', color: '#0F172A', marginVertical: 4 },
  pendingPayNote: { color: '#D97706', fontWeight: '700', fontSize: 13, marginTop: 8 },
  paidBox: { backgroundColor: '#DCFCE7', padding: 12, borderRadius: 8, marginTop: 10 },
  paidBoxTitle: { color: '#166534', fontWeight: '800', fontSize: 13 },
  paidBoxSub: { color: '#15803D', fontSize: 12, marginTop: 2 },
  actionBtn: { paddingVertical: 13, borderRadius: 10, alignItems: 'center' },
  actionBtnText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  starRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  starBtn: { fontSize: 32, color: '#CBD5E1' },
  starBtnActive: { color: '#F59E0B' },
  feedbackDoneBox: { backgroundColor: '#FEF9C3', padding: 12, borderRadius: 8 },
  starsDisplay: { fontSize: 18, fontWeight: '800', color: '#B45309', marginBottom: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.78)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalBox: { backgroundColor: '#FFF', width: '100%', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  modalAmount: { fontSize: 15, fontWeight: '700', color: '#2563EB', marginTop: 4, marginBottom: 14 },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  payTab: { flex: 1, paddingVertical: 10, borderRadius: 8, backgroundColor: '#E2E8F0', alignItems: 'center' },
  payTabActive: { backgroundColor: '#0F172A' },
  payTabText: { fontWeight: '700', color: '#334155', fontSize: 13 },
  payTabTextActive: { color: '#FFF' },
});