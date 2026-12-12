/**
 * First-run configuration (brief §07, §13, §14, §16, §19, §20, §27, §29).
 * Everything here is editable in Settings. Items marked `unconfirmed` show a
 * badge until Esther reviews them. Nothing here is public: website states
 * start disabled and price visibility starts hidden.
 */
export type ItemState = 'disabled' | 'internal' | 'public';

export interface SeedDoc { path: string; data: Record<string, unknown> }

const START = '2026-01-01';
const v = (cents: number) => [{ id: 'v1', effective: START, cents }];

export interface CatalogSeed {
  id: string;
  kind: 'lessonType' | 'package' | 'boardType' | 'addon' | 'careCategory' | 'partyPackage' | 'photoPackage' | 'photoAddon';
  module: string;
  name: string;
  description?: string;
  state: ItemState;
  cents?: number;           // internal billing rate (catalogRates)
  units?: number;           // lessons in a package
  incomeCategoryId: string;
  unconfirmed?: boolean;
  details?: Record<string, unknown>;
}

export const MODULES: { id: string; name: string; state: ItemState; note?: string }[] = [
  { id: 'lessons', name: 'Lessons', state: 'internal' },
  { id: 'boarding', name: 'Boarding', state: 'internal' },
  { id: 'horseUse', name: 'Horse-use credits', state: 'internal' },
  { id: 'care', name: 'Farrier, vet and care', state: 'internal' },
  { id: 'invoices', name: 'Invoices and payments', state: 'internal' },
  { id: 'expenses', name: 'Expenses', state: 'internal' },
  { id: 'reports', name: 'Reports and exports', state: 'internal' },
  { id: 'inquiries', name: 'Inquiries', state: 'internal' },
  { id: 'website', name: 'Website Studio', state: 'internal' },
  { id: 'giftCertificates', name: 'Gift certificates', state: 'disabled', note: 'Christmas stretch goal' },
  { id: 'parties', name: 'Birthday parties', state: 'disabled', note: 'Proposal for Esther to review' },
  { id: 'photography', name: 'Photography rentals', state: 'disabled', note: 'Proposal for Esther to review' },
  { id: 'shows', name: 'Horse shows', state: 'disabled', note: 'January' },
  { id: 'events', name: 'Events', state: 'disabled', note: 'January' },
];

export const CATALOG: CatalogSeed[] = [
  { id: 'lesson_private', kind: 'lessonType', module: 'lessons', name: 'Lesson', description: 'Standard lesson rate when no credit is available.', state: 'internal', cents: 7500, incomeCategoryId: 'lessons' },
  { id: 'pkg1', kind: 'package', module: 'lessons', name: 'Single lesson', state: 'internal', cents: 7500, units: 1, incomeCategoryId: 'lessonPackages' },
  { id: 'pkg4', kind: 'package', module: 'lessons', name: 'Four-lesson package', state: 'internal', cents: 24000, units: 4, incomeCategoryId: 'lessonPackages' },
  { id: 'pkg8', kind: 'package', module: 'lessons', name: 'Eight-lesson package', state: 'internal', cents: 44000, units: 8, incomeCategoryId: 'lessonPackages' },
  { id: 'board_full', kind: 'boardType', module: 'boarding', name: 'Full board', state: 'internal', cents: 75000, incomeCategoryId: 'board' },
  { id: 'board_pasture', kind: 'boardType', module: 'boarding', name: 'Pasture board', description: 'Placeholder pending confirmation.', state: 'disabled', cents: 50000, incomeCategoryId: 'board', unconfirmed: true },
  { id: 'care_farrier', kind: 'careCategory', module: 'care', name: 'Farrier', state: 'internal', incomeCategoryId: 'careReimbursements' },
  { id: 'care_vet', kind: 'careCategory', module: 'care', name: 'Veterinary', state: 'internal', incomeCategoryId: 'careReimbursements' },
  { id: 'care_dental', kind: 'careCategory', module: 'care', name: 'Dental', state: 'internal', incomeCategoryId: 'careReimbursements' },
  // §19 proposals: disabled, unpublished, editable.
  { id: 'party_pony', kind: 'partyPackage', module: 'parties', name: 'Pony Party', state: 'disabled', cents: 35000, incomeCategoryId: 'parties', unconfirmed: true,
    details: { duration: '2 hours', children: 12, maxChildren: 15, extraChildCents: 2000, includes: ['One hour of supervised rides', 'Grooming', 'Designated party space', '30 minutes setup'], depositPercent: 50 } },
  { id: 'party_enchanted', kind: 'partyPackage', module: 'parties', name: 'Enchanted Pony Party', state: 'disabled', cents: 52500, incomeCategoryId: 'parties', unconfirmed: true,
    details: { duration: '2.5 hours', children: 12, maxChildren: 15, extraChildCents: 2500, includes: ['Rides', 'Horse-safe white pony styling', 'Horseshoe painting to take home', 'Photo opportunities', 'Space and setup'], depositPercent: 50 } },
  // §20 proposals.
  { id: 'photo_setting', kind: 'photoPackage', module: 'photography', name: 'Southern Crown Setting', description: 'Property only, per hour.', state: 'disabled', cents: 7500, incomeCategoryId: 'photography', unconfirmed: true },
  { id: 'photo_experience', kind: 'photoPackage', module: 'photography', name: 'Equestrian Experience', description: 'Property, one horse or pony and a handler, per hour.', state: 'disabled', cents: 15000, incomeCategoryId: 'photography', unconfirmed: true },
  { id: 'photo_mini', kind: 'photoPackage', module: 'photography', name: 'Mini Session Collection', description: 'Two hours, consecutive sessions, property, one pony and a handler.', state: 'disabled', cents: 27500, incomeCategoryId: 'photography', unconfirmed: true },
  { id: 'photo_extra_time', kind: 'photoAddon', module: 'photography', name: 'Extra time (per hour)', state: 'disabled', cents: 7500, incomeCategoryId: 'photography', unconfirmed: true },
  { id: 'photo_extra_horse', kind: 'photoAddon', module: 'photography', name: 'Extra horse or pony (per hour)', state: 'disabled', cents: 5000, incomeCategoryId: 'photography', unconfirmed: true },
  { id: 'photo_seasonal', kind: 'photoAddon', module: 'photography', name: 'Seasonal styling', state: 'disabled', cents: 3500, incomeCategoryId: 'photography', unconfirmed: true },
  { id: 'photo_unicorn', kind: 'photoAddon', module: 'photography', name: 'Unicorn styling', state: 'disabled', cents: 5000, incomeCategoryId: 'photography', unconfirmed: true },
];

