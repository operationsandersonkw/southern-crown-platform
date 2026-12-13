import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, serverTimestamp, writeBatch, updateDoc } from 'firebase/firestore';
import { boardDueDate, describeBoardingPolicy, formatCents, formatDay, normalizeBoarding, ordinal, parseDollars, todayInBusinessTz } from '@sce/domain';
import { db, isTrustedDevice, setTrustedDevice } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { useCol, useDocData, dref, cref } from '../lib/data';
import { useUnsavedWarning } from '../lib/unsaved';
import { Card, Empty, Field, Page, Segmented } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';
import { toast } from '../ui/toast';
import { BUILD } from '../lib/appUpdate';

/**
 * Settings (Assignment B). Every setting has exactly one home:
 *  My barn → settings/businessProfile · Lessons → settings/lessons · Boarding → settings/boarding
 *  Horse care → settings/horseCare · Billing → settings/invoicing + settings/finance (horse-use, start date)
 *  Brand → settings/brand · Backups → settings/backups
 * Prices live in Services I offer (versioned, never edited in place).
 */

type Opt = { value: string; label: string; hint?: string };
type Docs = Record<string, Record<string, unknown>>;
type FieldSpec = {
  doc: string; key: string; label: string; hint?: string;
  type: 'text' | 'textarea' | 'toggle' | 'money' | 'number' | 'choice' | 'select' | 'color' | 'date' | 'payments' | 'names';
  options?: Opt[]; min?: number; max?: number; suffix?: string; placeholder?: string;
  showIf?: (v: Docs) => boolean;
};
type Group = { title?: string; intro?: string; fields: FieldSpec[] };
type Section = { id: string; title: string; summary: string; docs: string[]; financial?: boolean; groups: Group[]; extra?: 'boarding' | 'billing' | 'lessons' };

const DUE_DAYS: Opt[] = [{ value: 'last', label: 'Last day of the month' }, ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `The ${ordinal(i + 1)}${i + 1 > 28 ? ' (last day in shorter months)' : ''}` }))];

