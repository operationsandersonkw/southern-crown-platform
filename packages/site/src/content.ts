/**
 * Announcements and testimonials (§09, docs/03). Kept as their own lists in the PRIVATE business
 * project and placed into a page's "Announcements" or "Testimonials" section only when the website is
 * previewed or published. Section items typed by hand are never used for these two types, so every
 * public quote has a recorded permission and Esther's approval.
 */
import { isPublic, LIMITS, HREF, type Cta, type SiteItem, type SitePage, type Visibility } from './model';
import type { Problem } from './validate';

export const ANNOUNCEMENT_TYPES = ['openings', 'certificates', 'camps', 'shows', 'improvements', 'closures', 'custom'] as const;
export type AnnouncementType = (typeof ANNOUNCEMENT_TYPES)[number];
export const ANNOUNCEMENT_LABELS: Record<AnnouncementType, string> = {
  openings: 'Openings (lessons or boarding)', certificates: 'Gift certificates', camps: 'Camps and clinics',
  shows: 'Shows', improvements: 'Barn and facility news', closures: 'Closures and schedule changes', custom: 'Other',
};

export interface SiteAnnouncement {
  id: string;
  type: AnnouncementType;
  title: string;
  text?: string;
  /** First day shown, YYYY-MM-DD (optional: shown as soon as it is published). */
  startOn?: string;
  /** Last day shown, YYYY-MM-DD (optional: shown until removed). */
  endOn?: string;
  cta?: Cta;
  state: Visibility;
  placeholder?: boolean;
  note?: string;
}

export interface SiteTestimonial {
  id: string;
  quote: string;
  /** How the person is named on the website, e.g. "Parent of a young rider". */
  attribution: string;
  /** The person agreed in writing to have this published. */
  permissionGranted: boolean;
  /** Private: how and when permission was given. Never published. */
  permissionNote?: string;
  /** Esther approved this quote for the website (owner only; requires permission). */
  approvedByOwner: boolean;
  state: Visibility;
  note?: string;
}

export const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date at the barn (Senoia, GA), as YYYY-MM-DD. */
export const barnToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** 2099-06-01 → Jun 1, 2099 */
export const readableDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export type DateStatus = 'current' | 'scheduled' | 'ended';
export function dateStatus(a: { startOn?: string; endOn?: string }, today: string): DateStatus {
  if (a.endOn && a.endOn < today) return 'ended';
  if (a.startOn && a.startOn > today) return 'scheduled';
  return 'current';
}

export const announcementPublishable = (a: SiteAnnouncement, today: string) => isPublic(a) && dateStatus(a, today) !== 'ended';
export const testimonialPublishable = (t: SiteTestimonial) => isPublic(t) && t.permissionGranted && t.approvedByOwner;

export function announcementProblems(a: SiteAnnouncement): Problem[] {
  const out: Problem[] = [];
  const add = (message: string, blocking = true) => out.push({ where: a.title || 'Announcement', message, blocking });
  if (!a.title.trim()) add('Add a title.');
  if (a.title.length > LIMITS.itemTitle) add(`Title is longer than ${LIMITS.itemTitle} characters.`);
  if ((a.text ?? '').length > LIMITS.itemBody) add(`Text is longer than ${LIMITS.itemBody} characters.`);
  if (a.startOn && !DAY.test(a.startOn)) add('Start date is not a valid date.');
  if (a.endOn && !DAY.test(a.endOn)) add('End date is not a valid date.');
  if (a.startOn && a.endOn && a.endOn < a.startOn) add('The end date is before the start date.');
  if (a.cta && a.cta.label.trim() && !HREF.test(a.cta.href)) add('The button link must be a page such as /contact, or start with https://, mailto:, tel: or sms:.');
  if (a.cta && a.cta.label.length > LIMITS.ctaLabel) add(`Button label is longer than ${LIMITS.ctaLabel} characters.`);
  if (a.placeholder && a.state === 'public') add('Placeholders are never published, even when set to On my website.', false);
  return out;
}

export function testimonialProblems(t: SiteTestimonial): Problem[] {
  const out: Problem[] = [];
  const add = (message: string, blocking = true) => out.push({ where: t.attribution || 'Testimonial', message, blocking });
  if (!t.quote.trim()) add('Add the quote.');
  if (t.quote.length > LIMITS.itemBody) add(`The quote is longer than ${LIMITS.itemBody} characters.`);
  if (!t.attribution.trim()) add('Add how the person should be named, for example "Parent of a young rider".');
  if (t.attribution.length > LIMITS.attribution) add(`The name line is longer than ${LIMITS.attribution} characters.`);
  if (t.approvedByOwner && !t.permissionGranted) add('A quote can only be approved once the person has given permission.');
  if (t.state === 'public' && !t.permissionGranted) add('Not published until the person has given permission.', false);
  else if (t.state === 'public' && !t.approvedByOwner) add('Not published until you approve it.', false);
  return out;
}

export interface FillOptions { today: string; preview: boolean }

/** Item for the page: dates go along so the public site can hide an announcement on its last day. */
const announcementItem = (a: SiteAnnouncement, today: string, preview: boolean): SiteItem => {
  const it: SiteItem = { title: a.title, body: a.text || undefined, startOn: a.startOn || undefined, endOn: a.endOn || undefined, cta: a.cta?.label.trim() ? a.cta : undefined };
  if (preview) {
    const s = dateStatus(a, today);
    const tag = a.placeholder ? 'Placeholder: not published' : a.state !== 'public' ? 'Private: not published' : s === 'ended' ? 'Ended: not shown' : s === 'scheduled' ? `Scheduled: shows from ${readableDay(a.startOn!)}` : '';
    if (tag) it.previewTag = tag;
  }
  return it;
};
const testimonialItem = (t: SiteTestimonial, preview: boolean): SiteItem => {
  const it: SiteItem = { body: t.quote, attribution: t.attribution };
  if (preview && !testimonialPublishable(t)) it.previewTag = t.state !== 'public' ? 'Private: not published' : !t.permissionGranted ? 'Needs permission: not published' : 'Needs your approval: not published';
  return it;
};

/**
 * Places announcements and testimonials into their sections. Public mode keeps only publishable entries
 * (newest first, at most LIMITS.items); preview mode also shows hidden-from-public ones with a tag.
 */
export function fillSections(pages: SitePage[], announcements: SiteAnnouncement[], testimonials: SiteTestimonial[], o: FillOptions): SitePage[] {
  const ann = announcements
    .filter((a) => a.state !== 'disabled' && (o.preview || announcementPublishable(a, o.today)))
    .sort((a, b) => (b.startOn ?? '').localeCompare(a.startOn ?? '') || a.title.localeCompare(b.title))
    .slice(0, LIMITS.items).map((a) => announcementItem(a, o.today, o.preview));
  const quotes = testimonials
    .filter((t) => t.state !== 'disabled' && (o.preview || testimonialPublishable(t)))
    .slice(0, LIMITS.items).map((t) => testimonialItem(t, o.preview));
  return pages.map((p) => ({
    ...p,
    sections: p.sections.map((s) => (s.type === 'announcement' ? { ...s, items: ann } : s.type === 'testimonials' ? { ...s, items: quotes } : s)),
  }));
}