export const INCOME_CATEGORIES = [
  ['board', 'Board'], ['boardAddOns', 'Board add-ons'], ['lessons', 'Lessons'], ['lessonPackages', 'Lesson packages'], ['training', 'Training'],
  ['shows', 'Shows'], ['parties', 'Parties'], ['photography', 'Photography'], ['camps', 'Camps'], ['certificates', 'Gift certificates'],
  ['careReimbursements', 'Care reimbursements'], ['other', 'Other'],
] as const;

export const EXPENSE_CATEGORIES = [
  ['feed', 'Feed'], ['hay', 'Hay'], ['bedding', 'Bedding'], ['farrier', 'Farrier'], ['vet', 'Veterinary'], ['dental', 'Dental'],
  ['supplies', 'Supplies'], ['maintenance', 'Maintenance'], ['equipment', 'Equipment'], ['utilities', 'Utilities'], ['insurance', 'Insurance'],
  ['transport', 'Transport'], ['shows', 'Shows'], ['eventSupplies', 'Event supplies'], ['vendorRentals', 'Vendor rentals'], ['staffing', 'Staffing'], ['other', 'Other'],
] as const;

export const PAYMENT_METHODS = [
  { id: 'cash', name: 'Cash', enabled: true },
  { id: 'check', name: 'Check', enabled: true },
  { id: 'venmo', name: 'Venmo', enabled: true },
  { id: 'bank', name: 'Bank transfer', enabled: false },
  { id: 'zelle', name: 'Zelle', enabled: false, note: 'Pending approval' },
  { id: 'other', name: 'Other', enabled: false },
];

export const SETTINGS: Record<string, Record<string, unknown>> = {
  businessProfile: { displayName: 'Southern Crown Equestrian', legalName: '', city: 'Senoia, GA', showStreetAddress: false, phone: '', email: '', hours: '', unconfirmed: ['legalName'] },
  brand: { primary: '#191919', secondary: '#5E5243', accent: '#C9A463', background: '#F7F3EA', neutral: '#B8A892', wordmark: 'SOUTHERN CROWN', subtitle: 'EQUESTRIAN', unconfirmed: ['secondary'] },
  lessons: { defaultLessonTypeId: 'lesson_private', cancellationPolicy: 'none', retroDefault: 'retro', creditsAvailableWhen: 'recorded', unconfirmed: ['creditsAvailableWhen', 'retroDefault'] },
  boarding: { serviceMonth: 'current', dueRule: 'lastDayOfMonth', lateFeeEnabled: false, lateFeeCents: 0, unconfirmed: ['serviceMonth'] },
  horseCare: { holdingFeeEnabled: false, holdingFeeCents: 0 },
  invoicing: { prefix: 'SCE', dueDays: 15, paymentMethods: PAYMENT_METHODS, paymentInstructions: '', footer: '' },
  finance: { horseUseEnabled: true, horseUseCentsPerLesson: 1000, prorationEnabled: true, invoiceDueDays: 15, invoicePrefix: 'SCE', financialStartDate: '2027-01-01', unconfirmed: ['horseUseCentsPerLesson', 'financialStartDate'] },
  backups: { reminderDays: 30, lastBackupAt: null },
  onboarding: { welcomed: false, completed: [] },
};

/** Every document to write on first run. Pure data; the app writes them in batches. */
export function seedDocs(): SeedDoc[] {
  const docs: SeedDoc[] = [];
  for (const m of MODULES) docs.push({ path: `modules/${m.id}`, data: { name: m.name, state: m.state, note: m.note ?? '' } });
  for (const c of CATALOG) {
    docs.push({ path: `catalog/${c.id}`, data: { kind: c.kind, module: c.module, name: c.name, description: c.description ?? '', state: c.state, priceVisibility: 'hidden', publicPriceText: '', incomeCategoryId: c.incomeCategoryId, units: c.units ?? null, unconfirmed: !!c.unconfirmed, details: c.details ?? {} } });
    if (c.cents != null) docs.push({ path: `catalogRates/${c.id}`, data: { label: c.name, units: c.units ?? null, priceVersions: v(c.cents) } });
  }
  for (const [id, name] of INCOME_CATEGORIES) docs.push({ path: `categories/income_${id}`, data: { type: 'income', key: id, name, state: 'internal' } });
  for (const [id, name] of EXPENSE_CATEGORIES) docs.push({ path: `categories/expense_${id}`, data: { type: 'expense', key: id, name, state: 'internal' } });
  for (const [section, data] of Object.entries(SETTINGS)) docs.push({ path: `settings/${section}`, data });
  docs.push({ path: 'counters/invoice_2027', data: { next: 1 } });
  return docs;
}
