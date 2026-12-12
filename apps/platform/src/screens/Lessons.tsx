import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { addDoc, collection, doc, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { completeLesson, reverseLessonSettlement, todayInBusinessTz } from '@sce/domain';
import { db } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { useCol } from '../lib/data';
import { useCommand } from '../lib/commands';
import { useAccounts, useCatalog, useHorses, useRiders, type LessonDoc } from '../lib/lookups';
import { addDays, Badge, Card, Empty, Field, Page, prettyDate, Segmented, Select, TextArea } from '../ui/kit';

function weekStart(day: string) { const d = new Date(`${day}T12:00:00Z`); return addDays(day, -((d.getUTCDay() + 6) % 7)); }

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
  const { run } = useCommand();
  const me = useProfile();

  const sorted = [...lessons.data].sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  const days = [...new Set(sorted.map((l) => l.date))];
  const label = (l: LessonDoc) => `${riders.byId[l.riderId]?.name ?? 'Rider'}${l.horseId ? ` on ${horses.byId[l.horseId]?.name ?? 'horse'}` : ''}`;
  const cancel = async (l: LessonDoc & { id: string }) => {
    if (!confirm(`Cancel ${label(l)} on ${prettyDate(l.date)}? No charge is made.`)) return;
    await updateDoc(doc(db, 'lessons', l.id), { status: 'canceled', updatedAt: serverTimestamp(), updatedBy: me.uid });
  };
  const reverse = async (l: LessonDoc & { id: string }) => {
    const reason = prompt('Why is this lesson being corrected? (kept in the audit history)');
    if (!reason?.trim()) return;
    const cancelIt = confirm('Should the lesson be marked canceled? Choose Cancel to put it back on the schedule instead.');
    await run(`Correct lesson: ${label(l)}`, reverseLessonSettlement, { lessonId: l.id, reason, newStatus: cancelIt ? 'canceled' : 'scheduled' });
  };

  return (
    <Page title="Lessons" action={<Link className="btn btn-primary btn-sm" to="/lessons/new">+ Lesson</Link>}>
      <div style={{ marginBottom: 12 }}><Segmented label="View" value={mode} onChange={setMode} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'past', label: 'To complete' }]} /></div>
      {mode !== 'past' && (
        <div className="daynav">
          <button className="btn btn-quiet btn-sm" onClick={() => setDay(addDays(day, mode === 'week' ? -7 : -1))} aria-label="Previous">‹</button>
          <span className="label">{mode === 'week' ? `${prettyDate(from, { month: 'short', day: 'numeric' })} – ${prettyDate(to, { month: 'short', day: 'numeric' })}` : prettyDate(day, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          <button className="btn btn-quiet btn-sm" onClick={() => setDay(addDays(day, mode === 'week' ? 7 : 1))} aria-label="Next">›</button>
          {day !== today && <button className="btn btn-quiet btn-sm" onClick={() => setDay(today)}>Today</button>}
        </div>
      )}
      <Card>
        {sorted.length === 0 ? <Empty>{mode === 'past' ? 'Every past lesson is completed or canceled.' : 'No lessons.'}</Empty> : days.map((d) => (
          <div key={d}>
            {(mode !== 'day') && <h3 className="daygroup">{prettyDate(d)}</h3>}
            <ul className="list">
              {sorted.filter((l) => l.date === d).map((l) => (
                <li key={l.id} className={`status-${l.status}`}>
                  <div className="grow">
                    <div className="title">{label(l)}</div>
                    <div className="sub">{l.time ? `${l.time} · ` : ''}{accounts.byId[l.accountId]?.name}{' '}
                      {l.status === 'completed' && <Badge tone="good">{l.settlement?.type === 'credit' ? 'credit used' : 'charged'}</Badge>}
                      {l.status === 'canceled' && <Badge>canceled</Badge>}
                    </div>
                  </div>
                  {l.status === 'scheduled' && l.date <= today && <button className="btn btn-primary btn-sm" onClick={() => run(`Complete lesson: ${label(l)}`, completeLesson, { lessonId: l.id })}>Complete</button>}
                  {l.status === 'scheduled' && <button className="btn btn-quiet btn-sm" onClick={() => cancel(l)}>Cancel</button>}
                  {l.status === 'completed' && <button className="btn btn-quiet btn-sm" onClick={() => reverse(l)}>Correct</button>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Card>
    </Page>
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
  const [f, setF] = useState({ accountId: '', riderId: '', horseId: '', lessonTypeId: '', date: today, time: '', notes: '' });
  const riders = useRiders(f.accountId || undefined);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value, ...(k === 'accountId' ? { riderId: '' } : {}) }));
  const typeId = f.lessonTypeId || types.usable[0]?.id || '';

  const save = async (e: FormEvent, completeNow: boolean) => {
    e.preventDefault();
    if (!f.accountId || !f.riderId || !typeId) return;
    setBusy(true);
    try {
      const ref = await addDoc(collection(db, 'lessons'), {
        accountId: f.accountId, riderId: f.riderId, horseId: f.horseId || null, lessonTypeId: typeId, date: f.date, time: f.time, notes: f.notes.trim(),
        status: 'scheduled', createdAt: serverTimestamp(), createdBy: me.uid,
      });
      if (completeNow) await run('Complete lesson', completeLesson, { lessonId: ref.id });
      nav(f.date === today ? '/' : '/lessons', { replace: true });
    } finally { setBusy(false); }
  };
  const past = f.date <= today;
  return (
    <Page title="Lesson" back="/lessons">
      <form onSubmit={(e) => save(e, false)}>
        <Card>
          <Select label="Client" value={f.accountId} onChange={set('accountId')} placeholder="Choose a client" options={accounts.active.map((a) => ({ value: a.id, label: a.name }))} required />
          <Select label="Rider" value={f.riderId} onChange={set('riderId')} placeholder={f.accountId ? (riders.data.length ? 'Choose a rider' : 'Add a rider on the client page first') : 'Choose a client first'} options={riders.data.filter((r) => r.active !== false).map((r) => ({ value: r.id, label: r.name }))} required />
          <Select label="Horse" value={f.horseId} onChange={set('horseId')} placeholder="Not set" options={horses.sorted.filter((h) => h.status !== 'archived' && h.lessonUse?.eligible !== false).map((h) => ({ value: h.id, label: `${h.name}${h.classifications?.includes('private') ? ' (private)' : ''}` }))} />
          {types.usable.length > 1 && <Select label="Lesson type" value={typeId} onChange={set('lessonTypeId')} options={types.usable.map((t) => ({ value: t.id, label: t.name }))} />}
          <div className="row2"><Field label="Date" type="date" value={f.date} onChange={set('date')} required /><Field label="Time (optional)" type="time" value={f.time} onChange={set('time')} /></div>
          <TextArea label="Notes" value={f.notes} onChange={set('notes')} maxLength={500} />
        </Card>
        <div className="actions">
          {past && <button type="button" className="btn btn-primary" disabled={busy} onClick={(e) => save(e as unknown as FormEvent, true)}>Save and complete</button>}
          <button className="btn btn-quiet" disabled={busy}>{past ? 'Save as scheduled' : 'Schedule'}</button>
        </div>
      </form>
    </Page>
  );
}
