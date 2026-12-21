import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { GuestPage } from './Guest';
import './styles.css';

const guest = /^\/g\/([A-Za-z0-9]+)/.exec(location.pathname);
createRoot(document.getElementById('root')!).render(<StrictMode>{guest ? <GuestPage code={guest[1]!} /> : <App />}</StrictMode>);
