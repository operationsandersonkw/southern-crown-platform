/**
 * Preview → confirm → commit for every financial action (D23, D31).
 * The preview shown IS the plan that commits; if any record it read changes
 * before confirming, the commit is refused and a fresh preview is shown.
 */
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { adjustHorseUseCredit, EngineError, formatCents, StalePreviewError, todayInBusinessTz, type Ctx as EngineCtx, type PostingPlan, type PreviewLine } from '@sce/domain';
import { commitPlan, FirestoreReader } from '@sce/data';
import { db, auth } from './firebase';
import { newId, getDataRoot } from './data';
import { PreviewSheet } from '../ui/PreviewSheet';

type Fn<I> = (ctx: EngineCtx, input: I) => Promise<PostingPlan>;
interface Pending { title: string; plan: PostingPlan; rebuild: () => Promise<PostingPlan>; notice?: string; resolve: (ok: boolean) => void }

const C = createContext<{ run: <I>(title: string, fn: Fn<I>, input: I) => Promise<boolean> }>({ run: async () => false });

export function CommandProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState<NonNullable<PreviewLine['action']> | null>(null);

  const run = useCallback(async <I,>(title: string, fn: Fn<I>, input: I): Promise<boolean> => {
    const commandId = newId();
    const build = () => fn({ reader: new FirestoreReader(db, getDataRoot()), commandId, actorUid: auth.currentUser!.uid, today: todayInBusinessTz() }, input);
    setError(null);
    try {
      const plan = await build();
      return await new Promise<boolean>((resolve) => setPending({ title, plan, rebuild: build, resolve }));
    } catch (e) {
      setError(e instanceof EngineError ? e.message : `Something went wrong: ${(e as Error).message}`);
      return false;
    }
  }, []);

  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await commitPlan(db, pending.plan, getDataRoot());
      pending.resolve(true);
      setPending(null);
      const action = pending.plan.preview.find((l) => l.action)?.action;
      if (action) setFollowUp(action);
    } catch (e) {
      if (e instanceof StalePreviewError) {
        try {
          const plan = await pending.rebuild();
          setPending({ ...pending, plan, notice: 'Some records changed while you were reviewing. This is the updated preview; nothing was saved yet.' });
        } catch (e2) { setError((e2 as Error).message); pending.resolve(false); setPending(null); }
      } else if (e instanceof EngineError && e.code === 'already-exists') {
        setError('This was already recorded. Nothing was saved twice.'); pending.resolve(false); setPending(null);
      } else {
        setError((e as { code?: string }).code === 'permission-denied' ? 'You do not have permission to do this.' : `Not saved: ${(e as Error).message}`);
        pending.resolve(false); setPending(null);
      }
    } finally { setBusy(false); }
  };
  const cancel = () => { pending?.resolve(false); setPending(null); };

  return (
    <C.Provider value={{ run }}>
      {children}
      {pending && <PreviewSheet title={pending.title} plan={pending.plan} notice={pending.notice} busy={busy} onConfirm={confirm} onCancel={cancel} />}
      {followUp && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label="Suggested adjustment"><div className="sheet">
          <h2 className="sheet-title">Horse-use credit adjustment</h2>
          <p>The correction left this month's board below the horse-use credit already applied. Suggested: return <strong>{formatCents(followUp.amountCents)}</strong> to the owner's horse-use balance.</p>
          <p className="muted small">This is recorded separately, with its reason, in the audit history.</p>
          <div className="sheet-actions">
            <button className="btn btn-quiet" onClick={() => setFollowUp(null)}>Not now</button>
            <button className="btn btn-primary" onClick={() => { const a = followUp; setFollowUp(null); void run('Horse-use adjustment', adjustHorseUseCredit, { accountId: a.accountId, amountCents: a.amountCents, day: todayInBusinessTz(), reason: a.reason }); }}>Review adjustment</button>
          </div>
        </div></div>
      )}
      {error && <div className="toast toast-error" role="alert" onClick={() => setError(null)}>{error}<span className="toast-x">Dismiss</span></div>}
    </C.Provider>
  );
}
export const useCommand = () => useContext(C);