const SECTIONS: Section[] = [
  {
    id: 'barn', title: 'My barn', summary: 'Barn name, address, contact details and hours', docs: ['businessProfile'],
    groups: [{ fields: [
      { doc: 'businessProfile', key: 'displayName', type: 'text', label: 'Barn name', hint: 'Shown in the app, on invoices and on the website.' },
      { doc: 'businessProfile', key: 'legalName', type: 'text', label: 'Legal business name', hint: 'Private. Printed on invoices once you fill it in.' },
      { doc: 'businessProfile', key: 'phone', type: 'text', label: 'Phone' },
      { doc: 'businessProfile', key: 'email', type: 'text', label: 'Email' },
      { doc: 'businessProfile', key: 'hours', type: 'text', label: 'Hours', placeholder: 'By appointment' },
    ] }, { title: 'Address', intro: 'Your street address stays private unless you choose to show it.', fields: [
      { doc: 'businessProfile', key: 'street', type: 'text', label: 'Street address', placeholder: '123 Barn Road' },
      { doc: 'businessProfile', key: 'mailingCity', type: 'text', label: 'Town, state and ZIP', placeholder: 'Senoia, GA 30276' },
      { doc: 'businessProfile', key: 'city', type: 'text', label: 'Town shown to the public', placeholder: 'Senoia, GA', hint: 'Used on the website and, unless you print the full address, on invoices.' },
      { doc: 'businessProfile', key: 'printAddressOnInvoices', type: 'toggle', label: 'Print the full address on invoices and statements' },
      { doc: 'businessProfile', key: 'showStreetAddress', type: 'toggle', label: 'Show the street address on the website', hint: 'Off shows only the town.' },
    ] }],
  },
  {
    id: 'lessons', title: 'Lessons & packages', summary: 'Default lesson, package credits, cancellations', docs: ['lessons'], financial: true, extra: 'lessons',
    groups: [{ fields: [
      { doc: 'lessons', key: 'defaultLessonTypeId', type: 'select', label: 'Default lesson type', hint: 'Pre-selected when you schedule a lesson.' },
      { doc: 'lessons', key: 'trainers', type: 'names', label: 'Trainers', hint: 'Choose a trainer for each lesson. Leave empty if you teach every lesson yourself.' },
      { doc: 'lessons', key: 'retroDefault', type: 'choice', label: 'When a package is bought after unpaid lessons', options: [
        { value: 'retro', label: 'Use the package for those lessons first', hint: 'Unpaid lessons are paid from the new credits.' },
        { value: 'future', label: 'Save the package for future lessons', hint: 'Unpaid lessons stay on the bill.' },
        { value: 'custom', label: 'Ask me each time' },
      ] },
      { doc: 'lessons', key: 'creditsAvailableWhen', type: 'choice', label: 'Package credits can be used', options: [
        { value: 'recorded', label: 'As soon as the package is recorded' },
        { value: 'paid', label: 'Only after the package is paid' },
      ] },
      { doc: 'lessons', key: 'cancellationPolicy', type: 'choice', label: 'Late cancellations', options: [
        { value: 'none', label: 'No cancellation fee', hint: 'A fee is never charged automatically. Fee options will appear here once you decide on a policy.' },
      ] },
    ] }],
  },
  {
    id: 'boarding', title: 'Boarding', summary: 'When board is due, partial months, late fees', docs: ['boarding'], financial: true, extra: 'boarding',
    groups: [
      { title: 'When board is due', fields: [
        { doc: 'boarding', key: 'timing', type: 'choice', label: 'Board for a month is paid', options: [
          { value: 'advance', label: 'In advance', hint: 'Due in the month before. March board is due in February.' },
          { value: 'during', label: 'During the month', hint: 'Due in the same month. March board is due in March.' },
          { value: 'after', label: 'After the month ends', hint: 'Due the next month. March board is due in April.' },
        ] },
        { doc: 'boarding', key: 'dueDay', type: 'select', label: 'Due on', options: DUE_DAYS },
      ] },
      { title: 'Partial months', fields: [
        { doc: 'boarding', key: 'prorationEnabled', type: 'toggle', label: 'Charge only for the days a horse is here', hint: 'For a horse that arrives or leaves mid-month: the monthly rate × days here ÷ days in the month. Off charges the full month.' },
      ] },
      { title: 'Late payments', fields: [
        { doc: 'boarding', key: 'lateFeeEnabled', type: 'toggle', label: 'Suggest a late fee for overdue board', hint: 'You will see a reminder with the suggested fee. It is never added without you.' },
        { doc: 'boarding', key: 'lateFeeCents', type: 'money', label: 'Late fee', showIf: (v) => v.boarding?.lateFeeEnabled === true },
        { doc: 'boarding', key: 'lateFeeGraceDays', type: 'number', label: 'Grace period', min: 0, max: 60, suffix: 'days after the due date', showIf: (v) => v.boarding?.lateFeeEnabled === true },
      ] },
    ],
  },
  {
    id: 'care', title: 'Horse care', summary: 'Holding fee for farrier and vet visits', docs: ['horseCare'], financial: true,
    groups: [{ fields: [
      { doc: 'horseCare', key: 'holdingFeeEnabled', type: 'toggle', label: 'Charge a holding fee', hint: 'For holding a horse for the farrier, vet or dentist when the owner is not there.' },
      { doc: 'horseCare', key: 'holdingFeeCents', type: 'money', label: 'Holding fee per visit', showIf: (v) => v.horseCare?.holdingFeeEnabled === true },
    ] }],
  },
  {
    id: 'billing', title: 'Billing & payments', summary: 'Invoice numbers, due dates, payment methods', docs: ['invoicing', 'finance'], financial: true, extra: 'billing',
    groups: [
      { title: 'Invoices', fields: [
        { doc: 'invoicing', key: 'prefix', type: 'text', label: 'Invoice numbers start with', hint: 'Letters only, for example SCE.' },
        { doc: 'invoicing', key: 'dueDays', type: 'number', label: 'Invoices are due', min: 0, max: 90, suffix: 'days after the invoice date', hint: 'Board invoices use the due date set in Boarding.' },
        { doc: 'invoicing', key: 'footer', type: 'textarea', label: 'Note at the bottom of every invoice', placeholder: 'Thank you!' },
      ] },
      { title: 'Payments', fields: [
        { doc: 'invoicing', key: 'paymentMethods', type: 'payments', label: 'Payment methods you accept', hint: 'No card or bank details are ever stored.' },
        { doc: 'invoicing', key: 'paymentInstructions', type: 'textarea', label: 'How to pay (printed on invoices)', placeholder: 'Checks payable to …' },
      ] },
      { title: 'Horse-use credit', intro: 'Owners whose horse is used in lessons earn credit toward their board.', fields: [
        { doc: 'finance', key: 'horseUseEnabled', type: 'toggle', label: 'Give horse-use credit' },
        { doc: 'finance', key: 'horseUseCentsPerLesson', type: 'money', label: 'Credit per lesson', showIf: (v) => v.finance?.horseUseEnabled !== false },
      ] },
      { title: 'Records', fields: [
        { doc: 'finance', key: 'financialStartDate', type: 'date', label: 'Your records in this app start on', hint: 'Balances from before this date are entered once as opening balances.' },
      ] },
    ],
  },
  {
    id: 'brand', title: 'Brand & appearance', summary: 'Colors and wordmark', docs: ['brand'],
    groups: [{ fields: [
      { doc: 'brand', key: 'wordmark', type: 'text', label: 'Wordmark' },
      { doc: 'brand', key: 'subtitle', type: 'text', label: 'Wordmark subtitle' },
      { doc: 'brand', key: 'primary', type: 'color', label: 'Main color' },
      { doc: 'brand', key: 'secondary', type: 'color', label: 'Second color' },
      { doc: 'brand', key: 'accent', type: 'color', label: 'Accent' },
      { doc: 'brand', key: 'background', type: 'color', label: 'Background' },
      { doc: 'brand', key: 'neutral', type: 'color', label: 'Soft neutral' },
    ] }],
  },
  {
    id: 'backups', title: 'Data & backups', summary: 'Download your records, backup reminders', docs: ['backups'],
    groups: [{ fields: [
      { doc: 'backups', key: 'reminderDays', type: 'number', label: 'Remind me to download a backup every', min: 7, max: 365, suffix: 'days' },
    ] }],
  },
];
// Earlier links used the stored document names.
const ALIASES: Record<string, string> = { businessProfile: 'barn', horseCare: 'care', invoicing: 'billing', finance: 'billing' };

