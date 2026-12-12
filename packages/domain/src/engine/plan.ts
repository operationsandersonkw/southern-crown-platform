/**
 * Posting plans (D23, D31).
 *
 * A command never writes directly. It READS through a tracking reader, then
 * returns a PostingPlan: the exact documents it will create/update, plus a
 * human-readable preview. The preview the owner confirms IS the plan.
 *
 * At commit time the data layer re-reads every document in `reads` inside the
 * transaction. If any revision differs (or a document appeared/disappeared),
 * the commit is refused with StalePreviewError and the owner must review a
 * fresh preview. Nothing different is ever committed silently.
 */

export type Filter = [field: string, op: '==', value: unknown];

export interface Doc<T = Record<string, unknown>> {
  path: string;
  id: string;
  data: T;
  rev: number;
}

/** Read access to current state. Implemented by Firestore and in-memory adapters. */
export interface Reader {
  get<T = Record<string, unknown>>(path: string): Promise<Doc<T> | null>;
  query<T = Record<string, unknown>>(collection: string, where: Filter[]): Promise<Doc<T>[]>;
}

export interface ReadRecord { path: string; rev: number | null }

export interface Write {
  /** create: must not exist. update: must exist at expectRev. increment: merge numeric deltas into a recomputable cache doc. */
  op: 'create' | 'update' | 'increment';
  path: string;
  /** Full document for create; changed fields for update. Server-time placeholders use SERVER_TIME. */
  data: Record<string, unknown>;
  /** For updates: the revision the plan was computed from (must still be current). */
  expectRev?: number;
}

export interface PreviewLine {
  label: string;
  amountCents?: number;
  units?: number;
  kind?: 'charge' | 'cash' | 'noncash' | 'credit' | 'info' | 'warning';
  /** A follow-up the interface offers as a button (always a separate, audited command). */
  action?: { type: 'horseUseAdjustment'; accountId: string; amountCents: number; reason: string };
}

export interface Effects {
  receivableCents: number;    // change in what clients owe
  cashInCents: number;        // money actually received
  cashOutCents: number;       // money actually paid out (expenses, refunds)
  lessonCredits: number;      // change in lesson units (purchased/trade)
  horseUseCents: number;      // change in horse-use board credit balances
  noncashCents: number;       // credit-memo / noncash settlements
}

export interface PostingPlan {
  commandId: string;
  type: string;
  actorUid: string;
  day: string;
  reads: ReadRecord[];
  writes: Write[];
  preview: PreviewLine[];
  effects: Effects;
  summary: string;
}

export const SERVER_TIME = '__SERVER_TIME__';

export class EngineError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = 'EngineError'; }
}
export class StalePreviewError extends Error {
  constructor(public paths: string[]) {
    super('This preview is out of date because the records changed. Please review the updated preview.');
    this.name = 'StalePreviewError';
  }
}

export function idOf(path: string): string { return path.slice(path.lastIndexOf('/') + 1); }

/** Builds a plan while tracking every read. */
export class PlanBuilder {
  private readMap = new Map<string, number | null>();
  private writeMap = new Map<string, Write>();
  private base = new Map<string, Doc<unknown>>();

  /** Current view of a document including this plan's pending writes. */
  private working<T>(path: string): Doc<T> | null {
    const w = this.writeMap.get(path);
    const b = this.base.get(path);
    if (!w) return (b as Doc<T>) ?? null;
    if (w.op === 'create') return { path, id: idOf(path), data: { ...w.data } as T, rev: 0 };
    const data = { ...(b?.data as Record<string, unknown>), ...w.data };
    return { path, id: idOf(path), data: data as T, rev: w.expectRev! };
  }
  readonly preview: PreviewLine[] = [];
  readonly effects: Effects = { receivableCents: 0, cashInCents: 0, cashOutCents: 0, lessonCredits: 0, horseUseCents: 0, noncashCents: 0 };

