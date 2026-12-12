import { HREF, KEY, LIMITS, SECTION_TYPES, SLUG, type Cta, type SitePage, type SiteSection } from './model';

export interface Problem { where: string; message: string; blocking: boolean }

const len = (v: string | undefined, max: number, where: string, label: string, out: Problem[]) => {
  if (v && v.length > max) out.push({ where, message: `${label} is ${v.length} characters; the limit is ${max}.`, blocking: true });
};
const cta = (c: Cta | undefined, where: string, out: Problem[]) => {
  if (!c) return;
  if (!c.label.trim()) out.push({ where, message: 'A button needs a label.', blocking: true });
  len(c.label, LIMITS.ctaLabel, where, 'Button label', out);
  if (!HREF.test(c.href)) out.push({ where, message: 'Button link must start with https://, mailto:, tel:, sms: or / (a page on this site).', blocking: true });
};

export function sectionProblems(s: SiteSection, where = s.heading || s.type): Problem[] {
  const out: Problem[] = [];
  if (!(SECTION_TYPES as readonly string[]).includes(s.type)) out.push({ where, message: 'Unknown section type.', blocking: true });
  if (!KEY.test(s.id)) out.push({ where, message: 'Invalid section id.', blocking: true });
  len(s.heading, LIMITS.heading, where, 'Heading', out);
  len(s.subheading, LIMITS.subheading, where, 'Subheading', out);
  len(s.body, LIMITS.body, where, 'Text', out);
  len(s.variant, LIMITS.variant, where, 'Style', out);
  if ((s.items?.length ?? 0) > LIMITS.items) out.push({ where, message: `At most ${LIMITS.items} items.`, blocking: true });
  if ((s.media?.length ?? 0) > LIMITS.media) out.push({ where, message: `At most ${LIMITS.media} photos.`, blocking: true });
  for (const m of s.media ?? []) if (!KEY.test(m)) out.push({ where, message: 'Invalid photo reference.', blocking: true });
  (s.items ?? []).forEach((it, i) => {
    const w = `${where}, item ${i + 1}`;
    len(it.title, LIMITS.itemTitle, w, 'Title', out);
    len(it.body, LIMITS.itemBody, w, 'Text', out);
    len(it.priceText, LIMITS.priceText, w, 'Price', out);
    len(it.attribution, LIMITS.attribution, w, 'Attribution', out);
    if (it.mediaKey && !KEY.test(it.mediaKey)) out.push({ where: w, message: 'Invalid photo reference.', blocking: true });
    cta(it.cta, w, out);
  });
  cta(s.cta, where, out);
  if (s.state === 'public' && s.placeholder) out.push({ where, message: 'Marked as a placeholder, so it will not be published until real content replaces it.', blocking: false });
  return out;
}

export function pageProblems(p: SitePage): Problem[] {
  const out: Problem[] = [];
  const where = p.title || p.id;
  if (!KEY.test(p.id)) out.push({ where, message: 'Invalid page id.', blocking: true });
  if (!SLUG.test(p.slug)) out.push({ where, message: 'Web address may use only lowercase letters, numbers and dashes.', blocking: true });
  if (!p.title.trim()) out.push({ where, message: 'Page needs a title.', blocking: true });
  len(p.title, LIMITS.title, where, 'Title', out);
  len(p.navLabel, LIMITS.navLabel, where, 'Menu label', out);
  len(p.seoTitle, LIMITS.seoTitle, where, 'Search title', out);
  len(p.seoDescription, LIMITS.seoDescription, where, 'Search description', out);
  if (!Number.isInteger(p.order) || p.order < 0 || p.order > 20) out.push({ where, message: 'Invalid page order.', blocking: true });
  if (p.sections.length > LIMITS.sections) out.push({ where, message: `At most ${LIMITS.sections} sections per page.`, blocking: true });
  for (const s of p.sections) out.push(...sectionProblems(s, `${where}: ${s.heading || s.type}`));
  return out;
}
