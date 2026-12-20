'use client';

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getFirebaseDb } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestoreErrors';
import type { FavoriteGame, FavoriteSnapshot } from '@/types/favorite';

const getFavCollection = (uid: string) =>
  collection(getFirebaseDb(), 'users', uid, 'favorites');

const getFavDoc = (uid: string, gameId: string) =>
  doc(getFirebaseDb(), 'users', uid, 'favorites', String(gameId));

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeSnapshot(
  snapshot: FavoriteSnapshot | null | undefined
): FavoriteSnapshot | null {
  if (!snapshot) return null;
  return {
    capturedAt: String(snapshot.capturedAt).slice(0, 64),
    clock: snapshot.clock ? String(snapshot.clock).slice(0, 24) : null,
    payload: stripUndefinedDeep(snapshot.payload ?? {}),
  } as FavoriteSnapshot;
}

export async function favoriteExists(
  uid: string,
  gameId: string
): Promise<boolean> {
  const path = `users/${uid}/favorites/${String(gameId)}`;
  try {
    const snap = await getDoc(getFavDoc(uid, gameId));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createFavorite(uid: string, game: FavoriteGame) {
  const id = String(game.gameId).slice(0, 64);
  const path = `users/${uid}/favorites/${id}`;
  try {
    await setDoc(getFavDoc(uid, id), {
      gameId: id,
      league: String(game.league || 'Basquete').slice(0, 120),
      country: game.country ? String(game.country).slice(0, 80) : null,
      format: String(game.format || '4x10').slice(0, 20),
      homeTeam: String(game.homeTeam).slice(0, 120),
      awayTeam: String(game.awayTeam).slice(0, 120),
      status: game.status,
      lastScore:
        game.lastScore &&
        typeof game.lastScore.home === 'number' &&
        typeof game.lastScore.away === 'number'
          ? { home: game.lastScore.home, away: game.lastScore.away }
          : null,
      preGameTotal:
        typeof game.preGameTotal === 'number' &&
        Number.isFinite(game.preGameTotal)
          ? game.preGameTotal
          : null,
      preGameSpread:
        typeof game.preGameSpread === 'number' &&
        Number.isFinite(game.preGameSpread)
          ? game.preGameSpread
          : null,
      snapshots: {
        q4Start: sanitizeSnapshot(game.snapshots?.q4Start),
        q4Mid: sanitizeSnapshot(game.snapshots?.q4Mid),
      },
      notes: game.notes ? String(game.notes).slice(0, 2000) : null,
      addedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFavorite(uid: string, gameId: string) {
  const id = String(gameId);
  const path = `users/${uid}/favorites/${id}`;
  try {
    await deleteDoc(getFavDoc(uid, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateGameAnchors(
  uid: string,
  gameId: string,
  preGameTotal: number | null,
  preGameSpread: number | null
) {
  const id = String(gameId);
  const path = `users/${uid}/favorites/${id}`;
  try {
    await updateDoc(getFavDoc(uid, id), {
      preGameTotal:
        typeof preGameTotal === 'number' && Number.isFinite(preGameTotal)
          ? preGameTotal
          : null,
      preGameSpread:
        typeof preGameSpread === 'number' && Number.isFinite(preGameSpread)
          ? preGameSpread
          : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveGameSnapshot(
  uid: string,
  gameId: string,
  slot: 'q4Start' | 'q4Mid',
  snapshot: FavoriteSnapshot | null
) {
  const id = String(gameId);
  const path = `users/${uid}/favorites/${id}`;
  try {
    await updateDoc(getFavDoc(uid, id), {
      [`snapshots.${slot}`]: sanitizeSnapshot(snapshot),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetGameSnapshots(uid: string, gameId: string) {
  const id = String(gameId);
  const path = `users/${uid}/favorites/${id}`;
  try {
    await updateDoc(getFavDoc(uid, id), {
      snapshots: {
        q4Start: null,
        q4Mid: null,
      },
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeFavorites(
  uid: string,
  onChange: (games: FavoriteGame[]) => void,
  onError?: (error: Error) => void
) {
  const path = `users/${uid}/favorites`;
  const q = query(
    getFavCollection(uid),
    orderBy('updatedAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        ...(d.data() as FavoriteGame),
        gameId: d.id,
      }));
      onChange(items);
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    }
  );
}
