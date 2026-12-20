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

function sanitizeDatabaseId(raw: string | undefined, fallback: string): string {
  const val = raw?.trim();
  if (!val) return fallback;
  // Ignora URLs de Realtime Database (ex.: https://...-default-rtdb.firebaseio.com)
  // ou caminhos inválidos com barra, pois o Firestore espera apenas o ID do banco.
  if (
    /^https?:\/\//i.test(val) ||
    val.includes('firebaseio.com') ||
    val.includes('/')
  ) {
    return fallback;
  }
  return val;
}

/**
 * Lê as variáveis de ambiente de servidor (sem prefixo NEXT_PUBLIC_) na Vercel/Node
 * e faz fallback automático para firebase-applet-config.json no AI Studio.
 */
export function getServerFirebaseConfig(): ClientFirebaseConfig {
  const hasProvisionedApplet =
    Boolean(appletConfig.projectId) &&
    appletConfig.projectId !== 'remixed-project-id';

  const apiKey = process.env.FIREBASE_API_KEY?.trim();
  const authDomain = process.env.FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const appId = process.env.FIREBASE_APP_ID?.trim();

  // Se o projeto provisionado no firebase-applet-config.json for o mesmo projeto
  // (ou não houver override completo para outro projeto), prioriza a configuração
  // provisionada para evitar typos de bucket/appId ou URLs de RTDB em FIREBASE_DATABASE_ID.
  if (
    apiKey &&
    authDomain &&
    projectId &&
    appId &&
    (!hasProvisionedApplet || projectId !== appletConfig.projectId)
  ) {
    return {
      apiKey,
      authDomain,
      projectId,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET?.trim() || '',
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
      appId,
      firestoreDatabaseId: sanitizeDatabaseId(
        process.env.FIREBASE_DATABASE_ID,
        '(default)'
      ),
    };
  }

  return {
    apiKey: appletConfig.apiKey,
    authDomain: appletConfig.authDomain,
    projectId: appletConfig.projectId,
    storageBucket: appletConfig.storageBucket,
    messagingSenderId: appletConfig.messagingSenderId,
    appId: appletConfig.appId,
    firestoreDatabaseId: sanitizeDatabaseId(
      appletConfig.firestoreDatabaseId,
      '(default)'
    ),
  };
}
