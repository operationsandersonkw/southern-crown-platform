import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, serverTimestamp, writeBatch, collection, updateDoc } from 'firebase/firestore';
import { formatCents, parseDollars, todayInBusinessTz } from '@sce/domain';
import { db } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { useCol, useDocData } from '../lib/data';
import { Badge, Card, Empty, Field, Page, Segmented } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';

const SECTIONS: [string, string, string][] = [
  ['businessProfile', 'Business profile', 'Names, location, contact details. The legal name stays private until confirmed.'],
  ['brand', 'Brand & appearance', 'Colors and wordmark used in the app and on invoices.'],
  ['lessons', 'Lessons', 'Credits, retroactive allocation default, cancellation policy.'],
  ['boarding', 'Boarding', 'Service month, due date, late fees.'],
  ['horseCare', 'Horse care', 'Holding and handling fees.'],
  ['invoicing', 'Invoices & payments', 'Numbering, due days, payment methods and instructions.'],
  ['finance', 'Financial', 'Horse-use credit amount, proration, financial start date.'],
  ['backups', 'Data & backups', 'Backup reminder.'],
];
const FINANCIAL = new Set(['lessons', 'boarding', 'invoicing', 'finance', 'horseCare']);
const LABELS: Record<string, string> = {
  displayName: 'Display name', legalName: 'Legal name (private)', city: 'City shown publicly', showStreetAddress: 'Show street address publicly', phone: 'Phone', email: 'Email', hours: 'Hours',
  primary: 'Primary color', secondary: 'Secondary color', accent: 'Accent color', background: 'Background color', neutral: 'Neutral color', wordmark: 'Wordmark', subtitle: 'Wordmark subtitle',
  defaultLessonTypeId: 'Default lesson type', cancellationPolicy: 'Cancellation policy', retroDefault: 'When a package is bought after unpaid lessons', creditsAvailableWhen: 'Package credits available when',
  serviceMonth: 'Board service month', dueRule: 'Board due date', lateFeeEnabled: 'Late fees', lateFeeCents: 'Late fee amount', holdingFeeEnabled: 'Holding/handling fee', holdingFeeCents: 'Holding/handling fee amount',
  prefix: 'Invoice number prefix', dueDays: 'Invoice due after (days)', paymentInstructions: 'Payment instructions (confirmed only)', footer: 'Invoice footer',
  horseUseEnabled: 'Horse-use credits', horseUseCentsPerLesson: 'Horse-use credit per lesson', prorationEnabled: 'Prorate partial months', invoiceDueDays: 'Default due days', invoicePrefix: 'Invoice prefix (engine)', financialStartDate: 'Financial start date',
  reminderDays: 'Backup reminder (days)',
};
const CHOICES: Record<string, string[]> = { retroDefault: ['retro', 'future', 'custom'], creditsAvailableWhen: ['recorded', 'paid'], serviceMonth: ['current', 'upcoming'], cancellationPolicy: ['none'], dueRule: ['lastDayOfMonth'] };
const HIDDEN = new Set(['unconfirmed', 'paymentMethods', 'lastBackupAt', 'rev', 'updatedAt', 'updatedBy', 'welcomed', 'completed']);

export function SettingsHome() {
  return (
    <Page title="Settings" back="/more">
      <Card><ul className="list">
        <li><Link className="rowlink" to="/settings/services"><span className="grow"><span className="title">Services & modules</span><br /><span className="sub">Disabled, internal or public; prices with effective dates.</span></span>›</Link></li>
        {SECTIONS.map(([k, t, d]) => <li key={k}><Link className="rowlink" to={`/settings/${k}`}><span className="grow"><span className="title">{t}</span><br /><span className="sub">{d}</span></span>›</Link></li>)}
      </ul></Card>
    </Page>
  );
}

