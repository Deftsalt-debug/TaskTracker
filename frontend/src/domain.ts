export const LANES = {
  priority: 'Priority',
  upcoming: 'Upcoming',
  in_progress: 'In progress',
  completed: 'Completed',
};
export type Lane = keyof typeof LANES;
export const lanes = Object.keys(LANES) as Lane[];
export interface Task {
  id: number;
  title: string;
  description: string | null;
  category: Lane;
  due_date: string | null;
  priority_level: 'low' | 'medium' | 'high';
  estimated_pomodoros: number;
  completed_pomodoros: number;
  is_completed: boolean;
  completed_at: string | null;
}
export type TaskDraft = Partial<Task> & Pick<Task, 'category'>;
export type Profile = { id: number; name: string; email: string; timerScope?: string };
export type Login = { token: string; user: Profile & { timerScope: string } };
