import { useEffect, useState } from 'react';

/** Local fallback for toasts when the page runs outside Reddit. */
export function Toasts() {
  const [items, setItems] = useState<{ id: number; text: string }[]>([]);
  useEffect(() => {
    let n = 1;
    const on = (e: Event) => {
      const id = n++;
      setItems((xs) => [...xs, { id, text: String((e as CustomEvent).detail) }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 2600);
    };
    window.addEventListener('ribbit-toast', on);
    return () => window.removeEventListener('ribbit-toast', on);
  }, []);
  return (
    <div className="fixed bottom-4 left-0 right-0 flex flex-col items-center gap-2 pointer-events-none z-50" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="fade-in px-4 py-2 rounded-full text-sm font-bold shadow-lg" style={{ background: 'var(--ink)', color: 'var(--paper)' }}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
