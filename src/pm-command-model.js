import {dayAt,dayOffset,isCancelled,teamByType} from './productivity-data.js';
import {zones} from './data.js';
import {teamMembers} from './team-memberships.js';
import {finalizingStatusId,statusGroup} from './status-lookup.js';

const instant=value=>value==null||value===''?NaN:new Date(value).getTime();
const text=value=>String(value??'').toLowerCase();
const add=(map,key,item)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(item);};
const dueOrder=(a,b)=>(Number.isFinite(instant(a))?instant(a):Infinity)-(Number.isFinite(instant(b))?instant(b):Infinity);
function buildIndex(tasks,statuses){
 const byId=new Map(tasks.map(t=>[t.id,t]));
 const parents=new Set(tasks.map(t=>t.parentTask).filter(Boolean));
 const phase=t=>statusGroup(statuses,t.status);
 const open=t=>phase(t)!=='Complete'&&!isCancelled(t,statuses);
 function blockers(task){
  const lineage=new Set(),ids=new Set();
  for(let t=task;t&&!lineage.has(t.id);t=byId.get(t.parentTask)){
   lineage.add(t.id);
   if(t.dependsOn)ids.add(t.dependsOn);
  }
  return [...ids].filter(id=>!lineage.has(id)).map(id=>byId.get(id)).filter(t=>t&&phase(t)!=='Complete');
 }
 return {byId,parents,phase,open,blockers};
}

export function buildPMRows({requests=[],tasks=[],files=[],statuses=[],requestStatuses=[],estimates={},profile,zone,now=Date.now(),accountLabel=String,typeLabel=String}){
 const tz=zones[zone]??zones.Pacific;
 const local=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
 const today=local.format(now);
 const currentFiles=files.filter(f=>!f.archivedAt);
 const archived=new Set(files.filter(f=>f.archivedAt).map(f=>f.id));
 const active=tasks.filter(t=>!t.deletedAt&&!archived.has(t.fileId));
 const ix=buildIndex(active,statuses),byRequest=new Map(),filesByRequest=new Map();
 for(const t of active)if(!ix.parents.has(t.id)&&!t.workflowGroup&&!isCancelled(t,statuses))add(byRequest,t.request,t);
 for(const f of currentFiles)add(filesByRequest,f.request,f);
 const finalizing=finalizingStatusId(requestStatuses);
 return requests.filter(r=>!r.archivedAt).map(r=>{
  const plan=estimates[r.id];const risk=plan?.risk==='Unscheduled'||!plan?.risk?'Unknown':plan.risk;
  const closed=statusGroup(requestStatuses,r.status)==='Complete';
  const list=byRequest.get(r.id)??[];
  const tracked=filesByRequest.get(r.id)??[];
  const completeFileIds=new Set(list.filter(t=>ix.phase(t)==='Complete').map(t=>t.fileId));
  const ready=!closed&&r.status===finalizing&&tracked.length>0&&tracked.every(f=>completeFileIds.has(f.id))&&!list.some(ix.open);
  const dueToday=!closed&&Number.isFinite(instant(r.due))&&local.format(instant(r.due))===today;
  const blocked=list.filter(t=>ix.open(t)&&ix.blockers(t).length);
  const rootIds=new Set(blocked.flatMap(t=>ix.blockers(t).map(x=>x.id)));
  const grouped=new Map();
  const items=list.map(t=>{
   const predecessors=ix.blockers(t);
   const overdue=Number.isFinite(instant(t.due))&&instant(t.due)<now;
   const issue=!closed&&!ready&&ix.open(t)&&(predecessors.length>0||rootIds.has(t.id)||overdue||(!t.person&&ix.phase(t)==='To-do'));
   const reason=predecessors.length?'Waiting for '+predecessors.map(p=>typeLabel(p.type)+' '+p.id).join(', '):
    rootIds.has(t.id)?'Blocks downstream work':overdue?'Past task due date':!t.person?'Needs assignee':'';
   const item={...t,label:typeLabel(t.type)+' · '+(t.file||t.id),statusLabel:statuses.find(s=>s.id===t.status)?.label??t.status,issue,exception:issue,
    reason:issue?reason:'',blockedBy:predecessors.map(p=>p.id)};
   add(grouped,t.fileId,item);return item;
  });
  const named=(filesByRequest.get(r.id)??[]).map(f=>({...f,tasks:grouped.get(f.id)??[],exceptions:(grouped.get(f.id)??[]).filter(t=>t.issue)}));
  const covered=new Set(named.map(f=>f.id));
  for(const [id,ft] of grouped)if(!covered.has(id))named.push({id:id||r.id+':unlinked',name:ft[0].file||'Unlinked tasks',tasks:ft,exceptions:ft.filter(t=>t.issue)});
  const exceptions=items.filter(t=>t.issue).sort((a,b)=>(Number(rootIds.has(b.id))-Number(rootIds.has(a.id)))||dueOrder(a.due,b.due)||a.id.localeCompare(b.id));
  const issueFiles=named.filter(f=>f.exceptions.length).length;
  const blockedFiles=new Set(blocked.map(t=>t.fileId)).size;
  const open=!closed&&!ready;
  const late=open&&risk==='At risk';
  const unknown=open&&risk==='Unknown';
  const reason=blocked.length?typeLabel(blocked[0].type)+' blocked on '+blockedFiles+' of '+named.length+' '+(named.length===1?'file':'files'):
   unknown&&plan?.reason?plan.reason:exceptions[0]?.reason||(late?'Forecast misses the delivery commitment':ready?'File workflows complete':plan?.reason||'');
  const needsAction=open&&r.owner===profile&&(late||unknown||risk==='Delayed'||exceptions.length>0);
  return {...r,open,ready,risk,reason,forecast:plan?.forecast??null,dueToday,needsAction,files:named,tasks:items,exceptions,issueFiles,
   flags:{action:needsAction,due:dueToday,atRisk:late,unknown,ready},
   searchText:text([r.id,r.title,r.account,accountLabel(r.account),r.owner,...named.map(f=>f.name),...items.map(t=>t.id)].join(' '))};
 });
}

