import { Link } from 'react-router-dom';
import { where } from 'firebase/firestore';
import { addDaysTo, careKindOf, CARE_KIND_LABEL, boardDueDate, careReminders, completeLesson, daysBetween, recordCharges, dueText, formatCents, formatDay, formatTime, invoiceStatus, normalizeBoarding, RECORD_LABELS, todayInBusinessTz, type CareVisit, type HorseRecord, type Invoice } from '@sce/domain';
import { can } from '../lib/auth';
import { HorseAvatar } from '../ui/HorsePortrait';
import { useProfile } from '../lib/auth';
import { useCol, useDocData } from '../lib/data';
import { useCommand } from '../lib/commands';
import { careNextStep } from '../lib/careStatus';
import { useModules } from '../lib/modules';
import { useMoney, useAccounts, useHorses, useRiders, useSummaries, type LessonDoc } from '../lib/lookups';
import { Card, Empty, Money, prettyDate } from '../ui/kit';

const STATUS_TEXT: Record<string, string> = { completed: 'completed', settled: 'completed', canceled: 'canceled', cancelled: 'canceled', noShow: 'no-show', no_show: 'no-show' };

function greeting(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/New_York' }).format(d));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function Today() {
  const me = useProfile();
  const today = todayInBusinessTz();
  const month = today.slice(0, 7);
  const { on } = useModules();
  const { run } = useCommand();
  const accounts = useAccounts();
  const riders = useRiders();
  const horses = useHorses();
  const summaries = useSummaries();
  const lessons = useCol<LessonDoc>('lessons', [where('date', '==', today)], today);
  const pending = useCol<LessonDoc>('lessons', [where('status', '==', 'scheduled'), where('date', '<', today)], `past-${today}`);
  const invoices = useCol<Invoice>('invoices', [where('status', '==', 'finalized')], 'fin');
  const boardRun = useDocData<{ status: string }>(`boardRuns/${month}`);
  const care = useCol<CareVisit>(on('care') ? 'careVisits' : null, [where('status', 'in', ['planned', 'completed'])], 'open');
  const careToday = care.data.filter((v) => v.date === today && !v.completedOn);
  const soon = addDaysTo(today, 14);
  const careSoon = care.data.filter((v) => !v.completedOn && v.status === 'planned' && v.date > today && v.date <= soon).sort((a, b) => a.date.localeCompare(b.date));
  const records = useCol<HorseRecord>(can(me, 'horses') || can(me, 'care') ? 'horseRecords' : null);
  const lateFees = useCol<{ sourceId: string }>(on('boarding') && can(me, 'finance') ? 'charges' : null, [where('sourceType', '==', 'lateFee')], 'late');
  const backups = useDocData<{ lastBackupAt?: string | null; reminderDays?: number }>(me.role === 'owner' ? 'settings/backups' : null);
  const trainers = useDocData<{ trainers?: { id: string; name: string }[] }>('settings/lessons').data?.trainers ?? [];
  const boardPolicy = useDocData<Record<string, unknown>>(on('boarding') ? 'settings/boarding' : null);
  const activeHorses = new Set(horses.data.filter((h) => h.status !== 'archived').map((h) => h.id));
  const reminders = careReminders(records.data, today, 30, activeHorses);
  const withCoggins = new Set(records.data.filter((r) => r.kind === 'coggins').map((r) => r.horseId));
  const noCoggins = records.loading ? 0 : [...activeHorses].filter((hId) => !withCoggins.has(hId)).length;
  const careDue = care.data.filter((v) => v.date < today || (v.completedOn && v.date <= today));

  const backupDue = !!backups.data?.lastBackupAt && daysBetween(backups.data.lastBackupAt, today) >= (backups.data.reminderDays ?? 30);
  const overdue = invoices.data.filter((i) => invoiceStatus(i, today) === 'overdue');
  const policy = normalizeBoarding(boardPolicy.data);
  const feeSource = (invId: string) => invId.replace(/_/g, '-');
  const lateCandidates = on('boarding') && policy.lateFeeEnabled && policy.lateFeeCents > 0
    ? overdue.filter((i) => i.kind === 'board' && daysBetween(i.dueDate, today) > policy.lateFeeGraceDays && !lateFees.data.some((c) => c.sourceId === feeSource(i.id)))
    : [];
  const addLateFee = (i: Invoice & { id: string }) => {
    if (!confirm(`Add a ${formatCents(policy.lateFeeCents)} late fee to ${accounts.byId[i.accountId]?.name ?? 'this client'}? It goes on their next invoice. Nothing is sent.`)) return;
    void run('Add late fee', recordCharges, { accountId: i.accountId, day: today, sourceType: 'lateFee', sourceId: feeSource(i.id), lines: [{ key: 'fee', qty: 1, unitCents: policy.lateFeeCents, category: 'other', description: `Late fee: invoice ${i.number ?? ''} due ${formatDay(i.dueDate, 'medium')}`.replace('  ', ' ') }] });
  };
  const money = useMoney(can(me, 'finance'));
  const owing = Object.entries(money.byAccount).filter(([, p]) => p.unpaidCents > 0).sort((a, b) => b[1].unpaidCents - a[1].unpaidCents);
  const notYet = money.total.unbilledCents + money.total.draftCents;
  const lowCredits = summaries.data.filter((s) => (s.lessonCredits ?? 0) === 1);
  const todays = [...lessons.data].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const first = me.displayName.split(' ')[0];
  const label = (l: LessonDoc) => `${riders.byId[l.riderId]?.name ?? 'Rider'}${l.horseId ? ` on ${horses.byId[l.horseId]?.name ?? 'horse'}` : ''}`;

  return (
    <main className="page">
      <p className="greeting">{greeting()}{first ? `, ${first}` : ''}</p>
      <p className="muted" style={{ marginTop: 0 }}>{prettyDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}</p>

      {on('lessons') && (
        <Card title="Today's lessons" action={<Link className="btn btn-quiet btn-sm" to="/lessons/new">+ Lesson</Link>}>
          {todays.length === 0 ? <Empty>No lessons scheduled today.</Empty> : (
            <ul className="list">
              {todays.map((l) => (
                <li key={l.id} className={`status-${l.status}`}>
                  <div className="grow"><div className="title">{label(l)}</div><div className="sub">{l.time ? `${formatTime(l.time)} · ` : ''}{accounts.byId[l.accountId]?.name}{trainers.length > 1 && l.trainerId ? ` · ${trainers.find((t) => t.id === l.trainerId)?.name ?? ''}` : ''}{l.status !== 'scheduled' ? ` · ${STATUS_TEXT[l.status] ?? l.status}` : ''}</div></div>
                  {l.status === 'scheduled' && <button className="btn btn-primary btn-sm" onClick={() => run(`Complete lesson: ${label(l)}`, completeLesson, { lessonId: l.id })}>Complete</button>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {(pending.data.length > 0 || overdue.length > 0 || lateCandidates.length > 0 || backupDue || careDue.length > 0 || (on('boarding') && boardRun.data?.status !== 'finalized' && !boardRun.loading) || lowCredits.length > 0) && (
        <Card title="Needs attention" className="attention">
          <ul className="list">
            {pending.data.length > 0 && <li><div className="grow"><div className="title">{pending.data.length} past lesson{pending.data.length > 1 ? 's' : ''} not yet completed or canceled</div></div><Link className="btn btn-quiet btn-sm" to="/lessons?view=past">Review</Link></li>}
            {overdue.length > 0 && <li><div className="grow"><div className="title">{money.total.overdueCount || overdue.length} overdue invoice{(money.total.overdueCount || overdue.length) > 1 ? 's' : ''}</div><div className="sub">{formatCents(money.total.overdueCents)} past due</div></div><Link className="btn btn-quiet btn-sm" to="/finances">Open</Link></li>}
            {lateCandidates.map((i) => <li key={`late-${i.id}`}><div className="grow"><div className="title">Late fee suggested: {accounts.byId[i.accountId]?.name ?? 'Client'}</div><div className="sub">Board invoice {i.number} is {daysBetween(i.dueDate, today)} days past due · {formatCents(policy.lateFeeCents)}</div></div><button className="btn btn-quiet btn-sm" onClick={() => addLateFee(i)}>Add fee</button></li>)}
            {on('boarding') && !boardRun.loading && boardRun.data?.status !== 'finalized' && <li><div className="grow"><div className="title">Board for {prettyDate(`${month}-01`, { month: 'long' })} {boardRun.data ? 'is in progress' : 'has not been run'}</div><div className="sub">Due {formatDay(boardDueDate(month, normalizeBoarding(boardPolicy.data)), 'long')}</div></div><Link className="btn btn-quiet btn-sm" to="/boarding/batch">Run</Link></li>}
            {careDue.map((v) => <li key={v.id}><div className="grow"><div className="title">{CARE_KIND_LABEL[careKindOf(v)]} with {v.providerName} ({formatDay(v.date, 'short')})</div><div className="sub">{careNextStep(v, today).label}</div></div><Link className="btn btn-quiet btn-sm" to={`/care/${v.id}`}>Open</Link></li>)}
            {backupDue && <li><div className="grow"><div className="title">Time to download a backup</div><div className="sub">Last one was {formatDay(backups.data!.lastBackupAt!, 'long')}</div></div><Link className="btn btn-quiet btn-sm" to="/settings/backups">Open</Link></li>}
            {lowCredits.map((s) => <li key={s.id}><div className="grow"><div className="title">{accounts.byId[s.id]?.name}: 1 lesson credit left</div></div><Link className="btn btn-quiet btn-sm" to={`/clients/${s.id}`}>Open</Link></li>)}
          </ul>
        </Card>
      )}

      {(reminders.length > 0 || noCoggins > 0) && (
        <Card title="Horse care coming due" action={<Link className="small" to="/horses/health">Health overview</Link>}>
          <ul className="list">{reminders.slice(0, 8).map((r) => {
            const h = horses.byId[r.horseId];
            return <li key={r.recordId}><Link className="rowlink" to={`/horses/${r.horseId}`}>{h && <HorseAvatar h={h} size={40} />}<span className="grow"><span className="title">{h?.name ?? 'Horse'}: {r.kind === 'vaccination' ? r.title : RECORD_LABELS[r.kind]}</span><br /><span className={`sub${r.state === 'overdue' ? ' error-text' : ''}`}>{r.kind === 'coggins' && r.state === 'overdue' ? 'Expired' : dueText(r.nextDue, today)} · {formatDay(r.nextDue, 'short')}</span></span>›</Link></li>;
          })}</ul>
          {reminders.length > 8 && <p className="hint">And {reminders.length - 8} more on the horses' Health pages.</p>}
          {noCoggins > 0 && <p className="small" style={{ marginBottom: 0 }}><Link to="/horses/health">{noCoggins} horse{noCoggins === 1 ? ' has' : 's have'} no Coggins on file</Link></p>}
        </Card>
      )}

      {(careToday.length > 0 || careSoon.length > 0) && (
        <Card title="Barn Care" action={<Link className="small" to="/care">All</Link>}>
          <ul className="list" data-testid="care-upcoming">{[...careToday, ...careSoon].map((v) => {
            const names = [...new Set(v.lines.map((l) => horses.byId[l.horseId]?.name ?? 'Horse'))];
            return <li key={v.id}><Link className="rowlink" to={`/care/${v.id}`}><span className="grow"><span className="title">{CARE_KIND_LABEL[careKindOf(v)]}{v.providerName ? ` · ${v.providerName}` : ''}</span><br /><span className="sub">{v.date === today ? 'Today' : formatDay(v.date, 'weekday')}{v.time ? ` at ${formatTime(v.time)}` : ''} · {names.length > 3 ? `${names.length} horses` : names.join(', ')}</span></span>›</Link></li>;
          })}</ul>
        </Card>
      )}

      <Card title="Quick actions">
        {/* The four things Esther does most; everything else is one tap away (R2-2.5). */}
        <div className="quick quick4">
          {on('lessons') && <Link to="/lessons/new">Lesson</Link>}
          {on('invoices') && <Link to="/clients?action=payment">Payment</Link>}
          {on('invoices') && <Link to="/finances?tab=unbilled">Invoice</Link>}
          {on('care') ? <Link to="/care/new">Barn care</Link> : <Link to="/clients/new">Client</Link>}
        </div>
        <details className="more-actions">
          <summary>More actions</summary>
          <div className="chips">
            {on('lessons') && <Link className="chip" to="/clients?action=package">Package</Link>}
            {on('expenses') && <Link className="chip" to="/finances/expense">Expense</Link>}
            {on('care') && <Link className="chip" to="/clients/new">Client</Link>}
            <Link className="chip" to="/horses/new">Horse</Link>
            {on('boarding') && <Link className="chip" to="/boarding/batch">Monthly board</Link>}
            <Link className="chip" to="/horses/feed-chart">Feed chart</Link>
          </div>
        </details>
      </Card>

      {can(me, 'finance') && <Card title="Unpaid invoices" action={<Link className="small" to="/finances">Finances</Link>}>
        {owing.length === 0 ? <Empty>No unpaid invoices.</Empty> : (
          <ul className="list">
            {owing.slice(0, 6).map(([id, p]) => <li key={id}><Link className="rowlink" to={`/clients/${id}`}><span className="grow">{accounts.byId[id]?.name ?? 'Client'}{p.overdueCents > 0 && <><br /><span className="sub error-text">{formatCents(p.overdueCents)} overdue</span></>}</span><Money c={p.unpaidCents} /></Link></li>)}
            <li className="total-row"><span className="grow"><strong>Total unpaid</strong></span><strong className="num" data-testid="today-unpaid">{formatCents(money.total.unpaidCents)}</strong></li>
          </ul>
        )}
        {notYet > 0 && <p className="small muted" style={{ marginBottom: 0 }}><Link to="/finances?tab=unbilled">Not invoiced yet: <span className="num">{formatCents(notYet)}</span></Link>{money.total.draftCount > 0 ? ` (including ${money.total.draftCount} draft invoice${money.total.draftCount > 1 ? 's' : ''})` : ''}. Not counted as unpaid until invoiced.</p>}
      </Card>}
    </main>
  );
}
