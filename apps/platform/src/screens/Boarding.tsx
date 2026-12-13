import { useState } from 'react';
import { Link } from 'react-router-dom';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { boardDueDate, describeBoardingPolicy, EngineError, formatCents, formatDay, formatMonth, normalizeBoarding, lastDayOfMonth, parseDollars, runBoardForAccount, setBoardRunStatus, todayInBusinessTz, type BoardAssignment } from '@sce/domain';
import { commitPlan, FirestoreReader } from '@sce/data';
import { auth, db } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { newId, useCol, useDocData, type Row, dref, cref, getDataRoot } from '../lib/data';
import { useCommand } from '../lib/commands';
import { useAccounts, useCatalog, useHorses } from '../lib/lookups';
import { Badge, Card, Empty, Field, Page, prettyDate, Select } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';
import { HorsesNav } from './Horses';

type Asg = Row<BoardAssignment & { notes?: string }>;

export function Boarding() {
  const me = useProfile();
  const today = todayInBusinessTz();
  const asg = useCol<BoardAssignment & { notes?: string }>('boardAssignments');
  const horses = useHorses();
  const accounts = useAccounts();
  const types = useCatalog('boardType');
  const [editing, setEditing] = useState<Asg | 'new' | null>(null);
  const active = asg.data.filter((a) => !a.end || a.end >= today).sort((a, b) => (horses.byId[a.horseId]?.name ?? '').localeCompare(horses.byId[b.horseId]?.name ?? ''));
  const ended = asg.data.filter((a) => a.end && a.end < today);
  const rate = (a: BoardAssignment) => (a.rateCentsOverride != null ? `${formatCents(a.rateCentsOverride)} custom` : types.byId[a.boardTypeId]?.name ?? a.boardTypeId);
  return (
    <Page title="Boarding" action={<button className="btn btn-primary btn-sm" onClick={() => setEditing('new')}>+ Boarder</button>}>
      <HorsesNav />
      <Link className="btn btn-secondary btn-block" to="/boarding/batch" style={{ marginBottom: 14 }}>Monthly board billing</Link>
      <Card title="Current boarders">
        {active.length === 0 ? <Empty>No horses boarding yet.</Empty> : <ul className="list">{active.map((a) => (
          <li key={a.id}><div className="grow"><div className="title">{horses.byId[a.horseId]?.name ?? 'Horse'}</div><div className="sub">{accounts.byId[a.accountId]?.name} · {rate(a)}{a.discountCents ? ` · ${formatCents(a.discountCents)} discount` : ''} · since {prettyDate(a.start)}{a.end ? ` · until ${prettyDate(a.end)}` : ''}</div></div><button className="btn btn-quiet btn-sm" onClick={() => setEditing(a)}>Edit</button></li>
        ))}</ul>}
      </Card>
      {ended.length > 0 && <Card title="Past boarders"><ul className="list">{ended.map((a) => <li key={a.id}><span className="grow">{horses.byId[a.horseId]?.name} · ended {prettyDate(a.end!)}</span></li>)}</ul></Card>}
      {editing && <AssignmentSheet uid={me.uid} existing={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

/**
 * Board assignments are terms of service, not money. They are saved inside a
 * command (rules require it, D23) so every change is audited.
 */
function AssignmentSheet({ uid, existing, onClose }: { uid: string; existing: Asg | null; onClose: () => void }) {
  const horses = useHorses();
  const accounts = useAccounts();
  const types = useCatalog('boardType');
  const [f, setF] = useState({
    horseId: existing?.horseId ?? '', accountId: existing?.accountId ?? '', boardTypeId: existing?.rateCentsOverride != null ? 'custom' : existing?.boardTypeId ?? '',
    custom: existing?.rateCentsOverride != null ? (existing.rateCentsOverride / 100).toFixed(2) : '', discount: existing?.discountCents ? (existing.discountCents / 100).toFixed(2) : '',
    start: existing?.start ?? todayInBusinessTz(), end: existing?.end ?? '', notes: existing?.notes ?? '',
  });
  const [err, setErr] = useState<string | null>(null);
  const typeId = f.boardTypeId || types.usable[0]?.id || '';
  const save = async () => {
    setErr(null);
    const owner = horses.byId[f.horseId]?.ownerAccountId;
    const data = {
      horseId: f.horseId, accountId: f.accountId || owner || '', boardTypeId: typeId === 'custom' ? 'custom' : typeId,
      rateCentsOverride: typeId === 'custom' ? parseDollars(f.custom) : null, discountCents: f.discount ? parseDollars(f.discount) : null,
      start: f.start, end: f.end || null, addOns: existing?.addOns ?? [], notes: f.notes.trim(),
    };
    if (!data.horseId || !data.accountId) { setErr('Choose the horse and who is billed.'); return; }
    const cid = newId();
    const { writeBatch } = await import('firebase/firestore');
    const b = writeBatch(db);
    b.set(dref('commands', cid), { type: existing ? 'editBoardAssignment' : 'addBoardAssignment', actorUid: uid, at: serverTimestamp(), reads: 0, summary: `${horses.byId[data.horseId]?.name}: board terms` });
    b.set(dref('auditLog', cid), { actorUid: uid, at: serverTimestamp(), action: existing ? 'editBoardAssignment' : 'addBoardAssignment', summary: JSON.stringify(data).slice(0, 500) });
    if (existing) b.update(dref('boardAssignments', existing.id), { ...data, commandId: cid, updatedAt: serverTimestamp(), updatedBy: uid });
    else b.set(doc(cref('boardAssignments')), { ...data, commandId: cid, createdAt: serverTimestamp(), createdBy: uid });
    try { await b.commit(); onClose(); } catch (e) { setErr(`Not saved: ${(e as Error).message}`); }
  };
  return (
    <FormSheet title={existing ? 'Edit board' : 'Add a boarder'} submitLabel="Save" onClose={onClose} onSubmit={save}>
      <Select label="Horse" value={f.horseId} onChange={(e) => setF({ ...f, horseId: e.target.value, accountId: f.accountId || horses.byId[e.target.value]?.ownerAccountId || '' })} placeholder="Choose a horse" options={horses.sorted.map((h) => ({ value: h.id, label: h.name }))} required />
      <Select label="Billed to" value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })} placeholder="Choose a client" options={accounts.active.map((a) => ({ value: a.id, label: a.name }))} required />
      <Select label="Board type" value={typeId} onChange={(e) => setF({ ...f, boardTypeId: e.target.value })} options={[...types.usable.map((t) => ({ value: t.id, label: t.name })), { value: 'custom', label: 'Custom rate' }]} />
      {typeId === 'custom' && <Field label="Monthly rate" inputMode="decimal" value={f.custom} onChange={(e) => setF({ ...f, custom: e.target.value })} required />}
      <Field label="Monthly discount (optional)" inputMode="decimal" value={f.discount} onChange={(e) => setF({ ...f, discount: e.target.value })} placeholder="0.00" />
      <div className="row2"><Field label="Start" type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} required /><Field label="End (optional)" type="date" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></div>
      <p className="hint">Changes affect board not yet billed. Months already billed are corrected from the client's board charges.</p>
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

export function BoardBatch() {
  const today = todayInBusinessTz();
  const [month, setMonth] = useState(today.slice(0, 7));
  const asg = useCol<BoardAssignment>('boardAssignments');
  const accounts = useAccounts();
  const run = useDocData<{ status: string; convention?: { timing?: string; dueDay?: number | 'last'; dueRule?: string; prorationEnabled?: boolean } }>(`boardRuns/${month}`);
  const settingsPolicy = normalizeBoarding(useDocData<Record<string, unknown>>('settings/boarding').data);
  const rc = run.data?.convention;
  const policy = rc?.timing || rc?.dueRule ? normalizeBoarding({ ...settingsPolicy, timing: rc.timing ?? 'during', dueDay: rc.dueDay ?? 'last', prorationEnabled: rc.prorationEnabled ?? settingsPolicy.prorationEnabled }) : settingsPolicy;
  const progress = useCol<{ status: string; invoiceIds: string[]; supplemental?: boolean }>(`boardRuns/${month}/accounts`, [], month);
  const { run: runCmd } = useCommand();
  const [batch, setBatch] = useState<{ done: number; total: number; log: string[] } | null>(null);
  const first = `${month}-01`, last = lastDayOfMonth(month);
  const accountIds = [...new Set(asg.data.filter((a) => a.start <= last && (!a.end || a.end >= first)).map((a) => a.accountId))].sort((a, b) => (accounts.byId[a]?.name ?? '').localeCompare(accounts.byId[b]?.name ?? ''));
  const done = new Set(progress.data.map((p) => p.id));

  /** One account per transaction, so an interruption can be resumed (B6, D34). */
  const runAll = async () => {
    const todo = accountIds.filter((a) => !done.has(a));
    const log: string[] = [];
    setBatch({ done: 0, total: todo.length, log });
    for (const [i, accountId] of todo.entries()) {
      try {
        const plan = await runBoardForAccount({ reader: new FirestoreReader(db, getDataRoot()), commandId: newId(), actorUid: auth.currentUser!.uid, today }, { month, accountId });
        await commitPlan(db, plan, getDataRoot());
        log.push(`${accounts.byId[accountId]?.name}: drafted ${formatCents(plan.effects.receivableCents)}`);
      } catch (e) {
        log.push(`${accounts.byId[accountId]?.name}: ${e instanceof EngineError ? e.message : 'not done, try again'}`);
      }
      setBatch({ done: i + 1, total: todo.length, log: [...log] });
    }
  };

  return (
    <Page title="Monthly board" back="/boarding">
      <Card>
        <Field label="Billing month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <p className="hint">Board for {formatMonth(month)} is due {formatDay(boardDueDate(month, policy), 'long')} ({describeBoardingPolicy(policy).replace(/^Due /, '').toLowerCase()}{rc ? ', as set when this month was first run' : ''}). Running again never adds the same charge twice. Horse-use credits are applied automatically and never take a bill below $0.</p>
        {run.data?.status === 'finalized' && <p className="notice">This month is finalized. Running it again only bills boarders who are new or changed since then.</p>}
      </Card>
      <Card title={`Accounts (${accountIds.length})`} action={accountIds.some((a) => !done.has(a)) && <button className="btn btn-primary btn-sm" onClick={runAll} disabled={!!batch && batch.done < batch.total}>Draft all remaining</button>}>
        {accountIds.length === 0 ? <Empty>No boarders this month.</Empty> : (
          <ul className="list">{accountIds.map((a) => (
            <li key={a}><span className="grow">{accounts.byId[a]?.name ?? a}</span>
              {done.has(a) ? <Badge tone="good">drafted</Badge> : <button className="btn btn-quiet btn-sm" onClick={() => runCmd(`Board ${month}: ${accounts.byId[a]?.name}`, runBoardForAccount, { month, accountId: a })}>Review</button>}
            </li>
          ))}</ul>
        )}
        {batch && <div className="notice" style={{ marginTop: 10 }}><strong>{batch.done} of {batch.total} done</strong>{batch.log.map((l, i) => <div key={i} className="small">{l}</div>)}</div>}
      </Card>
      <div className="actions">
        <Link className="btn btn-quiet" to="/finances">Review and finalize invoices</Link>
        {run.data?.status !== 'finalized' && progress.data.length > 0 && <button className="btn btn-secondary" onClick={() => runCmd(`Finalize board for ${month}`, setBoardRunStatus, { month, status: 'finalized' })}>Mark month finalized</button>}
      </div>
    </Page>
  );
}

