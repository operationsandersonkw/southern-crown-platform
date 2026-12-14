/**
 * Website Studio: announcements and testimonials (§09). Private drafts in this project. They appear on
 * the website only inside an "Announcements" or "Testimonials" section, only once the website is
 * published, and (for quotes) only with the person's permission and Esther's approval.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ANNOUNCEMENT_LABELS, ANNOUNCEMENT_TYPES, LIMITS, announcementProblems, barnToday, dateStatus, testimonialProblems, testimonialPublishable,
  type AnnouncementType, type SiteAnnouncement, type SiteTestimonial, type Visibility,
} from '@sce/site';
import { cref, dref, useCol, useDocData } from '../lib/data';
import { useProfile } from '../lib/auth';
import { prettyDate, Badge, Card, Empty, Field, Page, Segmented, Select, TextArea } from '../ui/kit';
import { useUnsavedWarning } from '../lib/unsaved';

const VIS: { value: Visibility; label: string }[] = [{ value: 'disabled', label: 'Hidden' }, { value: 'internal', label: 'Private' }, { value: 'public', label: 'On my website' }];
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const errCode = (e: unknown) => (e as { code?: string }).code ?? 'connection';

function annBadge(a: SiteAnnouncement, today: string) {
  if (a.state === 'disabled') return <Badge tone="bad">Hidden</Badge>;
  if (a.placeholder) return <Badge tone="warn">Placeholder</Badge>;
  if (a.state === 'internal') return <Badge>Private</Badge>;
  const s = dateStatus(a, today);
  return s === 'ended' ? <Badge tone="bad">Ended</Badge> : s === 'scheduled' ? <Badge tone="accent">Scheduled</Badge> : <Badge tone="good">On my website</Badge>;
}
function quoteBadge(t: SiteTestimonial) {
  if (t.state === 'disabled') return <Badge tone="bad">Hidden</Badge>;
  if (t.state === 'internal') return <Badge>Private</Badge>;
  if (!t.permissionGranted) return <Badge tone="warn">Needs permission</Badge>;
  if (!t.approvedByOwner) return <Badge tone="warn">Needs approval</Badge>;
  return <Badge tone="good">On my website</Badge>;
}
const dateRange = (a: { startOn?: string; endOn?: string }) =>
  a.startOn && a.endOn ? `${prettyDate(a.startOn)} to ${prettyDate(a.endOn)}` : a.startOn ? `From ${prettyDate(a.startOn)}` : a.endOn ? `Until ${prettyDate(a.endOn)}` : 'No dates: shows until you hide it';

const NOT_PUBLISHED = <p className="notice" role="note">The website is <strong>not published</strong>. Nothing here is public. Items set to <strong>On my website</strong> appear only after the website is approved and published.</p>;

export function StudioAnnouncements() {
  const { data, loading } = useCol<SiteAnnouncement>('siteAnnouncements');
  const today = barnToday();
  const list = useMemo(() => [...data].sort((a, b) => (b.startOn ?? '').localeCompare(a.startOn ?? '')), [data]);
  return (
    <Page title="Announcements" back="/studio" action={<Link className="btn btn-primary btn-sm" to="/studio/announcements/new">Add</Link>}>
      {NOT_PUBLISHED}
      <Card>
        <p className="small" style={{ marginTop: 0 }}>Openings, gift certificates, camps, shows, barn news and closures. Give an announcement a start or end date and the website shows it only on those days. Announcements appear wherever a page has an <strong>Announcements</strong> section.</p>
        {loading ? <p className="muted">Loading…</p> : !list.length ? <Empty>No announcements yet.</Empty> : (
          <ul className="list">
            {list.map((a) => (
              <li key={a.id}><Link className="rowlink" to={`/studio/announcements/${a.id}`}>
                <span className="grow"><strong>{a.title}</strong><br /><span className="small muted">{ANNOUNCEMENT_LABELS[a.type]} · {dateRange(a)}</span></span>
                {annBadge(a, today)} ›
              </Link></li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
}

export function StudioAnnouncement() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const me = useProfile();
  const live = useDocData<SiteAnnouncement>(isNew ? null : `siteAnnouncements/${id}`);
  const [edit, setEdit] = useState<SiteAnnouncement | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  useUnsavedWarning(edit !== null);
  if (!isNew && live.loading) return <Page title="Announcement" back="/studio/announcements"><p className="muted">Loading…</p></Page>;
  if (!isNew && !live.data) return <Page title="Announcement" back="/studio/announcements"><Empty>This announcement no longer exists.</Empty></Page>;
  const base: SiteAnnouncement = isNew ? { id: '', type: 'openings', title: '', state: 'internal' } : { ...live.data!, id };
  const a = edit ?? base;
  const change = (p: Partial<SiteAnnouncement>) => { setEdit({ ...a, ...p }); setMsg(null); };
  const problems = announcementProblems(a);
  const blocking = problems.filter((p) => p.blocking);
  const status = dateStatus(a, barnToday());

  const save = async () => {
    if (blocking.length) { setMsg({ text: 'Fix the items listed below before saving.', bad: true }); return; }
    setSaving(true);
    try {
      const ref = isNew ? doc(cref('siteAnnouncements')) : dref('siteAnnouncements', id);
      const { id: _id, ...rest } = a;
      const cta = rest.cta?.label.trim() ? rest.cta : undefined;
      await setDoc(ref, clean({ ...rest, cta, title: rest.title.trim(), updatedAt: serverTimestamp(), updatedBy: me.uid }));
      setEdit(null);
      if (isNew) nav(`/studio/announcements/${ref.id}`, { replace: true, state: { saved: true } });
      setMsg({ text: 'Saved. Still private: nothing is published.' });
    } catch (e) { setMsg({ text: `Not saved (${errCode(e)}). Your edits are still here; try again.`, bad: true }); } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!window.confirm('Delete this announcement? This cannot be undone. (To keep it for later, set it to Hidden instead.)')) return;
    try { await deleteDoc(dref('siteAnnouncements', id)); setEdit(null); nav('/studio/announcements', { replace: true }); }
    catch (e) { setMsg({ text: `Not deleted (${errCode(e)}).`, bad: true }); }
  };

  return (
    <Page title={isNew ? 'New announcement' : 'Announcement'} back="/studio/announcements"
      action={edit ? <button className="btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button> : undefined}>
      {msg && <p className={msg.bad ? 'notice' : 'small muted'} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
      <Card>
        <Segmented label="Visibility" value={a.state} options={VIS} onChange={(v) => change({ state: v })} />
        <Select label="Kind of announcement" value={a.type} options={ANNOUNCEMENT_TYPES.map((t) => ({ value: t, label: ANNOUNCEMENT_LABELS[t] }))} onChange={(e) => change({ type: e.target.value as AnnouncementType })} />
        <Field label="Title" value={a.title} maxLength={LIMITS.itemTitle} placeholder="e.g. Two boarding stalls open in March" onChange={(e) => change({ title: e.target.value })} />
        <TextArea label="Details (optional)" rows={4} value={a.text ?? ''} maxLength={LIMITS.itemBody} onChange={(e) => change({ text: e.target.value })} />
        <div className="row2">
          <Field label="First day shown (optional)" type="date" value={a.startOn ?? ''} onChange={(e) => change({ startOn: e.target.value || undefined })} />
          <Field label="Last day shown (optional)" type="date" value={a.endOn ?? ''} onChange={(e) => change({ endOn: e.target.value || undefined })} />
        </div>
        <p className="hint">{status === 'ended' ? 'This announcement has ended and is no longer shown.' : status === 'scheduled' ? `Shows from ${prettyDate(a.startOn!)}.` : dateRange(a)}. Dates follow the barn's local time.</p>
        <Field label="Button label (optional)" value={a.cta?.label ?? ''} maxLength={LIMITS.ctaLabel} placeholder="e.g. Ask about a stall" onChange={(e) => change({ cta: e.target.value || a.cta?.href ? { label: e.target.value, href: a.cta?.href ?? '/contact' } : undefined })} />
        {a.cta && <Field label="Button link" value={a.cta.href} maxLength={LIMITS.href} hint="A page such as /contact, or https://…, mailto:…, tel:…" onChange={(e) => change({ cta: { label: a.cta!.label, href: e.target.value.trim() } })} />}
        <label className="check"><input type="checkbox" checked={!!a.placeholder} onChange={(e) => change({ placeholder: e.target.checked })} />Placeholder: not real yet, so it is never published</label>
        <TextArea label="Private note (never published)" value={a.note ?? ''} maxLength={1000} onChange={(e) => change({ note: e.target.value })} />
      </Card>
      {problems.length > 0 && <Card title={blocking.length ? 'To fix before saving' : 'Notes'}><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{problems.map((p, i) => <li key={i} className={p.blocking ? 'text-bad' : ''}>{p.message}</li>)}</ul></Card>}
      <div className="savebar"><div className="actions">
        {edit && <button className="btn btn-quiet" onClick={() => { setEdit(null); setMsg(null); }}>Discard changes</button>}
        <button className="btn btn-primary grow" disabled={!edit || saving} onClick={save}>{saving ? 'Saving…' : edit ? 'Save' : 'Saved'}</button>
      </div></div>
      {!isNew && me.role === 'owner' && <button className="btn btn-quiet btn-sm text-bad" onClick={remove}>Delete announcement</button>}
    </Page>
  );
}

export function StudioTestimonials() {
  const { data, loading } = useCol<SiteTestimonial>('siteTestimonials');
  const ready = data.filter(testimonialPublishable).length;
  return (
    <Page title="Testimonials" back="/studio" action={<Link className="btn btn-primary btn-sm" to="/studio/testimonials/new">Add</Link>}>
      {NOT_PUBLISHED}
      <Card>
        <p className="small" style={{ marginTop: 0 }}>A quote can appear on the website only when <strong>all three</strong> are true: the person gave permission, you approved it, and it is set to On my website. Quotes appear wherever a page has a <strong>Testimonials</strong> section.</p>
        {loading ? <p className="muted">Loading…</p> : !data.length ? <Empty>No testimonials yet.</Empty> : (
          <>
            <p className="small muted">{ready} of {data.length} ready for the website.</p>
            <ul className="list">
              {data.map((t) => (
                <li key={t.id}><Link className="rowlink" to={`/studio/testimonials/${t.id}`}>
                  <span className="grow"><strong>“{t.quote.length > 70 ? `${t.quote.slice(0, 70)}…` : t.quote}”</strong><br /><span className="small muted">{t.attribution}</span></span>
                  {quoteBadge(t)} ›
                </Link></li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </Page>
  );
}

export function StudioTestimonial() {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const nav = useNavigate();
  const me = useProfile();
  const owner = me.role === 'owner';
  const live = useDocData<SiteTestimonial>(isNew ? null : `siteTestimonials/${id}`);
  const [edit, setEdit] = useState<SiteTestimonial | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  useUnsavedWarning(edit !== null);
  if (!isNew && live.loading) return <Page title="Testimonial" back="/studio/testimonials"><p className="muted">Loading…</p></Page>;
  if (!isNew && !live.data) return <Page title="Testimonial" back="/studio/testimonials"><Empty>This testimonial no longer exists.</Empty></Page>;
  const base: SiteTestimonial = isNew ? { id: '', quote: '', attribution: '', permissionGranted: false, approvedByOwner: false, state: 'internal' } : { ...live.data!, id };
  const t = edit ?? base;
  const change = (p: Partial<SiteTestimonial>) => { setEdit({ ...t, ...p }); setMsg(null); };
  const problems = testimonialProblems(t);
  const blocking = problems.filter((p) => p.blocking);

  const save = async () => {
    if (blocking.length) { setMsg({ text: 'Fix the items listed below before saving.', bad: true }); return; }
    setSaving(true);
    try {
      const ref = isNew ? doc(cref('siteTestimonials')) : dref('siteTestimonials', id);
      const { id: _id, ...rest } = t;
      // Only the owner can keep a quote approved; a change saved by anyone else goes back for approval.
      const approvedByOwner = owner ? rest.approvedByOwner && rest.permissionGranted : false;
      await setDoc(ref, clean({ ...rest, approvedByOwner, quote: rest.quote.trim(), attribution: rest.attribution.trim(), updatedAt: serverTimestamp(), updatedBy: me.uid }));
      setEdit(null);
      if (isNew) nav(`/studio/testimonials/${ref.id}`, { replace: true });
      setMsg({ text: !owner && t.approvedByOwner ? 'Saved. Because it changed, it needs the owner\'s approval again before it can be published.' : testimonialPublishable(t) ? 'Saved. Ready for the website; still private until the website is published.' : 'Saved. Still private: nothing is published.' });
    } catch (e) { setMsg({ text: `Not saved (${errCode(e)}). Your edits are still here; try again.`, bad: true }); } finally { setSaving(false); }
  };
  const remove = async () => {
    if (!window.confirm('Delete this testimonial? This cannot be undone.')) return;
    try { await deleteDoc(dref('siteTestimonials', id)); setEdit(null); nav('/studio/testimonials', { replace: true }); }
    catch (e) { setMsg({ text: `Not deleted (${errCode(e)}).`, bad: true }); }
  };

  return (
    <Page title={isNew ? 'New testimonial' : 'Testimonial'} back="/studio/testimonials"
      action={edit ? <button className="btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button> : undefined}>
      {msg && <p className={msg.bad ? 'notice' : 'small muted'} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
      <Card>
        <Segmented label="Visibility" value={t.state} options={VIS} onChange={(v) => change({ state: v })} />
        <TextArea label="Quote" rows={4} value={t.quote} maxLength={LIMITS.itemBody} placeholder="Their words, exactly as they agreed" onChange={(e) => change({ quote: e.target.value })} />
        <Field label="How they are named on the website" value={t.attribution} maxLength={LIMITS.attribution} placeholder="e.g. Parent of a young rider" hint="Use only what they agreed to. A first name or a description is often best." onChange={(e) => change({ attribution: e.target.value })} />
      </Card>
      <Card title="Permission and approval">
        <label className="check"><input type="checkbox" checked={t.permissionGranted} onChange={(e) => change({ permissionGranted: e.target.checked, ...(e.target.checked ? {} : { approvedByOwner: false }) })} />The person gave written permission to publish this quote and name</label>
        <TextArea label="How and when permission was given (private)" value={t.permissionNote ?? ''} maxLength={500} placeholder="e.g. Email from Sarah, March 2" onChange={(e) => change({ permissionNote: e.target.value })} />
        <label className="check"><input type="checkbox" checked={t.approvedByOwner} disabled={!owner || !t.permissionGranted} onChange={(e) => change({ approvedByOwner: e.target.checked })} />I approve this quote for the website</label>
        <p className="hint">{!owner ? 'Only the owner can approve quotes.' : !t.permissionGranted ? 'Approval becomes available once permission is recorded. Unticking permission also removes approval.' : 'You can withdraw approval at any time.'}</p>
        <TextArea label="Private note (never published)" value={t.note ?? ''} maxLength={1000} onChange={(e) => change({ note: e.target.value })} />
      </Card>
      {problems.length > 0 && <Card title={blocking.length ? 'To fix before saving' : 'Notes'}><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{problems.map((p, i) => <li key={i} className={p.blocking ? 'text-bad' : ''}>{p.message}</li>)}</ul></Card>}
      <div className="savebar"><div className="actions">
        {edit && <button className="btn btn-quiet" onClick={() => { setEdit(null); setMsg(null); }}>Discard changes</button>}
        <button className="btn btn-primary grow" disabled={!edit || saving} onClick={save}>{saving ? 'Saving…' : edit ? 'Save' : 'Saved'}</button>
      </div></div>
      {!isNew && owner && <button className="btn btn-quiet btn-sm text-bad" onClick={remove}>Delete testimonial</button>}
    </Page>
  );
}
