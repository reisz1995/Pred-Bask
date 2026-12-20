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

/**
 * Lê as variáveis de ambiente de servidor (sem prefixo NEXT_PUBLIC_) na Vercel/Node
 * e faz fallback automático para firebase-applet-config.json no AI Studio.
 */
export function getServerFirebaseConfig(): ClientFirebaseConfig {
  const apiKey = process.env.FIREBASE_API_KEY?.trim();
  const authDomain = process.env.FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const appId = process.env.FIREBASE_APP_ID?.trim();

  if (apiKey && authDomain && projectId && appId) {
    return {
      apiKey,
      authDomain,
      projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET?.trim() || '',
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
      appId,
      firestoreDatabaseId:
        process.env.FIREBASE_DATABASE_ID?.trim() || '(default)',
    };
  }

  return {
    apiKey: appletConfig.apiKey,
    authDomain: appletConfig.authDomain,
    projectId: appletConfig.projectId,
    storageBucket: appletConfig.storageBucket,
    messagingSenderId: appletConfig.messagingSenderId,
    appId: appletConfig.appId,
    firestoreDatabaseId: appletConfig.firestoreDatabaseId || '(default)',
  };
}