export function SettingsSection() {
  const { section = '' } = useParams();
  const me = useProfile();
  const meta = SECTIONS.find((s) => s[0] === section);
  const live = useDocData<Record<string, unknown>>(`settings/${section}`);
  const [draft, setDraft] = useState<Record<string, unknown> | null>(null);
  const [saved, setSaved] = useState(false);
  const [reason, setReason] = useState('');
  useEffect(() => { if (live.data && !draft) setDraft(live.data); }, [live.data, draft]);
  if (!meta) return <Page title="Settings" back="/settings"><Empty>Unknown section.</Empty></Page>;
  if (!draft) return <Page title={meta[1]} back="/settings"><Empty>{live.loading ? 'Loading…' : 'Not set up yet.'}</Empty></Page>;
  const unconfirmed = new Set((live.data?.unconfirmed as string[] | undefined) ?? []);
  const set = (k: string, v: unknown) => { setSaved(false); setDraft({ ...draft, [k]: v }); };
  const changed = Object.keys(draft).filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(live.data?.[k]));
  const save = async () => {
    const before = Object.fromEntries(changed.map((k) => [k, live.data?.[k] ?? null]));
    const after = Object.fromEntries(changed.map((k) => [k, draft[k] ?? null]));
    const b = writeBatch(db);
    const { id: _id, ...clean } = draft as Record<string, unknown> & { id?: string };
    b.set(doc(db, 'settings', section), { ...clean, unconfirmed: [...unconfirmed].filter((k) => !changed.includes(k)), updatedAt: serverTimestamp(), updatedBy: me.uid });
    b.set(doc(collection(db, 'settingsHistory')), { section, before, after, effectiveFrom: todayInBusinessTz(), reason: reason.trim(), by: me.uid, at: serverTimestamp() });
    await b.commit();
    setSaved(true); setReason('');
  };
  return (
    <Page title={meta[1]} back="/settings">
      {FINANCIAL.has(section) && <p className="notice">Changes apply from today to new charges only. Existing charges, invoices and credits keep their amounts. Every change is kept in the settings history.</p>}
      <Card>
        {Object.entries(draft).filter(([k]) => !HIDDEN.has(k) && k !== 'id').map(([k, v]) => {
          const label = <>{LABELS[k] ?? k}{unconfirmed.has(k) && <> <Badge tone="warn">please confirm</Badge></>}</>;
          if (typeof v === 'boolean') return <label key={k} className="check"><input type="checkbox" checked={v} onChange={(e) => set(k, e.target.checked)} />{label}</label>;
          if (typeof v === 'number' && k.endsWith('Cents')) return <label key={k} className="field"><span className="field-label">{label}</span><input inputMode="decimal" defaultValue={(v / 100).toFixed(2)} onBlur={(e) => { try { set(k, parseDollars(e.target.value)); } catch { e.target.value = (v / 100).toFixed(2); } }} /><span className="hint">Currently {formatCents(v)}</span></label>;
          if (typeof v === 'number') return <label key={k} className="field"><span className="field-label">{label}</span><input type="number" value={v} onChange={(e) => set(k, Number(e.target.value))} /></label>;
          if (typeof v === 'string' && CHOICES[k]) return <div key={k} className="field"><span className="field-label">{label}</span><Segmented label={String(LABELS[k])} value={v} onChange={(x) => set(k, x)} options={CHOICES[k]!.map((c) => ({ value: c, label: c }))} /></div>;
          if (typeof v === 'string' && k.toLowerCase().includes('date')) return <label key={k} className="field"><span className="field-label">{label}</span><input type="date" value={v} onChange={(e) => set(k, e.target.value)} /></label>;
          if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) return <label key={k} className="field"><span className="field-label">{label}</span><input type="color" value={v} onChange={(e) => set(k, e.target.value)} style={{ padding: 4 }} /></label>;
          if (typeof v === 'string' || v == null) return <label key={k} className="field"><span className="field-label">{label}</span><input value={(v as string) ?? ''} onChange={(e) => set(k, e.target.value)} maxLength={500} /></label>;
          return null;
        })}
        {Array.isArray(draft.paymentMethods) && (
          <div className="field"><span className="field-label">Payment methods accepted</span>
            {(draft.paymentMethods as { id: string; name: string; enabled: boolean; note?: string }[]).map((m, i, arr) => (
              <label key={m.id} className="check"><input type="checkbox" checked={m.enabled} onChange={(e) => set('paymentMethods', arr.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} />{m.name}{m.note ? ` (${m.note})` : ''}</label>
            ))}
            <span className="hint">No card or bank details are ever stored.</span>
          </div>
        )}
      </Card>
      {changed.length > 0 && <Card><Field label="Reason for the change (optional)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} /><button className="btn btn-primary btn-block" onClick={save}>Save {changed.length} change{changed.length > 1 ? 's' : ''}</button></Card>}
      {saved && <p className="notice">Saved.</p>}
    </Page>
  );
}

type Rate = { priceVersions: { id: string; effective: string; cents: number }[]; label?: string; units?: number | null };
type State = 'disabled' | 'internal' | 'public';
const STATES: { value: State; label: string }[] = [{ value: 'disabled', label: 'Off' }, { value: 'internal', label: 'Internal' }, { value: 'public', label: 'Public' }];
const KIND_TITLES: Record<string, string> = { lessonType: 'Lesson rates', package: 'Lesson packages', boardType: 'Board types', careCategory: 'Care categories', partyPackage: 'Party packages (proposals)', photoPackage: 'Photography packages (proposals)', photoAddon: 'Photography add-ons (proposals)', addon: 'Add-ons' };