export function SettingsHome() {
  const me = useProfile();
  const row = (to: string, title: string, sub: string) => <li key={to}><Link className="rowlink" to={to}><span className="grow"><span className="title">{title}</span><br /><span className="sub">{sub}</span></span><span aria-hidden="true">›</span></Link></li>;
  return (
    <Page title="Settings">
      <Card title="Your business"><ul className="list">
        {SECTIONS.slice(0, 5).map((s) => row(`/settings/${s.id}`, s.title, s.summary))}
        {row('/settings/services', 'Services I offer', 'What you offer and what you charge')}
      </ul></Card>
      <Card title="Look & website"><ul className="list">
        {row('/settings/brand', 'Brand & appearance', 'Colors and wordmark')}
        {row('/studio', 'Website', 'Pages, announcements and testimonials')}
      </ul></Card>
      <Card title="Account"><ul className="list">
        {row('/settings/backups', 'Data & backups', 'Backup reminder')}
        {row('/settings/account', 'Account & security', me.visitor ? 'Your demo' : me.email)}
      </ul></Card>
    </Page>
  );
}

export function SettingsSection() {
  const { section: raw = '' } = useParams();
  const id = ALIASES[raw] ?? raw;
  if (id === 'account') return <AccountSettings />;
  const s = SECTIONS.find((x) => x.id === id);
  if (!s) return <Page title="Settings" back="/settings"><Empty>This page does not exist.</Empty></Page>;
  return <SectionForm key={s.id} s={s} />;
}

const strip = (d: Record<string, unknown> | null | undefined) => { const { id: _i, ...rest } = (d ?? {}) as Record<string, unknown>; return rest; };
function useSettingsDocs(names: string[]) {
  // The list is fixed per section (the form is keyed by section), so hook order is stable.
  const a = useDocData<Record<string, unknown>>(names[0] ? `settings/${names[0]}` : null);
  const b = useDocData<Record<string, unknown>>(names[1] ? `settings/${names[1]}` : null);
  const data: Docs = {};
  if (names[0]) data[names[0]] = strip(a.data);
  if (names[1]) data[names[1]] = strip(b.data);
  return { loading: a.loading || (!!names[1] && b.loading), data, exists: !!a.data };
}

