import { Icon } from './Icon';
import { goBack } from './navigate';

/** The way back, always an arrow at the top left of what it closes. */
export function Back({ label = 'Back', onClick = goBack }: { label?: string; onClick?: () => void }) {
  return (
    <button type="button" className="back" onClick={onClick}>
      <Icon name="back" />
      {label}
    </button>
  );
}
