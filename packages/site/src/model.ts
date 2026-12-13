/**
 * Website content model (§08, §09). Drafts live in the PRIVATE business project
 * (`siteDraft/{pageId}`); only the public projection (projection.ts) ever reaches the
 * public website project. Limits mirror rules/website.rules exactly, so a draft that
 * passes `pageProblems()` is accepted by the public project's rules.
 */
export type Visibility = 'disabled' | 'internal' | 'public';   // §07: off · private preview only · on the website

export const SECTION_TYPES = ['hero', 'text', 'cards', 'gallery', 'contact', 'announcement', 'cta', 'prices', 'testimonials', 'availability', 'trainer'] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export const SECTION_LABELS: Record<SectionType, string> = {
  hero: 'Large headline with photo', text: 'Text', cards: 'Cards (services, features)', gallery: 'Photo gallery',
  contact: 'Contact details', announcement: 'Announcements', cta: 'Call to action', prices: 'Rates',
  testimonials: 'Testimonials', availability: 'Availability / openings', trainer: 'Trainer profile',
};

export interface Cta { label: string; href: string }
export interface SiteItem {
  title?: string; body?: string; mediaKey?: string; priceText?: string; cta?: Cta; attribution?: string;
  /** Announcements only: first and last day shown (YYYY-MM-DD). The public site hides it outside these dates. */
  startOn?: string; endOn?: string;
  /** Preview only (why this will not be published). Never projected. */
  previewTag?: string;
}
export interface SiteSection {
  id: string;
  type: SectionType;
  state: Visibility;
  heading?: string;
  subheading?: string;
  body?: string;
  media?: string[];          // site media keys, in order
  items?: SiteItem[];
  cta?: Cta;
  variant?: string;
  /** Content that is not real yet (invented wording, stock photo, unconfirmed fact). Can never be published. */
  placeholder?: boolean;
  /** Private note for Esther. Never published. */
  note?: string;
}
export interface SitePage {
  id: string;
  title: string;
  navLabel: string;
  slug: string;
  order: number;
  showInNav: boolean;
  state: Visibility;
  seoTitle?: string;
  seoDescription?: string;
  sections: SiteSection[];
}

/** The same limits the public project's rules enforce. */
export const LIMITS = {
  pages: 12, sections: 12, items: 8, media: 12,
  title: 120, navLabel: 40, seoTitle: 70, seoDescription: 170,
  heading: 200, subheading: 300, body: 5000, variant: 30,
  itemTitle: 120, itemBody: 1500, priceText: 60, attribution: 120, ctaLabel: 40, href: 300,
} as const;

export const KEY = /^[A-Za-z0-9_-]{1,60}$/;
export const SLUG = /^[a-z0-9-]{1,40}$/;
// Same pattern as href() in rules/website.rules.
export const HREF = /^(https:\/\/\S+|mailto:\S+|tel:[0-9+() -]+|sms:[0-9+() -]+|\/[A-Za-z0-9/_#-]*|#[A-Za-z0-9_-]*)$/;

export const isPublic = (s: { state: Visibility; placeholder?: boolean }) => s.state === 'public' && !s.placeholder;
export const newSectionId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
