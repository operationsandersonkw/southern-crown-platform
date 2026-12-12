/**
 * Firebase web configurations for the three independent projects (D16/D21).
 *
 * These values are public client identifiers, not secrets: every visitor's
 * browser receives them. Security comes from Firestore security rules,
 * Authentication settings and API key restrictions (docs/13 setup checklist).
 *
 * Deliberately omitted:
 *  - measurementId: Analytics is not used and must never be initialized.
 *  - storageBucket: Cloud Storage is not used (Spark; D18). Its presence in the
 *    console snippet does not authorize enabling Storage or Blaze.
 */
export type EnvironmentKind = 'production' | 'demo';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
}

export const businessConfig: FirebaseWebConfig = {
  apiKey: 'AIzaSyCeuQmuXJ7zXYYfHt-ddI9RyvJpF6e-Jps',
  authDomain: 'sce-platform.firebaseapp.com',
  projectId: 'sce-platform',
  messagingSenderId: '1027314633043',
  appId: '1:1027314633043:web:50e06a93504401a15739a6',
};

export const websiteConfig: FirebaseWebConfig = {
  apiKey: 'AIzaSyAsvpg-DMy4Au9qHXdiwNC0A3bKOFqSNe0',
  authDomain: 'southern-crown-equestrian.firebaseapp.com',
  projectId: 'southern-crown-equestrian',
  messagingSenderId: '525952239413',
  appId: '1:525952239413:web:40a8a9a9bd20fbe0706e7c',
};

export const demoConfig: FirebaseWebConfig = {
  apiKey: 'AIzaSyD6ZbfLa9laiKU3DY-uAKfv1keysrQK2jo',
  authDomain: 'sce-demo-2026.firebaseapp.com',
  projectId: 'sce-demo-2026',
  messagingSenderId: '305091155527',
  appId: '1:305091155527:web:1aa659e9742226f8a28362',
};

/**
 * Which private-platform project a build talks to. The demo build can never
 * reach the website project: publishing code is not included in demo builds,
 * and website rules only accept allowlisted publisher accounts (D36).
 */
export function platformConfig(kind: EnvironmentKind): FirebaseWebConfig {
  return kind === 'demo' ? demoConfig : businessConfig;
}

export const publicSiteUrl = 'https://southern-crown-equestrian.web.app';
export const businessTimeZone = 'America/New_York';
