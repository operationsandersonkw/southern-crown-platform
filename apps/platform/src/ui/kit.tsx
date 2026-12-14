import { useId, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { formatCents } from '@sce/domain';

export function Page({ title, back, action, children }: { title: string; back?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <main className="page">
      <div className="page-head">
        {back && <Link className="back" to={back} aria-label="Back">‹</Link>}
        <h1>{title}</h1>
        {action && <div className="page-action">{action}</div>}
      </div>
      {children}
    </main>
  );
}
export const Card = ({ title, children, action, className = '' }: { title?: string; children: ReactNode; action?: ReactNode; className?: string | undefined }) => (
  <section className={`card ${className}`}>
    {(title || action) && <div className="card-head">{title && <h2>{title}</h2>}{action}</div>}
    {children}
  </section>
);
export const Money = ({ c, signed }: { c: number | null | undefined; signed?: boolean }) => <span className="num">{signed && (c ?? 0) > 0 ? '+' : ''}{formatCents(c ?? 0)}</span>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export const Badge = ({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'good' | 'bad' | 'accent' }) => <span className={`badge badge-${tone}`}>{children}</span>;

export function Field({ label, hint, ...p }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="field"><label className="field-label" htmlFor={id}>{label}</label><input id={id} aria-describedby={hint ? `${id}-h` : undefined} {...p} />{hint && <span className="hint" id={`${id}-h`}>{hint}</span>}</div>;
}
export function TextArea({ label, ...p }: { label: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <div className="field"><label className="field-label" htmlFor={id}>{label}</label><textarea id={id} rows={3} {...p} /></div>;
}
export function Select({ label, options, placeholder, ...p }: { label: string; options: { value: string; label: string }[]; placeholder?: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className="field"><label className="field-label" htmlFor={id}>{label}</label>
      <select id={id} {...p}>{placeholder !== undefined && <option value="">{placeholder}</option>}{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    </div>
  );
}
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}
export function prettyDate(day: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-US', opts);
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
