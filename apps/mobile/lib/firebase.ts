import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

// Mobile Firebase configuration matching google-services.json & web credentials
export const firebaseConfig = {
  apiKey: 'AIzaSyC5x6YqWxJTLpq5_AKsTrUnqFjt0cX5PL8',
  authDomain: 'zookd-messenger.firebaseapp.com',
  projectId: 'zookd-messenger',
  storageBucket: 'zookd-messenger.firebasestorage.app',
  messagingSenderId: '999778499675',
  appId: '1:999778499675:android:82666da55939b29ea8137e',
};

export const firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const firebaseAuth = getAuth(firebaseApp);
