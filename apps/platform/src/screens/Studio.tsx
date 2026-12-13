/**
 * Website Studio (§09): a structured editor for the website DRAFT, kept in this private
 * project (siteDraft/{pageId}). Nothing here is public. Publishing is a separate,
 * owner-authorized step that is switched off until Esther approves the website.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getDoc, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  barnToday, defaultSitePages, fillSections, project, newSectionId, type SiteAnnouncement, type SiteTestimonial, pageProblems, SECTION_LABELS, SECTION_TYPES, LIMITS,
  type SiteItem, type SitePage, type SiteSection, type SectionType, type Visibility,
} from '@sce/site';
import { SiteView } from '@sce/site/src/SiteView';
import { db } from '../lib/firebase';
import { dref, useCol, useDocData } from '../lib/data';
import { useProfile } from '../lib/auth';
import { Badge, Card, Empty, Field, Page, Segmented, Select, TextArea } from '../ui/kit';
import { useUnsavedWarning } from '../lib/unsaved';

type Draft = SitePage & { rev?: number; updatedAt?: unknown; updatedBy?: string };
const VIS: { value: Visibility; label: string }[] = [{ value: 'disabled', label: 'Hidden' }, { value: 'internal', label: 'Private' }, { value: 'public', label: 'On my website' }];
const visBadge = (v: Visibility, placeholder?: boolean) =>
  placeholder ? <Badge tone="warn">Placeholder</Badge> : v === 'public' ? <Badge tone="good">On my website</Badge> : v === 'internal' ? <Badge>Private</Badge> : <Badge tone="bad">Hidden</Badge>;
// Announcement and testimonial sections are filled from their own lists (permission and approval are tracked there).
const ITEM_TYPES: SectionType[] = ['cards', 'prices', 'contact', 'availability'];
const LISTED: Partial<Record<SectionType, { to: string; text: string }>> = {
  announcement: { to: '/studio/announcements', text: 'This section shows your current announcements automatically, newest first.' },
  testimonials: { to: '/studio/testimonials', text: 'This section shows only quotes with the person\'s permission and your approval.' },
};
const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;   // Firestore refuses undefined

function usePages() {
  const { data, loading } = useCol<Draft>('siteDraft');
  const pages = useMemo(() => [...data].sort((a, b) => a.order - b.order) as Draft[], [data]);
  return { pages, loading };
}

function PublishingOff() {
  return <p className="notice" role="note">The website is <strong>not published</strong>. Everything here is a private draft. Publishing stays switched off until the website is approved.</p>;
}

export function StudioHome() {
  const me = useProfile();
  const { pages, loading } = usePages();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = async () => {
    setBusy(true); setErr(null);
    try {
      const b = writeBatch(db);
      for (const p of defaultSitePages()) {
        if ((await getDoc(dref('siteDraft', p.id))).exists()) continue;   // never overwrite
        const { id, ...rest } = p;
        b.set(dref('siteDraft', id), clean({ ...rest, rev: 1, updatedAt: serverTimestamp(), updatedBy: me.uid }));
      }
      await b.commit();
    } catch (e) { setErr(`Could not create the pages (${(e as { code?: string }).code ?? (e as Error).message}).`); } finally { setBusy(false); }
  };
  if (loading) return <Page title="Website Studio" back="/more"><p className="muted">Loading…</p></Page>;
  return (
    <Page title="Website Studio" back="/more" action={pages.length ? <Link className="btn btn-quiet btn-sm" to="/studio/preview">Preview</Link> : undefined}>
      <PublishingOff />
      {!pages.length ? (
        <Card title="Start your website">
          <p className="small" style={{ marginTop: 0 }}>Creates the suggested pages: Home, About, Riding Program, Boarding, Experiences and Contact. Facts from your brief are filled in. Everything not yet known is marked <strong>Placeholder</strong> with a note, and placeholders can never be published.</p>
          <button className="btn btn-primary btn-block" onClick={start} disabled={busy}>{busy ? 'Creating…' : 'Create suggested pages'}</button>
          {err && <p className="notice" role="alert">{err}</p>}
        </Card>
      ) : (
        <Card title="Pages">
          <ul className="list">
            {pages.map((p) => {
              const placeholders = p.sections.filter((s) => s.placeholder && s.state !== 'disabled').length;
              const blocking = pageProblems(p).filter((x) => x.blocking).length;
              return (
                <li key={p.id}>
                  <Link className="rowlink" to={`/studio/page/${p.id}`}>
                    <span className="grow"><strong>{p.navLabel}</strong><br /><span className="small muted">{p.sections.length} sections{placeholders ? ` · ${placeholders} placeholder${placeholders > 1 ? 's' : ''}` : ''}{blocking ? ` · ${blocking} to fix` : ''}</span></span>
                    {visBadge(p.state)} ›
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {pages.length > 0 && <PublishSummary pages={pages} />}
      <Card title="Announcements and testimonials">
        <ul className="list">
          <li><Link className="rowlink" to="/studio/announcements"><span className="grow"><strong>Announcements</strong><br /><span className="small muted">Openings, camps, shows, closures; optional start and end dates</span></span>›</Link></li>
          <li><Link className="rowlink" to="/studio/testimonials"><span className="grow"><strong>Testimonials</strong><br /><span className="small muted">Published only with permission and your approval</span></span>›</Link></li>
        </ul>
      </Card>
      <Card title="How it works">
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li><strong>On my website</strong>: appears on the website once you publish it. Publishing is a separate step you approve.</li>
          <li><strong>Private</strong>: only you see it, here and in the preview.</li>
          <li><strong>Hidden</strong>: not shown anywhere, but kept for later.</li>
          <li><strong>Placeholder</strong>: wording or photos that are not real yet. Never published, even when set to On my website.</li>
        </ul>
      </Card>
    </Page>
  );
}

/** What publishing would put on the public website today. Publishing itself stays switched off. */
function PublishSummary({ pages }: { pages: Draft[] }) {
  const ann = useCol<SiteAnnouncement>('siteAnnouncements');
  const quotes = useCol<SiteTestimonial>('siteTestimonials');
  const out = useMemo(() => project(pages, new Set(), { announcements: ann.data, testimonials: quotes.data, today: barnToday() }), [pages, ann.data, quotes.data]);
  const live = Object.entries(out.pages);
  const sectionCount = Object.keys(out.sections).length;
  return (
    <Card title="Ready for the website">
      {live.length ? (
        <>
          <p className="small" style={{ marginTop: 0 }}>If the website were published today, visitors would see <strong>{live.length} page{live.length > 1 ? 's' : ''}</strong> with {sectionCount} section{sectionCount === 1 ? '' : 's'}:</p>
          <ul className="small" style={{ marginTop: 0 }}>{live.map(([id, p]) => <li key={id}>{p.navLabel} ({Object.keys(p.sectionOrder).length} sections)</li>)}</ul>
        </>
      ) : <p className="small" style={{ marginTop: 0 }}>Nothing is set to appear on the website yet. Set a page and its sections to <strong>On my website</strong> to see them here.</p>}
      <button className="btn btn-primary btn-block" disabled>Publish the website</button>
      <p className="hint">{__SCE_ENV__ === 'business' ? 'Publishing is switched off until Esther approves the website. When it is switched on, publishing asks for confirmation, and "Take the website offline" removes it again at once.' : 'Demo websites are never published.'}</p>
    </Card>
  );
}

