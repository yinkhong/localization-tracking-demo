import {estimate} from './data.js';
import {planWork} from './auto-schedule.js';
import {defaultShift,isCancelled} from './productivity-data.js';
import {dependencyIds,parentTaskIds,statusGroup} from './status.jsx';

const time=value=>value==null?NaN:new Date(value).getTime();

export function requestEstimates(input,files){
 const {requests,tasks,statuses,now}=input;
 const parents=parentTaskIds(tasks);
 const leaves=tasks.filter(task=>!parents.has(task.id)&&!task.workflowGroup&&!isCancelled(task,statuses));
 const open=task=>statusGroup(statuses,task.status)!=='Complete'&&!isCancelled(task,statuses);
 const requestById=new Map(requests.map(request=>[request.id,request]));
 const forecastShifts={...input.shifts},leave={...input.leave};
 // Provisional capacity is separate from operator reservations and never changes assignments.
 const scheduledTasks=tasks.map(task=>{
  if(task.person||!open(task)||parents.has(task.id)||task.workflowGroup)return task;
  const owner=requestById.get(task.request)?.owner;
  const person='forecast:'+task.request;
  forecastShifts[person]=input.shifts[owner]??defaultShift('Pacific');
  leave[person]=input.leave[owner]??[];
  return {...task,person};
 });
 const {finish,entries}=planWork({...input,tasks:scheduledTasks,shifts:forecastShifts,leave,forecastOnly:true});
 const bookingIssues=new Set(entries.filter(slot=>slot.conflict||
  (['Fixed','Estimated start','Estimated end'].includes(slot.source)&&
    dependencyIds(slot.task,tasks).some(id=>finish.has(id)&&(finish.get(id)==null||finish.get(id)>slot.start))))
  .map(slot=>slot.task.id));
 const grouped=new Map();
 for(const task of leaves){
  if(!grouped.has(task.request))grouped.set(task.request,[]);
  grouped.get(task.request).push(task);
 }
 const fileCounts=new Map();
 for(const file of files)if(!file.archivedAt)fileCounts.set(file.request,(fileCounts.get(file.request)??0)+1);
 return Object.fromEntries(requests.map(request=>{
  const items=grouped.get(request.id)??[];
  const rates=items.map(task=>estimate(request.account,task.type,task.pages).minutes);
  const missing=rates.filter(rate=>rate==null).length;
  const known=rates.length-missing;
  const effort=known?rates.reduce((total,rate)=>total+(rate??0),0):null;
  const fileCount=fileCounts.get(request.id)??0;
  const unsizedFiles=Math.max(0,fileCount-new Set(items.map(task=>task.fileId)).size);
  const pending=items.filter(open);
  const provisional=pending.some(task=>!task.person);
  const endTimes=pending.map(task=>finish.get(task.id));
  const completedTimes=items.filter(task=>!open(task)).flatMap(task=>{
   const ended=time(task.completedAt??task.sessions?.findLast(session=>session.closedWith==='Completed')?.endedAt);
   return Number.isFinite(ended)?[ended]:[];
  });
  const blocked=endTimes.some(end=>end==null);
  const conflict=pending.some(task=>bookingIssues.has(task.id));
  const forecast=pending.length&&!blocked&&!conflict?Math.max(...endTimes):
   !pending.length&&items.length&&completedTimes.length===items.length?Math.max(...completedTimes):null;
  const taskLate=pending.some(task=>time(task.due)<now||finish.get(task.id)>time(task.due));
  const risk=forecast==null?'Unscheduled':forecast>time(request.due)?'At risk':taskLate?'Delayed':'On track';
  const reason=!items.length?'Add tasks to the request to estimate completion.':
   conflict?'Resolve a booking conflict or schedule its prerequisite first.':
   blocked?(missing?'Some open tasks need an effort rate or a fixed schedule.':'Some tasks cannot fit into available work hours or have an unscheduled prerequisite.'):
   forecast==null?'Work is complete. Some completion times are unavailable.':'';
  return [request.id,{effort,missing,known,taskCount:items.length,fileCount,unsizedFiles,forecast,risk,provisional,reason}];
 }));
}