export function planPMBulk({ids=[],assignee,operation='assign',state}){
 const unique=[...new Set(ids)];
 const ix=buildIndex(state.tasks,state.statuses),byRequest=new Map(state.requests.map(r=>[r.id,r]));
 const archived=new Set(state.workflowFiles.filter(f=>f.archivedAt).map(f=>f.id));
 const running=new Set(Object.values(state.activeTimers??{}).map(t=>t.id));
 const target=state.profiles[assignee];
 const allowed=['PM','Manager'].includes(state.profiles[state.profile]?.role);
 const eligible=[],skipped=[],checks=[];
 const teams=new Map();
 const finalizing=finalizingStatusId(state.requestStatuses);
 for(const id of unique){
  const task=ix.byId.get(id),req=byRequest.get(task?.request);
  const team=teamByType[task?.type];
  if(team&&!teams.has(team))teams.set(team,teamMembers(state.teamGroups??[],team));
  const label=task?(task.file||task.id)+' · '+task.type: id;
  const reason=!allowed?'PM or manager access required':
   operation!=='assign'?'Unsupported action':
   !target||target.active===false||target.disabled===true?'Assignee is not active':
   !task||!req||req.archivedAt||task.deletedAt||archived.has(task.fileId)?'Task no longer in the active queue':
   req.status===finalizing||statusGroup(state.requestStatuses,req.status)==='Complete'?'Request already finalizing or delivered':
   task.workflowGroup||ix.parents.has(id)?'Parent tasks cannot be assigned':
   isCancelled(task,state.statuses)||ix.phase(task)==='Complete'?'Completed or cancelled':
   running.has(id)||ix.phase(task)!=='To-do'||(task.sessions?.length??0)>0||(task.spent??0)>0?'Work has already started':
   ix.blockers(task).length?'Blocked by a prerequisite':
   task.person===assignee?'Already assigned to '+assignee:
   !target.qualifiedAccounts?.includes(req.account)?'Not qualified for '+req.account:
   team&&(teams.get(team)?.length??0)>0&&!teams.get(team).includes(assignee)?'Not in the '+team+' team':'';
  checks.push([id,reason,task?.modifiedAt,task?.person,task?.status,req?.account,req?.status]);
  (reason?skipped:eligible).push({id,label,...(reason?{reason}:{})});
 }
 return {ids:unique,assignee,operation,eligible,skipped,fingerprint:JSON.stringify([state.profile,assignee,operation,checks])};
}

