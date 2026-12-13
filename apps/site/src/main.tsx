import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/400.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import '../../../packages/ui/src/tokens.css';
import './site-app.css';
import { initializeApp } from 'firebase/app';
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore } from 'firebase/firestore';
import { websiteConfig } from '@sce/config';
import { fromPublic, pageForPath, pathForPage, type PublicPage, type PublicSection, type SitePage } from '@sce/site';
import { SiteView } from '@sce/site/src/SiteView';

// Public, read-only. No sign-in, no business project, no analytics.
const app = initializeApp(__SITE_ENV__ === 'emulator' ? { ...websiteConfig, projectId: 'demo-sce-website' } : websiteConfig);
const db = getFirestore(app);
if (__SITE_ENV__ === 'emulator') connectFirestoreEmulator(db, '127.0.0.1', 8080);

interface ComingSoon { headline: string; message?: string; phoneDisplay?: string; phoneHref?: string; emailHref?: string; facebookUrl?: string }
type State = { kind: 'loading' } | { kind: 'holding' } | { kind: 'coming'; data: ComingSoon } | { kind: 'site'; pages: SitePage[] } | { kind: 'error' };

async function load(): Promise<State> {
  const cur = await getDoc(doc(db, 'site', 'current'));
  const mode = cur.get('mode') as string | undefined;
  if (mode === 'coming_soon') {
    const cs = await getDoc(doc(db, 'comingSoon', 'current'));
    return cs.exists() ? { kind: 'coming', data: cs.data() as ComingSoon } : { kind: 'holding' };
  }
  const pubId = cur.get('publicationId') as string | null | undefined;
  if (mode !== 'published' || !pubId) return { kind: 'holding' };
  const [pages, sections] = await Promise.all([getDocs(collection(db, `publications/${pubId}/pages`)), getDocs(collection(db, `publications/${pubId}/sections`))]);
  const list = fromPublic(
    Object.fromEntries(pages.docs.map((d) => [d.id, d.data() as PublicPage])),
    Object.fromEntries(sections.docs.map((d) => [d.id, d.data() as PublicSection])),
  );
  return list.length ? { kind: 'site', pages: list } : { kind: 'holding' };
}

function Holding() {
  return (
    <main className="holding">
      <div className="holding-mark">Southern Crown</div>
      <div className="holding-sub">Equestrian · Senoia, Georgia</div>
      <p>Our new website is on its way.</p>
    </main>
  );
}

function Coming({ data }: { data: ComingSoon }) {
  return (
    <main className="holding">
      <div className="holding-mark">Southern Crown</div>
      <div className="holding-sub">Equestrian · Senoia, Georgia</div>
      <h1>{data.headline}</h1>
      {data.message && <p>{data.message}</p>}
      <p className="holding-links">
        {data.phoneHref && <a href={data.phoneHref}>{data.phoneDisplay ?? 'Call'}</a>}
        {data.emailHref && <a href={data.emailHref}>Email</a>}
        {data.facebookUrl && <a href={data.facebookUrl} rel="noopener">Facebook</a>}
      </p>
    </main>
  );
}

function Site({ pages }: { pages: SitePage[] }) {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); addEventListener('popstate', f); return () => removeEventListener('popstate', f); }, []);
  const page = pageForPath(pages, path)!;
  useEffect(() => {
    document.title = page.seoTitle || `${page.title} · Southern Crown Equestrian`;
    document.querySelector('meta[name=description]')?.setAttribute('content', page.seoDescription || 'Southern Crown Equestrian, Senoia, Georgia.');
    scrollTo(0, 0);
  }, [page]);
  const go = (id: string) => { const p = pages.find((x) => x.id === id); if (p) { history.pushState(null, '', pathForPage(p)); setPath(pathForPage(p)); } };
  return <SiteView pages={pages} pageId={page.id} onNavigate={go} />;
}

function App() {
  const [s, setS] = useState<State>({ kind: 'loading' });
  useEffect(() => { load().then(setS).catch(() => setS({ kind: 'error' })); }, []);
  if (s.kind === 'loading') return <main className="holding" aria-busy="true"><div className="holding-mark">Southern Crown</div></main>;
  if (s.kind === 'site') return <Site pages={s.pages} />;
  if (s.kind === 'coming') return <Coming data={s.data} />;
  return <Holding />;   // private, never published, or unreachable: never shows drafts
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
