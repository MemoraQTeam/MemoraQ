/** Global stack of layers (modals, popovers): only the top one reacts to Escape. */
const stack = [];

export function pushLayer(id) {
  stack.push(id);
}
export function popLayer(id) {
  const i = stack.lastIndexOf(id);
  if (i >= 0) stack.splice(i, 1);
}
export const isTopLayer = (id) => stack[stack.length - 1] === id;
export const anyLayerOpen = () => stack.length > 0;
