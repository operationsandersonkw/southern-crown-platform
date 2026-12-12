/**
 * Renders website pages. Used by the Studio preview now and the public site later, so the
 * preview shows exactly what visitors will see. `showPrivate` (preview only) also shows
 * internal and placeholder sections, clearly tagged; the public view never does.
 */
import type { ReactNode } from 'react';
import { isPublic, type Cta, type SitePage, type SiteSection } from './model';
import './site.css';

export interface SiteViewProps {
  pages: SitePage[];
  pageId: string;
  showPrivate?: boolean;
  /** Returns an image URL for a media key, or null if unavailable (shows a neutral frame). */
  mediaUrl?: (key: string) => string | null;
  onNavigate?: (pageId: string) => void;
  wordmark?: string;
  subtitle?: string;
}

function Link({ cta, pages, onNavigate, className }: { cta: Cta; pages: SitePage[]; onNavigate?: (id: string) => void; className?: string }) {
  const internal = cta.href.startsWith('/') ? pages.find((p) => `/${p.slug}` === cta.href || (cta.href === '/' && p.slug === 'home')) : undefined;
  if (internal && onNavigate) return <button type="button" className={className} onClick={() => onNavigate(internal.id)}>{cta.label}</button>;
  return <a className={className} href={cta.href} rel="noopener">{cta.label}</a>;
}

const paras = (t?: string) => (t ?? '').split(/\n{2,}/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);

function Section({ s, props }: { s: SiteSection; props: SiteViewProps }) {
  const img = (k?: string) => (k && props.mediaUrl ? props.mediaUrl(k) : null);
  const tag = !isPublic(s) ? (s.placeholder ? 'Placeholder: not published' : s.state === 'internal' ? 'Private: not published' : 'Off') : null;
  const link = (c?: Cta, cls = 'sx-btn') => (c ? <Link cta={c} pages={props.pages} onNavigate={props.onNavigate} className={cls} /> : null);
  let inner: ReactNode;
  switch (s.type) {
    case 'hero': {
      const bg = img(s.media?.[0]);
      inner = (
        <div className="sx-hero" style={bg ? { backgroundImage: `linear-gradient(90deg, rgba(25,25,25,.78), rgba(25,25,25,.35)), url(${bg})` } : undefined}>
          <div className="sx-hero-in"><h1>{s.heading}</h1>{s.subheading && <p className="sx-lede">{s.subheading}</p>}{link(s.cta, 'sx-btn sx-btn-gold')}</div>
        </div>
      );
      break;
    }
    case 'cards': case 'prices': case 'contact': case 'testimonials': case 'availability':
      inner = (
        <>
          {s.heading && <h2>{s.heading}</h2>}{paras(s.body)}
          {!!s.items?.length && (
            <div className={`sx-grid sx-${s.type}`}>
              {s.items.map((it, i) => (
                <div className="sx-card" key={i}>
                  {img(it.mediaKey) && <img src={img(it.mediaKey)!} alt="" loading="lazy" />}
                  {s.type === 'testimonials' ? <blockquote>{it.body}<cite>{it.attribution}</cite></blockquote> : (
                    <>{it.title && <h3>{it.title}</h3>}{it.priceText && <p className="sx-price">{it.priceText}</p>}{it.body && <p>{it.body}</p>}{link(it.cta, 'sx-link')}</>
                  )}
                </div>
              ))}
            </div>
          )}
          {link(s.cta)}
        </>
      );
      break;
    case 'gallery':
      inner = <>{s.heading && <h2>{s.heading}</h2>}<div className="sx-gallery">{(s.media ?? []).map((k) => <div key={k} className="sx-photo">{img(k) ? <img src={img(k)!} alt="" loading="lazy" /> : null}</div>)}</div></>;
      break;
    case 'trainer': {
      const photo = img(s.media?.[0]);
      inner = <div className="sx-trainer"><div className="sx-photo">{photo ? <img src={photo} alt="" /> : null}</div><div>{s.heading && <h2>{s.heading}</h2>}{s.subheading && <p className="sx-lede">{s.subheading}</p>}{paras(s.body)}{link(s.cta)}</div></div>;
      break;
    }
    case 'cta':
      inner = <div className="sx-cta">{s.heading && <h2>{s.heading}</h2>}{paras(s.body)}{link(s.cta, 'sx-btn sx-btn-gold')}</div>;
      break;
    default:
      inner = <>{s.heading && <h2>{s.heading}</h2>}{s.subheading && <p className="sx-lede">{s.subheading}</p>}{paras(s.body)}{link(s.cta)}</>;
  }
  return <section className={`sx-section sx-t-${s.type}${tag ? ' sx-private' : ''}`}>{tag && <span className="sx-tag">{tag}</span>}{inner}</section>;
}

export function SiteView(props: SiteViewProps) {
  const visiblePages = props.pages.filter((p) => (props.showPrivate ? p.state !== 'disabled' : p.state === 'public')).sort((a, b) => a.order - b.order);
  const page = props.pages.find((p) => p.id === props.pageId);
  // Public view = exactly what publishing would include: a public page's public, non-placeholder sections.
  const pageVisible = !!page && (props.showPrivate ? page.state !== 'disabled' : page.state === 'public');
  const sections = pageVisible ? page!.sections.filter((s) => (props.showPrivate ? s.state !== 'disabled' : isPublic(s))) : [];
  return (
    <div className="sx-site">
      <header className="sx-header">
        <button type="button" className="sx-wordmark" onClick={() => props.onNavigate?.('home')}>
          <span>{props.wordmark ?? 'SOUTHERN CROWN'}</span><small>{props.subtitle ?? 'EQUESTRIAN'}</small>
        </button>
        <nav className="sx-nav">
          {visiblePages.filter((p) => p.showInNav && p.id !== 'home').map((p) => (
            <button type="button" key={p.id} className={p.id === props.pageId ? 'on' : ''} onClick={() => props.onNavigate?.(p.id)}>{p.navLabel}</button>
          ))}
        </nav>
      </header>
      <main>
        {page && page.id !== 'home' && !sections.some((s) => s.type === 'hero') && <div className="sx-pagehead"><h1>{page.title}</h1></div>}
        {sections.map((s) => <Section key={s.id} s={s} props={props} />)}
        {!sections.length && <section className="sx-section"><p className="sx-empty">Nothing on this page is visible{props.showPrivate ? '' : ' to the public'} yet.</p></section>}
      </main>
      <footer className="sx-footer"><span>{props.wordmark ?? 'SOUTHERN CROWN'} {props.subtitle ?? 'EQUESTRIAN'}</span><span>Senoia, Georgia</span></footer>
    </div>
  );
}
