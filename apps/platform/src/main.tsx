import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cinzel/400.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/lato/400.css';
import '@fontsource/lato/700.css';
import './styles/app.css';
import { App } from './App';
import { startAppUpdates } from './lib/appUpdate';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
startAppUpdates();
