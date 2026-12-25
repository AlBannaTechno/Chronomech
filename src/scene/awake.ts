/** Lets something outside the 3D view say that a new picture is needed. Nothing is drawn while nothing changes. */
const listeners = new Set<() => void>();

export const onAwake = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const awake = () => {
  for (const listener of listeners) listener();
};
