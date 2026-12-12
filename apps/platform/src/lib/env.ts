import { businessConfig, demoConfig, type FirebaseWebConfig } from '@sce/config';

// __SCE_ENV__ is declared in src/types/env.d.ts and replaced at build time.
export type AppEnv = 'business' | 'demo' | 'emulator';
if (!['business', 'demo', 'emulator'].includes(__SCE_ENV__)) throw new Error('No Firebase environment selected');
export const ENV = __SCE_ENV__ as AppEnv;
export const isDemo = ENV === 'demo';
export const isEmulator = ENV === 'emulator';

const emulatorConfig: FirebaseWebConfig = { apiKey: 'demo-key', authDomain: '127.0.0.1', projectId: 'demo-sce-dev', messagingSenderId: '0', appId: '1:0:web:0' };
export const firebaseConfig: FirebaseWebConfig = ENV === 'business' ? businessConfig : ENV === 'demo' ? demoConfig : emulatorConfig;