export function StudioPage() {
  const { pageId = '' } = useParams();
  const me = useProfile();
  const live = useDocData<Draft>(`siteDraft/${pageId}`);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  useUnsavedWarning(edit !== null);
  if (live.loading) return <Page title="Page" back="/studio"><p className="muted">Loading…</p></Page>;
  if (!live.data) return <Page title="Page" back="/studio"><Empty>This page does not exist.</Empty></Page>;
  const page: Draft = edit ?? { ...live.data, id: pageId };
  const dirty = edit !== null;
  const problems = pageProblems(page);
  const blocking = problems.filter((p) => p.blocking);
  const change = (patch: Partial<Draft>) => { setEdit({ ...page, ...patch }); setMsg(null); };
  const setSection = (id: string, patch: Partial<SiteSection>) => change({ sections: page.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const move = (i: number, d: -1 | 1) => { const xs = [...page.sections]; const [x] = xs.splice(i, 1); xs.splice(i + d, 0, x!); change({ sections: xs }); };
  const add = (type: SectionType) => {
    if (page.sections.length >= LIMITS.sections) return;
    const s: SiteSection = { id: newSectionId(), type, state: 'internal', heading: SECTION_LABELS[type], ...(ITEM_TYPES.includes(type) ? { items: [{ title: '' }] } : {}) };
    change({ sections: [...page.sections, s] }); setOpen(s.id);
  };
  const save = async () => {
    if (blocking.length) { setMsg({ text: 'Fix the items listed below before saving.', bad: true }); return; }
    setSaving(true);
    try {
      const expected = live.data!.rev ?? 0;
      await runTransaction(db, async (tx) => {
        const cur = await tx.get(dref('siteDraft', pageId));
        if ((cur.data()?.rev ?? 0) !== expected) throw new Error('changed');
        const { id: _id, updatedAt: _u, ...rest } = page;
        tx.set(dref('siteDraft', pageId), clean({ ...rest, rev: expected + 1, updatedBy: me.uid }));
        tx.update(dref('siteDraft', pageId), { updatedAt: serverTimestamp() });
      });
      setEdit(null); setMsg({ text: 'Saved. Still private: nothing is published.' });
    } catch (e) {
      setMsg({ text: (e as Error).message === 'changed' ? 'This page was changed on another device. Your edits are kept here; reopen the page to see the latest version before saving.' : `Not saved (${(e as { code?: string }).code ?? 'connection'}). Your edits are still here; try again.`, bad: true });
    } finally { setSaving(false); }
  };
  return (
    <Page title={page.navLabel || 'Page'} back="/studio" action={dirty
      ? <button className="btn btn-primary btn-sm" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      : <Link className="btn btn-quiet btn-sm" to={`/studio/preview/${pageId}`}>Preview</Link>}>
      {msg && <p className={msg.bad ? 'notice' : 'small muted'} role={msg.bad ? 'alert' : 'status'}>{msg.text}</p>}
      <Card title="Page">
        <Segmented label="Page visibility" value={page.state} options={VIS} onChange={(v) => change({ state: v })} />
        <Field label="Page title" value={page.title} maxLength={LIMITS.title} onChange={(e) => change({ title: e.target.value })} />
        <Field label="Menu label" value={page.navLabel} maxLength={LIMITS.navLabel} onChange={(e) => change({ navLabel: e.target.value })} />
        <label className="check"><input type="checkbox" checked={page.showInNav} onChange={(e) => change({ showInNav: e.target.checked })} />Show in the menu</label>
        <details><summary className="small">Search engines</summary>
          <Field label="Search title" value={page.seoTitle ?? ''} maxLength={LIMITS.seoTitle} onChange={(e) => change({ seoTitle: e.target.value })} hint={`${(page.seoTitle ?? '').length}/${LIMITS.seoTitle}`} />
          <TextArea label="Search description" value={page.seoDescription ?? ''} maxLength={LIMITS.seoDescription} onChange={(e) => change({ seoDescription: e.target.value })} />
        </details>
      </Card>
      <Card title="Sections">
        <ul className="list">
          {page.sections.map((s, i) => (
            <li key={s.id} className="studio-section">
              <div className="row">
                <button type="button" className="grow linkish-row" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
                  <strong>{s.heading || SECTION_LABELS[s.type]}</strong><br /><span className="small muted">{SECTION_LABELS[s.type]}</span>
                </button>
                {visBadge(s.state, s.placeholder)}
                <button type="button" className="btn btn-quiet btn-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="btn btn-quiet btn-sm" aria-label="Move down" disabled={i === page.sections.length - 1} onClick={() => move(i, 1)}>↓</button>
              </div>
              {open === s.id && <SectionEditor s={s} onChange={(p) => setSection(s.id, p)} onDelete={() => { if (confirm('Delete this section from the draft?')) { change({ sections: page.sections.filter((x) => x.id !== s.id) }); setOpen(null); } }} />}
            </li>
          ))}
        </ul>
        {page.sections.length < LIMITS.sections
          ? <Select label="Add a section" value="" placeholder="Choose a type…" options={SECTION_TYPES.map((t) => ({ value: t, label: SECTION_LABELS[t] }))} onChange={(e) => e.target.value && add(e.target.value as SectionType)} />
          : <p className="hint">A page can have at most {LIMITS.sections} sections.</p>}
      </Card>
      {problems.length > 0 && (
        <Card title={blocking.length ? 'To fix before saving' : 'Notes'}>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{problems.map((p, i) => <li key={i} className={p.blocking ? 'text-bad' : ''}>{p.where}: {p.message}</li>)}</ul>
        </Card>
      )}
      <div className="savebar">
        <div className="actions">
          {dirty && <button className="btn btn-quiet" onClick={() => { setEdit(null); setMsg(null); }}>Discard changes</button>}
          <button className="btn btn-primary grow" disabled={!dirty || saving} onClick={save}>{saving ? 'Saving…' : dirty ? 'Save draft' : 'Saved'}</button>
        </div>
      </div>
    </Page>
  );
}

function SectionEditor({ s, onChange, onDelete }: { s: SiteSection; onChange: (p: Partial<SiteSection>) => void; onDelete: () => void }) {
  const items = s.items ?? [];
  const setItem = (i: number, p: Partial<SiteItem>) => onChange({ items: items.map((it, j) => (j === i ? { ...it, ...p } : it)) });
  const hasItems = ITEM_TYPES.includes(s.type);
  return (
    <div className="studio-editor">
      <Segmented label="Section visibility" value={s.state} options={VIS} onChange={(v) => onChange({ state: v })} />
      <label className="check"><input type="checkbox" checked={!!s.placeholder} onChange={(e) => onChange({ placeholder: e.target.checked })} />Placeholder: not real yet, so it is never published</label>
      <Field label="Heading" value={s.heading ?? ''} maxLength={LIMITS.heading} onChange={(e) => onChange({ heading: e.target.value })} />
      {['hero', 'text', 'trainer'].includes(s.type) && <Field label="Subheading" value={s.subheading ?? ''} maxLength={LIMITS.subheading} onChange={(e) => onChange({ subheading: e.target.value })} />}
      {s.type !== 'hero' && s.type !== 'gallery' && <TextArea label="Text" rows={5} value={s.body ?? ''} maxLength={LIMITS.body} onChange={(e) => onChange({ body: e.target.value })} />}
      {LISTED[s.type] && <p className="hint">{LISTED[s.type]!.text} <Link to={LISTED[s.type]!.to}>Manage {s.type === 'announcement' ? 'announcements' : 'testimonials'} ›</Link></p>}
      {hasItems && (
        <fieldset className="studio-items"><legend className="field-label">Items</legend>
          {items.map((it, i) => (
            <div key={i} className="studio-item">
              <Field label={`Item ${i + 1} title`} value={it.title ?? ''} maxLength={LIMITS.itemTitle} onChange={(e) => setItem(i, { title: e.target.value })} />
              {s.type === 'prices' && <Field label="Price (shown as written)" value={it.priceText ?? ''} maxLength={LIMITS.priceText} onChange={(e) => setItem(i, { priceText: e.target.value })} />}
              <TextArea label="Text" value={it.body ?? ''} maxLength={LIMITS.itemBody} onChange={(e) => setItem(i, { body: e.target.value })} />
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => onChange({ items: items.filter((_, j) => j !== i) })}>Remove</button>
            </div>
          ))}
          {items.length < LIMITS.items && <button type="button" className="btn btn-quiet btn-sm" onClick={() => onChange({ items: [...items, {}] })}>+ Add item</button>}
        </fieldset>
      )}
      <div className="studio-cta">
        <Field label="Button label (optional)" value={s.cta?.label ?? ''} maxLength={LIMITS.ctaLabel} onChange={(e) => onChange({ cta: e.target.value || s.cta?.href ? { label: e.target.value, href: s.cta?.href ?? '/contact' } : undefined })} />
        {s.cta && <Field label="Button link" value={s.cta.href} maxLength={LIMITS.href} hint="A page such as /contact, or https://…, mailto:…, tel:…" onChange={(e) => onChange({ cta: { label: s.cta!.label, href: e.target.value.trim() } })} />}
      </div>
      <TextArea label="Private note (never published)" value={s.note ?? ''} maxLength={1000} onChange={(e) => onChange({ note: e.target.value })} />
      <button type="button" className="btn btn-quiet btn-sm text-bad" onClick={onDelete}>Delete section</button>
    </div>
  );
}

export function StudioPreview() {
  const { pageId = 'home' } = useParams();
  const nav = useNavigate();
  const { pages, loading } = usePages();
  const brand = useDocData<{ wordmark?: string; subtitle?: string }>('settings/brand');
  const [device, setDevice] = useState<'phone' | 'desktop'>('phone');
  const [showPrivate, setShowPrivate] = useState(true);
  const ann = useCol<SiteAnnouncement>('siteAnnouncements');
  const quotes = useCol<SiteTestimonial>('siteTestimonials');
  const today = barnToday();
  const filled = useMemo(() => fillSections(pages, ann.data, quotes.data, { today, preview: true }), [pages, ann.data, quotes.data, today]);
  if (loading) return <Page title="Preview" back="/studio"><p className="muted">Loading…</p></Page>;
  const width = device === 'phone' ? 390 : 1200;
  const avail = Math.min(typeof window === 'undefined' ? width : window.innerWidth - 24, 1200);
  const scale = Math.min(1, avail / width);
  return (
    <Page title="Preview" back={`/studio/page/${pageId}`}>
      <div className="studio-toolbar">
        <Segmented label="Device" value={device} options={[{ value: 'phone', label: 'Phone' }, { value: 'desktop', label: 'Computer' }]} onChange={setDevice} />
        <label className="check"><input type="checkbox" checked={showPrivate} onChange={(e) => setShowPrivate(e.target.checked)} />Show private and placeholder sections</label>
      </div>
      <p className="hint">{showPrivate ? 'Dashed outlines mark content that will not be published.' : 'Exactly what the public would see once published.'}</p>
      <div className="studio-frame-wrap">
        <div className={`studio-frame studio-${device}`} style={{ width, zoom: scale }}>
          <SiteView pages={filled} pageId={pageId} showPrivate={showPrivate} today={today} wordmark={brand.data?.wordmark} subtitle={brand.data?.subtitle}
            onNavigate={(id) => nav(`/studio/preview/${id}`, { replace: true })} />
        </div>
      </div>
    </Page>
  );
}

