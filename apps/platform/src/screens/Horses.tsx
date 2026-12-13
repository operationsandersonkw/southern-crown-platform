import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { addDoc, deleteDoc, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  ageText, careReminders, COMMON_VACCINES, dueState, dueText, formatCents, formatDay, formatTime, heightText, parseDollars, RECORD_KINDS, RECORD_LABELS,
  suggestNextDue, todayInBusinessTz, horseHealth, addMonths, careKindOf, HEALTH_WORDS, type BoardAssignment, type CareVisit, type HealthState, type HorseRecord, type PlannedCare, type RecordKind,
} from '@sce/domain';
import { can, useProfile } from '../lib/auth';
import { useCol, useDocData, dref, cref, type Row } from '../lib/data';
import { useModules } from '../lib/modules';
import { useUnsavedWarning } from '../lib/unsaved';
import { useAccounts, useCatalog, useHorses, type Horse, type LessonDoc } from '../lib/lookups';
import { Badge, Card, Empty, Field, Page, Segmented, Select, TextArea } from '../ui/kit';
import { FormSheet } from '../ui/FormSheet';
import { COATS, HorseAvatar, HorsePortrait } from '../ui/HorsePortrait';
import { toast } from '../ui/toast';

const CLASSES = [['private', 'Privately owned'], ['farm', 'Farm-owned'], ['leased', 'Leased'], ['lesson', 'Lesson horse'], ['pony', 'Pony']] as const;
const SEXES = [['mare', 'Mare'], ['gelding', 'Gelding'], ['stallion', 'Stallion']] as const;
const ROLES: Record<string, string> = { owner: 'Owner', co_owner: 'Co-owner', lessee: 'Leases', authorized: 'Authorized person' };
const RIDE_KINDS: Record<string, string> = { ride: 'Ride', lesson: 'Lesson', training: 'Training ride', groundwork: 'Groundwork', lunge: 'Lunge', hack: 'Trail / hack', show: 'Show' };
type Access = { horseId: string; accountId: string; role: string; start?: string | null; end?: string | null; emergencyContact?: { name?: string; phone?: string; relation?: string } | null; notes?: string };
type RideLog = { horseId: string; date: string; kind: string; rider?: string; minutes?: number | null; notes?: string; rating?: number | null; sharing: string; sample?: boolean };

/** Horses · Boarding · Care: the three places under the Horses tab (D61). */
export function HorsesNav() {
  const { on } = useModules();
  return (
    <nav className="subnav" aria-label="Horses">
      <NavLink to="/horses" end className={({ isActive }) => (isActive ? 'on' : '')}>All horses</NavLink>
      <NavLink to="/horses/health" className={({ isActive }) => (isActive ? 'on' : '')}>Health</NavLink>
      <NavLink to="/horses/feed-chart" className={({ isActive }) => (isActive ? 'on' : '')}>Feed chart</NavLink>
      {on('boarding') && <NavLink to="/boarding" className={({ isActive }) => (isActive ? 'on' : '')}>Boarding</NavLink>}
      {on('care') && <NavLink to="/care" className={({ isActive }) => (isActive ? 'on' : '')}>Barn Care</NavLink>}
    </nav>
  );
}

/**
 * One page for the feed room (R2-6): every active horse's feeding, medications and alerts.
 * Phones get one card per horse; print and wide screens get a compact table. Tap a horse to edit
 * its feeding right here; the chart and the profile share the same record.
 */
