/**
 * In-memory store with the same commit semantics as the Firestore adapter:
 *  - every read in the plan is re-verified (StalePreviewError on any change)
 *  - create fails if the document exists (deterministic ids => no duplicates)
 *  - update fails unless the current rev equals expectRev
 * Used by engine tests and by in-browser previews; never holds production data.
 */
import { Doc, Filter, PostingPlan, Reader, SERVER_TIME, StalePreviewError, EngineError, idOf } from './plan';

export class MemoryStore implements Reader {
  private docs = new Map<string, { data: Record<string, unknown>; rev: number }>();
  clock = 0;

  seed(path: string, data: Record<string, unknown>): void {
    const rev = typeof data.rev === 'number' ? data.rev : 0;
    this.docs.set(path, { data: { ...data, rev }, rev });
  }

  async get<T>(path: string): Promise<Doc<T> | null> {
    const d = this.docs.get(path);
    return d ? { path, id: idOf(path), data: structuredClone(d.data) as T, rev: d.rev } : null;
  }

  async query<T>(collection: string, where: Filter[]): Promise<Doc<T>[]> {
    const out: Doc<T>[] = [];
    for (const [path, d] of this.docs) {
      const parent = path.slice(0, path.lastIndexOf('/'));
      if (parent !== collection) continue;
      if (where.every(([f, , v]) => d.data[f] === v)) out.push({ path, id: idOf(path), data: structuredClone(d.data) as T, rev: d.rev });
    }
    return out.sort((a, b) => a.path.localeCompare(b.path));
  }

  all<T>(collection: string): T[] {
    return [...this.docs.entries()].filter(([p]) => p.slice(0, p.lastIndexOf('/')) === collection).map(([p, d]) => ({ id: idOf(p), ...d.data }) as T);
  }

  /** Atomic commit, mirroring the Firestore transaction in packages/data. */
  async commit(plan: PostingPlan): Promise<void> {
    const stale = plan.reads.filter((r) => {
      const cur = this.docs.get(r.path);
      return (cur ? cur.rev : null) !== r.rev;
    }).map((r) => r.path);
    if (stale.length) throw new StalePreviewError(stale);
    for (const w of plan.writes) {
      const cur = this.docs.get(w.path);
      if (w.op === 'create' && cur) throw new EngineError('already-exists', `Already recorded: ${w.path}`);
      if (w.op === 'update') {
        if (!cur) throw new EngineError('missing', `Missing: ${w.path}`);
        if (cur.rev !== w.expectRev) throw new StalePreviewError([w.path]);
      }
    }
    this.clock++;
    for (const w of plan.writes) {
      const data = Object.fromEntries(Object.entries(w.data).map(([k, v]) => [k, v === SERVER_TIME ? this.clock : v]));
      if (w.op === 'increment') {
        const cur = this.docs.get(w.path) ?? { data: { rev: 0 }, rev: 0 };
        const next = { ...cur.data };
        for (const [k, v] of Object.entries(w.data)) next[k] = ((next[k] as number) ?? 0) + (v as number);
        this.docs.set(w.path, { data: next, rev: cur.rev });
        continue;
      }
      if (w.op === 'create') {
        const rev = typeof data.rev === 'number' ? data.rev : 0;
        this.docs.set(w.path, { data: { ...data, rev }, rev });
      } else {
        const cur = this.docs.get(w.path)!;
        const rev = (w.expectRev ?? cur.rev) + 1;
        this.docs.set(w.path, { data: { ...cur.data, ...data, rev }, rev });
      }
    }
  }
}
