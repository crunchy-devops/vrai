import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const THEME_STORAGE_KEY = 'vrai_theme_mode_v1';
const VALID_THEMES = new Set(['dark', 'light', 'yellowish', 'white']);

try {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  document.documentElement.dataset.theme = saved && VALID_THEMES.has(saved) ? saved : 'dark';
} catch {
  document.documentElement.dataset.theme = 'dark';
}

createRoot(document.getElementById('root')!).render(<App />);
