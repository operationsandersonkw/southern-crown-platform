/**
 * Turns published documents (the website project's fixed-slot shapes) back into pages the shared
 * renderer understands. Used only by the public site. Everything here is already public.
 */
import type { SiteItem, SitePage, SiteSection, SectionType } from './model';
import type { PublicPage, PublicSection } from './projection';

/** Values of a fixed-slot map (s0, s1 … s11) in slot order. */
export function slotValues<T>(m: Record<string, T> | undefined, prefix: string): T[] {
  if (!m) return [];
  return Object.keys(m)
    .filter((k) => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length)))
    .sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)))
    .map((k) => m[k]!);
}

export function fromPublic(pages: Record<string, PublicPage>, sections: Record<string, PublicSection>): SitePage[] {
  return Object.entries(pages)
    .map(([id, p]): SitePage => ({
      id, title: p.title, navLabel: p.navLabel, slug: p.slug, order: p.order, showInNav: p.showInNav, state: 'public',
      seoTitle: p.seoTitle, seoDescription: p.seoDescription,
      sections: slotValues(p.sectionOrder, 's').flatMap((key): SiteSection[] => {
        const s = sections[key];
        if (!s) return [];
        return [{
          id: key, type: s.type as SectionType, state: 'public', heading: s.heading, subheading: s.subheading, body: s.body, variant: s.variant,
          media: slotValues(s.media, 'm'), items: slotValues(s.items, 'i') as SiteItem[], cta: s.cta,
        }];
      }),
    }))
    .sort((a, b) => a.order - b.order);
}

/** The page for a URL path: "/" is Home; unknown paths fall back to Home. */
export function pageForPath(pages: SitePage[], path: string): SitePage | undefined {
  const slug = path.replace(/^\/+|\/+$/g, '') || 'home';
  return pages.find((p) => p.slug === slug) ?? pages.find((p) => p.slug === 'home') ?? pages[0];
}
export const pathForPage = (p: SitePage) => (p.slug === 'home' ? '/' : `/${p.slug}`);