  constructor(
    private reader: Reader,
    readonly commandId: string,
    readonly type: string,
    readonly actorUid: string,
    readonly day: string,
  ) {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(commandId)) throw new EngineError('bad-command-id', 'Invalid command id');
  }

  async get<T = Record<string, unknown>>(path: string): Promise<Doc<T> | null> {
    const pending = this.writeMap.get(path);
    if (pending && pending.op !== 'increment') return this.working<T>(path);
    const d = await this.reader.get<T>(path);
    if (d) this.base.set(path, d as Doc<unknown>);
    this.readMap.set(path, d ? d.rev : null);
    return d;
  }
  async must<T = Record<string, unknown>>(path: string, what: string): Promise<Doc<T>> {
    const d = await this.get<T>(path);
    if (!d) throw new EngineError('not-found', `${what} was not found`);
    return d;
  }
  async query<T = Record<string, unknown>>(collection: string, where: Filter[]): Promise<Doc<T>[]> {
    const docs = await this.reader.query<T>(collection, where);
    const out: Doc<T>[] = [];
    for (const d of docs) {
      if (!this.readMap.has(d.path)) this.readMap.set(d.path, d.rev);
      if (!this.base.has(d.path)) this.base.set(d.path, d as Doc<unknown>);
      const w = this.writeMap.get(d.path);
      out.push(w && w.op !== 'increment' ? this.working<T>(d.path)! : d);
    }
    return out;
  }

  create(path: string, data: Record<string, unknown>): void {
    if (this.writeMap.has(path)) throw new EngineError('double-write', `Internal: ${path} written twice`);
    this.writeMap.set(path, { op: 'create', path, data: { rev: 0, ...data, createdAt: SERVER_TIME, createdBy: this.actorUid, commandId: this.commandId } });
  }
  /**
   * Update with optimistic revision; the stored rev becomes expectRev + 1.
   * A second update of the same document in one plan merges into the first
   * (one write, one revision step). Updating a document created in this plan
   * merges into the create.
   */
  update(doc: Doc<unknown>, changes: Record<string, unknown>): void {
    const w = this.writeMap.get(doc.path);
    if (w && w.op === 'increment') throw new EngineError('double-write', `Internal: ${doc.path} mixed write kinds`);
    if (w) { w.data = { ...w.data, ...changes }; return; }
    if (!this.readMap.has(doc.path)) throw new EngineError('unread-update', `Internal: ${doc.path} updated without being read`);
    this.writeMap.set(doc.path, { op: 'update', path: doc.path, expectRev: doc.rev, data: { ...changes, rev: doc.rev + 1, updatedAt: SERVER_TIME, updatedBy: this.actorUid, commandId: this.commandId } });
  }
  /** Add numeric deltas to a recomputable cache document (never read-verified). */
  bump(path: string, deltas: Record<string, number>): void {
    const nonzero = Object.fromEntries(Object.entries(deltas).filter(([, v]) => v !== 0));
    if (!Object.keys(nonzero).length) return;
    const w = this.writeMap.get(path);
    if (w && w.op !== 'increment') throw new EngineError('double-write', `Internal: ${path} mixed write kinds`);
    if (!w) { this.writeMap.set(path, { op: 'increment', path, data: nonzero }); return; }
    for (const [k, v] of Object.entries(nonzero)) w.data[k] = ((w.data[k] as number) ?? 0) + v;
  }
  written(path: string): Write | undefined { return this.writeMap.get(path); }
  hasWrites(): boolean { return this.writeMap.size > 0; }

  line(l: PreviewLine): void { this.preview.push(l); }

  finish(summary: string): PostingPlan {
    const writes = [...this.writeMap.values()];
    writes.push({ op: 'create', path: `commands/${this.commandId}`, data: { type: this.type, actorUid: this.actorUid, at: SERVER_TIME, reads: this.readMap.size, summary } });
    writes.push({ op: 'create', path: `auditLog/${this.commandId}`, data: { actorUid: this.actorUid, at: SERVER_TIME, action: this.type, summary, refs: [...this.writeMap.keys()] } });
    return {
      commandId: this.commandId, type: this.type, actorUid: this.actorUid, day: this.day,
      reads: [...this.readMap.entries()].map(([path, rev]) => ({ path, rev })),
      writes, preview: this.preview, effects: this.effects, summary,
    };
  }
}
