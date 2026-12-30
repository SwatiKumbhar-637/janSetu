import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

const env = (import.meta as ImportMeta & { env?: Record<string, string> }).env || {};

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyARHObRW8wLaRhD6wtXonVrP2M6t04_hKY",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "authentication-19993.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "authentication-19993",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "authentication-19993.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "781977640905",
  appId: env.VITE_FIREBASE_APP_ID || "1:781977640905:web:738a381595ef2b0d581218",
};

const app = initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