function SectionForm({ s }: { s: Section }) {
  const me = useProfile();
  const live = useSettingsDocs(s.docs);
  const catalog = useCol<{ kind: string; name: string; state: string }>(s.id === 'lessons' ? 'catalog' : null);
  const [draft, setDraft] = useState<Docs | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const liveKey = JSON.stringify(live.data);
  const base = useMemo(() => normalize(s.id, live.data), [liveKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!live.loading && !draft) setDraft(base); }, [live.loading, base, draft]);
  const fields = s.groups.flatMap((g) => g.fields);
  const changed = draft ? fields.filter((f) => JSON.stringify(draft[f.doc]?.[f.key] ?? null) !== JSON.stringify(base[f.doc]?.[f.key] ?? null)) : [];
  useUnsavedWarning(changed.length > 0);
  if (live.loading || !draft) return <Page title={s.title} back="/settings"><Empty>Loading…</Empty></Page>;
  if (!live.exists) return <Page title={s.title} back="/settings"><Empty>This part of setup has not been completed yet.</Empty></Page>;

  const set = (f: FieldSpec, v: unknown) => { setErr(null); setDraft({ ...draft, [f.doc]: { ...draft[f.doc], [f.key]: v } }); };
  const save = async () => {
    const problem = validate(s.id, draft);
    if (problem) { setErr(problem); return; }
    setBusy(true);
    try {
      const b = writeBatch(db);
      for (const d of s.docs) {
        const keys = changed.filter((f) => f.doc === d).map((f) => f.key);
        if (!keys.length) continue;
        const unconfirmed = ((live.data[d]?.unconfirmed as string[] | undefined) ?? []).filter((k) => !keys.includes(k));
        const patch: Record<string, unknown> = Object.fromEntries(keys.map((k) => [k, draft[d]![k] ?? null]));
        b.set(dref('settings', d), { ...patch, unconfirmed, updatedAt: serverTimestamp(), updatedBy: me.uid }, { merge: true });
        b.set(doc(cref('settingsHistory')), {
          section: d, before: Object.fromEntries(keys.map((k) => [k, live.data[d]?.[k] ?? null])), after: patch,
          effectiveFrom: todayInBusinessTz(), reason: '', by: me.uid, at: serverTimestamp(),
        });
      }
      await b.commit();
      setDraft(null);   // reload from the saved values
      toast(`${s.title} saved`);
    } catch (e) { setErr(`Could not save: ${(e as Error).message}`); } finally { setBusy(false); }
  };

  const suggested = new Set(s.docs.flatMap((d) => ((live.data[d]?.unconfirmed as string[] | undefined) ?? []).map((k) => `${d}.${k}`)));
  const opts = (f: FieldSpec): Opt[] => f.key === 'defaultLessonTypeId'
    ? catalog.data.filter((c) => c.kind === 'lessonType' && c.state !== 'disabled').map((c) => ({ value: c.id, label: c.name }))
    : f.options ?? [];
  const link = (title: string, sub: string) => <Card><Link className="rowlink" to="/settings/services"><span className="grow"><span className="title">{title}</span><br /><span className="sub">{sub}</span></span>›</Link></Card>;
  return (
    <Page title={s.title} back="/settings">
      {s.financial && <p className="hint" style={{ marginTop: -6, marginBottom: 12 }}>Changes apply from now on. Invoices and charges you already have keep their amounts and dates.</p>}
      {s.groups.map((g, gi) => (
        <Card key={gi} title={g.title}>
          {g.intro && <p className="small muted" style={{ marginTop: 0 }}>{g.intro}</p>}
          {g.fields.filter((f) => !f.showIf || f.showIf(draft)).map((f) => (
            <SettingField key={f.doc + f.key} f={f} value={draft[f.doc]?.[f.key]} options={opts(f)} suggested={suggested.has(`${f.doc}.${f.key}`)} onChange={(v) => set(f, v)} />
          ))}
          {gi === 0 && s.extra === 'boarding' && <BoardingExample v={draft.boarding ?? {}} />}
          {gi === 0 && s.extra === 'billing' && <p className="hint">Invoice numbers will look like <strong>{String(draft.invoicing?.prefix || 'SCE').toUpperCase()}-{todayInBusinessTz().slice(0, 4)}-0001</strong>.</p>}
        </Card>
      ))}
      {s.extra === 'lessons' && link('Lesson prices and packages', 'In Services I offer')}
      {s.extra === 'boarding' && link('Board types and monthly rates', 'In Services I offer')}
      {s.id === 'backups' && <BackupCard last={live.data.backups?.lastBackupAt as string | null | undefined} />}
      <div className="savebar">
        {err && <p className="notice" role="alert">{err}</p>}
        <div className="actions" style={{ marginTop: 0 }}>
          <button className="btn btn-primary grow" disabled={!changed.length || busy} onClick={save}>{busy ? 'Saving…' : changed.length ? `Save ${changed.length === 1 ? 'change' : `${changed.length} changes`}` : 'All changes saved'}</button>
          {changed.length > 0 && <button className="btn btn-quiet" disabled={busy} onClick={() => { setDraft(base); setErr(null); }}>Undo</button>}
        </div>
      </div>
    </Page>
  );
}

function normalize(id: string, d: Docs): Docs {
  if (id !== 'boarding') return d;
  const b = d.boarding ?? {};
  const n = normalizeBoarding(b);
  return { ...d, boarding: { ...b, ...n } };
}

function validate(id: string, d: Docs): string | null {
  if (id === 'billing' && !/^[A-Za-z]{1,8}$/.test(String(d.invoicing?.prefix ?? ''))) return 'Invoice numbers need to start with 1 to 8 letters, for example SCE.';
  if (id === 'barn' && !String(d.businessProfile?.displayName ?? '').trim()) return 'Please enter the barn name.';
  return null;
}

const nextMonth = (m: string) => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5)); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };
const monthName = (m: string) => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(m.slice(5)) - 1];

function BoardingExample({ v }: { v: Record<string, unknown> }) {
  const p = normalizeBoarding(v);
  const m0 = todayInBusinessTz().slice(0, 7);
  const months = [m0, nextMonth(m0), nextMonth(nextMonth(m0))];
  // Always include a February so short-month behaviour is visible.
  let feb = m0; while (!feb.endsWith('-02')) feb = nextMonth(feb);
  if (!months.includes(feb)) months.push(feb);
  return (
    <div className="example" aria-live="polite">
      <div className="small"><strong>{describeBoardingPolicy(p)}.</strong></div>
      <ul className="small muted">
        {months.map((m) => <li key={m}>{monthName(m)} board is due {formatDay(boardDueDate(m, p), 'long')}</li>)}
      </ul>
    </div>
  );
}

