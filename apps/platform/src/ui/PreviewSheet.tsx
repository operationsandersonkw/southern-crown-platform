import { formatCents, type PostingPlan } from '@sce/domain';

// Lines describe themselves; the kind only sets a quiet style (no repeated word in front of the label).

export function PreviewSheet({ title, plan, notice, busy, onConfirm, onCancel }: { title: string; plan: PostingPlan; notice?: string; busy: boolean; onConfirm: () => void; onCancel: () => void }) {
  const e = plan.effects;
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sheet">
        <h2 className="sheet-title">{title}</h2>
        <p className="muted small">Review before saving. Nothing is saved until you confirm.</p>
        {notice && <p className="notice">{notice}</p>}
        <ul className="preview-lines">
          {plan.preview.map((l, i) => (
            <li key={i} className={`pl pl-${l.kind ?? 'info'}`}>
              <span>{l.label}</span>
              {l.amountCents != null && <strong className="num">{formatCents(l.amountCents)}</strong>}
              {l.units != null && l.amountCents == null && <strong className="num">{l.units > 0 ? '+' : ''}{l.units}</strong>}
            </li>
          ))}
        </ul>
        <dl className="effects">
          {e.receivableCents > 0 && <><dt>Adds to what the client owes</dt><dd className="num">{formatCents(e.receivableCents)}</dd></>}
          {e.receivableCents < 0 && <><dt>Reduces what the client owes</dt><dd className="num">{formatCents(-e.receivableCents)}</dd></>}
          {e.cashInCents !== 0 && <><dt>Money received</dt><dd className="num">{formatCents(e.cashInCents)}</dd></>}
          {e.cashOutCents !== 0 && <><dt>Cash paid out</dt><dd className="num">{formatCents(e.cashOutCents)}</dd></>}
          {e.lessonCredits !== 0 && <><dt>Lesson credits</dt><dd className="num">{e.lessonCredits > 0 ? '+' : ''}{e.lessonCredits}</dd></>}
          {e.horseUseCents !== 0 && <><dt>Horse-use credit</dt><dd className="num">{formatCents(e.horseUseCents)}</dd></>}
        </dl>
        <div className="sheet-actions">
          <button className="btn btn-quiet" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={onConfirm} disabled={busy}>{busy ? 'Saving…' : 'Confirm'}</button>
        </div>
      </div>
    </div>
  );
}
