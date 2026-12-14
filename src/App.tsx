import { useState, useEffect } from 'react';
import Landing from './Landing';
import Studio from './Studio';
import LiveCamera from './LiveCamera';
import Astro from './Astro';

type View = 'landing' | 'desktop' | 'camera' | 'astro';

function getInitialView(): View {
  const hash = window.location.hash;
  if (hash === '#camera')  return 'camera';
  if (hash === '#desktop') return 'desktop';
  if (hash === '#astro')   return 'astro';
  return 'landing';
}

export default function App() {
  const [view, setView] = useState<View>(getInitialView);
  // Back, forward and typed links change the hash; popstate covers history steps that also change the query.
  useEffect(() => {
    const sync = () => setView(getInitialView());
    addEventListener('hashchange', sync); addEventListener('popstate', sync);
    return () => { removeEventListener('hashchange', sync); removeEventListener('popstate', sync); };
  }, []);

  const go = (v: View) => {
    window.location.hash = v === 'landing' ? '' : v;
    setView(v);
  };

  if (view === 'camera')  return <LiveCamera onBack={() => go('landing')} />;
  if (view === 'desktop') return <Studio onBack={() => go('landing')} onMode={() => go('astro')} />;
  if (view === 'astro')   return <Astro onBack={() => go('landing')} onMode={() => go('desktop')} />;
  return <Landing onDesktop={() => go('desktop')} onCamera={() => go('camera')} />;
}
