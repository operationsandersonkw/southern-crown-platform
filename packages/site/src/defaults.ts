/**
 * Suggested starting pages (§08). Uses only facts stated in the brief.
 * Anything not yet known is a marked PLACEHOLDER with a private note for Esther:
 * placeholders are shown in preview but can never be published (projection.ts).
 * No invented credentials, durations, ages, fees, facility claims or photos.
 * Every word is editable in Website Studio.
 */
import type { SitePage, SiteSection } from './model';

const s = (id: string, sec: Omit<SiteSection, 'id'>): SiteSection => ({ id, ...sec });
const ask = (note: string) => ({ placeholder: true, note });

export function defaultSitePages(): SitePage[] {
  return [
    {
      id: 'home', title: 'Southern Crown Equestrian', navLabel: 'Home', slug: 'home', order: 0, showInNav: true, state: 'internal',
      seoTitle: 'Southern Crown Equestrian · Senoia, Georgia',
      seoDescription: 'A family-oriented hunter-jumper program in Senoia, Georgia, welcoming riders from their first lesson to the competition ring.',
      sections: [
        s('hero', { type: 'hero', state: 'public',
          heading: 'Building confident riders. Developing exceptional partnerships.',
          subheading: 'A family-oriented hunter-jumper program in Senoia, Georgia, welcoming riders from their first lesson to the competition ring.',
          cta: { label: 'Schedule a visit', href: '/contact' }, note: 'Add an approved photo of the farm or a lesson for the background.' }),
        s('intro', { type: 'text', state: 'public', heading: 'Welcome to Southern Crown',
          body: 'Introduce the program in Esther\'s own words: who it is for, what makes it special, and how families can get started.',
          ...ask('Write this introduction with Esther. The current text is a prompt, not website copy.') }),
        s('programs', { type: 'cards', state: 'public', heading: 'Riding and boarding', items: [
          { title: 'Riding program', body: 'Lessons for riders from their first ride to the competition ring.', cta: { label: 'Riding program', href: '/riding' } },
          { title: 'Boarding', body: 'A new barn with oversized stalls and a grass arena.', cta: { label: 'Boarding', href: '/boarding' } },
        ] }),
        s('availability', { type: 'availability', state: 'internal', heading: 'Current openings',
          body: 'Lesson and stall availability.', ...ask('Esther decides whether to show openings, a general note, or nothing.') }),
        s('news', { type: 'announcement', state: 'internal', heading: 'News from the barn',
          note: 'Shows current announcements automatically (Website Studio → Announcements). Hidden from the public when there are none.' }),
        s('trainer', { type: 'trainer', state: 'public', heading: 'Meet your trainer', body: 'A short introduction to Esther.',
          ...ask('Esther\'s own biography and an approved photo. Do not list credentials she has not confirmed.') }),
        s('testimonials', { type: 'testimonials', state: 'disabled', heading: 'What families say',
          note: 'Only testimonials with written permission and Esther\'s approval can appear here.' }),
        s('contact', { type: 'cta', state: 'public', heading: 'Come see the farm', body: 'We would love to meet you and your rider.',
          cta: { label: 'Contact us', href: '/contact' } }),
      ],
    },
    {
      id: 'about', title: 'About', navLabel: 'About', slug: 'about', order: 1, showInNav: true, state: 'internal',
      sections: [
        s('bio', { type: 'trainer', state: 'public', heading: 'About Esther', body: 'Biography, riding background and teaching experience.',
          ...ask('Written with Esther. Include only accomplishments and credentials she confirms.') }),
        s('philosophy', { type: 'text', state: 'public', heading: 'Our philosophy', body: 'How Southern Crown teaches and cares for riders and horses.',
          ...ask('Esther\'s teaching philosophy in her words.') }),
        s('history', { type: 'text', state: 'internal', heading: 'Our story', body: 'How Southern Crown began and where it is going.',
          ...ask('Optional. Esther may keep her original crest story here.') }),
      ],
    },
    {
      id: 'riding', title: 'Riding Program', navLabel: 'Riding Program', slug: 'riding', order: 2, showInNav: true, state: 'internal',
      sections: [
        s('intro', { type: 'text', state: 'public', heading: 'Riding program',
          body: 'From a rider\'s very first lesson to the competition ring, every rider learns at their own pace in a supportive, family-oriented program.',
          ...ask('Check the wording with Esther. Do not add lesson length or age ranges until she confirms them.') }),
        s('lessons', { type: 'prices', state: 'internal', heading: 'Lessons', items: [
          { title: 'Single lesson', priceText: '$75' },
          { title: '4-lesson package', priceText: '$240' },
          { title: '8-lesson package', priceText: '$440' },
        ], note: 'Rates are kept off the website (Private) until Esther decides whether to show them. Prices here are text only; billing uses Settings.' }),
        s('more', { type: 'cards', state: 'internal', heading: 'More ways to ride', items: [
          { title: 'Training', body: 'Details to come.' },
          { title: 'Group and parent-child lessons', body: 'Details to come.' },
          { title: 'Horse shows', body: 'Details to come.' },
          { title: 'Gift certificates', body: 'Give the gift of riding.' },
        ], ...ask('Esther chooses which of these to offer publicly and describes each one.') }),
      ],
    },
    {
      id: 'boarding', title: 'Boarding', navLabel: 'Boarding', slug: 'boarding', order: 3, showInNav: true, state: 'internal',
      sections: [
        s('facility', { type: 'cards', state: 'public', heading: 'The facility', items: [
          { title: 'New barn', body: 'Our barn is newly built.' },
          { title: 'Oversized stalls', body: 'Room for every horse to be comfortable.' },
          { title: 'Grass arena', body: 'A grass riding arena.' },
          { title: 'Growing facility', body: 'Improvements continue as the farm grows.' },
        ], note: 'Facts from the brief. Add approved photos of THIS facility only (no stock photos or old facilities).' }),
        s('details', { type: 'text', state: 'internal', heading: 'Boarding details',
          body: 'Stall dimensions, turnout, feeding, daily care, tack and wash areas, parking and what is included.',
          ...ask('Esther confirms each detail before it is published.') }),
        s('options', { type: 'prices', state: 'internal', heading: 'Boarding options', items: [
          { title: 'Full board', priceText: '$750 / month' },
          { title: 'Pasture board', priceText: 'Ask us' },
        ], note: 'Pasture board is not confirmed yet. Rates stay private until Esther decides to show them.' }),
        s('openings', { type: 'availability', state: 'internal', heading: 'Stall availability', body: 'Ask about current openings and our waitlist.',
          ...ask('Show a count, a general note, or nothing: Esther decides.') }),
      ],
    },
    {
      id: 'experiences', title: 'Experiences', navLabel: 'Experiences', slug: 'experiences', order: 4, showInNav: true, state: 'disabled',
      sections: [
        s('intro', { type: 'text', state: 'internal', heading: 'Experiences', body: 'Pony parties and other special experiences.',
          ...ask('Secondary and unpublished until Esther approves the offerings (§08, §19).') }),
      ],
    },
    {
      id: 'contact', title: 'Contact', navLabel: 'Contact', slug: 'contact', order: 5, showInNav: true, state: 'internal',
      sections: [
        s('contact', { type: 'contact', state: 'public', heading: 'Get in touch', body: 'Senoia, Georgia', items: [
          { title: 'Call or text', body: 'Phone number' },
          { title: 'Email', body: 'Email address' },
          { title: 'Facebook', body: 'Facebook page' },
        ], ...ask('Add the phone number, email and Facebook link Esther wants public. Inquiries use email links and tap-to-call (no online form yet).') }),
        s('directions', { type: 'text', state: 'internal', heading: 'Directions and hours', body: 'Street address and visiting hours.',
          ...ask('The street address stays private unless Esther chooses to show it.') }),
      ],
    },
  ];
}
