'use client';

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import appletConfig from '../firebase-applet-config.json';

export interface ClientFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
}

const defaultConfig: ClientFirebaseConfig = {
  apiKey: appletConfig.apiKey,
  authDomain: appletConfig.authDomain,
  projectId: appletConfig.projectId,
  storageBucket: appletConfig.storageBucket,
  messagingSenderId: appletConfig.messagingSenderId,
  appId: appletConfig.appId,
  firestoreDatabaseId: appletConfig.firestoreDatabaseId || '(default)',
};

let activeConfig: ClientFirebaseConfig = defaultConfig;
let activeApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(defaultConfig);
let activeAuth: Auth = getAuth(activeApp);
let activeDb: Firestore = getFirestore(
  activeApp,
  defaultConfig.firestoreDatabaseId
);

export const googleProvider = new GoogleAuthProvider();

export function configureFirebaseClient(
  nextConfig?: ClientFirebaseConfig | null
): void {
  if (!nextConfig) return;
  if (
    nextConfig.apiKey === activeConfig.apiKey &&
    nextConfig.authDomain === activeConfig.authDomain &&
    nextConfig.projectId === activeConfig.projectId &&
    nextConfig.appId === activeConfig.appId &&
    nextConfig.firestoreDatabaseId === activeConfig.firestoreDatabaseId
  ) {
    return;
  }

  activeConfig = nextConfig;
  const appName = `predbask-${nextConfig.projectId}-${nextConfig.appId}`;
  const existing = getApps().find((candidate) => candidate.name === appName);
  activeApp = existing ?? initializeApp(nextConfig, appName);
  activeAuth = getAuth(activeApp);
  activeDb = getFirestore(
    activeApp,
    nextConfig.firestoreDatabaseId || '(default)'
  );
  connectionTested = false;
}

export function getFirebaseApp(): FirebaseApp {
  return activeApp;
}

export function getFirebaseAuth(): Auth {
  return activeAuth;
}

export function getFirebaseDb(): Firestore {
  return activeDb;
}

export const app = activeApp;
export const auth = activeAuth;
export const db = activeDb;

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (connectionTested) return true;
  connectionTested = true;
  try {
    await getDocFromServer(doc(activeDb, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.warn('Firebase client is offline.');
    }
    return false;
  }
}
