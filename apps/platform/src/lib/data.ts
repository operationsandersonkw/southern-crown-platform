import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';

export type Row<T> = T & { id: string };
export interface Live<T> { data: T; loading: boolean; error: string | null }

export function useDocData<T>(path: string | null): Live<Row<T> | null> {
  const [s, set] = useState<Live<Row<T> | null>>({ data: null, loading: !!path, error: null });
  useEffect(() => {
    if (!path) { set({ data: null, loading: false, error: null }); return; }
    return onSnapshot(doc(db, path), (snap) => set({ data: snap.exists() ? ({ id: snap.id, ...snap.data() } as Row<T>) : null, loading: false, error: null }),
      (e) => set({ data: null, loading: false, error: e.code === 'permission-denied' ? 'You do not have access to this.' : e.message }));
  }, [path]);
  return s;
}

/** Live query. `key` must change whenever constraints change. */
export function useCol<T>(path: string | null, constraints: QueryConstraint[] = [], key = ''): Live<Row<T>[]> {
  const [s, set] = useState<Live<Row<T>[]>>({ data: [], loading: !!path, error: null });
  useEffect(() => {
    if (!path) { set({ data: [], loading: false, error: null }); return; }
    return onSnapshot(query(collection(db, path), ...constraints), (snap) => set({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Row<T>), loading: false, error: null }),
      (e) => set({ data: [], loading: false, error: e.code === 'permission-denied' ? 'You do not have access to this.' : e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key]);
  return s;
}

export const newId = () => crypto.randomUUID().replace(/-/g, '');