export function FeedChart() {
  const today = todayInBusinessTz();
  const me = useProfile();
  const horses = useHorses();
  const [editing, setEditing] = useState<string | null>(null);
  const list = horses.sorted.filter((h) => h.status !== 'archived');
  const meds = (h: Horse) => (h.medications ?? []).filter((m) => !m.until || m.until >= today);
  const editable = can(me, 'horses');
  const alerts = (h: Horse) => <>
    {h.allergies && <div className="feed-alert">Allergies: {h.allergies}</div>}
    {h.restrictions && <div className="feed-alert">{h.restrictions}</div>}
  </>;
  const medsList = (h: Horse) => meds(h).map((m, i) => <div key={i} className="feed-med"><strong>{m.name}</strong>{m.dose ? ` ${m.dose}` : ''}{m.when ? ` · ${m.when}` : ''}{m.until ? <span className="sub"> (until {formatDay(m.until, 'short')})</span> : null}</div>);
  const editing_ = editing ? horses.byId[editing] : null;
  return (
    <Page title="Feed chart" action={<button className="btn btn-quiet btn-sm noprint" onClick={() => window.print()}>Print</button>}>
      <div className="noprint"><HorsesNav /></div>
      <p className="print-only feed-print-title"><strong>Feed chart</strong> · {formatDay(today, 'long')}</p>
      {horses.loading ? <Empty>Loading…</Empty> : list.length === 0 ? <Card><Empty>No horses yet.</Empty></Card> : <>
        <div className="feed-cards noprint" data-testid="feed-cards">{list.map((h) => {
          const f = h.feeding ?? {};
          const body = <>
            <div className="feed-card-head"><span className="title">{h.name}</span>{h.stall ? <span className="sub">Stall {h.stall}</span> : null}</div>
            {alerts(h)}
            <dl className="feed-dl">
              {f.am && <><dt>Morning</dt><dd>{f.am}</dd></>}
              {f.midday && <><dt>Midday</dt><dd>{f.midday}</dd></>}
              {f.pm && <><dt>Evening</dt><dd>{f.pm}</dd></>}
              {f.hay && <><dt>Hay</dt><dd>{f.hay}</dd></>}
              {f.supplements && <><dt>Supplements</dt><dd>{f.supplements}</dd></>}
              {meds(h).length > 0 && <><dt>Medications</dt><dd>{medsList(h)}</dd></>}
            </dl>
            {f.notes && <div className="feed-note">{f.notes}</div>}
            {!f.am && !f.pm && !f.hay && <div className="muted small">No feeding entered yet.</div>}
          </>;
          return editable
            ? <button key={h.id} type="button" className="card feed-card" aria-label={`Edit feeding for ${h.name}`} onClick={() => setEditing(h.id)}>{body}</button>
            : <div key={h.id} className="card feed-card">{body}</div>;
        })}</div>
        <div className="feed-chart-wrap">
          <table className="feed-chart">
            <thead><tr><th scope="col">Horse</th><th scope="col">Morning</th><th scope="col">Midday</th><th scope="col">Evening</th><th scope="col">Hay</th><th scope="col">Supplements & medications</th></tr></thead>
            <tbody>{list.map((h) => {
              const f = h.feeding ?? {};
              return (
                <tr key={h.id}>
                  <th scope="row">{editable ? <button type="button" className="linkish-row feed-name" onClick={() => setEditing(h.id)} aria-label={`Edit feeding for ${h.name} (table)`}>{h.name}</button> : h.name}{h.stall ? <div className="sub">Stall {h.stall}</div> : null}</th>
                  <td>{f.am || '—'}</td><td>{f.midday || '—'}</td><td>{f.pm || '—'}</td><td>{f.hay || '—'}</td>
                  <td>
                    {f.supplements && <div>{f.supplements}</div>}
                    {medsList(h)}
                    {f.notes && <div className="sub">{f.notes}</div>}
                    {alerts(h)}
                    {!f.supplements && !meds(h).length && !f.notes && !h.allergies && !h.restrictions && '—'}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </>}
      <p className="hint noprint">{editable ? 'Tap a horse to change its feeding. ' : ''}The chart and each horse's profile show the same information. Finished medications drop off automatically.</p>
      {editing_ && <FeedingSheet id={editing_.id} h={editing_} onClose={() => setEditing(null)} />}
    </Page>
  );
}

/* ------------------------------------------------------------------ R2-5 health overview */

const HEALTH_TONE: Record<HealthState, 'good' | 'warn' | 'bad' | 'neutral'> = { ok: 'good', soon: 'warn', overdue: 'bad', unknown: 'neutral' };
function HealthCell({ label, state, date, expires }: { label: string; state: HealthState; date: string | null; expires?: boolean }) {
  return (
    <div className="health-cell"><span className="health-label">{label}</span>
      <Badge tone={HEALTH_TONE[state]}>{state === 'overdue' && expires ? 'Expired' : HEALTH_WORDS[state]}</Badge>
      {date && <span className="sub">{expires ? 'Expires' : state === 'overdue' ? 'Was due' : 'Next'} {formatDay(date, 'short')}</span>}
    </div>
  );
}
export function usePlannedCare(enabled: boolean): PlannedCare[] {
  const visits = useCol<CareVisit>(enabled ? 'careVisits' : null, [where('status', '==', 'planned')], 'planned');
  return visits.data.filter((v) => !v.completedOn).map((v) => ({ horseIds: v.lines.map((l) => l.horseId), kind: careKindOf(v), date: v.date }));
}

/** Every horse's vaccinations, Coggins, farrier and dental in one place (R2-5). */
export function HealthOverview() {
  const today = todayInBusinessTz();
  const me = useProfile();
  const { on } = useModules();
  const horses = useHorses();
  const records = useCol<HorseRecord>('horseRecords');
  const planned = usePlannedCare(on('care') && (can(me, 'care') || can(me, 'finance')));
  const list = horses.sorted.filter((h) => h.status !== 'archived');
  const rows = list.map((h) => ({ h, x: horseHealth(h.id, records.data, today, planned) }));
  const count = (k: 'coggins' | 'vaccines', s: HealthState[]) => rows.filter((r) => s.includes(r.x[k])).length;
  const noCoggins = count('coggins', ['unknown']);
  const cogginsBad = count('coggins', ['overdue', 'soon']);
  const vaccBad = count('vaccines', ['overdue', 'soon']);
  return (
    <Page title="Health" action={<Link className="btn btn-quiet btn-sm" to="/horses/vaccinations">Update vaccinations</Link>}>
      <HorsesNav />
      <div className="stat-row" style={{ marginBottom: 12 }}>
        <div className={`stat-tile${cogginsBad ? ' bad' : ''}`}><span className="qf-label">Coggins expiring or expired</span><span className="stat-num">{cogginsBad}</span><span className="sub">{noCoggins ? `${noCoggins} with none on file` : 'Every horse has one on file'}</span></div>
        <div className={`stat-tile${vaccBad ? ' bad' : ''}`}><span className="qf-label">Vaccinations due</span><span className="stat-num">{vaccBad}</span><span className="sub">in the next 30 days or overdue</span></div>
      </div>
      {horses.loading ? <Empty>Loading…</Empty> : list.length === 0 ? <Card><Empty>No horses yet.</Empty></Card> : (
        <div className="health-list" data-testid="health-overview">{rows.map(({ h, x }) => (
          <Link key={h.id} to={`/horses/${h.id}?tab=health`} className="card health-card">
            <div className="health-head"><HorseAvatar h={h} size={40} /><span className="title">{h.name}</span>{h.allergies && <span className="feed-alert small">Allergies: {h.allergies}</span>}</div>
            <div className="health-grid">
              <HealthCell label="Vaccinations" state={x.vaccines} date={x.vaccinesDue} />
              <HealthCell label="Coggins" state={x.coggins} date={x.cogginsExpires} expires />
              <HealthCell label="Farrier" state={x.farrier} date={x.nextFarrier} />
              <HealthCell label="Dental" state={x.dental} date={x.nextDental} />
            </div>
          </Link>
        ))}</div>
      )}
      <p className="hint">“Not on file” means nothing has been recorded. A horse is never assumed to be current. Completing a Barn Care appointment updates these automatically.</p>
    </Page>
  );
}

/** One date for the whole barn, with exceptions for individual horses (R2-5). */
export function VaccinationUpdate() {
  const today = todayInBusinessTz();
  const me = useProfile();
  const nav = useNavigate();
  const horses = useHorses();
  const list = horses.sorted.filter((h) => h.status !== 'archived');
  const [f, setF] = useState({ date: today, months: '12', details: '', provider: '' });
  const [skip, setSkip] = useState<Record<string, boolean>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const chosen = list.filter((h) => !skip[h.id]);
  useUnsavedWarning(!busy && (!!f.details || Object.keys(skip).length > 0 || Object.keys(own).length > 0));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!chosen.length) { setErr('Choose at least one horse.'); return; }
    if (f.date > today) { setErr('The date cannot be in the future.'); return; }
    setBusy(true);
    try {
      const b = writeBatch(db);
      for (const h of chosen) {
        const date = own[h.id] || f.date;
        if (date > today) throw new Error(`${h.name}: the date cannot be in the future.`);
        b.set(dref('horseRecords', `vacc-${h.id}-${date}`), {
          horseId: h.id, kind: 'vaccination', date, title: f.details.trim() || 'Vaccinations', provider: f.provider.trim(), notes: '',
          nextDue: addMonths(date, Number(f.months)), sharing: 'barn', updatedAt: serverTimestamp(), updatedBy: me.uid,
        });
      }
      await b.commit();
      toast(`Vaccinations recorded for ${chosen.length} horse${chosen.length === 1 ? '' : 's'}`);
      setBusy(false);
      nav('/horses/health', { replace: true });
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  };
  return (
    <Page title="Update vaccinations" back="/horses/health">
      <form onSubmit={save}>
        <Card>
          <div className="row2"><Field label="Date given" type="date" value={f.date} max={today} onChange={(e) => setF({ ...f, date: e.target.value })} required />
            <Select label="Next due" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} options={[{ value: '6', label: 'In 6 months' }, { value: '12', label: 'In a year' }]} /></div>
          <Field label="Which vaccines (optional)" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} maxLength={120} placeholder="Spring: EWT, West Nile, Rabies" />
          <Field label="Veterinarian (optional)" value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} maxLength={120} />
        </Card>
        <Card title={`Horses (${chosen.length} of ${list.length})`}>
          <p className="hint" style={{ marginTop: 0 }}>Uncheck a horse that was not vaccinated. Give a different date for one that was done another day.</p>
          <ul className="list pick-list">{list.map((h) => (
            <li key={h.id}><label className="check grow" style={{ minHeight: 0 }}><input type="checkbox" checked={!skip[h.id]} onChange={(e) => setSkip({ ...skip, [h.id]: !e.target.checked })} aria-label={h.name} /><span className="title">{h.name}</span></label>
              {!skip[h.id] && <input type="date" className="date-small" aria-label={`Different date for ${h.name}`} value={own[h.id] ?? ''} max={today} onChange={(e) => setOwn({ ...own, [h.id]: e.target.value })} />}</li>
          ))}</ul>
        </Card>
        {err && <p className="notice" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>Save for {chosen.length} horse{chosen.length === 1 ? '' : 's'}</button>
      </form>
    </Page>
  );
}

export function horseSubtitle(h: Horse, today: string): string {
  return [h.breed, h.sex ? SEXES.find((s) => s[0] === h.sex)?.[1] : '', ageText(h.birthYear, today), heightText(h.heightHands, h.heightInches)].filter(Boolean).join(' · ');
}

export function Horses() {
  const today = todayInBusinessTz();
  const me = useProfile();
  const horses = useHorses();
  const accounts = useAccounts();
  const records = useCol<HorseRecord>(can(me, 'horses') || can(me, 'care') ? 'horseRecords' : null);
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const active = new Set(horses.data.filter((h) => h.status !== 'archived').map((h) => h.id));
  const due = careReminders(records.data, today, 30, active);
  const dueBy = (id: string) => due.filter((d) => d.horseId === id);
  const list = horses.sorted.filter((h) => (showArchived ? h.status === 'archived' : h.status !== 'archived') && (!q || `${h.name} ${h.barnName ?? ''} ${h.breed ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  const archivedCount = horses.data.filter((h) => h.status === 'archived').length;
  return (
    <Page title="Horses" action={can(me, 'horses') ? <Link className="btn btn-primary btn-sm" to="/horses/new">+ Horse</Link> : undefined}>
      <HorsesNav />
      {horses.data.length > 6 && <div className="field"><input type="search" placeholder="Search horses" aria-label="Search horses" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
      {horses.loading ? <Empty>Loading…</Empty> : list.length === 0 ? <Card><Empty>{q ? 'No horses match.' : showArchived ? 'No archived horses.' : 'No horses yet. Add your first horse to start its profile.'}</Empty></Card> : (
        <div className="horse-grid">
          {list.map((h) => {
            const d = dueBy(h.id);
            const owner = h.ownerAccountId ? accounts.byId[h.ownerAccountId]?.name : h.classifications.includes('farm') ? 'Farm-owned' : '';
            return (
              <Link key={h.id} to={`/horses/${h.id}`} className="horse-card">
                <HorseAvatar h={h} size={64} />
                <span className="grow">
                  <span className="title">{h.name}{h.barnName && h.barnName !== h.name ? <span className="muted"> “{h.barnName}”</span> : null}</span>
                  <span className="sub">{horseSubtitle(h, today) || h.classifications.map((c) => CLASSES.find((x) => x[0] === c)?.[1] ?? c).join(', ')}</span>
                  <span className="sub">{[owner, h.stall ? `Stall ${h.stall}` : ''].filter(Boolean).join(' · ')}</span>
                  {d.length > 0 && <span className="horse-due">{d.some((x) => x.state === 'overdue') ? <Badge tone="bad">{d.length === 1 ? `${d[0]!.title} overdue` : `${d.length} care items due`}</Badge> : <Badge tone="warn">{d.length === 1 ? `${d[0]!.title} due soon` : `${d.length} care items due soon`}</Badge>}</span>}
                </span>
                <span aria-hidden="true" className="chev">›</span>
              </Link>
            );
          })}
        </div>
      )}
      {archivedCount > 0 && <button className="linkish-row small muted" onClick={() => setShowArchived(!showArchived)}>{showArchived ? 'Show current horses' : `Show archived horses (${archivedCount})`}</button>}
    </Page>
  );
}

/* ------------------------------------------------------------------ profile */

export function HorseProfile() {
  const { id = '' } = useParams();
  const me = useProfile();
  const { on } = useModules();
  const today = todayInBusinessTz();
  const horse = useDocData<Horse>(`horses/${id}`);
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'overview' | 'health' | 'rides' | 'media'>(() => (params.get('tab') as 'health' | null) ?? (sessionStorage.getItem(`horseTab:${id}`) as 'overview') ?? 'overview');
  useEffect(() => { sessionStorage.setItem(`horseTab:${id}`, tab); }, [id, tab]);
  if (horse.loading) return <Page title="Horse" back="/horses"><Empty>Loading…</Empty></Page>;
  if (!horse.data) return <Page title="Horse" back="/horses"><Empty>{horse.error ?? 'This horse could not be found.'}</Empty></Page>;
  const h = horse.data;
  const editable = can(me, 'horses');
  return (
    <main className="page wide horse-page">
      <div className="page-head"><Link className="back" to="/horses" aria-label="Back to horses">‹</Link><span className="grow" />{editable && <Link className="btn btn-quiet btn-sm" to={`/horses/${id}/edit`}>Edit details</Link>}</div>
      <section className="horse-hero">
        <div className="horse-hero-pic">{h.photo?.sample ? <HorsePortrait {...h.photo.sample} label={`${h.name} (sample image)`} /> : <div className="avatar-initial big" aria-hidden="true">{h.name.slice(0, 1)}</div>}</div>
        <div className="horse-hero-text">
          <h1>{h.name}</h1>
          {h.barnName && h.barnName !== h.name && <p className="muted" style={{ margin: '0 0 4px' }}>Barn name “{h.barnName}”</p>}
          <p className="horse-facts">{horseSubtitle(h, today) || 'Add breed, age and height in Edit details.'}</p>
          <div className="chips static">
            {h.classifications.map((c) => <span key={c} className="chip">{CLASSES.find((x) => x[0] === c)?.[1] ?? c}</span>)}
            {h.status === 'archived' && <span className="chip">Archived</span>}
            {h.sample && <span className="chip sample-chip">Sample horse</span>}
          </div>
          <div className="quickfacts">
            <div><span className="qf-label">Stall</span><span>{h.stall || '—'}</span></div>
            <div><span className="qf-label">Turnout</span><span>{h.turnout || '—'}</span></div>
            <div><span className="qf-label">Color</span><span>{h.color || (h.coat ? COATS[h.coat]?.label : '') || '—'}</span></div>
          </div>
        </div>
      </section>
      <div className="tabs-row"><Segmented label="Sections" value={tab} onChange={setTab} options={[{ value: 'overview', label: 'Overview' }, { value: 'health', label: 'Health' }, { value: 'rides', label: 'Rides' }, { value: 'media', label: 'Photos & files' }]} /></div>
      {tab === 'overview' && <Overview id={id} h={h} editable={editable} boarding={on('boarding') && can(me, 'finance')} />}
      {tab === 'health' && <Health id={id} h={h} careOn={on('care')} />}
      {tab === 'rides' && <Rides id={id} h={h} />}
      {tab === 'media' && <Media h={h} />}
    </main>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return <div className="info"><span className="qf-label">{label}</span><span>{children || <span className="muted">Not set</span>}</span></div>;
}
const tel = (p?: string) => (p ? <a href={`tel:${p.replace(/[^\d+]/g, '')}`}>{p}</a> : null);

function Overview({ id, h, editable, boarding }: { id: string; h: Row<Horse>; editable: boolean; boarding: boolean }) {
  const me = useProfile();
  const accounts = useAccounts();
  const access = useCol<Access>('horseAccess', [where('horseId', '==', id)], id);
  const board = useCol<BoardAssignment>(boarding ? 'boardAssignments' : null, [where('horseId', '==', id)], id);
  const types = useCatalog('boardType');
  const [edit, setEdit] = useState<null | 'care' | 'feed' | 'meds' | 'team' | 'access' | 'alerts'>(null);
  const today = todayInBusinessTz();
  const currentBoard = board.data.find((a) => a.start <= today && (!a.end || a.end >= today));
  const meds = h.medications ?? [];
  const f = h.feeding ?? {};
  const NAMES: Record<string, string> = { care: 'stall and turnout', feed: 'feeding', meds: 'medications', team: 'care team', access: 'owner or contact', alerts: 'allergies and restrictions' };
  const edBtn = (k: typeof edit, label = 'Edit') => (editable ? <button className="btn btn-quiet btn-sm" aria-label={`${label === 'Edit' ? 'Edit' : 'Add'} ${NAMES[k!]}`} onClick={() => setEdit(k)}>{label}</button> : undefined);
  return (
    <div className="two-col">
      <div>
        <Card title="Owners & contacts" action={edBtn('access', '+ Add')}>
          {h.ownerAccountId && <p className="small" style={{ marginTop: 0 }}>Billed to <Link to={`/clients/${h.ownerAccountId}`}>{accounts.byId[h.ownerAccountId]?.name ?? 'client'}</Link> for board and care.</p>}
          {access.data.length === 0 ? <Empty>{h.classifications.includes('farm') ? 'Farm-owned. Add a lessee or authorized person if needed.' : 'Add the owner and an emergency contact.'}</Empty> : (
            <ul className="list">{access.data.sort((a, b) => a.role.localeCompare(b.role)).map((a) => (
              <li key={a.id} className="wrap"><div className="grow">
                <div className="title">{accounts.byId[a.accountId]?.name ?? 'Client'} <span className="muted small">· {ROLES[a.role] ?? a.role}</span></div>
                {a.emergencyContact?.name && <div className="sub">Emergency: {a.emergencyContact.name}{a.emergencyContact.relation ? ` (${a.emergencyContact.relation})` : ''} {tel(a.emergencyContact.phone)}</div>}
                {(a.start || a.end) && <div className="sub">{a.start ? `Since ${formatDay(a.start)}` : ''}{a.end ? ` · until ${formatDay(a.end)}` : ''}</div>}
              </div>{editable && <button className="btn btn-quiet btn-sm" onClick={async () => { if (!window.confirm('Remove this person from the horse? Their client record is kept.')) return; await deleteDoc(dref('horseAccess', a.id)); toast('Removed'); }} disabled={me.role !== 'owner'}>Remove</button>}</li>
            ))}</ul>
          )}
          <p className="hint">Everything on this horse stays private to the barn. Nothing is shared with owners unless you choose to share it.</p>
        </Card>
        <Card title="Stall & turnout" action={edBtn('care')}>
          <div className="info-grid"><Info label="Stall">{h.stall}</Info><Info label="Turnout">{h.turnout}</Info></div>
          {h.turnoutNotes && <p className="small" style={{ marginBottom: 0 }}>{h.turnoutNotes}</p>}
        </Card>
        <Card title="Feeding" action={edBtn('feed')}>
          {!f.am && !f.pm && !f.hay && !f.midday ? <Empty>No feeding instructions yet.</Empty> : (
            <table className="feed"><tbody>
              {f.am && <tr><th>Morning</th><td>{f.am}</td></tr>}
              {f.midday && <tr><th>Midday</th><td>{f.midday}</td></tr>}
              {f.pm && <tr><th>Evening</th><td>{f.pm}</td></tr>}
              {f.hay && <tr><th>Hay</th><td>{f.hay}</td></tr>}
              {f.supplements && <tr><th>Supplements</th><td>{f.supplements}</td></tr>}
            </tbody></table>
          )}
          {f.notes && <p className="notice small" style={{ marginBottom: 0 }}>{f.notes}</p>}
        </Card>
      </div>
      <div>
        <Card title="Allergies & restrictions" action={edBtn('alerts')} className={h.allergies || h.restrictions ? 'card-alert' : undefined}>
          {!h.allergies && !h.restrictions ? <Empty>None recorded.</Empty> : <div className="info-grid">
            {h.allergies && <Info label="Allergies">{h.allergies}</Info>}
            {h.restrictions && <Info label="Restrictions & injuries">{h.restrictions}</Info>}
          </div>}
        </Card>
        <Card title="Medications" action={edBtn('meds')}>
          {meds.length === 0 ? <Empty>No current medications.</Empty> : <ul className="list">{meds.map((m, i) => (
            <li key={i}><div className="grow"><div className="title">{m.name}{m.dose ? ` · ${m.dose}` : ''}</div><div className="sub">{[m.when, m.until ? `until ${formatDay(m.until)}` : ''].filter(Boolean).join(' · ')}</div>{m.notes && <div className="sub">{m.notes}</div>}</div>
              {m.until && m.until < today && <Badge>Finished</Badge>}</li>
          ))}</ul>}
        </Card>
        <Card title="Care team" action={edBtn('team')}>
          <div className="info-grid"><Info label="Veterinarian">{h.vet?.name}{h.vet?.phone ? <><br />{tel(h.vet.phone)}</> : null}</Info><Info label="Farrier">{h.farrier?.name}{h.farrier?.phone ? <><br />{tel(h.farrier.phone)}</> : null}</Info></div>
          {h.emergencyNotes && <p className="notice small" style={{ marginBottom: 0 }}><strong>In an emergency:</strong> {h.emergencyNotes}</p>}
        </Card>
        {boarding && <Card title="Boarding" action={<Link className="btn btn-quiet btn-sm" to="/boarding">Open</Link>}>
          {currentBoard ? <p style={{ margin: 0 }}>{types.byId[currentBoard.boardTypeId]?.name ?? 'Board'} · {currentBoard.rateCentsOverride != null ? `${formatCents(currentBoard.rateCentsOverride)} a month (custom)` : 'standard rate'}<br /><span className="small muted">Since {formatDay(currentBoard.start, 'long')}{currentBoard.end ? `, until ${formatDay(currentBoard.end, 'long')}` : ''}</span></p> : <Empty>Not boarding.</Empty>}
        </Card>}
        {h.careNotes && <Card title="Notes"><p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{h.careNotes}</p></Card>}
      </div>
      {edit === 'care' && <PatchSheet title="Stall & turnout" id={id} onClose={() => setEdit(null)} initial={{ stall: h.stall ?? '', turnout: h.turnout ?? '', turnoutNotes: h.turnoutNotes ?? '' }} render={(v, set) => <>
        <div className="row2"><Field label="Stall" value={v.stall} onChange={(e) => set('stall', e.target.value)} maxLength={20} placeholder="4" /><Field label="Turnout" value={v.turnout} onChange={(e) => set('turnout', e.target.value)} maxLength={60} placeholder="Front pasture, days" /></div>
        <TextArea label="Turnout notes" value={v.turnoutNotes} onChange={(e) => set('turnoutNotes', e.target.value)} maxLength={500} placeholder="Goes out with Maple. Fly mask in summer." />
      </>} toPatch={(v) => ({ stall: v.stall.trim(), turnout: v.turnout.trim(), turnoutNotes: v.turnoutNotes.trim() })} />}
      {edit === 'feed' && <FeedingSheet id={id} h={h} onClose={() => setEdit(null)} />}
      {edit === 'team' && <PatchSheet title="Care team" id={id} onClose={() => setEdit(null)} initial={{ vetName: h.vet?.name ?? '', vetPhone: h.vet?.phone ?? '', farrierName: h.farrier?.name ?? '', farrierPhone: h.farrier?.phone ?? '', emergencyNotes: h.emergencyNotes ?? '' }} render={(v, set) => <>
        <div className="row2"><Field label="Veterinarian" value={v.vetName} onChange={(e) => set('vetName', e.target.value)} maxLength={80} /><Field label="Vet phone" type="tel" value={v.vetPhone} onChange={(e) => set('vetPhone', e.target.value)} maxLength={40} /></div>
        <div className="row2"><Field label="Farrier" value={v.farrierName} onChange={(e) => set('farrierName', e.target.value)} maxLength={80} /><Field label="Farrier phone" type="tel" value={v.farrierPhone} onChange={(e) => set('farrierPhone', e.target.value)} maxLength={40} /></div>
        <TextArea label="In an emergency" value={v.emergencyNotes} onChange={(e) => set('emergencyNotes', e.target.value)} maxLength={500} placeholder="Owner approves treatment up to $1,000. Insured with …" />
      </>} toPatch={(v) => ({ vet: { name: v.vetName.trim(), phone: v.vetPhone.trim() }, farrier: { name: v.farrierName.trim(), phone: v.farrierPhone.trim() }, emergencyNotes: v.emergencyNotes.trim() })} />}
      {edit === 'alerts' && <PatchSheet title="Allergies & restrictions" id={id} onClose={() => setEdit(null)} initial={{ allergies: h.allergies ?? '', restrictions: h.restrictions ?? '' }} render={(v, set) => <>
        <TextArea label="Allergies" value={v.allergies} onChange={(e) => set('allergies', e.target.value)} maxLength={300} placeholder="Penicillin. Sensitive to fly spray with permethrin." />
        <TextArea label="Restrictions & injuries" value={v.restrictions} onChange={(e) => set('restrictions', e.target.value)} maxLength={300} placeholder="Walk only until cleared by the vet. No jumping." />
      </>} toPatch={(v) => ({ allergies: v.allergies.trim(), restrictions: v.restrictions.trim() })} />}
      {edit === 'meds' && <MedsSheet id={id} meds={meds} onClose={() => setEdit(null)} />}
      {edit === 'access' && <AccessSheet horseId={id} onClose={() => setEdit(null)} />}
    </div>
  );
}

/** A small edit sheet that patches part of the horse document. */
function PatchSheet<V extends Record<string, string>>({ title, id, initial, render, toPatch, onClose }: { title: string; id: string; initial: V; render: (v: V, set: (k: keyof V, x: string) => void) => ReactNode; toPatch: (v: V) => Record<string, unknown>; onClose: () => void }) {
  const me = useProfile();
  const [v, setV] = useState<V>(initial);
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormSheet title={title} submitLabel="Save" onClose={onClose} onSubmit={async () => {
      try { await updateDoc(dref('horses', id), { ...toPatch(v), updatedAt: serverTimestamp(), updatedBy: me.uid }); toast(`${title} saved`); onClose(); } catch (e) { setErr((e as Error).message); }
    }}>
      {render(v, (k, x) => setV({ ...v, [k]: x }))}
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

/** The one feeding editor, used on the profile and on the feed chart: both show the same record. */
function FeedingSheet({ id, h, onClose }: { id: string; h: Horse; onClose: () => void }) {
  const f = h.feeding ?? {};
  return <PatchSheet title={`Feeding for ${h.name}`} id={id} onClose={onClose} initial={{ am: f.am ?? '', midday: f.midday ?? '', pm: f.pm ?? '', hay: f.hay ?? '', supplements: f.supplements ?? '', notes: f.notes ?? '' }} render={(v, set) => <>
    <Field label="Morning" value={v.am} onChange={(e) => set('am', e.target.value)} maxLength={200} placeholder="2 qt senior feed" />
    <Field label="Midday" value={v.midday} onChange={(e) => set('midday', e.target.value)} maxLength={200} />
    <Field label="Evening" value={v.pm} onChange={(e) => set('pm', e.target.value)} maxLength={200} />
    <Field label="Hay" value={v.hay} onChange={(e) => set('hay', e.target.value)} maxLength={200} placeholder="2 flakes, soaked" />
    <Field label="Supplements" value={v.supplements} onChange={(e) => set('supplements', e.target.value)} maxLength={200} />
    <TextArea label="Special instructions" value={v.notes} onChange={(e) => set('notes', e.target.value)} maxLength={500} placeholder="No alfalfa. Soak hay." />
    <p className="hint">Medications and allergies are on the horse's profile and show on the chart automatically.</p>
  </>} toPatch={(v) => ({ feeding: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])) })} />;
}

function MedsSheet({ id, meds, onClose }: { id: string; meds: NonNullable<Horse['medications']>; onClose: () => void }) {
  const me = useProfile();
  const [list, setList] = useState(meds.length ? meds.map((m) => ({ ...m })) : [{ name: '', dose: '', when: '', until: '', notes: '' }]);
  const set = (i: number, k: string, x: string) => setList(list.map((m, j) => (j === i ? { ...m, [k]: x } : m)));
  return (
    <FormSheet title="Medications" submitLabel="Save" onClose={onClose} onSubmit={async () => {
      const clean = list.filter((m) => m.name.trim()).map((m) => ({ name: m.name.trim(), dose: (m.dose ?? '').trim(), when: (m.when ?? '').trim(), until: m.until ?? '', notes: (m.notes ?? '').trim() }));
      await updateDoc(dref('horses', id), { medications: clean, updatedAt: serverTimestamp(), updatedBy: me.uid });
      toast('Medications saved'); onClose();
    }}>
      {list.map((m, i) => (
        <div key={i} className="subcard">
          <div className="row2"><Field label="Medication" value={m.name} onChange={(e) => set(i, 'name', e.target.value)} maxLength={80} placeholder="Bute" /><Field label="Dose" value={m.dose ?? ''} onChange={(e) => set(i, 'dose', e.target.value)} maxLength={60} placeholder="1 g" /></div>
          <div className="row2"><Field label="When" value={m.when ?? ''} onChange={(e) => set(i, 'when', e.target.value)} maxLength={60} placeholder="Morning feed" /><Field label="Until (optional)" type="date" value={m.until ?? ''} onChange={(e) => set(i, 'until', e.target.value)} /></div>
          <Field label="Notes" value={m.notes ?? ''} onChange={(e) => set(i, 'notes', e.target.value)} maxLength={200} />
          <button type="button" className="linkish-row small" onClick={() => setList(list.filter((_, j) => j !== i))}>Remove this medication</button>
        </div>
      ))}
      <button type="button" className="btn btn-quiet btn-block" onClick={() => setList([...list, { name: '', dose: '', when: '', until: '', notes: '' }])}>+ Add another</button>
    </FormSheet>
  );
}

function AccessSheet({ horseId, onClose }: { horseId: string; onClose: () => void }) {
  const me = useProfile();
  const accounts = useAccounts();
  const [v, setV] = useState({ accountId: '', role: 'owner', start: '', name: '', phone: '', relation: '' });
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormSheet title="Add an owner or contact" submitLabel="Add" onClose={onClose} onSubmit={async () => {
      if (!v.accountId) { setErr('Choose a client.'); return; }
      try {
        await setDoc(dref('horseAccess', `${horseId}_${v.accountId}`), {
          horseId, accountId: v.accountId, role: v.role, start: v.start || null, end: null,
          emergencyContact: v.name.trim() ? { name: v.name.trim(), phone: v.phone.trim(), relation: v.relation.trim() } : null,
          updatedAt: serverTimestamp(), updatedBy: me.uid,
        });
        toast('Contact added'); onClose();
      } catch (e) { setErr((e as Error).message); }
    }}>
      <Select label="Client" value={v.accountId} onChange={(e) => setV({ ...v, accountId: e.target.value })} placeholder="Choose a client" options={accounts.active.map((a) => ({ value: a.id, label: a.name }))} />
      <Select label="Relationship to the horse" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} />
      <Field label="Since (optional)" type="date" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} />
      <p className="field-label" style={{ marginTop: 6 }}>Emergency contact (optional)</p>
      <div className="row2"><Field label="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={80} /><Field label="Phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} maxLength={40} /></div>
      <Field label="Relationship" value={v.relation} onChange={(e) => setV({ ...v, relation: e.target.value })} maxLength={40} placeholder="Spouse, parent…" />
      <p className="hint">This does not give anyone access to the app. It records who is connected to the horse.</p>
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

/* ------------------------------------------------------------------ health */

function Health({ id, h, careOn }: { id: string; h: Row<Horse>; careOn: boolean }) {
  const me = useProfile();
  const today = todayInBusinessTz();
  const records = useCol<HorseRecord>('horseRecords', [where('horseId', '==', id)], id);
  const visits = useCol<CareVisit>(careOn && (can(me, 'care') || can(me, 'finance')) ? 'careVisits' : null);
  const [adding, setAdding] = useState<RecordKind | null>(null);
  const [editing, setEditing] = useState<Row<HorseRecord> | null>(null);
  const reminders = careReminders(records.data, today, 30);
  const sorted = [...records.data].sort((a, b) => b.date.localeCompare(a.date));
  const vacc = sorted.filter((r) => r.kind === 'vaccination' || r.kind === 'coggins');
  // Latest record per vaccine shows its status; older ones stay in history.
  const latestVacc = vacc.filter((r, i) => vacc.findIndex((x) => x.kind === r.kind && (r.kind === 'coggins' || x.title.toLowerCase() === r.title.toLowerCase())) === i);
  const history = sorted.filter((r) => r.kind !== 'vaccination' && r.kind !== 'coggins');
  // A completed Barn Care appointment writes a history record; show the visit line only when it has not.
  const fromCare = new Set(records.data.map((r) => (r as HorseRecord & { careVisitId?: string }).careVisitId).filter(Boolean));
  const visitLines = visits.data.flatMap((v) => (v.lines ?? []).filter((l) => l.horseId === id && l.seen !== false && !fromCare.has(v.id)).map((l) => ({ v, l })));
  const planned: PlannedCare[] = visits.data.filter((v) => v.status === 'planned' && !v.completedOn).map((v) => ({ horseIds: v.lines.map((l) => l.horseId), kind: careKindOf(v), date: v.date }));
  const glance = horseHealth(id, records.data, today, planned);
  type Entry = { date: string; title: string; sub: string; kind: string; rec?: Row<HorseRecord>; visitId?: string };
  const entries: Entry[] = [
    ...history.map((r) => ({ date: r.date, title: r.title, sub: [RECORD_LABELS[r.kind], r.provider].filter(Boolean).join(' · '), kind: r.kind, rec: r })),
    ...visitLines.map(({ v, l }) => ({ date: v.date, title: l.service || 'Care visit', sub: `${v.providerName || 'Provider'} · from Barn Care${v.status === 'planned' ? ' · planned' : ''}`, kind: (v.categoryId ?? '').replace('care_', ''), visitId: v.id })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="two-col">
      <div>
        <Card title="At a glance" className="health-glance">
          <div className="health-grid" data-testid="health-glance">
            <HealthCell label="Vaccinations" state={glance.vaccines} date={glance.vaccinesDue} />
            <HealthCell label="Coggins" state={glance.coggins} date={glance.cogginsExpires} expires />
            <HealthCell label="Farrier" state={glance.farrier} date={glance.nextFarrier} />
            <HealthCell label="Dental" state={glance.dental} date={glance.nextDental} />
          </div>
          {(h.allergies || (h.medications ?? []).some((m) => !m.until || m.until >= today)) && <div className="feed-alert small" style={{ marginTop: 8 }}>{[h.allergies ? `Allergies: ${h.allergies}` : '', (h.medications ?? []).filter((m) => !m.until || m.until >= today).map((m) => m.name).join(', ') ? `Medications: ${(h.medications ?? []).filter((m) => !m.until || m.until >= today).map((m) => m.name).join(', ')}` : ''].filter(Boolean).join(' · ')}</div>}
          {glance.coggins === 'unknown' && <p className="hint">No Coggins on file. Add one so you are reminded before it expires.</p>}
        </Card>
        {reminders.length > 0 && <Card title="Coming due" className="attention"><ul className="list">{reminders.map((r) => (
          <li key={r.recordId}><div className="grow"><div className="title">{r.title}</div><div className="sub">{dueText(r.nextDue, today)} · {formatDay(r.nextDue, 'long')}</div></div><Badge tone={r.state === 'overdue' ? 'bad' : 'warn'}>{r.state === 'overdue' ? 'Overdue' : 'Soon'}</Badge></li>
        ))}</ul></Card>}
        <Card title="Vaccination & Coggins details" action={<div className="actions" style={{ margin: 0 }}><button className="btn btn-quiet btn-sm" onClick={() => setAdding('coggins')}>+ Coggins</button><button className="btn btn-quiet btn-sm" onClick={() => setAdding('vaccination')}>+ Vaccine</button></div>}>
          {latestVacc.length === 0 ? <Empty>No vaccinations or Coggins recorded yet.</Empty> : <ul className="list">{latestVacc.map((r) => {
            const st = r.nextDue ? dueState(r.nextDue, today) : 'ok';
            return <li key={r.id}><button className="rowlink linkish-row" onClick={() => setEditing(r)}><span className="grow"><span className="title">{r.kind === 'coggins' ? 'Coggins test' : r.title}</span><br /><span className="sub">Given {formatDay(r.date)}{r.nextDue ? ` · ${r.kind === 'coggins' ? 'expires' : 'due'} ${formatDay(r.nextDue)}` : ''}{r.sample ? ' · sample' : ''}</span></span>
              {r.nextDue && <Badge tone={st === 'overdue' ? 'bad' : st === 'soon' ? 'warn' : 'good'}>{st === 'overdue' ? (r.kind === 'coggins' ? 'Expired' : 'Overdue') : st === 'soon' ? 'Due soon' : 'Current'}</Badge>}</button></li>;
          })}</ul>}
        </Card>
      </div>
      <div>
        <Card title="Vet, dental & farrier history" action={<button className="btn btn-quiet btn-sm" onClick={() => setAdding('vet')}>+ Add</button>}>
          {entries.length === 0 ? <Empty>No history yet.</Empty> : <ul className="list timeline">{entries.map((e, i) => (
            <li key={i}>{e.rec ? <button className="rowlink linkish-row" onClick={() => setEditing(e.rec!)}><EntryBody e={e} /></button> : <Link className="rowlink" to={`/care/${e.visitId}`}><EntryBody e={e} /></Link>}</li>
          ))}</ul>}
          {careOn && <p className="hint">Barn Care appointments add to this history when you mark them done.</p>}
        </Card>
      </div>
      {(adding || editing) && <RecordSheet horseId={id} horseName={h.name} kind={editing?.kind ?? adding!} existing={editing} onClose={() => { setAdding(null); setEditing(null); }} />}
    </div>
  );
}
function EntryBody({ e }: { e: { date: string; title: string; sub: string; kind: string } }) {
  return <><span className={`dot dot-${e.kind}`} aria-hidden="true" /><span className="grow"><span className="title">{e.title}</span><br /><span className="sub">{formatDay(e.date)} · {e.sub}</span></span></>;
}

function RecordSheet({ horseId, horseName, kind: k0, existing, onClose }: { horseId: string; horseName: string; kind: RecordKind; existing: Row<HorseRecord> | null; onClose: () => void }) {
  const me = useProfile();
  const today = todayInBusinessTz();
  const [v, setV] = useState({
    kind: existing?.kind ?? k0, date: existing?.date ?? today, title: existing?.title ?? (k0 === 'coggins' ? 'Coggins test' : k0 === 'vaccination' ? '' : ''),
    provider: existing?.provider ?? '', notes: existing?.notes ?? '', nextDue: existing?.nextDue ?? suggestNextDue(k0, today) ?? '',
  });
  const [touchedDue, setTouchedDue] = useState(!!existing);
  const [err, setErr] = useState<string | null>(null);
  const dirty = !existing && (v.title.trim() !== '' || v.notes.trim() !== '');
  useUnsavedWarning(dirty);
  const setDate = (date: string) => setV({ ...v, date, nextDue: touchedDue ? v.nextDue : suggestNextDue(v.kind, date) ?? '' });
  const setKind = (kind: RecordKind) => setV({ ...v, kind, title: kind === 'coggins' ? 'Coggins test' : v.title === 'Coggins test' ? '' : v.title, nextDue: touchedDue ? v.nextDue : suggestNextDue(kind, v.date) ?? '' });
  const save = async () => {
    const title = v.title.trim() || (v.kind === 'coggins' ? 'Coggins test' : RECORD_LABELS[v.kind]);
    if (v.nextDue && v.nextDue < v.date) { setErr('The next due date must be after the date of this record.'); return; }
    const data = { horseId, kind: v.kind, date: v.date, title, provider: v.provider.trim(), notes: v.notes.trim(), nextDue: v.nextDue || null, sharing: existing?.sharing ?? 'barn', updatedAt: serverTimestamp(), updatedBy: me.uid };
    try {
      if (existing) await updateDoc(dref('horseRecords', existing.id), data);
      else await addDoc(cref('horseRecords'), { ...data, createdAt: serverTimestamp(), createdBy: me.uid });
      toast(`${title} saved for ${horseName}`); onClose();
    } catch (e) { setErr((e as Error).message); }
  };
  return (
    <FormSheet title={existing ? `${RECORD_LABELS[v.kind]}: ${horseName}` : `Add to ${horseName}'s record`} submitLabel="Save" onClose={onClose} onSubmit={save}>
      {!existing && <Select label="Type" value={v.kind} onChange={(e) => setKind(e.target.value as RecordKind)} options={RECORD_KINDS.map((k) => ({ value: k, label: RECORD_LABELS[k] }))} />}
      {v.kind === 'vaccination' ? (
        <div className="field"><label className="field-label" htmlFor="vacc">Vaccine</label><input id="vacc" list="vaccines" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} required maxLength={120} placeholder="Rabies" /><datalist id="vaccines">{COMMON_VACCINES.map((x) => <option key={x} value={x} />)}</datalist></div>
      ) : v.kind !== 'coggins' && <Field label="What was done" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} maxLength={120} placeholder={v.kind === 'farrier' ? 'Trim and front shoes' : v.kind === 'dental' ? 'Teeth floated' : v.kind === 'deworming' ? 'Ivermectin' : 'Annual exam'} />}
      <div className="row2"><Field label="Date" type="date" value={v.date} onChange={(e) => setDate(e.target.value)} required max={today} /><Field label={v.kind === 'coggins' ? 'Expires' : 'Next due (optional)'} type="date" value={v.nextDue} onChange={(e) => { setTouchedDue(true); setV({ ...v, nextDue: e.target.value }); }} /></div>
      {!touchedDue && v.nextDue && <p className="hint" style={{ marginTop: -6 }}>Suggested from the usual interval. You will see a reminder on Today 30 days before.</p>}
      <Field label={v.kind === 'farrier' ? 'Farrier' : v.kind === 'vaccination' || v.kind === 'coggins' || v.kind === 'vet' ? 'Veterinarian' : 'Done by'} value={v.provider} onChange={(e) => setV({ ...v, provider: e.target.value })} maxLength={120} />
      <TextArea label="Notes" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} maxLength={2000} />
      <p className="hint">Private to the barn. Attaching certificates and photos will be available once storage is connected.</p>
      {existing && me.role === 'owner' && <button type="button" className="linkish-row small" style={{ color: 'var(--sce-danger)' }} onClick={async () => { if (!window.confirm('Delete this record? This cannot be undone.')) return; await deleteDoc(dref('horseRecords', existing.id)); toast('Record deleted'); onClose(); }}>Delete this record</button>}
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

/* ------------------------------------------------------------------ rides */

function Rides({ id, h }: { id: string; h: Row<Horse> }) {
  const me = useProfile();
  const logs = useCol<RideLog>(can(me, 'horses') || can(me, 'lessons') ? 'rideLogs' : null, [where('horseId', '==', id)], id);
  const lessons = useCol<LessonDoc>(can(me, 'lessons') ? 'lessons' : null, [where('horseId', '==', id)], id);
  const [adding, setAdding] = useState(false);
  const today = todayInBusinessTz();
  const done = lessons.data.filter((l) => l.status === 'completed' || l.status === 'settled' || l.settlement);
  const upcoming = lessons.data.filter((l) => l.status === 'scheduled' && l.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  type Item = { date: string; title: string; sub: string; notes?: string; key: string };
  const items: Item[] = [
    ...logs.data.map((g) => ({ key: g.id, date: g.date, title: `${RIDE_KINDS[g.kind] ?? 'Ride'}${g.rider ? ` · ${g.rider}` : ''}`, sub: [g.minutes ? `${g.minutes} min` : '', g.rating ? '★'.repeat(g.rating) : '', g.sample ? 'sample' : ''].filter(Boolean).join(' · '), notes: g.notes })),
    ...done.map((l) => ({ key: l.id, date: l.date, title: 'Lesson', sub: `${l.time ? `${formatTime(l.time)} · ` : ''}from Lessons`, notes: l.notes })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const last30 = items.filter((i) => i.date > addDaysLocal(today, -30)).length;
  return (
    <div className="two-col">
      <div>
        <Card title="Training & ride log" action={<button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>+ Log a ride</button>}>
          <p className="small muted" style={{ marginTop: 0 }}>{last30} ride{last30 === 1 ? '' : 's'} and lesson{last30 === 1 ? '' : 's'} in the last 30 days.</p>
          {items.length === 0 ? <Empty>No rides logged yet.</Empty> : <ul className="list">{items.map((i) => (
            <li key={i.key}><div className="grow"><div className="title">{i.title}</div><div className="sub">{formatDay(i.date, 'weekday')}{i.sub ? ` · ${i.sub}` : ''}</div>{i.notes && <div className="ride-notes">{i.notes}</div>}</div></li>
          ))}</ul>}
        </Card>
      </div>
      <div>
        <Card title="Upcoming lessons on this horse">
          {upcoming.length === 0 ? <Empty>None scheduled.</Empty> : <ul className="list">{upcoming.map((l) => <li key={l.id}><span className="grow">{formatDay(l.date, 'weekday')}{l.time ? ` · ${formatTime(l.time)}` : ''}</span></li>)}</ul>}
        </Card>
        <Card title="Lessons">
          <p className="small" style={{ margin: 0 }}>{h.lessonUse?.eligible === false ? 'Not used in lessons.' : 'Can be used in lessons.'}{h.lessonUse?.creditEligible ? ' The owner earns horse-use credit toward board.' : ''}</p>
        </Card>
      </div>
      {adding && <RideSheet horseId={id} horseName={h.name} onClose={() => setAdding(false)} />}
    </div>
  );
}
const addDaysLocal = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

function RideSheet({ horseId, horseName, onClose }: { horseId: string; horseName: string; onClose: () => void }) {
  const me = useProfile();
  const today = todayInBusinessTz();
  const [v, setV] = useState({ date: today, kind: 'ride', rider: me.displayName.split(' ')[0] ?? '', minutes: '45', notes: '', rating: 0 });
  const [err, setErr] = useState<string | null>(null);
  return (
    <FormSheet title={`Log a ride: ${horseName}`} submitLabel="Save" onClose={onClose} onSubmit={async () => {
      try {
        await addDoc(cref('rideLogs'), { horseId, date: v.date, kind: v.kind, rider: v.rider.trim(), minutes: v.minutes ? Math.max(0, Math.min(600, Math.round(Number(v.minutes)))) : null, notes: v.notes.trim(), rating: v.rating || null, sharing: 'barn', updatedAt: serverTimestamp(), updatedBy: me.uid, createdAt: serverTimestamp(), createdBy: me.uid });
        toast('Ride logged'); onClose();
      } catch (e) { setErr((e as Error).message); }
    }}>
      <div className="row2"><Field label="Date" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} max={today} required /><Select label="Type" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} options={Object.entries(RIDE_KINDS).filter(([k]) => k !== 'lesson').map(([value, label]) => ({ value, label }))} /></div>
      <div className="row2"><Field label="Rider" value={v.rider} onChange={(e) => setV({ ...v, rider: e.target.value })} maxLength={80} /><Field label="Minutes" inputMode="numeric" value={v.minutes} onChange={(e) => setV({ ...v, minutes: e.target.value.replace(/\D/g, '') })} /></div>
      <TextArea label="How it went" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} maxLength={2000} placeholder="Worked on canter transitions. Soft and forward." />
      <div className="field"><span className="field-label">How was the ride? (optional)</span><div className="stars" role="radiogroup" aria-label="Rating">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={v.rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={v.rating >= n ? 'on' : ''} onClick={() => setV({ ...v, rating: v.rating === n ? 0 : n })}>★</button>)}</div></div>
      {err && <p className="notice">{err}</p>}
    </FormSheet>
  );
}