function SettingField(props: { f: FieldSpec; value: unknown; options: Opt[]; suggested: boolean; onChange: (v: unknown) => void }) {
  const id = useId();
  const { f, value, options, suggested, onChange } = props;
  const name = <>{f.label}{suggested && <span className="suggested">Suggested default</span>}</>;
  const hintId = f.hint ? `${id}-h` : undefined;
  const hint = f.hint ? <span className="hint" id={hintId}>{f.hint}</span> : null;
  const wrap = (control: ReactNode, extra?: ReactNode) => <div className="field"><label className="field-label" htmlFor={id}>{name}</label>{control}{extra ?? hint}</div>;
  const common = { id, 'aria-describedby': hintId };
  switch (f.type) {
    case 'toggle':
      return <div className="toggle-row"><span className="grow"><label className="field-label" htmlFor={id}>{name}</label>{hint}</span>
        <input {...common} type="checkbox" role="switch" className="switch" checked={value === true} onChange={(e) => onChange(e.target.checked)} /></div>;
    case 'money':
      return <MoneyField id={id} name={name} cents={typeof value === 'number' ? value : 0} hint={f.hint} onChange={onChange} />;
    case 'number':
      return wrap(<span className="inline-input"><input {...common} type="number" inputMode="numeric" min={f.min} max={f.max} value={typeof value === 'number' ? value : ''} onChange={(e) => onChange(e.target.value === '' ? null : Math.max(f.min ?? 0, Math.min(f.max ?? 9999, Math.round(Number(e.target.value)))))} />{f.suffix && <span className="muted" aria-hidden="true">{f.suffix}</span>}</span>);
    case 'choice':
      return <fieldset className="choices"><legend className="field-label">{name}</legend>
        {options.map((o) => <label key={o.value} className={`choice${value === o.value ? ' on' : ''}`}><input type="radio" name={f.doc + f.key} checked={value === o.value} onChange={() => onChange(o.value)} /><span><span className="choice-title">{o.label}</span>{o.hint && <span className="hint">{o.hint}</span>}</span></label>)}
      </fieldset>;
    case 'select': {
      const v = value == null ? '' : String(value);
      return wrap(<select {...common} value={v} onChange={(e) => onChange(f.key === 'dueDay' ? (e.target.value === 'last' ? 'last' : Number(e.target.value)) : e.target.value)}>
          {!options.some((o) => o.value === v) && <option value={v}>Choose…</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>);
    }
    case 'color':
      return wrap(<span className="inline-input"><input {...common} type="color" className="swatch" value={String(value ?? '#000000')} onChange={(e) => onChange(e.target.value)} /><span className="muted small">{String(value ?? '').toUpperCase()}</span></span>);
    case 'date':
      return wrap(<input {...common} type="date" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />);
    case 'textarea':
      return wrap(<textarea {...common} rows={3} maxLength={500} placeholder={f.placeholder} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />);
    case 'payments': {
      const arr = (Array.isArray(value) ? value : []) as { id: string; name: string; enabled: boolean }[];
      return <fieldset className="choices"><legend className="field-label">{name}</legend>
        <div className="chips">{arr.map((m, i) => <label key={m.id} className={`chip${m.enabled ? ' on' : ''}`}><input type="checkbox" checked={m.enabled} onChange={(e) => onChange(arr.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} />{m.name}</label>)}</div>
        {hint}</fieldset>;
    }
    case 'names':
      return <NamesField id={id} name={name} hint={hint} value={(Array.isArray(value) ? value : []) as { id: string; name: string }[]} onChange={onChange} />;
    default:
      return wrap(<input {...common} value={String(value ?? '')} placeholder={f.placeholder} maxLength={200} onChange={(e) => onChange(e.target.value)} />);
  }
}

function NamesField({ id, name, hint, value, onChange }: { id: string; name: ReactNode; hint: ReactNode; value: { id: string; name: string }[]; onChange: (v: unknown) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const n = text.trim();
    if (!n || value.some((x) => x.name.toLowerCase() === n.toLowerCase())) return;
    const slug = n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'trainer';
    onChange([...value, { id: value.some((x) => x.id === slug) ? `${slug}-${value.length + 1}` : slug, name: n }]);
    setText('');
  };
  return <div className="field"><label className="field-label" htmlFor={id}>{name}</label>
    {value.length > 0 && <div className="chips" style={{ marginBottom: 8 }}>{value.map((x) => <span key={x.id} className="chip on">{x.name}<button type="button" className="chip-x" aria-label={`Remove ${x.name}`} onClick={() => onChange(value.filter((y) => y.id !== x.id))}>×</button></span>)}</div>}
    <span className="inline-input"><input id={id} value={text} maxLength={60} placeholder="Add a name" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><button type="button" className="btn btn-quiet btn-sm" onClick={add}>Add</button></span>
    {hint}</div>;
}

function MoneyField({ id, name, cents, hint, onChange }: { id: string; name: ReactNode; cents: number; hint?: string; onChange: (v: number) => void }) {
  const [text, setText] = useState((cents / 100).toFixed(2));
  const [bad, setBad] = useState(false);
  return <div className="field"><label className="field-label" htmlFor={id}>{name}</label>
    <span className="money-input"><span aria-hidden="true">$</span><input id={id} aria-describedby={`${id}-h`} inputMode="decimal" value={text} aria-invalid={bad} onChange={(e) => { setText(e.target.value); try { const c = parseDollars(e.target.value || '0'); if (c < 0) throw new Error('negative'); setBad(false); onChange(c); } catch { setBad(true); } }} onBlur={() => { if (!bad) setText((cents / 100).toFixed(2)); }} /></span>
    {bad ? <span className="hint error-text" id={`${id}-h`}>Enter an amount like 25 or 25.00</span> : <span className="hint" id={`${id}-h`}>{hint}</span>}</div>;
}

function AccountSettings() {
  const me = useProfile();
  const [trusted, setTrusted] = useState(isTrustedDevice());
  return (
    <Page title="Account & security" back="/settings">
      <Card title="Signed in">
        <p style={{ margin: 0 }}>{me.visitor ? 'You are trying a private demo. Nothing here is real.' : <>{me.displayName || me.email}<br /><span className="muted small">{me.email} · {me.role === 'owner' ? 'Owner' : 'Staff'}</span></>}</p>
      </Card>
      {!me.visitor && <Card title="This device">
        <div className="toggle-row"><span className="grow"><label className="field-label" htmlFor="trusted">Keep me signed in on this device</label><span className="hint" id="trusted-h">Also lets you look things up without a connection. Only turn this on for your own phone. Takes effect the next time the app opens.</span></span>
          <input id="trusted" aria-describedby="trusted-h" type="checkbox" role="switch" className="switch" checked={trusted} onChange={(e) => { setTrustedDevice(e.target.checked); setTrusted(e.target.checked); toast(e.target.checked ? 'This device will stay signed in' : 'This device will sign out when closed'); }} /></div>
      </Card>}
      <Card title="Security">
        <p className="small" style={{ margin: 0 }}>Your records are private to your barn, protected by sign-in and by access rules enforced on the server. Two-step sign-in will be switched on before real client and payment records are added.</p>
      </Card>
      <AppVersionCard />
    </Page>
  );
}

function AppVersionCard() {
  const [checking, setChecking] = useState(false);
  const check = async () => {
    setChecking(true);
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      await new Promise((r) => setTimeout(r, 1500));
      toast(reg?.waiting ? 'A new version is ready. Tap Refresh at the bottom of the screen.' : 'You have the latest version');
    } catch { toast('Could not check right now. Try again when you are online.'); } finally { setChecking(false); }
  };
  return (
    <Card title="App version">
      <p className="small" style={{ marginTop: 0 }}>Version <span className="num" data-testid="build">{BUILD}</span></p>
      <p className="hint">The app updates itself when it opens. If someone asks which version you have, this is it.</p>
      <button className="btn btn-quiet btn-sm" onClick={check} disabled={checking}>{checking ? 'Checking…' : 'Check for updates'}</button>
    </Card>
  );
}

type Rate = { priceVersions: { id: string; effective: string; cents: number }[]; label?: string; units?: number | null };
type State = 'disabled' | 'internal' | 'public';
const STATES: { value: State; label: string }[] = [{ value: 'disabled', label: 'Off' }, { value: 'internal', label: 'On' }, { value: 'public', label: 'On + website' }];
const KIND_TITLES: Record<string, string> = { lessonType: 'Lessons', package: 'Lesson packages', boardType: 'Board', careCategory: 'Horse care', partyPackage: 'Birthday parties', photoPackage: 'Photography sessions', photoAddon: 'Photography extras', addon: 'Extras' };
const KIND_ORDER = ['lessonType', 'package', 'boardType', 'careCategory', 'addon', 'partyPackage', 'photoPackage', 'photoAddon'];
const MODULE_OF_KIND: Record<string, string> = { partyPackage: 'parties', photoPackage: 'photography', photoAddon: 'photography' };

export function Services() {
  const me = useProfile();
  const modules = useCol<{ name: string; state: State; note?: string }>('modules');
  const catalog = useCol<{ kind: string; name: string; state: State; unconfirmed?: boolean; units?: number | null }>('catalog');
  const rates = useCol<Rate>('catalogRates');
  const rateById = Object.fromEntries(rates.data.map((r) => [r.id, r]));
  const [pricing, setPricing] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const setState = async (path: string, state: State, name: string) => {
    try {
      await updateDoc(dref(path), { state, updatedAt: serverTimestamp(), updatedBy: me.uid, ...(state === 'disabled' ? { disabledAt: serverTimestamp() } : {}) });
      toast(state === 'disabled' ? `${name} turned off` : state === 'public' ? `${name} is on and available to your website` : `${name} turned on`);
    } catch (e) { toast(`Could not change ${name}: ${(e as Error).message}`); }
  };
  const modState = Object.fromEntries(modules.data.map((m) => [m.id, m.state]));
  const kinds = [...new Set(catalog.data.map((c) => c.kind))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  const t = todayInBusinessTz();
  const current = (r?: Rate) => [...(r?.priceVersions ?? [])].filter((v) => v.effective <= t).sort((a, b) => b.effective.localeCompare(a.effective))[0];
  const hiddenKinds = kinds.filter((k) => MODULE_OF_KIND[k] && modState[MODULE_OF_KIND[k]!] === 'disabled');
  return (
    <Page title="Services I offer" back="/settings">
      <p className="hint" style={{ marginTop: -6 }}>Turning something off hides it for new use; past lessons, charges and invoices stay as they are. “On + website” makes it available to Website Studio. Nothing appears on your website until you publish.</p>
      <Card title="Parts of the app">
        <ul className="list">{[...modules.data].sort((a, b) => a.name.localeCompare(b.name)).map((m) => (
          <li key={m.id} className="wrap"><div className="grow"><div className="title">{m.name}</div>{m.note && <div className="sub">{m.note}</div>}</div><Segmented label={m.name} value={m.state} onChange={(s) => void setState(`modules/${m.id}`, s, m.name)} options={STATES} /></li>
        ))}</ul>
      </Card>
      {kinds.filter((k) => !hiddenKinds.includes(k)).map((k) => (
        <Card key={k} title={KIND_TITLES[k] ?? 'Other'} action={ADDABLE[k] && me.role === 'owner' ? <button className="btn btn-quiet btn-sm" onClick={() => setAdding(k)} aria-label={`Add ${ADDABLE[k]}`}>+ Add</button> : undefined}>
          <ul className="list">{catalog.data.filter((c) => c.kind === k).sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
            const v = current(rateById[c.id]);
            const upcoming = (rateById[c.id]?.priceVersions ?? []).filter((x) => x.effective > t);
            return (
              <li key={c.id} className="wrap">
                <div className="grow"><div className="title">{c.name}</div>
                  <div className="sub">{v ? <><strong className="num">{formatCents(v.cents)}</strong>{k === 'boardType' ? ' a month' : ''}</> : 'Price set per visit'}{c.units ? ` · ${c.units} lesson${c.units > 1 ? 's' : ''}` : ''}{upcoming.length ? ` · ${formatCents(upcoming[0]!.cents)} from ${formatDay(upcoming[0]!.effective)}` : ''}{c.unconfirmed ? ' · suggested price' : ''}</div></div>
                {rateById[c.id] && <button className="btn btn-quiet btn-sm" onClick={() => setPricing(c.id)}>Change price</button>}
                <Segmented label={c.name} value={c.state} onChange={(s) => void setState(`catalog/${c.id}`, s, c.name)} options={STATES} />
              </li>
            );
          })}</ul>
        </Card>
      ))}
      {hiddenKinds.length > 0 && <p className="hint">Birthday parties and photography sessions come with ready-made packages. Turn them on above to see and price them.</p>}
      {adding && <AddServiceSheet kind={adding} onClose={() => setAdding(null)} />}
      {pricing && rateById[pricing] && <PriceSheet id={pricing} rate={rateById[pricing]!} onClose={() => setPricing(null)} />}
    </Page>
  );
}

