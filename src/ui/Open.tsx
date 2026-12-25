import { useState } from 'react';
import { fromText, hasDesign } from '../engine/files/link';
import { chooseFile, openText } from '../state/files';
import { useStore } from '../state/store';
import { FileFrame } from './FileFrame';

/** Opens a design that somebody pastes on the page, outside of any field. */
export function pasted(e: ClipboardEvent) {
  if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
  const text = e.clipboardData?.getData('text/plain') ?? '';
  if (!hasDesign(text)) return;
  e.preventDefault();
  void fromText(text).then(openText);
}

/** The two ways in which a design arrives: as a file, or as a line of letters. */
export function OpenWindow() {
  const start = useStore((s) => s.start);
  const [text, setText] = useState('');
  const read = (from: string) => void fromText(from).then(openText);
  return (
    <FileFrame title="Open a file or a code" {...(start ? { back: 'Back to the start' } : {})}>
      <div className="scroll">
        <div className="opening">
          <section aria-label="A file">
            <h2>A file</h2>
            <p>A design that was saved with "Save the design". You can also drop it anywhere on this page.</p>
            <button type="button" className="main" onClick={chooseFile}>
              Choose a file…
            </button>
          </section>
          <section aria-label="A code or a link">
            <h2>A code or a link</h2>
            <p>Somebody sent you a line that starts with "chronomech:", or a link? Paste all of it here.</p>
            <textarea
              aria-label="The code or the link"
              value={text}
              spellCheck={false}
              onChange={(e) => setText(e.target.value)}
              onPaste={(e) => {
                const own = e.clipboardData.getData('text/plain');
                if (text === '' && hasDesign(own)) read(own);
              }}
            />
            <button type="button" className="act" disabled={text.trim() === ''} onClick={() => read(text)}>
              Open it
            </button>
          </section>
          <p className="none">It opens beside your own designs and changes none of them.</p>
        </div>
      </div>
    </FileFrame>
  );
}
