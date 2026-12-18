import {estimate} from './data.js';
import {planWork} from './auto-schedule.js';
import {isCancelled,teamByType} from './productivity-data.js';
import {teamMembers} from './team-memberships.js';
import {parentTaskIds,statusGroup} from './status.jsx';

const time=value=>value==null?NaN:new Date(value).getTime();

export function requestEstimates(input,files){
 const {requests,tasks,statuses,now}=input;
 const parents=parentTaskIds(tasks);
 const leaves=tasks.filter(task=>!parents.has(task.id)&&!task.workflowGroup&&!isCancelled(task,statuses));
 const open=task=>statusGroup(statuses,task.status)!=='Complete'&&!isCancelled(task,statuses);
 const requestById=new Map(requests.map(request=>[request.id,request]));
 const teamPools=new Map();
 function candidates(task){
  const account=requestById.get(task.request)?.account;
  const team=teamByType[task.type];
  const key=JSON.stringify([account,team]);
  if(!teamPools.has(key)){
   const members=team?teamMembers(input.teamGroups,team):Object.keys(input.profiles);
   teamPools.set(key,members.filter(name=>input.shifts[name]&&input.profiles[name]?.qualifiedAccounts?.includes(account)));
  }
  return teamPools.get(key);
 }
 const running=new Map(input.timers.map(timer=>[timer.id,timer]));
 const {finish}=planWork({...input,forecastOnly:true,candidates});
 const grouped=new Map();
 for(const task of leaves){
  if(!grouped.has(task.request))grouped.set(task.request,[]);
  grouped.get(task.request).push(task);
 }
 const intakeGaps=new Map();
 for(const batch of input.intakeBatches??[]){const open=batch.counts.awaiting+batch.counts.held;intakeGaps.set(batch.requestId,(intakeGaps.get(batch.requestId)??0)+open);}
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
  const pendingRates=pending.map(task=>{
   const minutes=estimate(request.account,task.type,task.pages).minutes;
   if(minutes==null)return null;
   const timer=running.get(task.id);
   return Math.max(1,minutes-(task.spent??0)/60-(timer?Math.max(0,now-timer.started)/60000:0));
  });
  const remainingMissing=pendingRates.filter(rate=>rate==null).length;
  const remainingEffort=pending.length&&remainingMissing===pending.length?null:
   Math.ceil(pendingRates.reduce((total,rate)=>total+(rate??0),0));
  const provisional=pending.some(task=>!task.person);
  const noTeamCapacity=pending.some(task=>!task.person&&!candidates(task).length);
  const endTimes=pending.map(task=>finish.get(task.id));
  const completedTimes=items.filter(task=>!open(task)).flatMap(task=>{
   const ended=time(task.completedAt??task.sessions?.findLast(session=>session.closedWith==='Completed')?.endedAt);
   return Number.isFinite(ended)?[ended]:[];
  });
  const intakeGap=intakeGaps.get(request.id)??0;
  const blocked=endTimes.some(end=>end==null)||intakeGap>0;
  const forecast=pending.length&&!blocked?Math.max(...endTimes):
   !blocked&&!pending.length&&items.length&&completedTimes.length===items.length?Math.max(...completedTimes):null;
  const taskLate=pending.some(task=>time(task.due)<now||finish.get(task.id)>time(task.due));
  const due=time(request.due);
  const knownMiss=Number.isFinite(due)&&endTimes.some(end=>end!=null&&end>due);
  const risk=knownMiss||(forecast!=null&&forecast>due)?'At risk':forecast==null||!Number.isFinite(due)?'Unscheduled':taskLate?'Delayed':'On track';
  const reason=!items.length?'Add tasks to the request to estimate completion.':
   blocked?(knownMiss?'Known work already runs past the committed due date; other tasks may still be unscheduled.':intakeGap?intakeGap+' intake file(s) are missing or held.':noTeamCapacity?'Unassigned work needs a team member qualified for this account.':
    remainingMissing?'Some open tasks need an effort estimate.':'Some remaining work cannot fit into available shifts or has an unscheduled prerequisite.'):
   forecast==null?'Work is complete. Some completion times are unavailable.':'';
  return [request.id,{effort,missing,known,remainingEffort,remainingMissing,taskCount:items.length,fileCount,unsizedFiles,forecast,risk,provisional,reason}];
 }));
}