const ADDABLE: Record<string, string> = { lessonType: 'a lesson type', package: 'a lesson package', boardType: 'a board type' };
const ADD_DEFAULTS: Record<string, { module: string; incomeCategoryId: string; placeholder: string }> = {
  lessonType: { module: 'lessons', incomeCategoryId: 'lessons', placeholder: 'Semi-private lesson' },
  package: { module: 'lessons', incomeCategoryId: 'lessonPackages', placeholder: 'Ten-lesson package' },
  boardType: { module: 'boarding', incomeCategoryId: 'board', placeholder: 'Partial board' },
};

/** A new service with its first price. Existing services and charges are untouched. */
function AddServiceSheet({ kind, onClose }: { kind: string; onClose: () => void }) {
  const me = useProfile();
  const d = ADD_DEFAULTS[kind]!;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [units, setUnits] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormSheet title={`Add ${ADDABLE[kind]}`} submitLabel="Add" onClose={onClose} onSubmit={async () => {
      try {
        const n = name.trim();
        if (!n) { setErr('Please give it a name.'); return; }
        const cents = parseDollars(amount);
        const u = kind === 'package' ? Number(units) : null;
        if (kind === 'package' && (!Number.isInteger(u) || u! < 1 || u! > 100)) { setErr('Enter how many lessons are in the package (1 to 100).'); return; }
        const id = `${kind === 'lessonType' ? 'lesson' : kind === 'package' ? 'pkg' : 'board'}_${Math.random().toString(36).slice(2, 10)}`;
        const today = todayInBusinessTz();
        const b = writeBatch(db);
        b.set(dref('catalog', id), { kind, module: d.module, name: n, description: '', state: 'internal', priceVisibility: 'hidden', publicPriceText: '', incomeCategoryId: d.incomeCategoryId, units: u, unconfirmed: false, details: {}, createdBy: me.uid, createdAt: serverTimestamp() });
        b.set(dref('catalogRates', id), { label: n, units: u, priceVersions: [{ id: `v1_${today}`, effective: today, cents }] });
        await b.commit();
        toast(`${n} added at ${formatCents(cents)}`);
        onClose();
      } catch (e) { setErr((e as Error).message); }
    }}>
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder={d.placeholder} />
      <div className="row2">
        <Field label={kind === 'boardType' ? 'Monthly price' : 'Price'} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
        {kind === 'package' && <Field label="Lessons included" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} required placeholder="10" />}
      </div>
      <p className="hint">It is turned on for use in the app straight away. It is not shown on your website unless you choose “On + website” and publish.</p>
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

