/**
 * Firestore adapter for the financial engine.
 *
 * commitPlan() runs ONE transaction that:
 *  1. re-reads every document the preview was computed from and refuses with
 *     StalePreviewError if any revision changed or a document appeared/vanished (D31);
 *  2. refuses to "create" over an existing document (deterministic ids, D33);
 *  3. checks each update's expected revision (D32);
 *  4. writes everything, including commands/{id} and auditLog/{id}, atomically.
 * Security rules independently enforce the same constraints server-side.
 *
 * Limitation: client transactions cannot re-run queries, so a document that
 * newly matches a query after the preview is not detected. Engine commands are
 * written so that this can only make a result more conservative (documented
 * in docs/07).
 */
import {
  collection, doc, Firestore, getDoc, getDocs, increment, query, runTransaction, serverTimestamp, where,
  type DocumentData,
} from 'firebase/firestore';
import { EngineError, SERVER_TIME, StalePreviewError, type Doc, type Filter, type PostingPlan, type Reader } from '@sce/domain';

const revOf = (d: DocumentData | undefined) => (typeof d?.rev === 'number' ? d.rev : 0);
const idOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export class FirestoreReader implements Reader {
  constructor(private db: Firestore) {}
  async get<T>(path: string): Promise<Doc<T> | null> {
    const s = await getDoc(doc(this.db, path));
    return s.exists() ? { path, id: s.id, data: s.data() as T, rev: revOf(s.data()) } : null;
  }
  async query<T>(col: string, filters: Filter[]): Promise<Doc<T>[]> {
    const q = query(collection(this.db, col), ...filters.map(([f, op, v]) => where(f, op, v)));
    const snap = await getDocs(q);
    return snap.docs.map((s) => ({ path: `${col}/${s.id}`, id: s.id, data: s.data() as T, rev: revOf(s.data()) }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }
}

function materialize(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === SERVER_TIME ? serverTimestamp() : v]));
}

export async function commitPlan(db: Firestore, plan: PostingPlan): Promise<void> {
  await runTransaction(db, async (tx) => {
    const paths = new Set<string>([...plan.reads.map((r) => r.path), ...plan.writes.filter((w) => w.op !== 'increment').map((w) => w.path)]);
    const current = new Map<string, DocumentData | null>();
    for (const p of paths) {
      const s = await tx.get(doc(db, p));
      current.set(p, s.exists() ? s.data() : null);
    }
    const stale = plan.reads.filter((r) => {
      const cur = current.get(r.path);
      return (cur ? revOf(cur) : null) !== r.rev;
    }).map((r) => r.path);
    if (stale.length) throw new StalePreviewError(stale);
    for (const w of plan.writes) {
      if (w.op === 'create' && current.get(w.path)) throw new EngineError('already-exists', `Already recorded: ${idOf(w.path)}`);
      if (w.op === 'update') {
        const cur = current.get(w.path);
        if (!cur) throw new EngineError('missing', `Missing: ${idOf(w.path)}`);
        if (revOf(cur) !== w.expectRev) throw new StalePreviewError([w.path]);
      }
    }
    for (const w of plan.writes) {
      const ref = doc(db, w.path);
      if (w.op === 'create') tx.set(ref, materialize(w.data));
      else if (w.op === 'update') tx.update(ref, materialize(w.data));
      else tx.set(ref, { ...Object.fromEntries(Object.entries(w.data).map(([k, v]) => [k, increment(v as number)])), commandId: plan.commandId }, { merge: true });
    }
  });
}
