export type Database = ReturnType<typeof import('./db.js').openDatabase>;
export type Params = import('node:sqlite').SQLInputValue[];
export type Edit = {
  title?: string;
  description?: string | null;
  due_date?: string | null;
  category?: string;
  priority_level?: string;
  estimated_pomodoros?: number;
  completed_pomodoros?: number;
  completed_at?: string | null;
  is_completed?: number;
};
export type Credentials = { id: number; name: string; email: string; password_hash: string };
declare global {
  namespace Express {
    interface Request {
      userId: number;
    }
  }
}
