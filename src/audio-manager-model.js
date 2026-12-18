import {zones} from './data.js';
import {dayOffset,isCancelled} from './productivity-data.js';

const dayMs=86400000;
const normalize=value=>String(value??'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
const timestamp=value=>value==null||value===''?NaN:new Date(value).getTime();
const validTime=value=>Number.isFinite(value);
const known=(...values)=>values.find(value=>typeof value==='string'&&value.trim())?.trim()??'';
const UNKNOWN='Not recorded';
const OTHER_ACCOUNT='Unassigned account';
const isoDay=value=>/^\d{4}-\d\d-\d\d$/.test(value??'')&&validTime(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const formats=new Map();
function dateAt(time,zone){
 if(!validTime(time))return '';
 if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));
 return formats.get(zone).format(time);
}
function midnight(day,zone,cache){
 if(cache.has(day))return cache.get(day);
 // Find the first instant of this calendar day, even across 23/25-hour DST days.
 const utc=Date.parse(day+'T00:00:00Z');
 let left=utc-2*dayMs,right=utc+2*dayMs;
 while(left<right){
  const mid=left+Math.floor((right-left)/2);
  if(dateAt(mid,zone)<day)left=mid+1;else right=mid;
 }
 cache.set(day,left);return left;
}
const audioDesignation=value=>/^(?:audio\b|tts\b|text to speech\b)|\baudio (?:production|qc|preparation|processing|generation|proofreading)\b/.test(normalize(value));
const stagePatterns=[
 ['Preprocessing',/\b(?:pre\s*process(?:ing)?|source prep)\b/],
 ['Tracklisting',/\b(?:track\s*list(?:ing)?|chapter mapping)\b/],
 ['Generation',/\b(?:generation|generat(?:e|ing)|synthesis|narrat(?:ion|ing)|recording|tts)\b/],
 ['Listening QC',/\b(?:listening|qc|quality(?: control)?|proofread(?:ing)?)\b/],
 ['Packaging',/\b(?:packag(?:ing|e)|master(?:ing)?|fulfillment|delivery|export)\b/],
];
const stageLabel=(task,typeLabel)=>{
 const label=known(task.stage,task.operation,task.taskStage,typeLabel,task.type);
 return stagePatterns.find(([,pattern])=>pattern.test(normalize(label)))?.[0]??(label||'Audio');
};
const completeSession=session=>/^(?:completed|complete|finished|finish)$/.test(normalize(session.closedWith));
const scheduledDate=(value)=>timestamp(value);
const formatMinutes=value=>Math.round(value*1000)/1000;
const lexical=(a,b)=>a.localeCompare(b,undefined,{sensitivity:'base',numeric:true});

