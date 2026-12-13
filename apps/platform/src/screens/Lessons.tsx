import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { addDoc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { completeLesson, describeSeries, formatCents, formatDay, formatTime, reverseLessonSettlement, todayInBusinessTz, weekdayOf, WEEKDAYS, lessonClashes, seriesDates, addDaysTo, SERIES_WINDOW_DAYS, type LessonClash, type LessonSeries, type ScheduledLessonLike } from '@sce/domain';
import { can, useProfile } from '../lib/auth';
import { useCol, useDocData, dref, cref, type Row } from '../lib/data';
import { useCommand } from '../lib/commands';
import { useUnsavedWarning } from '../lib/unsaved';
import { changeFuture, changeOne, createSeries, endSeries, topUpSeries } from '../lib/series';
import { useAccounts, useCatalog, useHorses, useRiders, type LessonDoc } from '../lib/lookups';
import { addDays, Badge, Card, Empty, Field, Page, Segmented, Select, TextArea } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';
import { toast } from '../ui/toast';

function weekStart(day: string) { const d = new Date(`${day}T12:00:00Z`); return addDays(day, -((d.getUTCDay() + 6) % 7)); }
type Trainer = { id: string; name: string };
export function useTrainers(): Trainer[] {
  const s = useDocData<{ trainers?: Trainer[] }>('settings/lessons');
  return s.data?.trainers ?? [];
}
type Rate = { priceVersions: { effective: string; cents: number }[] };
function useLessonPrices(): Record<string, number> {
  const me = useProfile();
  const rates = useCol<Rate>(can(me, 'finance') ? 'catalogRates' : null);
  const t = todayInBusinessTz();
  return Object.fromEntries(rates.data.map((r) => [r.id, [...(r.priceVersions ?? [])].filter((v) => v.effective <= t).sort((a, b) => b.effective.localeCompare(a.effective))[0]?.cents ?? 0]));
}
let toppedUp = false;   // once per app session

export function Lessons() {
  const today = todayInBusinessTz();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'day' | 'week' | 'past'>(params.get('view') === 'past' ? 'past' : 'day');
  const [day, setDay] = useState(today);
  const from = mode === 'week' ? weekStart(day) : day;
  const to = mode === 'week' ? addDays(from, 6) : day;
  const lessons = useCol<LessonDoc>('lessons', mode === 'past' ? [where('status', '==', 'scheduled'), where('date', '<', today)] : [where('date', '>=', from), where('date', '<=', to)], `${mode}-${from}-${to}`);
  const accounts = useAccounts();
  const riders = useRiders();
  const horses = useHorses();
  const types = useCatalog('lessonType');
  const trainers = useTrainers();
  const { run } = useCommand();
  const me = useProfile();
  const [open, setOpen] = useState<Row<LessonDoc> | null>(null);
  useEffect(() => { if (!toppedUp && can(me, 'lessons')) { toppedUp = true; void topUpSeries(me.uid).catch(() => { toppedUp = false; }); } }, [me]);

  const [who, setWho] = useState(() => sessionStorage.getItem('lessons.trainer') ?? '');
  const pickWho = (v: string) => { setWho(v); sessionStorage.setItem('lessons.trainer', v); };
  const visible = lessons.data.filter((l) => !l.seriesRemoved && (!who || trainers.length < 2 || (who === 'none' ? !l.trainerId : l.trainerId === who)));
  const sorted = [...visible].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  const days = [...new Set(sorted.map((l) => l.date))];
  const label = (l: LessonDoc) => `${riders.byId[l.riderId]?.name ?? 'Rider'}${l.horseId ? ` on ${horses.byId[l.horseId]?.name ?? 'horse'}` : ''}`;
  const typeName = (id: string) => (types.data.length > 1 ? types.byId[id]?.name : '');
  const trainerName = (id?: string | null) => (id ? trainers.find((t) => t.id === id)?.name : '');

  return (
    <Page title="Lessons" action={<Link className="btn btn-primary btn-sm" to="/lessons/new">+ Lesson</Link>}>
      <div style={{ marginBottom: 12 }}><Segmented label="View" value={mode} onChange={setMode} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'past', label: 'To complete' }]} /></div>
      {trainers.length > 1 && (
        <div className="chips" role="group" aria-label="Trainer" style={{ marginBottom: 12 }}>
          {[{ id: '', name: 'Everyone' }, ...trainers].map((t) => <button key={t.id} type="button" className={`chip${who === t.id ? ' on' : ''}`} aria-pressed={who === t.id} onClick={() => pickWho(t.id)}>{t.name}</button>)}
        </div>
      )}
      {mode !== 'past' && (
        <div className="daynav">
          <button className="btn btn-quiet btn-sm" onClick={() => setDay(addDays(day, mode === 'week' ? -7 : -1))} aria-label="Previous">‹</button>
          <span className="label">{mode === 'week' ? `${formatDay(from, 'short')} – ${formatDay(to, 'short')}` : formatDay(day, 'full').replace(/, \d{4}$/, '')}</span>
          <button className="btn btn-quiet btn-sm" onClick={() => setDay(addDays(day, mode === 'week' ? 7 : 1))} aria-label="Next">›</button>
          {day !== today && <button className="btn btn-quiet btn-sm" onClick={() => setDay(today)}>Today</button>}
        </div>
      )}
      <Card>
        {sorted.length === 0 ? <Empty>{mode === 'past' ? 'Every past lesson is completed or canceled.' : 'No lessons.'}</Empty> : days.map((d) => (
          <div key={d}>
            {(mode !== 'day') && <h3 className="daygroup">{formatDay(d, 'weekday')}</h3>}
            <ul className="list">
              {sorted.filter((l) => l.date === d).map((l) => (
                <li key={l.id} className={`status-${l.status}`}>
                  <button className="rowlink linkish-row grow" onClick={() => setOpen(l)} aria-label={`${label(l)}, ${l.time ? formatTime(l.time) : 'no time set'}`}>
                    <span className="lesson-time">{l.time ? formatTime(l.time) : '—'}</span>
                    <span className="grow">
                      <span className="title">{label(l)}{l.seriesId && <span className="repeat" title="Repeats" aria-label="repeating lesson"> ↻</span>}</span><br />
                      <span className="sub">{[accounts.byId[l.accountId]?.name, typeName(l.lessonTypeId), trainerName(l.trainerId)].filter(Boolean).join(' · ')}{' '}
                        {l.status === 'completed' && <Badge tone="good">{l.settlement?.type === 'credit' ? 'credit used' : 'charged'}</Badge>}
                        {l.status === 'canceled' && <Badge>canceled</Badge>}
                      </span>
                    </span>
                  </button>
                  {l.status === 'scheduled' && l.date <= today && <button className="btn btn-primary btn-sm" onClick={() => run(`Complete lesson: ${label(l)}`, completeLesson, { lessonId: l.id })}>Complete</button>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card>
      {open && <LessonSheet l={open} label={label(open)} onClose={() => setOpen(null)} onComplete={() => { void run(`Complete lesson: ${label(open)}`, completeLesson, { lessonId: open.id }); setOpen(null); }}
        onCorrect={async () => {
          const reason = prompt('Why is this lesson being corrected? (kept in the history)');
          if (!reason?.trim()) return;
          const cancelIt = confirm('Mark the lesson canceled? Choose Cancel to put it back on the schedule instead.');
          setOpen(null);
          await run(`Correct lesson: ${label(open)}`, reverseLessonSettlement, { lessonId: open.id, reason, newStatus: cancelIt ? 'canceled' : 'scheduled' });
        }} />}
    </Page>
  );
}

/** One lesson: complete, cancel, change it, or (for a series) change future lessons or end the series. */
function LessonSheet({ l, label, onClose, onComplete, onCorrect }: { l: Row<LessonDoc>; label: string; onClose: () => void; onComplete: () => void; onCorrect: () => void }) {
  const me = useProfile();
  const today = todayInBusinessTz();
  const horses = useHorses();
  const trainers = useTrainers();
  const series = useDocData<LessonSeries>(l.seriesId ? `lessonSeries/${l.seriesId}` : null);
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [scope, setScope] = useState<'one' | 'future'>('one');
  const [f, setF] = useState({ date: l.date, time: l.time ?? '', horseId: l.horseId ?? '', trainerId: l.trainerId ?? '' });
  const [err, setErr] = useState<string | null>(null);
  const scheduled = l.status === 'scheduled';
  const s = series.data;
  const save = async () => {
    try {
      if (scope === 'future' && s && l.seriesId) {
        const r = await changeFuture(l.seriesId, s, l.date, { time: f.time, weekday: weekdayOf(f.date), horseId: f.horseId || null, trainerId: f.trainerId || null }, me.uid);
        toast(`Future lessons updated (${r.count} scheduled)`);
      } else if (l.seriesId) {
        await changeOne(l.id, { date: f.date, time: f.time, horseId: f.horseId || null, trainerId: f.trainerId || null }, me.uid);
        toast('This lesson was changed');
      } else {
        await updateDoc(dref('lessons', l.id), { date: f.date, time: f.time, horseId: f.horseId || null, trainerId: f.trainerId || null, updatedAt: serverTimestamp(), updatedBy: me.uid });
        toast('Lesson changed');
      }
      onClose();
    } catch (e) { setErr((e as Error).message); }
  };
  if (mode === 'edit') return (
    <FormSheet title="Change lesson" submitLabel="Save" onClose={() => setMode('view')} onSubmit={save}>
      {l.seriesId && s && <div className="field"><span className="field-label">Change</span><Segmented label="Change which lessons" value={scope} onChange={setScope} options={[{ value: 'one', label: 'Only this lesson' }, { value: 'future', label: 'This and future lessons' }]} /></div>}
      <div className="row2"><Field label={scope === 'future' ? 'New day (from this lesson on)' : 'Date'} type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /><Field label="Time" type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></div>
      {scope === 'future' && <p className="hint" style={{ marginTop: -6 }}>Repeats every {WEEKDAYS[weekdayOf(f.date)]}. Completed lessons and lessons you changed on their own are kept as they are.</p>}
      <Select label="Horse" value={f.horseId} onChange={(e) => setF({ ...f, horseId: e.target.value })} placeholder="Not set" options={horses.sorted.filter((h) => h.status !== 'archived' && h.lessonUse?.eligible !== false).map((h) => ({ value: h.id, label: h.name }))} />
      {trainers.length > 0 && <Select label="Trainer" value={f.trainerId} onChange={(e) => setF({ ...f, trainerId: e.target.value })} placeholder="Not set" options={trainers.map((t) => ({ value: t.id, label: t.name }))} />}
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2 className="sheet-title">{label}</h2>
        <p style={{ marginTop: 0 }}>{formatDay(l.date, 'full')}{l.time ? ` at ${formatTime(l.time)}` : ''}</p>
        {s && <p className="small muted" style={{ marginTop: -6 }}>↻ {describeSeries(s, formatTime)}{s.end ? `, until ${formatDay(s.end)}` : ''}{l.seriesException ? ' · this lesson was changed on its own' : ''}</p>}
        {l.notes && <p className="small">{l.notes}</p>}
        <div className="sheet-list">
          {scheduled && l.date <= today && <button className="btn btn-primary btn-block" onClick={onComplete}>Complete lesson</button>}
          {scheduled && <button className="btn btn-quiet btn-block" onClick={() => setMode('edit')}>Change lesson</button>}
          {scheduled && <button className="btn btn-quiet btn-block" onClick={async () => {
            if (!confirm(`Cancel ${label} on ${formatDay(l.date)}? No charge is made.`)) return;
            await updateDoc(dref('lessons', l.id), { status: 'canceled', ...(l.seriesId ? { seriesException: true } : {}), updatedAt: serverTimestamp(), updatedBy: me.uid });
            toast('Lesson canceled. No charge was made.'); onClose();
          }}>Cancel this lesson only</button>}
          {s && s.status === 'active' && <button className="btn btn-danger btn-block" onClick={async () => {
            const endOn = addDays(l.date, -1);
            if (!confirm(`End this repeating lesson? ${label} will not be scheduled from ${formatDay(l.date)} on. Completed lessons and charges are not changed.`)) return;
            const n = await endSeries(l.seriesId!, endOn < s.start ? s.start : endOn, me.uid);
            toast(`Repeating lesson ended${n ? `; ${n} upcoming lesson${n > 1 ? 's' : ''} removed` : ''}`); onClose();
          }}>End the repeating lesson</button>}
          {l.status === 'completed' && <button className="btn btn-quiet btn-block" onClick={onCorrect}>Correct this lesson</button>}
        </div>
        <div className="sheet-actions"><button className="btn btn-quiet" onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}

const CLASH_TITLE = { duplicate: 'Already scheduled', rider: 'Rider already busy', horse: 'Horse already booked', trainer: 'Trainer already teaching' } as const;

function ClashNotice({ list, riderName, horses, trainers, accounts, busy, onAnyway, onCancel }: {
  list: LessonClash[]; riderName: string; horses: { id: string; name: string }[]; trainers: { id: string; name: string }[]; accounts: { id: string; name: string }[];
  busy: boolean; onAnyway: (e: MouseEvent) => void; onCancel: () => void;
}) {
  const at = (c: LessonClash) => `${formatDay(c.date, 'weekday')}${c.existing.time ? ` at ${formatTime(c.existing.time)}` : ''}`;
  const who = (c: LessonClash) => accounts.find((a) => a.id === (c.existing as { accountId?: string }).accountId)?.name ?? 'another client';
  const line = (c: LessonClash) => {
    if (c.kind === 'duplicate') return `${riderName} already has a lesson ${at(c)}.`;
    if (c.kind === 'rider') return `${riderName} has another lesson ${at(c)}.`;
    if (c.kind === 'horse') return `${horses.find((h) => h.id === c.existing.horseId)?.name ?? 'This horse'} is in ${who(c)}'s lesson ${at(c)}.`;
    return `${trainers.find((t) => t.id === c.existing.trainerId)?.name ?? 'The trainer'} is teaching ${who(c)} ${at(c)}. That's fine for a group lesson.`;
  };
  const dup = list.some((c) => c.kind === 'duplicate');
  const shown = list.slice(0, 4);
  return (
    <div className="notice clash" role="alert" data-testid="lesson-clash">
      <strong>{dup ? 'This looks like a duplicate' : 'Check the schedule'}</strong>
      <ul>{shown.map((c, i) => <li key={i}><span className="badge-ish">{CLASH_TITLE[c.kind]}</span> {line(c)}</li>)}</ul>
      {list.length > shown.length && <p className="hint">And {list.length - shown.length} more on later dates.</p>}
      <div className="actions" style={{ marginTop: 8 }}>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Change the lesson</button>
        <button type="button" className="btn btn-quiet" disabled={busy} onClick={onAnyway}>{dup ? 'Schedule it anyway' : 'Schedule anyway'}</button>
      </div>
    </div>
  );
}

export function LessonForm() {
  const nav = useNavigate();
  const me = useProfile();
  const today = todayInBusinessTz();
  const { run } = useCommand();
  const accounts = useAccounts();
  const horses = useHorses();
  const types = useCatalog('lessonType');
  const trainers = useTrainers();
  const prices = useLessonPrices();
  const defaults = useDocData<{ defaultLessonTypeId?: string }>('settings/lessons');
  const [f, setF] = useState({ accountId: '', riderId: '', horseId: '', lessonTypeId: '', trainerId: '', date: today, time: '', notes: '', repeat: 'none' as 'none' | '1' | '2', until: '' });
  const riders = useRiders(f.accountId || undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const done = useRef(false);
  useUnsavedWarning(!done.current && !!(f.accountId || f.notes));
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value, ...(k === 'accountId' ? { riderId: '' } : {}) }));
  const typeId = f.lessonTypeId || (defaults.data?.defaultLessonTypeId && types.usable.some((t) => t.id === defaults.data!.defaultLessonTypeId) ? defaults.data.defaultLessonTypeId : types.usable[0]?.id) || '';
  const trainerId = f.trainerId || (trainers.length === 1 ? trainers[0]!.id : '');
  // Choose the only rider automatically.
  useEffect(() => { if (f.accountId && !f.riderId) { const act = riders.data.filter((r) => r.active !== false); if (act.length === 1) setF((s) => ({ ...s, riderId: act[0]!.id })); } }, [riders.data, f.accountId, f.riderId]);

  // Checked before saving: duplicates and overlaps (R2-7). Esther can still schedule on purpose.
  const [clashes, setClashes] = useState<{ sig: string; list: LessonClash[]; completeNow: boolean } | null>(null);
  const sig = JSON.stringify([f.accountId, f.riderId, f.horseId, trainerId, f.date, f.time, f.repeat, f.until]);
  const checkClashes = async (): Promise<LessonClash[]> => {
    const one: ScheduledLessonLike = { date: f.date, time: f.time, riderId: f.riderId, horseId: f.horseId || null, trainerId: trainerId || null };
    let dates = [f.date];
    if (f.repeat !== 'none') {
      const from = today > f.date ? today : f.date;
      dates = seriesDates({ weekday: weekdayOf(f.date), intervalWeeks: f.repeat === '2' ? 2 : 1, start: f.date, end: f.until || null }, from, addDaysTo(from, SERIES_WINDOW_DAYS));
      if (!dates.length) return [];
    }
    const snap = await getDocs(query(cref('lessons'), where('date', '>=', dates[0]!), where('date', '<=', dates[dates.length - 1]!)));
    const existing = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ScheduledLessonLike, 'id'>) }));
    return lessonClashes(dates.map((date) => ({ ...one, date })), existing);
  };

  const save = async (e: FormEvent, completeNow: boolean, anyway = false) => {
    e.preventDefault();
    setErr(null);
    if (!f.accountId || !f.riderId || !typeId) { setErr('Choose a client, a rider and a lesson type.'); return; }
    if (f.repeat !== 'none' && !f.time) { setErr('Repeating lessons need a time.'); return; }
    if (f.repeat !== 'none' && f.until && f.until < f.date) { setErr('The last date must be after the first lesson.'); return; }
    setBusy(true);
    try {
      if (!(anyway && clashes?.sig === sig)) {
        const list = await checkClashes();
        if (list.length) { setClashes({ sig, list, completeNow }); setBusy(false); return; }
      }
      if (f.repeat !== 'none') {
        const r = await createSeries({ accountId: f.accountId, riderId: f.riderId, horseId: f.horseId || null, lessonTypeId: typeId, trainerId: trainerId || null, weekday: weekdayOf(f.date), time: f.time, intervalWeeks: f.repeat === '2' ? 2 : 1, start: f.date, end: f.until || null, notes: f.notes.trim(), status: 'active' }, me.uid);
        done.current = true;
        toast(`Repeating lesson set up: ${r.count} lesson${r.count === 1 ? '' : 's'} scheduled`);
        nav('/lessons', { replace: true });
        return;
      }
      const ref = await addDoc(cref('lessons'), {
        accountId: f.accountId, riderId: f.riderId, horseId: f.horseId || null, lessonTypeId: typeId, trainerId: trainerId || null, date: f.date, time: f.time, notes: f.notes.trim(),
        status: 'scheduled', createdAt: serverTimestamp(), createdBy: me.uid,
      });
      done.current = true;
      if (completeNow) await run('Complete lesson', completeLesson, { lessonId: ref.id });
      else toast(`Lesson scheduled for ${formatDay(f.date, 'weekday')}${f.time ? ` at ${formatTime(f.time)}` : ''}`);
      nav(f.date === today ? '/' : '/lessons', { replace: true });
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const past = f.date <= today && f.repeat === 'none';
  const price = prices[typeId];
  return (
    <Page title="New lesson" back="/lessons">
      <form onSubmit={(e) => save(e, false)}>
        <Card>
          <Select label="Client" value={f.accountId} onChange={set('accountId')} placeholder="Choose a client" options={accounts.active.map((a) => ({ value: a.id, label: a.name }))} required />
          <Select label="Rider" value={f.riderId} onChange={set('riderId')} placeholder={f.accountId ? (riders.data.length ? 'Choose a rider' : 'Add a rider on the client page first') : 'Choose a client first'} options={riders.data.filter((r) => r.active !== false).map((r) => ({ value: r.id, label: r.name }))} required />
          <Select label="Horse" value={f.horseId} onChange={set('horseId')} placeholder="Not set" options={horses.sorted.filter((h) => h.status !== 'archived' && h.lessonUse?.eligible !== false).map((h) => ({ value: h.id, label: `${h.name}${h.classifications?.includes('private') ? ' (privately owned)' : ''}` }))} />
          {types.usable.length === 0 ? (
            <p className="notice">No lesson types yet. <Link to="/settings/services">Add one in Services &amp; Pricing</Link>.</p>
          ) : (
            <div className="field"><span className="field-label">Lesson type</span>
              <div className="type-pick" role="radiogroup" aria-label="Lesson type">{types.usable.map((t) => (
                <button type="button" key={t.id} role="radio" aria-checked={typeId === t.id} className={typeId === t.id ? 'on' : ''} onClick={() => setF({ ...f, lessonTypeId: t.id })}>
                  <span className="title">{t.name}</span>{prices[t.id] != null && <span className="sub num">{formatCents(prices[t.id]!)}</span>}
                </button>))}</div>
            </div>
          )}
          {price != null && price > 0 && <p className="hint" style={{ marginTop: -4 }}>{formatCents(price)} when completed, unless the client has a package credit. Nothing is charged until then.</p>}
          {trainers.length > 0
            ? <Select label="Trainer" value={trainerId} onChange={set('trainerId')} placeholder="Choose a trainer" options={trainers.map((t) => ({ value: t.id, label: t.name }))} />
            : <p className="hint">Trainer: you. <Link to="/settings/lessons">Add trainers</Link> to choose who teaches each lesson.</p>}
          <div className="row2"><Field label="Date" type="date" value={f.date} onChange={set('date')} required /><Field label={f.repeat !== 'none' ? 'Time' : 'Time (optional)'} type="time" value={f.time} onChange={set('time')} required={f.repeat !== 'none'} /></div>
          <div className="field"><span className="field-label">Repeat</span><Segmented label="Repeat" value={f.repeat} onChange={(v) => setF({ ...f, repeat: v })} options={[{ value: 'none', label: 'Once' }, { value: '1', label: 'Every week' }, { value: '2', label: 'Every 2 weeks' }]} /></div>
          {f.repeat !== 'none' && <>
            <Field label="Last lesson (optional)" type="date" value={f.until} onChange={set('until')} min={f.date} hint={`Every ${f.repeat === '2' ? 'other ' : ''}${WEEKDAYS[weekdayOf(f.date)]}${f.time ? ` at ${formatTime(f.time)}` : ''}. The next eight weeks are put on the schedule and more are added as time goes on. Each lesson is charged only when completed.`} />
          </>}
          <TextArea label="Notes" value={f.notes} onChange={set('notes')} maxLength={500} />
        </Card>
        {err && <p className="notice" role="alert">{err}</p>}
        {clashes && clashes.sig === sig && <ClashNotice list={clashes.list} riderName={riders.data.find((r) => r.id === f.riderId)?.name ?? 'This rider'} horses={horses.sorted} trainers={trainers} accounts={accounts.active} busy={busy}
          onAnyway={(e) => save(e as unknown as FormEvent, clashes.completeNow, true)} onCancel={() => setClashes(null)} />}
        <div className="actions">
          {past && <button type="button" className="btn btn-primary" disabled={busy} onClick={(e) => save(e as unknown as FormEvent, true)}>Save and complete</button>}
          <button className={past ? 'btn btn-quiet' : 'btn btn-primary'} disabled={busy}>{f.repeat !== 'none' ? 'Set up repeating lesson' : past ? 'Save as scheduled' : 'Schedule'}</button>
        </div>
      </form>
    </Page>
  );
}
