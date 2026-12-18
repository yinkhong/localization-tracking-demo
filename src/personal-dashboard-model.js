import {estimate,zones} from './data.js';
import {dayOffset,reportPeriod,teamByType,isCancelled} from './productivity-data.js';

export const metricLabels={requests:'Requests',attention:'Requests needing attention',tasks:'Leaf tasks',ready:'Ready tasks',blocked:'Waiting / blocked tasks',estimated:'Estimated effort',readyEstimated:'Ready workload estimate',worked:'Logged work time'};
export const groupLabels={none:'None',account:'Account',operator:'Operator',team:'Team',type:'Task type',status:'Status',risk:'Forecast status',day:'Day'};
export const dateLabels={due:'Due date',createdAt:'Created date',completedAt:'Completed date',worked:'Date worked'};
export const calcLabels={count:'Count',sum:'Sum',average:'Average'};
export const periodLabels={all:'All dates',week:'This week',month:'This month',custom:'Custom range'};
export const sourceFor=metric=>['requests','attention'].includes(metric)?'Requests':metric==='worked'?'Work sessions':'Tasks';
export const numericMetric=metric=>['estimated','readyEstimated','worked'].includes(metric);
export const groupsFor=metric=>sourceFor(metric)==='Requests'?['none','account','risk','day']:['none','account','operator','team','type','status','day'];
export const datesFor=metric=>metric==='worked'?['worked']:['due','createdAt','completedAt'];
export const calcsFor=metric=>numericMetric(metric)?['sum','average']:['count'];
export const defaultCard={title:'',metric:'tasks',group:'none',calc:'count',dateBasis:'due',width:'half',account:'',team:'',type:'',operator:'',status:'',period:'all',from:'',to:''};
const card=(id,metric,extra={})=>({...defaultCard,id,metric,calc:calcsFor(metric)[0],dateBasis:datesFor(metric)[0],...extra});
export const presets={
 'PM Delivery':[card('attention','attention'),card('accounts','requests',{group:'account'}),card('risk','requests',{group:'risk',width:'wide'})],
 'Team Capacity':[card('queue','ready',{group:'team'}),card('effort','readyEstimated',{group:'team'}),card('logged','worked',{group:'operator',width:'wide'})],
 'My Work':[card('ready','ready',{operator:'@me'}),card('waiting','blocked',{operator:'@me'}),card('logged','worked',{group:'day',operator:'@me',width:'wide'})],
};
export const prefsDefault=role=>({active:role==='Operator'?'My Work':role==='Team lead'?'Team Capacity':'PM Delivery',layouts:{}});

const formatterCache=new Map();
const localDay=(ts,tz)=>{
 if(!Number.isFinite(ts))return '';
 let formatter=formatterCache.get(tz);
 if(!formatter){formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});formatterCache.set(tz,formatter);}
 return formatter.format(ts);
};
const millis=value=>value==null?NaN:new Date(value).getTime();
// Boundaries are local calendar midnight, not UTC midnight or a fixed 24-hour offset.
// Binary search also locates the first instant of the day when a local midnight is skipped.
function midnight(day,tz,memo){
 if(memo.has(day))return memo.get(day);
 const utc=Date.parse(day+'T00:00Z');
 let left=utc-2*86400000,right=utc+2*86400000;
 while(left<right){const mid=left+Math.floor((right-left)/2);if(localDay(mid,tz)<day)left=mid+1;else right=mid;}
 memo.set(day,left);
 return left;
}
const validDate=day=>/^\d{4}-\d{2}-\d{2}$/.test(day??'')&&Number.isFinite(Date.parse(day+'T00:00Z'))&&new Date(day+'T00:00Z').toISOString().slice(0,10)===day;

function range(filter,today){
 const {period,from,to}=filter;
 if(period==='custom'){
  if(from&&!validDate(from)||to&&!validDate(to)||from&&to&&from>to)return ['9999-12-31','0001-01-01'];
  return [from||'',to?dayOffset(to,1):''];
 }
 return period==='week'?reportPeriod(today,'Week'):period==='month'?reportPeriod(today,'Month'):['',''];
}

