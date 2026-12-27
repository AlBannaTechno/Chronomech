import { type ReactNode, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import looks from './first.css?inline';

/** A place with styles of its own: those of the workshop stay out, and these do not reach the workshop. */
export function Own({ children, more = '' }: { children: ReactNode; more?: string }) {
  const [root, setRoot] = useState<ShadowRoot | null>(null);
  const hold = useCallback((host: HTMLDivElement | null) => {
    if (host) setRoot(host.shadowRoot ?? host.attachShadow({ mode: 'open' }));
  }, []);
  return (
    <div ref={hold}>
      {root &&
        createPortal(
          <>
            <style>{looks + more}</style>
            {children}
          </>,
          root,
        )}
    </div>
  );
}

/** What an event of the window began at, which its `target` does not tell from outside such a place. */
export const targetOf = (e: Event) => {
  const [at] = e.composedPath();
  return at instanceof Element ? at : null;
};
