/**
 * Public projection (docs/02 §4, step 3): the ONLY way draft content becomes public.
 * Whitelist: copies named public fields of public, non-placeholder pages and sections.
 * Private notes, states, placeholder flags and anything else are never copied.
 * Output shapes match rules/website.rules (fixed-slot maps s0.., i0.., m0..).
 */
import { isPublic, type Cta, type SiteItem, type SitePage, type SiteSection } from './model';
import { fillSections, type SiteAnnouncement, type SiteTestimonial } from './content';

export interface PublicPage { title: string; navLabel: string; slug: string; order: number; showInNav: boolean; seoTitle?: string; seoDescription?: string; sectionOrder: Record<string, string> }
export interface PublicSection { type: string; heading?: string; subheading?: string; body?: string; variant?: string; media?: Record<string, string>; items?: Record<string, PublicItem>; cta?: Cta }
export interface PublicItem { title?: string; body?: string; mediaKey?: string; priceText?: string; cta?: Cta; attribution?: string; startOn?: string; endOn?: string }
export interface Projection { pages: Record<string, PublicPage>; sections: Record<string, PublicSection>; mediaKeys: string[] }

const pick = <T extends object, K extends keyof T>(o: T, keys: K[]): Partial<Pick<T, K>> => {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) { const v = o[k]; if (v !== undefined && v !== '' && v !== null) out[k] = v; }
  return out;
};
const slots = <T,>(xs: T[], prefix: string): Record<string, T> => Object.fromEntries(xs.map((x, i) => [`${prefix}${i}`, x]));
const ctaOf = (c?: Cta): Cta | undefined => (c && c.label.trim() && c.href ? { label: c.label.trim(), href: c.href } : undefined);
const itemOf = (it: SiteItem): PublicItem => {
  const out: PublicItem = pick(it, ['title', 'body', 'mediaKey', 'priceText', 'attribution', 'startOn', 'endOn']);
  const c = ctaOf(it.cta); if (c) out.cta = c;
  return out;
};
export const sectionKey = (pageId: string, sectionId: string) => `${pageId}-${sectionId}`.slice(0, 60);

export function projectSection(s: SiteSection): PublicSection {
  const out: PublicSection = { type: s.type, ...pick(s, ['heading', 'subheading', 'body', 'variant']) };
  if (s.media?.length) out.media = slots(s.media, 'm');
  if (s.items?.length) out.items = slots(s.items.map(itemOf), 'i');
  const c = ctaOf(s.cta); if (c) out.cta = c;
  return out;
}

export interface PublishContent { announcements: SiteAnnouncement[]; testimonials: SiteTestimonial[]; today: string }
const LISTED = new Set(['announcement', 'testimonials']);

/**
 * `approvedMedia` = keys the business project has approved for publishing; anything else is dropped.
 * Announcement and testimonial sections are filled here from their own lists (publishable entries
 * only: on the website, not placeholders, not ended, quotes with permission and approval). Items typed
 * into those sections by hand are ignored, and a section left with nothing to show is not published.
 */
export function project(pages: SitePage[], approvedMedia: Set<string>, content: PublishContent = { announcements: [], testimonials: [], today: '0000-00-00' }): Projection {
  const out: Projection = { pages: {}, sections: {}, mediaKeys: [] };
  const media = new Set<string>();
  const filled = fillSections(pages.map((p) => ({ ...p, sections: p.sections.map((s) => (LISTED.has(s.type) ? { ...s, items: [] } : s)) })), content.announcements, content.testimonials, { today: content.today, preview: false });
  for (const p of filled.filter((pg) => pg.state === 'public').sort((a, b) => a.order - b.order)) {
    const keys: string[] = [];
    for (const s of p.sections.filter(isPublic)) {
      if (LISTED.has(s.type) && !s.items?.length) continue;
      const sec = projectSection({ ...s, media: s.media?.filter((m) => approvedMedia.has(m)), items: s.items?.map((it) => (it.mediaKey && !approvedMedia.has(it.mediaKey) ? { ...it, mediaKey: undefined } : it)) });
      const k = sectionKey(p.id, s.id);
      out.sections[k] = sec;
      keys.push(k);
      Object.values(sec.media ?? {}).forEach((m) => media.add(m));
      Object.values(sec.items ?? {}).forEach((it) => it.mediaKey && media.add(it.mediaKey));
    }
    out.pages[p.id] = { ...pick(p, ['seoTitle', 'seoDescription']), title: p.title, navLabel: p.navLabel, slug: p.slug, order: p.order, showInNav: p.showInNav, sectionOrder: slots(keys, 's') };
  }
  out.mediaKeys = [...media].sort();
  return out;
}
