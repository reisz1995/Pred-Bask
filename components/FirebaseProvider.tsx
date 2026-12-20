'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import {
  configureFirebaseClient,
  getFirebaseAuth,
  googleProvider,
  testConnection,
  type ClientFirebaseConfig,
} from '@/lib/firebase';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<User | null>;
  signOut: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

function getFirebaseAuthErrorCode(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const maybeCode = (err as { code?: unknown }).code;
  return typeof maybeCode === 'string' ? maybeCode : null;
}

function formatAuthErrorMessage(err: unknown): string {
  const code = getFirebaseAuthErrorCode(err);
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Este domínio não está autorizado no Firebase Auth para login com Google.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Falha de rede ao conectar com o login do Google. Verifique sua conexão e tente novamente.';
  }
  return err instanceof Error
    ? err.message
    : 'Não foi possível concluir o login com Google.';
}

export function FirebaseProvider({
  children,
  config,
}: {
  children: ReactNode;
  config?: ClientFirebaseConfig;
}) {
  if (config) {
    configureFirebaseClient(config);
  }

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signInPromiseRef = useRef<Promise<User | null> | null>(null);

  useEffect(() => {
    if (config) {
      configureFirebaseClient(config);
    }
    const auth = getFirebaseAuth();
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, [config]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    if (signInPromiseRef.current) {
      return signInPromiseRef.current;
    }

    setAuthError(null);
    setIsSigningIn(true);

    const run = (async () => {
      try {
        const result = await signInWithPopup(getFirebaseAuth(), googleProvider);
        return result.user;
      } catch (err) {
        const code = getFirebaseAuthErrorCode(err);
        if (
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request'
        ) {
          return null;
        }
        setAuthError(formatAuthErrorMessage(err));
        return null;
      } finally {
        setIsSigningIn(false);
        signInPromiseRef.current = null;
      }
    })();

    signInPromiseRef.current = run;
    return run;
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      await fbSignOut(getFirebaseAuth());
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    }
  }, []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        isSigningIn,
        authError,
        clearAuthError,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase() {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase deve ser usado dentro de <FirebaseProvider>');
  }
  return ctx;
}