/* ------------------------------------------------------------------ photos & files */

function Media({ h }: { h: Row<Horse> }) {
  const [open, setOpen] = useState<number | null>(null);
  const [doc, setDoc] = useState<{ name: string; kind: string; date?: string; sample?: boolean } | null>(null);
  const gallery = h.gallery ?? [];
  const docs = h.documents ?? [];
  return (
    <div>
      <Card title="Photos" action={<button className="btn btn-quiet btn-sm" disabled title="Available once photo storage is connected">+ Add photos</button>}>
        {gallery.length === 0 ? <Empty>No photos yet.</Empty> : <div className="gallery">{gallery.map((g, i) => (
          <button key={i} className="gallery-item" onClick={() => setOpen(i)} aria-label={`Open ${g.caption ?? 'photo'}`}>{g.sample && <HorsePortrait {...g.sample} rounded={false} label={`${g.caption ?? h.name} (sample image)`} />}{g.caption && <span className="gallery-cap">{g.caption}</span>}</button>
        ))}</div>}
        <p className="hint">{gallery.some((g) => g.sample) ? 'These are sample images for the demo, not real photos. ' : ''}Adding photos switches on once photo storage is connected. Photos stay private to the barn; nothing goes on the website without your approval.</p>
      </Card>
      <Card title="Documents" action={<button className="btn btn-quiet btn-sm" disabled title="Available once storage is connected">+ Add a document</button>}>
        {docs.length === 0 ? <Empty>No documents yet. Coggins certificates, registration papers and vet reports will live here.</Empty> : <ul className="list">{docs.map((d, i) => (
          <li key={i}><button className="rowlink linkish-row" onClick={() => setDoc(d)}><span className="doc-icon" aria-hidden="true">PDF</span><span className="grow"><span className="title">{d.name}</span><br /><span className="sub">{d.kind}{d.date ? ` · ${formatDay(d.date)}` : ''}{d.sample ? ' · sample' : ''}</span></span>›</button></li>
        ))}</ul>}
      </Card>
      {open != null && gallery[open] && (
        <div className="sheet-backdrop viewer" role="dialog" aria-modal="true" aria-label="Photo" onClick={() => setOpen(null)}>
          <div className="viewer-body" onClick={(e) => e.stopPropagation()}>
            {gallery[open]!.sample && <HorsePortrait {...gallery[open]!.sample!} rounded={false} />}
            <div className="viewer-bar"><span>{gallery[open]!.caption}{gallery[open]!.sample ? ' · sample image' : ''}</span>
              <span><button className="btn btn-quiet btn-sm" onClick={() => setOpen((open - 1 + gallery.length) % gallery.length)} aria-label="Previous">‹</button> <button className="btn btn-quiet btn-sm" onClick={() => setOpen((open + 1) % gallery.length)} aria-label="Next">›</button> <button className="btn btn-primary btn-sm" onClick={() => setOpen(null)}>Close</button></span></div>
          </div>
        </div>
      )}
      {doc && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={doc.name} onClick={() => setDoc(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h2 className="sheet-title">{doc.name}</h2>
            <div className="sample-doc"><strong>SAMPLE DOCUMENT</strong><p>{doc.kind} for {h.name}{doc.date ? `, dated ${formatDay(doc.date, 'long')}` : ''}.</p><p className="small muted">In the real app this opens the file from your private Google Drive.</p></div>
            <div className="sheet-actions"><button className="btn btn-primary" onClick={() => setDoc(null)}>Close</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ add / edit details */

export function HorseForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const me = useProfile();
  const today = todayInBusinessTz();
  const existing = useDocData<Horse>(id ? `horses/${id}` : null);
  const accounts = useAccounts();
  const blank = { name: '', barnName: '', breed: '', coat: '', color: '', sex: '', birthYear: '', hands: '', inches: '', markings: '', classes: ['farm'] as string[], owner: '', eligible: true, credit: false, override: '', notes: '', archived: false };
  const [f, setF] = useState(blank);
  const [loaded, setLoaded] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const h = existing.data;
    if (!h) return;
    const v = {
      name: h.name, barnName: h.barnName ?? '', breed: h.breed ?? '', coat: h.coat ?? '', color: h.color ?? '', sex: h.sex ?? '', birthYear: h.birthYear ? String(h.birthYear) : '',
      hands: h.heightHands ? String(h.heightHands) : '', inches: h.heightInches ? String(h.heightInches) : '', markings: h.markings ?? '',
      classes: h.classifications ?? [], owner: h.ownerAccountId ?? '', eligible: h.lessonUse?.eligible !== false, credit: !!h.lessonUse?.creditEligible,
      override: h.lessonUse?.compensationCentsOverride != null ? (h.lessonUse.compensationCentsOverride / 100).toFixed(2) : '', notes: h.careNotes ?? '', archived: h.status === 'archived',
    };
    setF(v); setLoaded(v);
  }, [existing.data]);
  const dirty = JSON.stringify(f) !== JSON.stringify(loaded);
  useUnsavedWarning(dirty);
  const isPrivate = f.classes.includes('private');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    const year = f.birthYear ? Number(f.birthYear) : null;
    if (year && (year < 1980 || year > Number(today.slice(0, 4)))) { setErr('Please check the year of birth.'); return; }
    let override: number | null = null;
    try { override = f.override ? parseDollars(f.override) : null; } catch { setErr('Enter the credit as an amount like 10.00.'); return; }
    const data = {
      name: f.name.trim(), barnName: f.barnName.trim(), breed: f.breed.trim(), coat: f.coat, color: f.color.trim(), sex: f.sex, birthYear: year,
      heightHands: f.hands ? Math.round(Number(f.hands)) : null, heightInches: f.inches ? Math.min(3, Math.round(Number(f.inches))) : null, markings: f.markings.trim(),
      classifications: f.classes, ownerAccountId: isPrivate || f.classes.includes('leased') ? f.owner || null : null,
      lessonUse: { eligible: f.eligible, creditEligible: isPrivate && f.credit, compensationCentsOverride: override },
      careNotes: f.notes.trim(), status: f.archived ? 'archived' : 'active', updatedAt: serverTimestamp(), updatedBy: me.uid,
    };
    try {
      setLoaded(f);   // no "unsaved" warning while leaving after a save
      if (id) { await updateDoc(dref('horses', id), data); toast(`${data.name} saved`); nav(`/horses/${id}`, { replace: true }); }
      else { const r = await addDoc(cref('horses'), { ...data, sharing: 'barn', createdAt: serverTimestamp(), createdBy: me.uid }); toast(`${data.name} added`); nav(`/horses/${r.id}`, { replace: true }); }
    } catch (x) { setErr((x as Error).message); }
  };
  return (
    <Page title={id ? `Edit ${f.name || 'horse'}` : 'New horse'} back={id ? `/horses/${id}` : '/horses'}>
      <form onSubmit={save}>
        <Card title="About">
          <div className="row2"><Field label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={60} /><Field label="Barn name" value={f.barnName} onChange={(e) => setF({ ...f, barnName: e.target.value })} maxLength={60} hint="What everyone calls them" /></div>
          <div className="row2"><Field label="Breed" value={f.breed} onChange={(e) => setF({ ...f, breed: e.target.value })} maxLength={60} placeholder="Quarter Horse" /><Select label="Sex" value={f.sex} onChange={(e) => setF({ ...f, sex: e.target.value })} placeholder="—" options={SEXES.map(([value, label]) => ({ value, label }))} /></div>
          <div className="row2"><Select label="Coat" value={f.coat} onChange={(e) => setF({ ...f, coat: e.target.value })} placeholder="—" options={Object.entries(COATS).map(([value, c]) => ({ value, label: c.label }))} /><Field label="Year of birth" inputMode="numeric" value={f.birthYear} onChange={(e) => setF({ ...f, birthYear: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="2014" /></div>
          <div className="row2"><Field label="Height (hands)" inputMode="numeric" value={f.hands} onChange={(e) => setF({ ...f, hands: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder="15" /><Select label="and inches" value={f.inches} onChange={(e) => setF({ ...f, inches: e.target.value })} options={['0', '1', '2', '3'].map((x) => ({ value: x === '0' ? '' : x, label: x }))} /></div>
          <Field label="Markings" value={f.markings} onChange={(e) => setF({ ...f, markings: e.target.value })} maxLength={120} placeholder="Star, left hind sock" />
        </Card>
        <Card title="Ownership">
          <div className="field"><span className="field-label">This horse is</span>
            <div className="chips">{CLASSES.map(([k, label]) => <label key={k} className={`chip${f.classes.includes(k) ? ' on' : ''}`}><input type="checkbox" checked={f.classes.includes(k)} onChange={(e) => setF({ ...f, classes: e.target.checked ? [...f.classes, k] : f.classes.filter((x) => x !== k) })} />{label}</label>)}</div>
          </div>
          {(isPrivate || f.classes.includes('leased')) && <Select label="Billed to (client)" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} placeholder="Choose the client" options={accounts.active.map((a) => ({ value: a.id, label: a.name }))} />}
        </Card>
        <Card title="Lessons">
          <label className="check"><input type="checkbox" checked={f.eligible} onChange={(e) => setF({ ...f, eligible: e.target.checked })} />Can be used in lessons</label>
          {isPrivate && <label className="check"><input type="checkbox" checked={f.credit} onChange={(e) => setF({ ...f, credit: e.target.checked })} />Owner earns horse-use credit when used in a lesson</label>}
          {isPrivate && f.credit && <Field label="Credit per lesson (blank for the standard amount)" inputMode="decimal" value={f.override} onChange={(e) => setF({ ...f, override: e.target.value })} placeholder={formatCents(1000)} hint="Horse-use credit applies only to this owner's board." />}
        </Card>
        <Card><TextArea label="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={2000} />
          {id && <label className="check"><input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} />Archived: no longer at the barn (history is kept)</label>}</Card>
        {err && <p className="notice" role="alert">{err}</p>}
        <button className="btn btn-primary btn-block">{id ? 'Save changes' : 'Add horse'}</button>
      </form>
    </Page>
  );
}