export function audioManagerReport({tasks=[],requests=[],defects=[],statuses=[],teamGroups=[],taskTypes=[],profile,role,account='',operator='',stage='',from='',through='',zone='Pacific',today=Date.now(),isBlocked=()=>false}={}){
 const clock=validTime(timestamp(today))?timestamp(today):Date.now();
 const tz=zones[zone]??zones.Pacific,midnights=new Map();
 const invalidRange=Boolean((from&&!isoDay(from))||(through&&!isoDay(through))||(from&&through&&from>through));
 const lower=invalidRange?Infinity:from?midnight(from,tz,midnights):-Infinity;
 const upper=invalidRange?-Infinity:through?midnight(dayOffset(through,1),tz,midnights):Infinity;
 const inRange=time=>validTime(time)&&time>=lower&&time<upper&&time<=clock;
 const byRequest=new Map(requests.filter(r=>!r.archivedAt).map(r=>[r.id,r]));
 const sourceTasks=new Map();
 for(const t of tasks)if(t.id&&!t.archivedAt&&!t.deletedAt&&!sourceTasks.has(t.id))sourceTasks.set(t.id,t);
 const parents=new Set([...sourceTasks.values()].map(t=>t.parentTask).filter(Boolean));
 const phases=new Map(statuses.map(s=>[s.id,s.group]));
 const labels=new Map(taskTypes.map(t=>[t.id,t.label??t.id]));
 const teamDefinitions=new Map(taskTypes.map(t=>[t.id,t.team??t.productionTeam]));
 const audioMembership=new Set(teamGroups.filter(g=>normalize(g.team??g.name)==='audio').flatMap(g=>g.members??[]));
 const roleRestricted=role==='Operator';
 const explicitAccount=id=>known(byRequest.get(id)?.account)||OTHER_ACCOUNT;
 const accountMatch=value=>!account||normalize(account)===normalize(value);
 const stageMatch=value=>!stage||normalize(stage)===normalize(value);
 const actorMatch=value=>(!roleRestricted||value===profile)&&(!operator||operator===value);
 const audioMemo=new Map();
 function audioTask(task,visited=new Set()){
  if(!task||visited.has(task.id))return false;
  if(audioMemo.has(task.id))return audioMemo.get(task.id);
  visited.add(task.id);
  const team=known(task.team,task.productionTeam,teamDefinitions.get(task.type));
  const designation=known(labels.get(task.type),task.type);
  let match;
  if(team)match=normalize(team)==='audio';
  else if(audioDesignation(task.type)||audioDesignation(designation)||audioDesignation(task.stage))match=true;
  else if(task.parentTask)match=audioTask(sourceTasks.get(task.parentTask),visited);
  else if(audioMembership.has(task.person)&&stagePatterns.slice(0,4).some(([,pattern])=>pattern.test(normalize(task.stage)))){
   // A recognizably audio-specific operation plus Audio membership, never membership alone.
   match=/\b(?:track\s*list(?:ing)?|synthesis|narrat(?:ion|ing)|recording|listening)\b/.test(normalize(task.stage));
  }else match=false;
  audioMemo.set(task.id,match);
  return match;
 }
 const audioTagged=[...sourceTasks.values()].filter(task=>audioTask(task));
 const audioById=new Map(audioTagged.map(t=>[t.id,t]));
 const completions=new Map();
 const leaves=[];
 const files=new Map();
 const trendMap=new Map(),operatorMap=new Map(),stageMap=new Map(),accountMap=new Map();
 function get(map,key,factory){if(!map.has(key))map.set(key,factory(key));return map.get(key);}
 const trendDay=day=>get(trendMap,day,day=>({day,files:0,tasks:0,minutes:0}));
 const operatorRow=name=>get(operatorMap,name,name=>({name,files:0,tasks:0,minutes:0}));
 const stageRow=name=>get(stageMap,name,name=>({name,ready:0,active:0,blocked:0,complete:0}));
 const accountRow=name=>get(accountMap,name,name=>({name,files:0,tasks:0,minutes:0,reports:0}));
 const kpis={completedFiles:0,completedTasks:0,loggedMinutes:0,openTasks:0,blockedTasks:0,reports:0,openReports:0,onTime:0,onTimeEligible:0,onTimeRate:null};
 const warnings={missingTaskCompletion:0,missingFileCompletion:0,missingFileIdentity:0,missingDueDate:0,missingReportDate:0,invalidRange};
 const output=[],work=[],reports=[],sessions=[],completed=[];
 for(const task of audioTagged){
  if(parents.has(task.id)||task.workflowGroup||isCancelled(task,statuses))continue;
  const detail={id:task.id,task,requestId:task.request??'',account:explicitAccount(task.request),stage:stageLabel(task,labels.get(task.type))};
  if(task.request&&!byRequest.has(task.request))continue;
  detail.name=known(task.file,task.title,task.name,task.id);
  detail.complete=(phases.get(task.status)==='Complete'||['complete','completed','done'].includes(normalize(task.status)));
  let closing;
  for(const session of task.sessions??[]){
   if(completeSession(session)&&validTime(timestamp(session.endedAt))&&(!closing||timestamp(session.endedAt)>timestamp(closing.endedAt)))closing=session;
  }
  const entered=timestamp(task.completedAt),sessionAt=timestamp(closing?.endedAt);
  detail.completedAt=validTime(entered)?entered:sessionAt;
  detail.completedBy=known(task.completedBy,closing?.operator)||UNKNOWN;
  completions.set(task.id,detail);
  leaves.push(detail);
  const fileId=known(task.fileId);
  if(fileId){
   const key=JSON.stringify([detail.requestId,fileId]);
   get(files,key,()=>({fileId,requestId:detail.requestId,account:detail.account,leaves:[]})).leaves.push(detail);
  }else if(accountMatch(detail.account)&&stageMatch(detail.stage))warnings.missingFileIdentity++;
 }
 const seenSessions=new Set();
 for(const leaf of leaves){
  const {task,stage:label,account:acct,completedAt,completedBy,requestId,id,name}=leaf;
  if(!accountMatch(acct)||!stageMatch(label))continue;
  if(leaf.complete&&actorMatch(completedBy)){
   if(inRange(completedAt)){
    kpis.completedTasks++;
    trendDay(dateAt(completedAt,tz)).tasks++;
    operatorRow(completedBy).tasks++;
    stageRow(label).complete++;
    accountRow(acct).tasks++;
    completed.push({id,name,requestId,account:acct,operator:completedBy,stage:label,completedAt});
   }else if(!validTime(completedAt))warnings.missingTaskCompletion++;
  }
  if(!leaf.complete&&actorMatch(task.person||UNKNOWN)){
   const blocked=Boolean(isBlocked(task,tasks,statuses))||['blocked','waiting','pending','on hold'].includes(normalize(task.status));
   const active=!blocked&&(phases.get(task.status)==='In progress'||['in progress','active','paused','working'].includes(normalize(task.status)));
   const due=scheduledDate(task.due);
   const reason=blocked?(known(task.blockedReason,task.holdReason)||'Waiting on a prerequisite or hold'):validTime(due)&&due<clock?'Overdue':!task.person?'Unassigned':active?'In progress':'Ready';
   kpis.openTasks++;
   if(blocked)kpis.blockedTasks++;
   stageRow(label)[blocked?'blocked':active?'active':'ready']++;
   work.push({id,name,requestId,account:acct,operator:task.person||UNKNOWN,stage:label,reason,due:validTime(due)?due:null,blocked,status:task.status});
  }
  for(const session of task.sessions??[]){
   if(session.cancelled||session.voided||session.deletedAt)continue;
   const originalStart=timestamp(session.startedAt),originalEnd=timestamp(session.endedAt);
   const actor=known(session.operator)||UNKNOWN;
   if(!validTime(originalStart)||!validTime(originalEnd)||originalEnd<=originalStart||!actorMatch(actor))continue;
   const start=Math.max(lower,originalStart),end=Math.min(upper,originalEnd,clock);
   if(start>=end)continue;
   const key=session.id?JSON.stringify(['id',session.id]):JSON.stringify([id,actor,originalStart,originalEnd]);
   if(seenSessions.has(key))continue;
   seenSessions.add(key);
   const minutes=(end-start)/60000;
   kpis.loggedMinutes+=minutes;operatorRow(actor).minutes+=minutes;accountRow(acct).minutes+=minutes;
   sessions.push({id,sessionId:session.id??key,requestId,name,account:acct,operator:actor,stage:label,startedAt:start,endedAt:end,minutes});
   for(let cursor=start;cursor<end;){
    const day=dateAt(cursor,tz);
    const edge=Math.min(end,midnight(dayOffset(day,1),tz,midnights));
    if(edge<=cursor)break;
    trendDay(day).minutes+=(edge-cursor)/60000;
    cursor=edge;
   }
  }
 }
 for(const file of files.values()){
  if(!accountMatch(file.account)||!file.leaves.some(t=>stageMatch(t.stage))||file.leaves.some(t=>!t.complete))continue;
  if(file.leaves.some(t=>!validTime(t.completedAt))){
   if((!operator&&!roleRestricted)||file.leaves.some(t=>actorMatch(t.completedBy)))warnings.missingFileCompletion++;
   continue;
  }
  const finish=[...file.leaves].sort((a,b)=>b.completedAt-a.completedAt||lexical(a.id,b.id))[0];
  if(!inRange(finish.completedAt)||!actorMatch(finish.completedBy))continue;
  const project=byRequest.get(file.requestId);
  const explicitDues=[...new Set(file.leaves.map(t=>scheduledDate(t.task.fileDue??t.task.fileDueAt)).filter(validTime))];
  // A stage deadline is not a file commitment. Conflicting file commitments are unresolved.
  const due=explicitDues.length===1?explicitDues[0]:explicitDues.length===0?scheduledDate(project?.due):NaN;
  const met=validTime(due)?finish.completedAt<=due:null;
  if(met==null)warnings.missingDueDate++;else{kpis.onTimeEligible++;if(met)kpis.onTime++;}
  kpis.completedFiles++;trendDay(dateAt(finish.completedAt,tz)).files++;
  operatorRow(finish.completedBy).files++;accountRow(file.account).files++;
  output.push({id:finish.id,fileId:file.fileId,requestId:file.requestId,name:finish.name,account:file.account,operator:finish.completedBy,completedAt:finish.completedAt,due:validTime(due)?due:null,onTime:met});
 }
 const seenReports=new Set();
 for(const defect of defects){
  if(!defect.id||defect.archivedAt||defect.deletedAt||seenReports.has(defect.id))continue;
  const links=[...new Set([defect.task,...(defect.relatedTasks??[])].filter(Boolean))];
  const attribution=defect.taskAttributions??[];
  const linkedAudio=links.map(id=>audioById.get(id)).filter(Boolean);
  const audioAttribution=attribution.filter(a=>normalize(a.team)==='audio'||audioById.has(a.task??a.taskId??a.id));
  if(!linkedAudio.length&&!audioAttribution.length&&normalize(defect.team)!=='audio')continue;
  const acct=known(defect.account)||explicitAccount(defect.request??linkedAudio[0]?.request);
  if(!accountMatch(acct))continue;
  if(stage&&!linkedAudio.some(t=>stageMatch(stageLabel(t,labels.get(t.type))))&&
   !audioAttribution.some(a=>known(a.stage)&&stageMatch(a.stage)))continue;
  const people=new Set(audioAttribution.map(a=>known(a.operator)).filter(Boolean));
  if(!people.size){
   for(const t of linkedAudio){const actor=completions.get(t.id)?.completedBy;if(actor&&actor!==UNKNOWN)people.add(actor);}
  }
  if(!people.size&&normalize(defect.team)==='audio'&&defect.operator)people.add(defect.operator);
  if((operator||roleRestricted)&&![...people].some(actorMatch))continue;
  const createdAt=timestamp(defect.createdAt);
  if(!validTime(createdAt)){
   warnings.missingReportDate++;
   if(from||through)continue;
  }else if(!inRange(createdAt))continue;
  seenReports.add(defect.id);
  const isOpen=['open','under review','reopened'].includes(normalize(defect.status));
  kpis.reports++;if(isOpen)kpis.openReports++;accountRow(acct).reports++;
  reports.push({id:defect.id,title:known(defect.title,defect.id),account:acct,status:defect.status??'Unknown',severity:defect.severity??'',createdAt:validTime(createdAt)?createdAt:null,open:isOpen,operators:[...people]});
 }
 kpis.loggedMinutes=formatMinutes(kpis.loggedMinutes);
 if(kpis.onTimeEligible)kpis.onTimeRate=kpis.onTime/kpis.onTimeEligible;
 const ranked=(map,compare)=>[...map.values()].map(r=>({...r,minutes:formatMinutes(r.minutes)})).sort(compare||((a,b)=>lexical(a.name,b.name)));
 return {kpis,
  trend:[...trendMap.values()].sort((a,b)=>lexical(a.day,b.day)).map(r=>({...r,minutes:formatMinutes(r.minutes)})),
  operators:ranked(operatorMap,(a,b)=>b.files-a.files||b.minutes-a.minutes||lexical(a.name,b.name)),
  stages:[...stageMap.values()].sort((a,b)=>lexical(a.name,b.name)),
  accounts:ranked(accountMap,(a,b)=>b.files-a.files||b.tasks-a.tasks||lexical(a.name,b.name)),
  output:output.sort((a,b)=>b.completedAt-a.completedAt||lexical(a.id,b.id)),
  work:work.sort((a,b)=>Number(b.blocked)-Number(a.blocked)||(a.due??Infinity)-(b.due??Infinity)||lexical(a.id,b.id)),
  reports:reports.sort((a,b)=>(b.createdAt??0)-(a.createdAt??0)||lexical(a.id,b.id)),
  completed, sessions,warnings,
  scopes:{timeZone:tz,openWork:'Current snapshot; date filters do not affect open work',output:'All non-cancelled Audio leaf stages complete, with recorded dates',reports:'Audio-linked reports, not confirmed defects',onTime:'Completed Audio files compared to file due, or linked request due when file due is not recorded',stageNames:[...new Set(leaves.map(t=>t.stage))].sort(lexical),accounts:[...new Set(leaves.map(t=>t.account))].sort(lexical),operatorNames:[...new Set(leaves.flatMap(t=>[t.task.person,t.completedBy,...(t.task.sessions??[]).map(s=>s.operator)]).filter(p=>p&&p!==UNKNOWN))].sort(lexical)}
 };
}
