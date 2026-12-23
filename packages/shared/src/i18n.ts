import type { SupportedLocale } from './constants.js';

export interface TranslationDictionary {
  appName: string;
  tagline: string;
  nav: {
    discover: string;
    account: string;
    dashboard: string;
    admin: string;
    signIn: string;
    signOut: string;
  };
  common: {
    loading: string;
    errorTitle: string;
    retry: string;
    themeLight: string;
    themeDark: string;
    language: string;
    emptyStateTitle: string;
  };
  auth: {
    title: string;
    subtitle: string;
    tabCustomer: string;
    tabTeam: string;
    phoneLabel: string;
    phonePlaceholder: string;
    nameLabel: string;
    namePlaceholder: string;
    otpLabel: string;
    sendOtp: string;
    verifyOtp: string;
    emailLabel: string;
    passwordLabel: string;
    signInButton: string;
    devOtpHint: string;
  };
  home: {
    heroTitle: string;
    heroBody: string;
    locateCta: string;
    searchPlaceholder: string;
    nearbyHeading: string;
    nearbyEmpty: string;
  };
  account: {
    title: string;
    subtitle: string;
    bookingsHeading: string;
    bookingsEmpty: string;
  };
  dashboard: {
    title: string;
    subtitle: string;
    roleBadgeOwner: string;
    roleBadgeStaff: string;
    resourcesHeading: string;
    shopsEmpty: string;
  };
  admin: {
    title: string;
    subtitle: string;
    approvalsHeading: string;
    shopsTotalLabel: string;
    pendingLabel: string;
    approvedLabel: string;
  };
  unauthorized: {
    title: string;
    body: string;
    goHome: string;
  };
  status: {
    available: string;
    booked: string;
    occupied: string;
    blocked: string;
    maintenance: string;
  };
}

const en: TranslationDictionary = {
  appName: 'QwikSlot',
  tagline: 'Book trusted salons & barbers without the wait',
  nav: {
    discover: 'Discover',
    account: 'My Bookings',
    dashboard: 'Dashboard',
    admin: 'Admin',
    signIn: 'Sign in',
    signOut: 'Sign out',
  },
  common: {
    loading: 'Loading...',
    errorTitle: 'Something went wrong',
    retry: 'Try again',
    themeLight: 'Light mode',
    themeDark: 'Dark mode',
    language: 'Language',
    emptyStateTitle: 'Nothing here yet',
  },
  auth: {
    title: 'Welcome to QwikSlot',
    subtitle: 'Sign in to manage bookings, run your shop, or administer the platform.',
    tabCustomer: 'Customer (OTP)',
    tabTeam: 'Owner / Staff / Admin',
    phoneLabel: 'Mobile number',
    phonePlaceholder: '98765 43210',
    nameLabel: 'Your name',
    namePlaceholder: 'Aarav Sharma',
    otpLabel: '6-digit verification code',
    sendOtp: 'Send OTP',
    verifyOtp: 'Verify & continue',
    emailLabel: 'Email address',
    passwordLabel: 'Password',
    signInButton: 'Sign in',
    devOtpHint: 'Development mock OTP: 123456',
  },
  home: {
    heroTitle: 'Find a real open slot nearby',
    heroBody: 'Live availability across barbers and salons — online bookings and walk-ins share the exact same schedule.',
    locateCta: 'Use my location',
    searchPlaceholder: 'Search city or area',
    nearbyHeading: 'Approved shops',
    nearbyEmpty: 'No approved shops matched your search yet.',
  },
  account: {
    title: 'My Bookings',
    subtitle: 'Your appointments, receipts, and saved details.',
    bookingsHeading: 'Upcoming appointments',
    bookingsEmpty: 'You have no bookings yet.',
  },
  dashboard: {
    title: 'Shop Operations',
    subtitle: 'Manage online bookings, walk-ins, and live resources from one screen.',
    roleBadgeOwner: 'Owner',
    roleBadgeStaff: 'Staff',
    resourcesHeading: 'Live resource status legend',
    shopsEmpty: 'No shops assigned yet.',
  },
  admin: {
    title: 'Platform Console',
    subtitle: 'Govern shops, approvals, audit logs, and platform health.',
    approvalsHeading: 'Shop governance overview',
    shopsTotalLabel: 'Total shops',
    pendingLabel: 'Pending review',
    approvedLabel: 'Approved',
  },
  unauthorized: {
    title: 'Access restricted',
    body: 'Your account role does not have permission to view this area.',
    goHome: 'Go to your area',
  },
  status: {
    available: 'Available',
    booked: 'Booked',
    occupied: 'Occupied',
    blocked: 'Blocked',
    maintenance: 'Maintenance',
  },
};

