import { createRoot } from 'react-dom/client';
import '../index.css';
import StudioApp from './StudioApp';

createRoot(document.getElementById('studio-root')!).render(<StudioApp />);