export function makeQueueLab(base,now=Date.now(),zone='Pacific',toInstant){
 const tz=zones[zone]??zones.Pacific;
 const day=dayAt(now,tz);
 const dates=new Map();
 const date=(after,clock)=>{const key=after+clock;if(!dates.has(key))dates.set(key,toInstant(dayOffset(day,after)+'T'+clock,zone));return dates.get(key);};
 const requests=[],tasks=[],workflowFiles=[];
 const sampleAccount=['Account A','Account B','Account C'];
 for(let i=1;i<=1000;i++){
  const token=String(i).padStart(4,'0'),id='LAB-'+token,account=sampleAccount[(i-1)%3];
  const ready=i>=21&&i<=25;
  const bucket=i<=8?'risk':i<=14?'unknown':i<=20?'delayed':'normal';
  const due=bucket==='risk'?date(0,'16:00'):bucket==='delayed'?date(2,'17:00'):date(5+i%10,'17:00');
  const name=i===1?'Handbook release':'Localized '+['member letter','benefit update','plan handbook','audio script','braille intake'][i%5];
  const file1='lab-file-'+token;
  const fileName=name+' '+token+'.docx';
  const state=ready?'Complete':i===1?'In progress':i===3?'In progress':'Ready';
  const main= {id:'LT-'+token,request:id,fileId:file1,file:fileName,type:'Formatting',person:i===1?base.profile:i<=20?'':'Jordan',pages:8,spent:0,status:state,due:taskDue(bucket,due),createdAt:now-86400000,modifiedAt:now-86400000};
  workflowFiles.push({id:file1,request:id,name:fileName});
  tasks.push(main);
  if(i===1||i===2){
   const other=file1+'-b',otherName='Quick reference '+token+'.docx';
   workflowFiles.push({id:other,request:id,name:otherName});
   tasks.push({...main,id:main.id+'-B',fileId:other,file:otherName,status:'Ready',person:'Jordan',due:date(1,'17:00')});
   tasks.push({...main,id:main.id+'-QC',type:'QC',person:base.profile,status:'Assigned',dependsOn:main.id});
  }
  requests.push({id,title:name+' '+token,account,owner:i<=20?base.profile:'Jordan',files:i<=2?2:1,types:['Formatting','QC'],status:ready?'Finalizing':'In progress',due,createdAt:now-86400000,modifiedAt:now-86400000,
   labForecast:{risk:bucket==='risk'?'At risk':bucket==='unknown'?'Unscheduled':bucket==='delayed'?'Delayed':'On track',forecast:bucket==='unknown'?null:bucket==='risk'?instant(due)+40*60000:instant(due)-60*60000,reason:bucket==='unknown'?'Missing effort estimate on a source file.':'',remainingEffort:ready?0:40,taskCount:i<=2?3:1,fileCount:i<=2?2:1,remainingMissing:bucket==='unknown'?1:0}});
 }
 return {...base,requests,tasks,workflowFiles,workflowOrders:{},activeTimers:{},activeBreaks:{},activity:[],defects:[],discussions:{},deletedTasks:[],labData:true};
}
function taskDue(bucket,due){return bucket==='delayed'?new Date(instant(due)-4*86400000).toISOString():due;}
