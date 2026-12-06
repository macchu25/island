import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

// Trial looks for the HUD (map-skin.css): ?skin=muted or ?skin=light. Without it, the default dark wood.
const skin = new URLSearchParams(window.location.search).get('skin');
if (skin === 'muted' || skin === 'light') document.documentElement.dataset.skin = skin;

const queryClient = new QueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
