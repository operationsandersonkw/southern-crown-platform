import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, type CollectionReference, type DocumentReference, type QueryConstraint } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Where this session's business data lives. '' for the real business (and invited demo users);
 * 'visitors/{uid}/' for a one-tap demo visitor, whose data is isolated from everyone else's.
 * Identity documents (users, invitations) are always top-level and never go through this.
 */
let dataRoot = '';
export const getDataRoot = () => dataRoot;
export function setDataRoot(root: string): void {
  if (root && !/^visitors\/[A-Za-z0-9]{1,128}\/$/.test(root)) throw new Error('Invalid data root');
  dataRoot = root;
}
/** Document reference under this session's data root: dref('lessons', id) or dref('settings/brand'). */
export const dref = (path: string, ...segments: string[]): DocumentReference => doc(db, dataRoot + [path, ...segments].join('/'));
/** Collection reference under this session's data root. */
export const cref = (path: string): CollectionReference => collection(db, dataRoot + path);

export type Row<T> = T & { id: string };
export interface Live<T> { data: T; loading: boolean; error: string | null }

export function useDocData<T>(path: string | null): Live<Row<T> | null> {
  const [s, set] = useState<Live<Row<T> | null>>({ data: null, loading: !!path, error: null });
  useEffect(() => {
    if (!path) { set({ data: null, loading: false, error: null }); return; }
    return onSnapshot(dref(path), (snap) => set({ data: snap.exists() ? ({ id: snap.id, ...snap.data() } as Row<T>) : null, loading: false, error: null }),
      (e) => set({ data: null, loading: false, error: e.code === 'permission-denied' ? 'You do not have access to this.' : e.message }));
  }, [path]);
  return s;
}

/** Live query. `key` must change whenever constraints change. */
export function useCol<T>(path: string | null, constraints: QueryConstraint[] = [], key = ''): Live<Row<T>[]> {
  const [s, set] = useState<Live<Row<T>[]>>({ data: [], loading: !!path, error: null });
  useEffect(() => {
    if (!path) { set({ data: [], loading: false, error: null }); return; }
    set((cur) => (cur.data.length || !cur.loading ? { data: [], loading: true, error: null } : cur));   // never show the previous query's rows
    return onSnapshot(query(cref(path), ...constraints), (snap) => set({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Row<T>), loading: false, error: null }),
      (e) => set({ data: [], loading: false, error: e.code === 'permission-denied' ? 'You do not have access to this.' : e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key]);
  return s;
}

export const newId = () => crypto.randomUUID().replace(/-/g, '');
