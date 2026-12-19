import axios from 'axios';
import {getToken} from '../auth';
import api from '../api/axiosInstance';
import type {Session} from './engine';

const pending=new Set<string>();
const prefix=(id:number)=>'tasktrackr:pending:'+id+':';

export function queue(id:number, session:Session){
  const key=prefix(id)+session.phase+'-'+session.startedAt;
  const body={client_id:session.phase+'-'+session.startedAt,task_id:session.taskId,
    session_type:session.phase,duration_minutes:session.minutes,completed:session.completed,
    started_at:new Date(session.startedAt).toISOString(),ended_at:new Date(session.endedAt).toISOString()};
  localStorage.setItem(key,JSON.stringify(body));
}

export async function flush(id:number,token:string){
  if(getToken()!==token)return false;
  let failed=false;
  for(const key of Object.keys(localStorage).filter(key=>key.startsWith(prefix(id)))){
    if(pending.has(key) || getToken()!==token)continue;
    pending.add(key);
    try{
      const data=JSON.parse(localStorage.getItem(key)??'null');
      if(!data)continue;
      const config={headers:{Authorization:'Bearer '+token}};
      try{
        await api.post('/pomodoro',data,config);
      }catch(error){
        // Keep completed time when the task disappeared before reconnecting.
        if(!axios.isAxiosError(error) || error.response?.status!==404 || !data.task_id)throw error;
        await api.post('/pomodoro',{...data,task_id:null},config);
      }
      localStorage.removeItem(key);
      if(getToken()===token)window.dispatchEvent(new Event('tasksStale'));
    }catch{
      failed=true;
    }finally{pending.delete(key);}
  }
  return failed;
}
