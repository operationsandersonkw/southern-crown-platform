/**
 * Brand colors are editable in Settings > Brand & appearance (settings/brand) and applied
 * here to the app's CSS variables at runtime; PDFs read the same variables.
 * Defaults live in packages/ui/src/tokens.css. Old unconfirmed defaults (navy/green, before the
 * Dec 2026 soft-black decision) are ignored so existing databases pick up the new defaults.
 */
import { useEffect } from 'react';
import { useDocData } from './data';

const VARS: Record<string, string> = { primary: '--sce-primary', secondary: '--sce-secondary', accent: '--sce-accent', background: '--sce-cream', neutral: '--sce-taupe' };
// Earlier unconfirmed defaults: navy/green, then the soft-black interim's taupe and antique gold (before Esther's
// barn colors were confirmed Dec 14 2026). A saved copy of one of these is ignored so the current defaults apply.
const LEGACY_DEFAULTS: Record<string, string[]> = { primary: ['#0f2347'], secondary: ['#3b553f', '#5e5243'], accent: ['#c9a463'] };
const HEX = /^#[0-9a-f]{6}$/i;

export function useBrandTheme(): void {
  const brand = useDocData<Record<string, unknown>>('settings/brand');
  useEffect(() => {
    const root = document.documentElement.style;
    for (const [key, cssVar] of Object.entries(VARS)) {
      const v = brand.data?.[key];
      if (typeof v === 'string' && HEX.test(v) && !LEGACY_DEFAULTS[key]?.includes(v.toLowerCase())) root.setProperty(cssVar, v);
      else root.removeProperty(cssVar);
    }
    const primary = getComputedStyle(document.documentElement).getPropertyValue('--sce-primary').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', primary || '#191919');
  }, [brand.data]);
}
