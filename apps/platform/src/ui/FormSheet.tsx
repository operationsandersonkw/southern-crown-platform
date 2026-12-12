import type { ReactNode, FormEvent } from 'react';
/** Bottom sheet for entering details before a preview. */
export function FormSheet({ title, onClose, onSubmit, submitLabel = 'Preview', children }: { title: string; onClose: () => void; onSubmit: () => void; submitLabel?: string; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <form className="sheet" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
        <h2 className="sheet-title">{title}</h2>
        {children}
        <div className="sheet-actions"><button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button><button className="btn btn-primary">{submitLabel}</button></div>
      </form>
    </div>
  );
}
