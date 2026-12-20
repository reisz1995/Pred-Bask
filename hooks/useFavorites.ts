'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFirebase } from '@/components/FirebaseProvider';
import {
  createFavorite,
  favoriteExists,
  removeFavorite,
  resetGameSnapshots,
  saveGameSnapshot,
  subscribeFavorites,
  updateGameAnchors,
} from '@/services/favoritesService';
import type { FavoriteGame, FavoriteSnapshot } from '@/types/favorite';

interface FavoritesSyncState {
  uid: string | null;
  items: FavoriteGame[];
}

export function useFavorites() {
  const {
    user,
    authReady,
    isSigningIn,
    authError,
    clearAuthError,
    signInWithGoogle,
    signOut,
  } = useFirebase();
  const [syncState, setSyncState] = useState<FavoritesSyncState>({
    uid: null,
    items: [],
  });
  const [error, setError] = useState<string | null>(null);
  const anchorTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubscribe = subscribeFavorites(
      uid,
      (items) => {
        setSyncState({ uid, items });
        setError(null);
      },
      (err) => {
        setSyncState({ uid, items: [] });
        setError(`Erro ao sincronizar favoritos: ${err.message}`);
      }
    );

    const timers = anchorTimers.current;
    return () => {
      unsubscribe();
      Object.values(timers).forEach(clearTimeout);
    };
  }, [uid, authReady]);

  const favorites = useMemo(
    () => (uid && syncState.uid === uid ? syncState.items : []),
    [uid, syncState]
  );

  const loading = !authReady || (Boolean(uid) && syncState.uid !== uid);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => String(f.gameId))),
    [favorites]
  );

  const favoritesById = useMemo(() => {
    const map = new Map<string, FavoriteGame>();
    for (const fav of favorites) {
      map.set(String(fav.gameId), fav);
    }
    return map;
  }, [favorites]);

  const isFavorite = useCallback(
    (gameId: string | number) => favoriteIds.has(String(gameId)),
    [favoriteIds]
  );

  const toggleFavorite = useCallback(
    async (game: FavoriteGame) => {
      setError(null);
      const id = String(game.gameId);

      try {
        if (!user) {
          const signedInUser = await signInWithGoogle();
          if (!signedInUser) return;
          const alreadyExists = await favoriteExists(signedInUser.uid, id);
          if (alreadyExists) {
            await removeFavorite(signedInUser.uid, id);
          } else {
            await createFavorite(signedInUser.uid, { ...game, gameId: id });
          }
          return;
        }

        if (favoriteIds.has(id)) {
          await removeFavorite(user.uid, id);
        } else {
          await createFavorite(user.uid, { ...game, gameId: id });
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar o favorito.'
        );
      }
    },
    [user, favoriteIds, signInWithGoogle]
  );

  const setAnchorsDebounced = useCallback(
    (
      gameId: string | number,
      preGameTotal: number | null,
      preGameSpread: number | null,
      delayMs = 1000
    ) => {
      const id = String(gameId);
      if (!user || !favoriteIds.has(id)) return;

      if (anchorTimers.current[id]) {
        clearTimeout(anchorTimers.current[id]);
      }

      anchorTimers.current[id] = setTimeout(() => {
        void updateGameAnchors(user.uid, id, preGameTotal, preGameSpread).catch(
          (err: Error) => setError(`Falha ao salvar âncoras: ${err.message}`)
        );
      }, delayMs);
    },
    [user, favoriteIds]
  );

  const setSnapshot = useCallback(
    async (
      gameId: string | number,
      slot: 'q4Start' | 'q4Mid',
      snapshot: FavoriteSnapshot | null
    ) => {
      const id = String(gameId);
      if (!user || !favoriteIds.has(id)) return;
      try {
        await saveGameSnapshot(user.uid, id, slot, snapshot);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Falha ao salvar snapshot.'
        );
      }
    },
    [user, favoriteIds]
  );

  const clearSnapshots = useCallback(
    async (gameId: string | number) => {
      const id = String(gameId);
      if (!user || !favoriteIds.has(id)) return;
      try {
        await resetGameSnapshots(user.uid, id);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Falha ao limpar snapshots.'
        );
      }
    },
    [user, favoriteIds]
  );

  return {
    user,
    authReady,
    isSigningIn,
    signInWithGoogle,
    signOut,
    favorites,
    favoriteIds,
    favoritesById,
    loading,
    error: error ?? authError,
    clearError: () => {
      setError(null);
      clearAuthError();
    },
    isFavorite,
    toggleFavorite,
    setAnchorsDebounced,
    setSnapshot,
    clearSnapshots,
  };
}
