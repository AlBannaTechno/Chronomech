import { type ReactNode, useEffect, useRef } from 'react';
import { show } from '../state/files';
import { Icon } from './Icon';

/** A window that fills the place of the drawing. Its way back is always at the top left. */
export function FileFrame({
  title,
  tools,
  children,
}: {
  title: string;
  tools?: ReactNode;
  children: ReactNode;
}) {
  const back = useRef<HTMLButtonElement>(null);
  // From here the keyboard goes on inside the window, and afterwards back to where it was.
  useEffect(() => {
    const before = document.activeElement;
    back.current?.focus({ focusVisible: false } as FocusOptions);
    return () => (before instanceof HTMLElement ? before.focus() : undefined);
  }, []);
  return (
    <section className="file-window" aria-label={title}>
      <header className="bar">
        <button ref={back} type="button" className="plain" onClick={() => show(null)}>
          <Icon name="back" /> Back to the drawing
        </button>
        <h1>{title}</h1>
        {tools}
      </header>
      {children}
    </section>
  );
}
