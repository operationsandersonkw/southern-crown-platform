import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { formatCents, parseDollars } from '@sce/domain';
import { db } from '../lib/firebase';
import { useProfile } from '../lib/auth';
import { useDocData } from '../lib/data';
import { useAccounts, useHorses, type Horse } from '../lib/lookups';
import { Badge, Card, Empty, Field, Page, Select, TextArea } from '../ui/kit';

const CLASSES = [['private', 'Privately owned'], ['farm', 'Farm-owned'], ['leased', 'Leased'], ['lesson', 'Lesson horse'], ['pony', 'Pony']] as const;

export function Horses() {
  const horses = useHorses();
  const accounts = useAccounts();
  return (
    <Page title="Horses" back="/more" action={<Link className="btn btn-primary btn-sm" to="/horses/new">+ Horse</Link>}>
      <Card>
        {horses.sorted.length === 0 ? <Empty>No horses yet.</Empty> : (
          <ul className="list">{horses.sorted.map((h) => (
            <li key={h.id}><Link className="rowlink" to={`/horses/${h.id}`}><span className="grow"><span className="title">{h.name}</span><br /><span className="sub">{h.classifications.map((c) => CLASSES.find((x) => x[0] === c)?.[1] ?? c).join(', ')}{h.ownerAccountId ? ` · ${accounts.byId[h.ownerAccountId]?.name ?? ''}` : ''}</span></span>{h.status === 'archived' && <Badge>archived</Badge>}</Link></li>
          ))}</ul>
        )}
      </Card>
    </Page>
  );
}

export function HorseForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const me = useProfile();
  const existing = useDocData<Horse>(id ? `horses/${id}` : null);
  const accounts = useAccounts();
  const [f, setF] = useState({ name: '', classes: ['farm'] as string[], owner: '', eligible: true, credit: false, override: '', notes: '', archived: false });
  useEffect(() => {
    const h = existing.data;
    if (h) setF({ name: h.name, classes: h.classifications ?? [], owner: h.ownerAccountId ?? '', eligible: h.lessonUse?.eligible !== false, credit: !!h.lessonUse?.creditEligible, override: h.lessonUse?.compensationCentsOverride != null ? (h.lessonUse.compensationCentsOverride / 100).toFixed(2) : '', notes: h.careNotes ?? '', archived: h.status === 'archived' });
  }, [existing.data]);
  const isPrivate = f.classes.includes('private');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const data = {
      name: f.name.trim(), classifications: f.classes, ownerAccountId: isPrivate || f.classes.includes('leased') ? f.owner || null : null,
      lessonUse: { eligible: f.eligible, creditEligible: isPrivate && f.credit, compensationCentsOverride: f.override ? parseDollars(f.override) : null },
      careNotes: f.notes.trim(), status: f.archived ? 'archived' : 'active', updatedAt: serverTimestamp(), updatedBy: me.uid,
    };
    if (id) await updateDoc(doc(db, 'horses', id), data);
    else await addDoc(collection(db, 'horses'), { ...data, createdAt: serverTimestamp(), createdBy: me.uid });
    nav('/horses', { replace: true });
  };
  return (
    <Page title={id ? f.name || 'Horse' : 'New horse'} back="/horses">
      <form onSubmit={save}>
        <Card>
          <Field label="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={60} />
          <div className="field"><span className="field-label">Classification</span>
            {CLASSES.map(([k, label]) => <label key={k} className="check"><input type="checkbox" checked={f.classes.includes(k)} onChange={(e) => setF({ ...f, classes: e.target.checked ? [...f.classes, k] : f.classes.filter((x) => x !== k) })} />{label}</label>)}
          </div>
          {(isPrivate || f.classes.includes('leased')) && <Select label="Owner (client account)" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} placeholder="Choose the owner" options={accounts.active.map((a) => ({ value: a.id, label: a.name }))} />}
        </Card>
        <Card title="Lessons">
          <label className="check"><input type="checkbox" checked={f.eligible} onChange={(e) => setF({ ...f, eligible: e.target.checked })} />Can be used in lessons</label>
          {isPrivate && <label className="check"><input type="checkbox" checked={f.credit} onChange={(e) => setF({ ...f, credit: e.target.checked })} />Owner earns horse-use credit when used in a lesson</label>}
          {isPrivate && f.credit && <Field label="Credit per lesson (leave blank for the standard amount)" inputMode="decimal" value={f.override} onChange={(e) => setF({ ...f, override: e.target.value })} placeholder={formatCents(1000)} hint="Horse-use credit applies only to this owner's board." />}
        </Card>
        <Card><TextArea label="Care notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={2000} />
          {id && <label className="check"><input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} />Archived (history is kept)</label>}</Card>
        <button className="btn btn-primary btn-block">Save horse</button>
      </form>
    </Page>
  );
}