export function dashboardRows({requests=[],tasks=[],taskStatuses=[],estimates={},teamGroups=[],profile,role,blockedTask=()=>false}){
 const requestById=new Map(requests.map(row=>[row.id,row]));
 const parents=new Set(tasks.map(row=>row.parentTask).filter(Boolean));
 const phases=new Map(taskStatuses.map(row=>[row.id,row.group]));
 const taskIds=new Set(),requestIds=new Set(),taskRows=[],sessionRows=[];
 const memberships=new Map();
 for(const {team,members=[]} of teamGroups) for(const person of members){
  if(!memberships.has(person))memberships.set(person,new Set());
  memberships.get(person).add(team);
 }
 function teamFor(row,person){
  const teams=memberships.get(person)??new Set();
  const workflowTeam=teamByType[row.type];
  return row.team|| ((!person||teams.has(workflowTeam))&&workflowTeam?workflowTeam:teams.size===1?[...teams][0]:'');
 }
 for(const row of tasks){
  if(taskIds.has(row.id)||row.archivedAt||row.workflowGroup)continue;
  taskIds.add(row.id);
  const account=requestById.get(row.request)?.account??'';
  const title=row.title??row.file??row.id;
  const closedSessions=(row.sessions??[]).filter(s=>Number.isFinite(s.startedAt)&&Number.isFinite(s.endedAt)&&s.endedAt>s.startedAt);
  const completion=millis(row.completedAt??closedSessions.findLast(s=>s.closedWith==='Completed')?.endedAt);
  const base={key:row.id,target:row.id,name:title,account,operator:row.person??'',team:teamFor(row,row.person),type:row.type,status:row.status,
   due:millis(row.due),createdAt:millis(row.createdAt),completedAt:completion,route:'Task',request:row.request};
  if(!parents.has(row.id)&&!isCancelled(row,taskStatuses)&&(role!=='Operator'||row.person===profile)){
   const phase=phases.get(row.status)??(['Ready','Assigned','Pending','Waiting'].includes(row.status)?'To-do':row.status);
   const blocked=phase!=='Complete'&&blockedTask(row,tasks,taskStatuses);
   taskRows.push({...base,amount:estimate(account,row.type,row.pages).minutes,ready:phase==='To-do'&&!blocked,blocked});
  }
  // Only real closed sessions, never rolled-up task.spent. Historical individual
  // sessions on a task that later became a parent are valid distinct records.
  const seen=new Set();
  for(const s of closedSessions){
   const person=s.operator||row.person||'';
   if(role==='Operator'&&person!==profile)continue;
   const key=JSON.stringify([row.id,s.id??[person,s.startedAt,s.endedAt]]);
   if(seen.has(key))continue;
   seen.add(key);
   sessionRows.push({...base,key,operator:person,team:teamFor(row,person),startedAt:s.startedAt,endedAt:s.endedAt});
  }
 }
 const associated=new Set([...taskRows,...sessionRows].map(row=>row.request));
 const requestRows=[];
 for(const row of requests){
  if(requestIds.has(row.id)||row.archivedAt||role==='Operator'&&!associated.has(row.id))continue;
  requestIds.add(row.id);
  requestRows.push({key:row.id,target:row.id,name:row.title??row.id,account:row.account??'',risk:estimates[row.id]?.risk??row.risk??'Unscheduled',
   due:millis(row.due),createdAt:millis(row.createdAt),completedAt:millis(row.completedAt),route:'Request'});
 }
 return {Requests:requestRows,Tasks:taskRows,'Work sessions':sessionRows};
}

export function runWidget(data,card,scope,profile,zone,now=Date.now()){
 const tz=zones[zone]??zones.Pacific;
 const today=localDay(now,tz),memo=new Map();
 const [sf,st]=range(scope,today),[cf,ct]=range(card,today);
 const from=[sf,cf].filter(Boolean).sort().at(-1)??'';
 const to=[st,ct].filter(Boolean).sort()[0]??'';
 const min=from?midnight(from,tz,memo):-Infinity,max=to?midnight(to,tz,memo):Infinity;
 const person=card.operator==='@me'?profile:card.operator;
 const source=sourceFor(card.metric);
 const taskFields=source!=='Requests';
 const matched=[],groups=new Map();
 const add=row=>{
  matched.push(row);
  const name=card.group==='none'?'All records':row[card.group]||'Unspecified';
  if(!groups.has(name))groups.set(name,{key:name,rows:[],sum:0,known:0,sessions:new Set()});
  const g=groups.get(name);g.rows.push(row);
  if(row.value!=null){g.sum+=row.value;g.known++;if(card.metric==='worked')g.sessions.add(row.sessionKey);}
 };
 if(min<max) for(const row of data[source]??[]){
  if(scope.account&&row.account!==scope.account||card.account&&row.account!==card.account||
   taskFields&&(card.team&&row.team!==card.team||card.type&&row.type!==card.type||person&&row.operator!==person||card.status&&row.status!==card.status))continue;
  if(card.metric==='attention'&&!['At risk','Delayed','Unscheduled','Unknown'].includes(row.risk)||['ready','readyEstimated'].includes(card.metric)&&!row.ready||card.metric==='blocked'&&!row.blocked)continue;
  if(card.metric==='worked'){
   const start=Math.max(row.startedAt,min),end=Math.min(row.endedAt,max);
   if(start>=end)continue;
   if(card.group==='day'){
    for(let day=localDay(start,tz),last=localDay(end-1,tz);day<=last;day=dayOffset(day,1)){
     const segStart=Math.max(start,midnight(day,tz,memo)),segEnd=Math.min(end,midnight(dayOffset(day,1),tz,memo));
     if(segEnd>segStart)add({...row,key:row.key+':'+day,sessionKey:row.key,day,value:(segEnd-segStart)/60000,segmentStart:segStart,segmentEnd:segEnd});
    }
   }else add({...row,sessionKey:row.key,day:localDay(start,tz),value:(end-start)/60000,segmentStart:start,segmentEnd:end});
  }else{
   const ts=row[card.dateBasis];
   if((from||to)&&(!Number.isFinite(ts)||ts<min||ts>=max))continue;
   add({...row,day:localDay(ts,tz),value:numericMetric(card.metric)?row.amount:1});
  }
 }
 const sums=[...groups.values()];
 const sum=sums.reduce((n,g)=>n+g.sum,0),known=sums.reduce((n,g)=>n+g.known,0);
 const count=card.metric==='worked'?new Set(matched.map(row=>row.sessionKey)).size:matched.length;
 const total=card.calc==='average'?sum/(card.metric==='worked'?count:known)||0:card.calc==='count'?count:sum;
 return {rows:matched,total,count,missing:matched.length-known,groups:sums.map(g=>({...g,value:card.calc==='average'?g.sum/(card.metric==='worked'?g.sessions.size:g.known)||0:card.calc==='count'?g.rows.length:g.sum})).sort((a,b)=>card.group==='day'?a.key.localeCompare(b.key):b.value-a.value||a.key.localeCompare(b.key))};
}
