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
