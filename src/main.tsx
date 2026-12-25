import '@fontsource-variable/hanken-grotesk/wght.css';
import '@fontsource-variable/jost/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { arriving, keepOffline, openAddress } from './state/share';
import { App } from './ui/App';
import './ui/app.css';

const show = () =>
  createRoot(document.getElementById('root') as HTMLElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
keepOffline();
// A design in the address is there from the first picture on.
if (arriving()) void openAddress().finally(show);
else show();
