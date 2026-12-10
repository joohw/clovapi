import { createRoot } from 'react-dom/client';
import { AppProvider } from './context';
import App from './App';
import '@fontsource-variable/outfit';
import './styles.css';

try {
  const storedTheme = localStorage.getItem('clovapi-theme');
  const dark = storedTheme === 'dark'
    || (storedTheme !== 'light' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
} catch {}

createRoot(document.getElementById('app')!).render(<AppProvider><App /></AppProvider>);
