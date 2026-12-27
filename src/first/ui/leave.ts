import { useFirst } from '../../state/first';
import { useStore } from '../store';
import { endTour } from './Tour';

/** Closes whatever lies on top of the model. False when there is nothing. */
export function closeTop(): boolean {
  const { tour, wide, selected, set } = useStore.getState();
  if (tour !== null) endTour();
  else if (wide) set({ wide: false });
  else if (selected) set({ selected: null });
  else return false;
  return true;
}

export const goHome = () => useFirst.setState({ shown: null });

/** One step out: of what is open on top, then back to the start screen. */
export function goBack() {
  if (!closeTop()) goHome();
}