export function Services() {
  const me = useProfile();
  const modules = useCol<{ name: string; state: State; note?: string }>('modules');
  const catalog = useCol<{ kind: string; name: string; state: State; unconfirmed?: boolean; units?: number | null; description?: string; priceVisibility?: string }>('catalog');
  const rates = useCol<Rate>('catalogRates');
  const rateById = Object.fromEntries(rates.data.map((r) => [r.id, r]));
  const [pricing, setPricing] = useState<string | null>(null);
  const setState = (path: string, state: State) => updateDoc(doc(db, path), { state, updatedAt: serverTimestamp(), updatedBy: me.uid, ...(state === 'disabled' ? { disabledAt: serverTimestamp() } : {}) });
  const kinds = [...new Set(catalog.data.map((c) => c.kind))];
  const current = (r?: Rate) => { const t = todayInBusinessTz(); return [...(r?.priceVersions ?? [])].filter((v) => v.effective <= t).sort((a, b) => b.effective.localeCompare(a.effective))[0]; };
  return (
    <Page title="Services & modules" back="/settings">
      <p className="notice">Turning something off hides it from new use. Existing clients, charges, invoices and history stay visible and can still be collected. Turning it back on needs no changes. Nothing becomes public on the website without a separate, explicit publish.</p>
      <Card title="Modules">
        <ul className="list">{[...modules.data].sort((a, b) => a.name.localeCompare(b.name)).map((m) => (
          <li key={m.id}><div className="grow"><div className="title">{m.name}</div>{m.note && <div className="sub">{m.note}</div>}</div><Segmented label={m.name} value={m.state} onChange={(s) => setState(`modules/${m.id}`, s)} options={STATES} /></li>
        ))}</ul>
      </Card>
      {kinds.map((k) => (
        <Card key={k} title={KIND_TITLES[k] ?? k}>
          <ul className="list">{catalog.data.filter((c) => c.kind === k).sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
            const v = current(rateById[c.id]);
            const upcoming = (rateById[c.id]?.priceVersions ?? []).filter((x) => x.effective > todayInBusinessTz());
            return (
              <li key={c.id} style={{ flexWrap: 'wrap' }}>
                <div className="grow"><div className="title">{c.name} {c.unconfirmed && <Badge tone="warn">please confirm</Badge>}</div>
                  <div className="sub">{v ? `${formatCents(v.cents)} since ${v.effective}` : 'No rate'}{c.units ? ` · ${c.units} lesson${c.units > 1 ? 's' : ''}` : ''}{upcoming.length ? ` · ${formatCents(upcoming[0]!.cents)} from ${upcoming[0]!.effective}` : ''}</div></div>
                {rateById[c.id] && <button className="btn btn-quiet btn-sm" onClick={() => setPricing(c.id)}>Price</button>}
                <Segmented label={c.name} value={c.state} onChange={(s) => setState(`catalog/${c.id}`, s)} options={STATES} />
              </li>
            );
          })}</ul>
        </Card>
      ))}
      {pricing && rateById[pricing] && <PriceSheet id={pricing} rate={rateById[pricing]!} onClose={() => setPricing(null)} />}
    </Page>
  );
}

/** New price version with an effective date (P7, T9): never changes existing charges. */
function PriceSheet({ id, rate, onClose }: { id: string; rate: Rate; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [effective, setEffective] = useState(todayInBusinessTz());
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormSheet title={`New price: ${rate.label ?? id}`} submitLabel="Save price" onClose={onClose} onSubmit={async () => {
      try {
        const cents = parseDollars(amount);
        if (effective < todayInBusinessTz()) { setErr('A new price cannot start in the past. Existing charges keep their price.'); return; }
        const versions = [...rate.priceVersions.filter((v) => v.effective !== effective), { id: `v${rate.priceVersions.length + 1}_${effective}`, effective, cents }].sort((a, b) => a.effective.localeCompare(b.effective));
        await updateDoc(doc(db, 'catalogRates', id), { priceVersions: versions });
        onClose();
      } catch (e) { setErr((e as Error).message); }
    }}>
      <ul className="list">{rate.priceVersions.map((v) => <li key={v.id}><span className="grow">From {v.effective}</span><span className="num">{formatCents(v.cents)}</span></li>)}</ul>
      <div className="row2"><Field label="New billing rate" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" /><Field label="Starting" type="date" value={effective} onChange={(e) => setEffective(e.target.value)} required /></div>
      <p className="hint">Applies only to charges dated on or after the start date. This is the internal billing rate; the public advertised price is set separately in Website Studio.</p>
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}