/** New price version with a start date (P7, T9): never changes existing charges. */
function PriceSheet({ id, rate, onClose }: { id: string; rate: Rate; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [effective, setEffective] = useState(todayInBusinessTz());
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormSheet title={`New price: ${rate.label ?? 'service'}`} submitLabel="Save price" onClose={onClose} onSubmit={async () => {
      try {
        const cents = parseDollars(amount);
        if (effective < todayInBusinessTz()) { setErr('A new price cannot start in the past. Past charges keep their price.'); return; }
        const versions = [...rate.priceVersions.filter((v) => v.effective !== effective), { id: `v${rate.priceVersions.length + 1}_${effective}`, effective, cents }].sort((a, b) => a.effective.localeCompare(b.effective));
        await updateDoc(dref('catalogRates', id), { priceVersions: versions });
        toast(`New price ${formatCents(cents)} from ${formatDay(effective)}`);
        onClose();
      } catch (e) { setErr((e as Error).message); }
    }}>
      <p className="field-label">Price history</p>
      <ul className="list">{rate.priceVersions.map((v) => <li key={v.id}><span className="grow">From {formatDay(v.effective, 'long')}</span><span className="num">{formatCents(v.cents)}</span></li>)}</ul>
      <div className="row2"><Field label="New price" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" /><Field label="Starting" type="date" value={effective} onChange={(e) => setEffective(e.target.value)} required /></div>
      <p className="hint">Applies to lessons, board and charges from the start date. The price shown on your website is set separately in Website Studio.</p>
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

/** Owner backup: saved to this device only. */
function BackupCard({ last }: { last: string | null | undefined }) {
  const me = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const today = todayInBusinessTz();
  const go = async (what: 'full' | 'sheets') => {
    setErr(null); setBusy('Reading your records…');
    try {
      const { readAll, backupJson, spreadsheets } = await import('../lib/backup');
      const { download } = await import('../lib/pdf');
      const { data, skipped } = await readAll((d, t) => setBusy(`Reading your records… ${Math.round((d / t) * 100)}%`));
      if (what === 'full') download(backupJson(data, skipped), `southern-crown-backup-${today}.json`);
      else for (const [name, blob] of Object.entries(spreadsheets(data))) download(blob, `southern-crown-${name}-${today}.csv`);
      await updateDoc(dref('settings/backups'), { lastBackupAt: today, updatedBy: me.uid, updatedAt: serverTimestamp() });
      toast(what === 'full' ? 'Backup downloaded' : 'Spreadsheets downloaded');
    } catch (e) { setErr(`Could not finish the download: ${(e as Error).message}`); } finally { setBusy(null); }
  };
  return (
    <Card title="Download your records">
      <p className="small" style={{ marginTop: 0 }}>{last ? `Last downloaded ${formatDay(last, 'long')}.` : 'You have not downloaded a backup yet.'}</p>
      <ul className="small muted" style={{ paddingLeft: 18 }}>
        <li><strong>Full backup</strong>: every client, horse, lesson, invoice, payment, expense and setting in one file. Keep it somewhere safe, such as your computer or a private folder.</li>
        <li><strong>Spreadsheets</strong>: clients, invoices, payments and expenses as separate files that open in Excel, Numbers or Google Sheets. Useful for your accountant.</li>
      </ul>
      <p className="hint">Files are saved to this device only. Nothing is uploaded or shared. They contain private client details, so do not email them to anyone you would not trust with your records.</p>
      {err && <p className="notice" role="alert">{err}</p>}
      <div className="actions">
        <button className="btn btn-primary" disabled={!!busy} onClick={() => go('full')}>{busy ?? 'Download full backup'}</button>
        <button className="btn" disabled={!!busy} onClick={() => go('sheets')}>Download spreadsheets</button>
      </div>
    </Card>
  );
}
