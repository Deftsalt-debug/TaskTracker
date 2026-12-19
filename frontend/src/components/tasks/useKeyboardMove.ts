import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { lanes, type Lane, type Task } from '../../domain';

type Selection = { id: number; destination: Lane };

// A keyboard move selects a column directly. No waiting for the pointer overlay to be measured.
export function useKeyboardMove(pending: Set<number>, move: (task: Task, to: Lane) => void) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const restore = useRef<number | null>(null);

  useLayoutEffect(() => {
    const id = restore.current;
    if (id === null || pending.has(id)) return;
    restore.current = null;
    // Moving between lanes remounts the card. Never steal focus if the user has moved on.
    if (document.activeElement !== document.body) return;
    const grip = document.getElementById('grip-' + id);
    const filter = document.querySelector<HTMLButtonElement>('.lane-filters [aria-pressed=true]');
    (grip ?? filter)?.focus();
  }, [pending]);

  function cancel() {
    setSelection(null);
  }

  function toggle(task: Task) {
    if (pending.has(task.id)) return;
    if (selection?.id !== task.id) {
      setSelection({ id: task.id, destination: task.category });
      return;
    }
    cancel();
    if (task.category !== selection.destination) {
      restore.current = task.id;
      move(task, selection.destination);
    }
  }

  function onKey(event: KeyboardEvent<HTMLButtonElement>, task: Task) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) toggle(task);
      return;
    }
    if (selection?.id !== task.id) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    } else if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
      const destination = lanes[lanes.indexOf(selection.destination) + step];
      if (destination) setSelection({ id: task.id, destination });
    }
  }
  return { selection, cancel, toggle, onKey };
}
