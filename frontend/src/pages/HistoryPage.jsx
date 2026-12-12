import React, { useState, useEffect, useMemo } from 'react';
import axiosInstance from '../api/axiosInstance';
import { parseDay } from '../lib/dates';
import { groupDays, focusWeek, duration } from '../lib/history';

const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const kind = {work: 'Focus', short_break: 'Short break', long_break: 'Long break'};

function HistoryEntry({ item, sessions, dated }) {
  const timestamp = sessions ? item.started_at : item.completed_at;
  const work = item.session_type === 'work';
  const label = sessions ? kind[item.session_type] : 'Done';
  const note = sessions ? item.notes : item.description;
  const due = parseDay(item.due_date);
  return <li className="history-entry">
    <div className="entry-time">
      {dated && <time dateTime={timestamp}>{time.format(new Date(timestamp))}</time>}
      <span>{label}{sessions && !item.completed ? ' · Incomplete' : ''}</span>
    </div>
    <div>
      <h3>{sessions ? item.task_title || (work ? 'Untitled focus' : 'Break') : item.title}</h3>
      {note && <p>{note}</p>}
      {!!due && !isNaN(due) && <p>Due {fullDate.format(due)}</p>}
    </div>
    <div className="entry-value">{sessions ? duration(item.duration_minutes)
      : (item.completed_pomodoros || 0) + ' / ' + (item.estimated_pomodoros || 0) + ' sessions'}</div>
  </li>;
}

export default function HistoryPage() {
  const [data, setData] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [sessions, setSessions] = useState(true);
  const [selected, select] = useState('');
  useEffect(() => {
    let current = true;
    Promise.all([axiosInstance.get('/pomodoro'), axiosInstance.get('/tasks')]).then(([log, tasks]) => {
      if (current) setData({
        log: log.data.data || [],
        tasks: (tasks.data.data || []).filter(task => task.is_completed)
      });
    }).catch(() => { if (current) setData({ error: true }); });
    return () => { current = false; };
  }, [attempt]);

  const bySession = useMemo(() => groupDays(data?.log || [], 'started_at'), [data]);
  const byTask = useMemo(() => groupDays(data?.tasks || [], 'completed_at'), [data]);
  if (!data) return <p role="status">Loading history…</p>;
  if (data.error) return <div role="alert">History could not load. <button className="underline"
    onClick={() => { setData(null); setAttempt(n => n + 1); }}>Try again</button></div>;

  const week = focusWeek(bySession);
  const peak = Math.max(1, ...week.map(d => d.minutes));
  const sum = week.reduce((total, d) => total + d.minutes, 0);
  const allDays = sessions ? bySession : byTask;
  const days = [...allDays].filter(([date]) => !selected || date === selected);
  const activeDay = week.find(d => d.key === selected);
  const hasLimit = data.log.length === 200;
  return <div className="journal">
    <header><h1>History</h1>
      {selected && <button onClick={() => select('')}>Show all days</button>}
    </header>
    <section className="focus-week" aria-label="Focus over seven days">
      <div className="week-caption">
        <h2>Last 7 days</h2>
        <strong>{duration(sum)}</strong>
        <p>Completed focus time</p>
      </div>
      <div className="week-days">
        {week.map(({ day, key, minutes }) =>
          <button key={key} aria-pressed={selected === key} aria-controls="entries"
            aria-label={fullDate.format(day) + ', ' + duration(minutes) + ' of focus'}
            onClick={() => select(selected === key ? '' : key)}>
            <span>{minutes || '–'}</span>
            <span className="week-bar"><i style={{height: (minutes / peak * 100) + '%'}} /></span>
            {weekday.format(day)}
          </button>)}
      </div>
      <p className="week-tip">Select a day to filter · Minutes of focus</p>
    </section>
    {hasLimit && <p className="mt-2">Focus figures use the latest 200 sessions.</p>}
    <div className="journal-views" role="group" aria-label="History type">
      <button aria-pressed={sessions} onClick={() => setSessions(true)}>Sessions ({selected ? bySession.get(selected)?.length || 0 : data.log.length})</button>
      <button aria-pressed={!sessions} onClick={() => setSessions(false)}>Completed Tasks ({selected ? byTask.get(selected)?.length || 0 : data.tasks.length})</button>
    </div>
    <div id="entries">
      <p className="sr-only" role="status">{sessions ? 'Sessions' : 'Completed tasks'} · {activeDay ? fullDate.format(activeDay.day) : 'All days'} · {days.reduce((n, [,items]) => n + items.length,0)} results</p>
      {!days.length && <p className="py-8">No {sessions ? 'sessions' : 'completed tasks'}{activeDay ? ' on ' + fullDate.format(activeDay.day) : ' yet'}.</p>}
      {days.map(([date, items]) => <section className="journal-day" key={date}>
        <h2>{date ? fullDate.format(parseDay(date)) : 'Date unavailable'}</h2>
        <ul>{items.map(item => <HistoryEntry key={item.id} item={item} sessions={sessions} dated={!!date} />)}</ul>
      </section>)}
    </div>
  </div>;
}