const te: TranslationDictionary = {
  appName: 'QwikSlot',
  tagline: 'నిరీక్షణ లేకుండా నమ్మకమైన సెలూన్లు & బార్బర్‌లను బుక్ చేయండి',
  nav: {
    discover: 'కనుగొనండి',
    account: 'నా బుకింగ్‌లు',
    dashboard: 'డ్యాష్‌బోర్డ్',
    admin: 'అడ్మిన్',
    signIn: 'సైన్ ఇన్',
    signOut: 'సైన్ అవుట్',
  },
  common: {
    loading: 'లోడ్ అవుతోంది...',
    errorTitle: 'ఏదో పొరపాటు జరిగింది',
    retry: 'మళ్లీ ప్రయత్నించండి',
    themeLight: 'లైట్ మోడ్',
    themeDark: 'డార్క్ మోడ్',
    language: 'భాష',
    emptyStateTitle: 'ఇంకా ఏమీ లేదు',
  },
  auth: {
    title: 'QwikSlotకి స్వాగతం',
    subtitle: 'బుకింగ్‌లను నిర్వహించడానికి, మీ షాప్ నడపడానికి లేదా ప్లాట్‌ఫారమ్ నిర్వహించడానికి సైన్ ఇన్ చేయండి.',
    tabCustomer: 'కస్టమర్ (OTP)',
    tabTeam: 'యజమాని / సిబ్బంది / అడ్మిన్',
    phoneLabel: 'మొబైల్ నంబర్',
    phonePlaceholder: '98765 43210',
    nameLabel: 'మీ పేరు',
    namePlaceholder: 'ఆరవ్ శర్మ',
    otpLabel: '6 అంకెల ధృవీకరణ కోడ్',
    sendOtp: 'OTP పంపండి',
    verifyOtp: 'ధృవీకరించి కొనసాగండి',
    emailLabel: 'ఇమెయిల్ చిరునామా',
    passwordLabel: 'పాస్‌వర్డ్',
    signInButton: 'సైన్ ఇన్',
    devOtpHint: 'డెవలప్‌మెంట్ మాక్ OTP: 123456',
  },
  home: {
    heroTitle: 'సమీపంలో అందుబాటులో ఉన్న స్లాట్‌ను కనుగొనండి',
    heroBody: 'ఆన్‌లైన్ బుకింగ్‌లు మరియు వాక్-ఇన్‌లు ఒకే లైవ్ షెడ్యూల్‌ను పంచుకుంటాయి.',
    locateCta: 'నా స్థానాన్ని ఉపయోగించండి',
    searchPlaceholder: 'నగరం లేదా ప్రాంతం వెతకండి',
    nearbyHeading: 'ఆమోదించబడిన షాప్‌లు',
    nearbyEmpty: 'మీ శోధనకు సరిపోయే ఆమోదించబడిన షాప్‌లు లేవు.',
  },
  account: {
    title: 'నా బుకింగ్‌లు',
    subtitle: 'మీ అపాయింట్‌మెంట్లు, రసీదులు మరియు సేవ్ చేసిన వివరాలు.',
    bookingsHeading: 'రాబోయే అపాయింట్‌మెంట్లు',
    bookingsEmpty: 'మీకు ఇంకా బుకింగ్‌లు లేవు.',
  },
  dashboard: {
    title: 'షాప్ కార్యకలాపాలు',
    subtitle: 'ఆన్‌లైన్ బుకింగ్‌లు, వాక్-ఇన్‌లు మరియు వనరులను ఒకే స్క్రీన్‌లో నిర్వహించండి.',
    roleBadgeOwner: 'యజమాని',
    roleBadgeStaff: 'సిబ్బంది',
    resourcesHeading: 'లైవ్ వనరుల స్థితి సూచిక',
    shopsEmpty: 'ఇంకా షాప్‌లు కేటాయించబడలేదు.',
  },
  admin: {
    title: 'ప్లాట్‌ఫారమ్ కన్సోల్',
    subtitle: 'షాప్‌లు, ఆమోదాలు, ఆడిట్ లాగ్‌లు మరియు ఆరోగ్యాన్ని పర్యవేక్షించండి.',
    approvalsHeading: 'షాప్ పాలన సారాంశం',
    shopsTotalLabel: 'మొత్తం షాప్‌లు',
    pendingLabel: 'పెండింగ్ సమీక్ష',
    approvedLabel: 'ఆమోదించబడినవి',
  },
  unauthorized: {
    title: 'ప్రవేశం నిషేధించబడింది',
    body: 'ఈ విభాగాన్ని చూడటానికి మీ ఖాతా పాత్రకు అనుమతి లేదు.',
    goHome: 'మీ విభాగానికి వెళ్లండి',
  },
  status: {
    available: 'అందుబాటులో ఉంది',
    booked: 'బుక్ అయింది',
    occupied: 'వాడుకలో ఉంది',
    blocked: 'బ్లాక్ చేయబడింది',
    maintenance: 'నిర్వహణ',
  },
};

