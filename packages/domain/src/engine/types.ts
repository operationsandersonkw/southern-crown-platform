/** Document shapes used by the financial engine (docs/03 §5). Money in integer cents. */
import type { Day } from '../dates';

export type ChargeStatus = 'open' | 'invoiced' | 'void';
export type SourceType =
  | 'lesson' | 'package' | 'board' | 'boardAddOn' | 'horseUseCredit' | 'care' | 'show' | 'event'
  | 'certificate' | 'custom' | 'opening' | 'lateFee' | 'adjustment';

export interface Charge {
  accountId: string;
  riderId?: string | null;
  horseId?: string | null;
  date: Day;
  servicePeriod?: { from: Day; to: Day } | null;
  category: string;                 // income category id; 'opening' is excluded from revenue
  description: string;
  qty: number;
  unitCents: number;
  amountCents: number;              // negative only for credit lines (e.g. horse-use credit on board)
  sourceType: SourceType;
  sourceId: string;
  status: ChargeStatus;
  invoiceId?: string | null;
  priceVersionId?: string | null;
  revisionOf?: string | null;
  voidedByCommand?: string | null;
}

export interface InvoiceLine {
  chargeId: string;
  date: Day;
  servicePeriod?: { from: Day; to: Day } | null;
  description: string;
  category: string;
  qty: number;
  unitCents: number;
  amountCents: number;
}

export interface Invoice {
  accountId: string;
  status: 'draft' | 'finalized' | 'void';
  kind: 'standard' | 'board' | 'care' | 'custom';
  chargeIds: string[];
  totalCents: number;
  issueDate: Day;
  dueDate: Day;
  servicePeriod?: { from: Day; to: Day } | null;
  number?: string | null;
  lines?: InvoiceLine[];
  paidCents: number;                // cash allocations (payments)
  creditedCents: number;            // noncash allocations (credit memos)
  snapshot?: Record<string, unknown>;
  voidReason?: string | null;
  /** The day Esther says it went to the client. Sharing a PDF does not set it. */
  sentOn?: Day | null;
}

export interface Payment {
  accountId: string;
  date: Day;
  type: 'receipt' | 'refund';
  amountCents: number;              // always positive; type gives direction
  method: string;
  reference?: string;
  unallocatedCents: number;
  refundOf?: string | null;
}

export interface CreditMemo {
  accountId: string;
  date: Day;
  amountCents: number;
  unappliedCents: number;
  reason: 'retroReversal' | 'certificateRedemption' | 'opening' | 'goodwill' | 'correction';
  note?: string;
  refs?: string[];
}

export interface Allocation {
  fromType: 'payment' | 'creditMemo';
  fromId: string;
  invoiceId: string;
  accountId: string;
  amountCents: number;              // negative on a reversal
  date: Day;
  reversalOf?: string | null;
}

export interface CreditLot {
  accountId: string;
  riderId?: string | null;          // restricts use to one rider (K2)
  kind: 'package' | 'trade' | 'certificate' | 'opening' | 'adjustment';
  units: number;
  remainingUnits: number;
  unitValueCents?: number | null;   // reporting only
  sourceChargeId?: string | null;
  description?: string;
  tradeValueCents?: number | null;  // memo only, never revenue
  date: Day;
}

export interface CreditUse {
  lotId: string;
  lessonId: string;
  accountId: string;
  units: number;                    // +1 use, -1 reversal
  date: Day;
  reversalOf?: string | null;
}

export interface BoardCredit {
  accountId: string;
  horseId?: string | null;
  lessonId?: string | null;
  kind: 'earned' | 'applied' | 'adjusted' | 'reversed' | 'opening';
  amountCents: number;              // + earned/granted, - applied/reversed
  boardChargeId?: string | null;
  date: Day;
  reason?: string;
  reversalOf?: string | null;
}

export interface Settlement { type: 'credit' | 'charge' | 'none'; ref?: string | null; lotId?: string | null; earnId?: string | null }

export interface Lesson {
  date: Day;
  time?: string;
  lessonTypeId: string;
  accountId: string;
  riderId: string;
  horseId?: string | null;
  status: 'scheduled' | 'pending_settlement' | 'completed' | 'canceled' | 'rescheduled';
  settlement?: Settlement;
  settlementRev?: number;
}

export interface Horse {
  name: string;
  classifications: string[];
  ownerAccountId?: string | null;
  lessonUse?: { eligible?: boolean; creditEligible?: boolean; compensationCentsOverride?: number | null };
}

export interface PriceVersion { id: string; effective: Day; cents: number }
export interface CatalogRate { priceVersions: PriceVersion[]; units?: number; label?: string }

export interface BoardAssignment {
  horseId: string;
  accountId: string;
  boardTypeId: string;
  rateCentsOverride?: number | null;
  discountCents?: number | null;
  start: Day;
  end?: Day | null;
  addOns?: { catalogItemId: string; label: string; rateCents: number }[];
}

export interface FinanceSettings {
  horseUseCentsPerLesson: number;   // H1 default 1000
  horseUseEnabled: boolean;
  prorationEnabled: boolean;        // B3
  invoiceDueDays: number;
  invoicePrefix: string;            // 'SCE'
}

export const DEFAULT_FINANCE: FinanceSettings = {
  horseUseCentsPerLesson: 1000,
  horseUseEnabled: true,
  prorationEnabled: true,
  invoiceDueDays: 15,
  invoicePrefix: 'SCE',
};
