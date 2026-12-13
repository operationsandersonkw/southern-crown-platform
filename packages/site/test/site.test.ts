import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { defaultSitePages, pageProblems, project, HREF, type SitePage } from '../src/index';

// The allowed key lists, read from the public project's rules so the two can never drift apart.
const rules = readFileSync(new URL('../../../rules/website.rules', import.meta.url), 'utf8');
const keysOf = (fn: string) => {
  const m = new RegExp(`function ${fn}\\(\\w+\\) \\{[\\s\\S]*?keys\\(\\)\\.hasOnly\\(\\[([^\\]]+)\\]`).exec(rules);
  if (!m) throw new Error(`no key list for ${fn}`);
  return m[1]!.split(',').map((k) => k.trim().replace(/'/g, ''));
};
const PAGE_KEYS = keysOf('validPage'), SECTION_KEYS = keysOf('validSection'), ITEM_KEYS = keysOf('validItem');

describe('suggested pages', () => {
  const pages = defaultSitePages();
  it('have no blocking problems and fit the public limits', () => {
    for (const p of pages) expect(pageProblems(p).filter((x) => x.blocking)).toEqual([]);
  });
  it('start unpublished: no page is public until Esther turns it on', () => {
    expect(pages.every((p) => p.state !== 'public')).toBe(true);
    expect(pages.find((p) => p.id === 'experiences')!.state).toBe('disabled');
  });
  it('keep rates private by default', () => {
    for (const p of pages) for (const s of p.sections) if (s.type === 'prices') expect(s.state).not.toBe('public');
  });
  it('project to nothing while every page is unpublished', () => {
    const out = project(pages, new Set());
    expect(out.pages).toEqual({});
    expect(out.sections).toEqual({});
  });
});

describe('public projection (whitelist)', () => {
  const page: SitePage = {
    id: 'home', title: 'Home', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, state: 'public', seoTitle: '',
    sections: [
      { id: 'a', type: 'hero', state: 'public', heading: 'Hello', note: 'PRIVATE NOTE', media: ['ok1', 'unapproved'], cta: { label: 'Go', href: '/contact' } },
      { id: 'b', type: 'text', state: 'public', heading: 'Not real yet', placeholder: true },
      { id: 'c', type: 'text', state: 'internal', heading: 'Internal only' },
      { id: 'd', type: 'cards', state: 'public', items: [{ title: 'x', mediaKey: 'unapproved' }, { title: 'y', mediaKey: 'ok1', cta: { label: '', href: '/x' } }] },
    ],
  };
  const out = project([page, { ...page, id: 'hidden', slug: 'hidden', state: 'internal' }], new Set(['ok1']));
  const json = JSON.stringify(out);
  it('never copies private notes, states, placeholder flags or ids', () => {
    expect(json).not.toContain('PRIVATE NOTE');
    expect(json).not.toMatch(/"state"|"placeholder"|"note"/);
  });
  it('drops placeholder, internal and disabled content, and unpublished pages', () => {
    expect(json).not.toContain('Not real yet');
    expect(json).not.toContain('Internal only');
    expect(out.pages.hidden).toBeUndefined();
    expect(Object.values(out.pages.home!.sectionOrder)).toEqual(['home-a', 'home-d']);
  });
  it('drops photos that are not approved', () => {
    expect(out.sections['home-a']!.media).toEqual({ m0: 'ok1' });
    expect(out.sections['home-d']!.items!.i0!.mediaKey).toBeUndefined();
    expect(out.mediaKeys).toEqual(['ok1']);
  });
  it('drops empty buttons and empty optional fields', () => {
    expect(out.sections['home-d']!.items!.i1!.cta).toBeUndefined();
    expect('seoTitle' in out.pages.home!).toBe(false);
  });
  it('produces only keys the website rules accept', () => {
    for (const p of Object.values(out.pages)) for (const k of Object.keys(p)) expect(PAGE_KEYS).toContain(k);
    for (const s of Object.values(out.sections)) {
      for (const k of Object.keys(s)) expect(SECTION_KEYS).toContain(k);
      for (const it of Object.values(s.items ?? {})) for (const k of Object.keys(it)) expect(ITEM_KEYS).toContain(k);
    }
  });
});

describe('validation mirrors the website rules', () => {
  it('link pattern matches the rules', () => {
    for (const ok of ['/contact', 'https://facebook.com/x', 'mailto:a@b.co?subject=Hi', 'tel:+1 (770) 555-0100', 'sms:7705550100', '#top']) expect(HREF.test(ok)).toBe(true);
    for (const bad of ['javascript:alert(1)', 'http://insecure.example', 'data:text/html,x', 'ftp://x', '']) expect(HREF.test(bad)).toBe(false);
  });
  it('flags over-long text, too many sections and bad links as blocking', () => {
    const p = defaultSitePages()[0]!;
    const big: SitePage = { ...p, title: 'x'.repeat(121), sections: Array.from({ length: 13 }, (_, i) => ({ id: `s${i}`, type: 'text' as const, state: 'public' as const, cta: { label: 'Go', href: 'javascript:x' } })) };
    const msgs = pageProblems(big).filter((x) => x.blocking).map((x) => x.message).join(' | ');
    expect(msgs).toMatch(/Title is 121/);
    expect(msgs).toMatch(/At most 12 sections/);
    expect(msgs).toMatch(/Button link/);
  });
  it('warns (not blocks) when a placeholder is set to public', () => {
    const p = defaultSitePages()[0]!;
    const w = pageProblems(p).filter((x) => !x.blocking);
    expect(w.length).toBeGreaterThan(0);
  });
});

describe('announcements and testimonials', async () => {
  const { announcementProblems, testimonialProblems, fillSections, dateStatus, barnToday } = await import('../src/index');
  type A = import('../src/index').SiteAnnouncement; type T = import('../src/index').SiteTestimonial;
  const today = '2027-03-10';
  const page: SitePage = {
    id: 'home', title: 'Home', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, state: 'public',
    sections: [
      { id: 'n', type: 'announcement', state: 'public', heading: 'News', items: [{ title: 'TYPED BY HAND' }] },
      { id: 'q', type: 'testimonials', state: 'public', heading: 'Families', items: [{ body: 'UNVERIFIED QUOTE' }] },
    ],
  };
  const ann: A[] = [
    { id: '1', type: 'openings', title: 'Two stalls open', startOn: '2027-03-01', endOn: '2027-03-31', state: 'public', note: 'PRIVATE', cta: { label: 'Ask', href: '/contact' } },
    { id: '2', type: 'camps', title: 'Spring camp', startOn: '2027-04-01', state: 'public' },
    { id: '3', type: 'shows', title: 'Old show', endOn: '2027-03-09', state: 'public' },
    { id: '4', type: 'custom', title: 'Draft idea', state: 'internal' },
    { id: '5', type: 'custom', title: 'Invented', state: 'public', placeholder: true },
  ];
  const quotes: T[] = [
    { id: 'a', quote: 'Wonderful barn.', attribution: 'Parent of a young rider', permissionGranted: true, approvedByOwner: true, state: 'public', permissionNote: 'Email, March 2', note: 'PRIVATE' },
    { id: 'b', quote: 'No permission yet.', attribution: 'Boarder', permissionGranted: false, approvedByOwner: false, state: 'public' },
    { id: 'c', quote: 'Not approved yet.', attribution: 'Rider', permissionGranted: true, approvedByOwner: false, state: 'public' },
  ];
  const out = project([page], new Set(), { announcements: ann, testimonials: quotes, today });
  const json = JSON.stringify(out);

  it('date status follows the barn calendar', () => {
    expect(dateStatus(ann[0]!, today)).toBe('current');
    expect(dateStatus(ann[1]!, today)).toBe('scheduled');
    expect(dateStatus(ann[2]!, today)).toBe('ended');
    expect(barnToday(new Date('2027-03-11T03:00:00Z'))).toBe('2027-03-10');   // 10 pm in Georgia
  });
  it('publishes current and scheduled announcements with their dates; never ended, private or placeholder ones', () => {
    const titles = Object.values(out.sections['home-n']!.items!).map((i) => i.title);
    expect(titles.sort()).toEqual(['Spring camp', 'Two stalls open']);
    expect(json).toContain('"endOn":"2027-03-31"');
    expect(json).not.toMatch(/Old show|Draft idea|Invented|TYPED BY HAND/);
  });
  it('publishes only quotes with permission and approval, and never private notes', () => {
    expect(Object.values(out.sections['home-q']!.items!)).toEqual([{ body: 'Wonderful barn.', attribution: 'Parent of a young rider' }]);
    expect(json).not.toMatch(/No permission yet|Not approved yet|UNVERIFIED QUOTE|PRIVATE|Email, March 2|previewTag/);
  });
  it('leaves out a section with nothing to show', () => {
    const empty = project([page], new Set(), { announcements: [], testimonials: [], today });
    expect(Object.values(empty.pages.home!.sectionOrder)).toEqual([]);
  });
  it('produces only keys the website rules accept', () => {
    for (const s of Object.values(out.sections)) for (const it of Object.values(s.items ?? {})) for (const k of Object.keys(it)) expect(ITEM_KEYS).toContain(k);
  });
  it('preview shows everything not hidden, tagged with why it will not be published', () => {
    const [p] = fillSections([page], ann, quotes, { today, preview: true });
    const tags = p!.sections[0]!.items!.map((i) => i.previewTag ?? '');
    expect(tags).toEqual(expect.arrayContaining(['Scheduled: shows from Apr 1, 2027', 'Ended: not shown', 'Private: not published', 'Placeholder: not published', '']));
    expect(p!.sections[1]!.items!.map((i) => i.previewTag ?? '')).toEqual(['', 'Needs permission: not published', 'Needs your approval: not published']);
  });
  it('validation explains what blocks saving', () => {
    expect(announcementProblems({ id: 'x', type: 'custom', title: '', startOn: '2027-03-05', endOn: '2027-03-01', state: 'internal' }).filter((p) => p.blocking).map((p) => p.message))
      .toEqual(['Add a title.', 'The end date is before the start date.']);
    expect(testimonialProblems({ id: 'y', quote: 'Hi', attribution: 'A', permissionGranted: false, approvedByOwner: true, state: 'public' }).filter((p) => p.blocking).map((p) => p.message))
      .toEqual(['A quote can only be approved once the person has given permission.']);
  });
});

describe('public site reads published documents back', async () => {
  const { fromPublic, pageForPath, slotValues } = await import('../src/index');
  it('restores pages, section order, items and media from fixed slots', () => {
    const page: SitePage = {
      id: 'home', title: 'Home', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, state: 'public',
      sections: [
        { id: 'a', type: 'hero', state: 'public', heading: 'Hello', media: ['m1'] },
        { id: 'b', type: 'cards', state: 'public', heading: 'Cards', items: Array.from({ length: 8 }, (_, i) => ({ title: `Item ${i}` })) },
      ],
    };
    const riding: SitePage = { ...page, id: 'riding', slug: 'riding', order: 1, sections: [{ id: 'c', type: 'text', state: 'public', heading: 'Riding' }] };
    const out = project([riding, page], new Set(['m1']));
    const back = fromPublic(out.pages, out.sections);
    expect(back.map((p) => p.id)).toEqual(['home', 'riding']);
    expect(back[0]!.sections.map((s) => s.heading)).toEqual(['Hello', 'Cards']);
    expect(back[0]!.sections[1]!.items!.map((i) => i.title)).toEqual(Array.from({ length: 8 }, (_, i) => `Item ${i}`));
    expect(back[0]!.sections[0]!.media).toEqual(['m1']);
    expect(pageForPath(back, '/riding')!.id).toBe('riding');
    expect(pageForPath(back, '/')!.id).toBe('home');
    expect(pageForPath(back, '/no-such-page')!.id).toBe('home');
  });
  it('orders slots numerically (s10 after s9)', () => {
    expect(slotValues({ s10: 'k', s2: 'c', s0: 'a', x: 'no' }, 's')).toEqual(['a', 'c', 'k']);
  });
});