const hi: TranslationDictionary = {
  appName: 'QwikSlot',
  tagline: 'बिना इंतज़ार किए भरोसेमंद सैलून और बार्बर बुक करें',
  nav: {
    discover: 'खोजें',
    account: 'मेरी बुकिंग',
    dashboard: 'डैशबोर्ड',
    admin: 'एडमिन',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
  },
  common: {
    loading: 'लोड हो रहा है...',
    errorTitle: 'कुछ गलत हो गया',
    retry: 'फिर से कोशिश करें',
    themeLight: 'लाइट मोड',
    themeDark: 'डार्क मोड',
    language: 'भाषा',
    emptyStateTitle: 'यहाँ अभी कुछ नहीं है',
  },
  auth: {
    title: 'QwikSlot में आपका स्वागत है',
    subtitle: 'बुकिंग प्रबंधित करने, अपनी दुकान चलाने या प्लेटफ़ॉर्म संचालित करने के लिए साइन इन करें।',
    tabCustomer: 'ग्राहक (OTP)',
    tabTeam: 'मालिक / स्टाफ / एडमिन',
    phoneLabel: 'मोबाइल नंबर',
    phonePlaceholder: '98765 43210',
    nameLabel: 'आपका नाम',
    namePlaceholder: 'आरव शर्मा',
    otpLabel: '6 अंकों का सत्यापन कोड',
    sendOtp: 'OTP भेजें',
    verifyOtp: 'सत्यापित करें और आगे बढ़ें',
    emailLabel: 'ईमेल पता',
    passwordLabel: 'पासवर्ड',
    signInButton: 'साइन इन',
    devOtpHint: 'डेवलपमेंट मॉक OTP: 123456',
  },
  home: {
    heroTitle: 'पास में असली खाली स्लॉट खोजें',
    heroBody: 'ऑनलाइन बुकिंग और वॉक-इन दोनों एक ही लाइव शेड्यूल साझा करते हैं।',
    locateCta: 'मेरा स्थान उपयोग करें',
    searchPlaceholder: 'शहर या क्षेत्र खोजें',
    nearbyHeading: 'स्वीकृत दुकानें',
    nearbyEmpty: 'आपकी खोज के अनुसार कोई स्वीकृत दुकान नहीं मिली।',
  },
  account: {
    title: 'मेरी बुकिंग',
    subtitle: 'आपकी अपॉइंटमेंट, रसीदें और सहेजे गए विवरण।',
    bookingsHeading: 'आगामी अपॉइंटमेंट',
    bookingsEmpty: 'अभी आपकी कोई बुकिंग नहीं है।',
  },
  dashboard: {
    title: 'दुकान संचालन',
    subtitle: 'एक ही स्क्रीन से ऑनलाइन बुकिंग, वॉक-इन और लाइव संसाधन प्रबंधित करें।',
    roleBadgeOwner: 'मालिक',
    roleBadgeStaff: 'स्टाफ',
    resourcesHeading: 'लाइव संसाधन स्थिति संकेत',
    shopsEmpty: 'अभी कोई दुकान जुड़ी नहीं है।',
  },
  admin: {
    title: 'प्लेटफ़ॉर्म कंसोल',
    subtitle: 'दुकानों, स्वीकृतियों, ऑडिट लॉग और प्लेटफ़ॉर्म स्वास्थ्य का प्रबंधन करें।',
    approvalsHeading: 'दुकान शासन अवलोकन',
    shopsTotalLabel: 'कुल दुकानें',
    pendingLabel: 'समीक्षा लंबित',
    approvedLabel: 'स्वीकृत',
  },
  unauthorized: {
    title: 'पहुँच प्रतिबंधित',
    body: 'आपके खाते की भूमिका को इस क्षेत्र को देखने की अनुमति नहीं है।',
    goHome: 'अपने क्षेत्र पर जाएँ',
  },
  status: {
    available: 'उपलब्ध',
    booked: 'बुक किया गया',
    occupied: 'व्यस्त',
    blocked: 'ब्लॉक किया गया',
    maintenance: 'रखरखाव',
  },
};

export const dictionaries: Record<SupportedLocale, TranslationDictionary> = {
  en,
  te,
  hi,
};

export function getDictionary(locale: SupportedLocale = 'en'): TranslationDictionary {
  return dictionaries[locale] ?? dictionaries.en;
}
