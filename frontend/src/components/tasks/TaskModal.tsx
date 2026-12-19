import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { FiX } from 'react-icons/fi';
import { LANES, lanes, type TaskDraft, type Task } from '../../domain';
import api, { errorMessage } from '../../api/axiosInstance';

type Props = { task: TaskDraft; onClose: () => void; onSave: (task: Task) => void };

export default function TaskModal({ task, onClose, onSave }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector('input')?.focus();
    return () => dialog.close();
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    if (!String(fields.title).trim()) {
      setError('Enter a title.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = task.id
        ? await api.put<{ data: Task }>('/tasks/' + task.id, fields)
        : await api.post<{ data: Task }>('/tasks', fields);
      onSave(response.data.data);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <dialog
      ref={ref}
      aria-labelledby="task-heading"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2 id="task-heading">{task.id ? 'Edit task' : 'New task'}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <FiX />
          </button>
        </header>
        <label>
          Task title
          <input
            required
            name="title"
            maxLength={200}
            defaultValue={task.title}
            placeholder="What needs doing?"
          />
        </label>
        <label>
          Description
          <textarea name="description" rows={3} maxLength={2000} defaultValue={task.description ?? ''} />
        </label>
        <div className="pair">
          <label>
            Column
            <select name="category" defaultValue={task.category}>
              {lanes.map((k) => (
                <option key={k} value={k}>
                  {LANES[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select name="priority_level" defaultValue={task.priority_level ?? 'medium'}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          <label>
            Due date
            <input type="date" name="due_date" defaultValue={task.due_date ?? ''} />
          </label>
          <label>
            Focus sessions
            <input
              required
              type="number"
              name="estimated_pomodoros"
              min={0}
              max={50}
              defaultValue={task.estimated_pomodoros ?? 3}
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button className="plain" type="button" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : task.id ? 'Save changes' : 'Create task'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
