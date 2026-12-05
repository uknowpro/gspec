export function sourceHistory(initial = '', limit = 60) {
  let past = [];
  let present = initial;
  let future = [];
  return {
    reset(text) {
      past = [];
      present = text;
      future = [];
    },
    record(text) {
      if (text === present) return;
      past.push(present);
      if (past.length > limit) past.shift();
      present = text;
      future = [];
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    undo() {
      if (!past.length) return undefined;
      future.push(present);
      present = past.pop();
      return present;
    },
    redo() {
      if (!future.length) return undefined;
      past.push(present);
      present = future.pop();
      return present;
    },
  };
}
