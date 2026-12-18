import {estimate, zones} from './data.js';
import {dayOffset, isCancelled, teamByType} from './productivity-data.js';
import {audioManagerReport} from './audio-manager-model.js';

const field=(label,type='text')=>({label,type});
const id=field('ID'),title=field('Title'),account=field('Account','select'),status=field('Status','select'),
 phase=field('Status group','select'),owner=field('Request owner','select'),assignee=field('Assignee','select'),
 team=field('Team','select'),stage=field('Stage','select'),createdAt=field('Created at','date'),due=field('Due date','date'),
 completedAt=field('Completed at','date'),createdMonth=field('Created month','select'),completedMonth=field('Completed month','select'),
 overdue=field('Overdue','boolean'),fileCount=field('File count','number'),pageCount=field('Page count','number'),
 loggedMinutes=field('Logged minutes','number'),request=field('Request ID'),operator=field('Operator','select'),
 blocked=field('Blocked','boolean'),ready=field('Ready','boolean');
const identity={id,title,account};
const dates={createdAt,createdMonth,due,completedAt,completedMonth,overdue};
export const DATASETS={
 requests:{label:'Requests',fields:{...identity,owner,status,phase,...dates,fileCount:field('Request file count','number'),registeredFiles:field('Registered files','number'),pageCount,loggedMinutes,risk:field('Delivery risk','select')}},
 files:{label:'Files',fields:{...identity,request,owner,assignee,status,phase,...dates,pageCount,loggedMinutes,revision:field('Source revision')}},
 tasks:{label:'Tasks',fields:{...identity,request,owner,assignee,operator,team,stage,type:field('Task type','select'),status,phase,...dates,pages:field('Pages','number'),loggedMinutes,estimatedMinutes:field('Estimated minutes','number'),blocked,ready}},
 sessions:{label:'Work sessions',fields:{...identity,request,operator,team,stage,type:field('Task type','select'),status,startedAt:field('Started at','date'),endedAt:field('Ended at','date'),workedMonth:field('Worked month','select'),minutes:field('Session minutes','number')}},
 defects:{label:'Quality reports',fields:{...identity,request,owner,assignedTo:field('Assigned to','select'),severity:field('Severity','select'),status,createdAt,createdMonth}},
 audioOutput:{label:'Completed Audio files',fields:{...identity,request,operator,completedAt,completedMonth,due,fileCount,stageCount:field('Completed Audio stages','number'),onTime:field('On time','boolean')}},
};
const ops=(...pairs)=>pairs.map(([id,label])=>({id,label}));
const emptyOps=[['empty','Is empty'],['not-empty','Is not empty']];
export const FILTER_OPS={
 text:ops(['is','Is'],['is-not','Is not'],['contains','Contains'],['not-contains','Does not contain'],...emptyOps),
 select:ops(['is','Is'],['is-not','Is not'],['contains','Contains'],['not-contains','Does not contain'],...emptyOps),
 boolean:ops(['is','Is'],['is-not','Is not'],...emptyOps),
 number:ops(['is','Equals'],['is-not','Does not equal'],['gt','Greater than'],['gte','At least'],['lt','Less than'],['lte','At most'],...emptyOps),
 date:ops(['on','Is on'],['before','Before'],['after','After'],['today','Today'],['before-today','Before today'],['this-month','This month'],['this-year','This year'],['last-7-days','Last 7 days'],...emptyOps),
};
const sourceDefaults={
 requests:{group:'phase',columns:['title','account','status','due','fileCount']},
 files:{group:'status',columns:['title','account','status','due','pageCount']},
 tasks:{group:'phase',columns:['title','account','assignee','status','due']},
 sessions:{group:'operator',columns:['title','account','operator','startedAt','minutes']},
 defects:{group:'status',columns:['title','account','severity','status','createdAt']},
 audioOutput:{group:'account',columns:['title','account','operator','completedAt','onTime']},
};
export function makeWidget(source='requests',preset={}){
 if(!Object.hasOwn(DATASETS,source))source='requests';
 const initial=sourceDefaults[source];
 return {source,title:DATASETS[source].label,display:'vertical',group:initial.group,series:'',
  aggregation:'count',measure:'',sort:'value-desc',omitZero:true,cumulative:false,logic:'all',
  filters:[],columns:[...initial.columns],wide:false,...preset,source};
}
const formats=new Map();
const zoneName=zone=>zones[zone]||Object.values(zones).includes(zone)&&zone||zones.Pacific;
const asTime=value=>{
 if(value==null||value==='')return null;
 const time=new Date(value).getTime();return Number.isFinite(time)?time:null;
};
const localDay=(value,zone)=>{
 if(value==null||value==='')return '';
 if(typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)){
  const parsed=asTime(value+'T00:00:00Z');
  return parsed!=null&&new Date(parsed).toISOString().slice(0,10)===value?value:'';
 }
 const time=asTime(value);
 if(time==null)return '';
 if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}));
 return formats.get(zone).format(time);
};
const number=value=>(typeof value==='number'||typeof value==='string'&&value.trim())&&Number.isFinite(Number(value))?Number(value):null;
const empty=value=>value==null||value===''||typeof value==='number'&&!Number.isFinite(value);
const lower=value=>String(value??'').trim().toLowerCase();
const cmp=(a,b)=>String(a??'').localeCompare(String(b??''),undefined,{numeric:true,sensitivity:'base'});
const unique=rows=>{
 const seen=new Set();
 return rows.filter(row=>row?.id&&!seen.has(row.id)&&seen.add(row.id));
};
const closedSession=s=>!s.cancelled&&!s.deletedAt&&!s.voided&&s.start!=null&&s.end!=null&&s.end>s.start;
const firstTime=(...values)=>values.map(asTime).find(value=>value!=null)??null;
const roundMinute=value=>Math.round(value*1000)/1000;
const phaseLabel=(row,catalog)=>catalog.get(row.status)?.group??({
 Ready:'To-do',New:'To-do',Assigned:'To-do',Waiting:'To-do',Pending:'To-do','To-do':'To-do',
 'In progress':'In progress',Paused:'In progress',Finalizing:'In progress',
 Complete:'Complete',Completed:'Complete',Cancelled:'Complete',Canceled:'Complete',
})[row.status]??null;
const statusLabel=(row,catalog)=>catalog.get(row.status)?.label??row.status??'';
const fileKey=(requestId,fileId)=>JSON.stringify([requestId,fileId]);
const sumKnown=(rows,key)=>{
 const values=rows.map(row=>row[key]).filter(n=>n!=null&&Number.isFinite(n));
 return values.length?values.reduce((a,b)=>a+b,0):null;
};
function addTo(map,key,value){
 if(!map.has(key))map.set(key,[]);
 map.get(key).push(value);
}
function uniqueLabel(values){
 const filtered=[...new Set(values.filter(Boolean))];
 return filtered.length===1?filtered[0]:filtered.length?'Multiple':'';
}

export function widgetRows({
 requests=[],tasks=[],files=[],defects=[],teamGroups=[],taskTypes=[],statuses=[],requestStatuses=[],
 role,profile,zone='Pacific',estimates={},blockedTask=()=>false,now=Date.now()
}={}){
 const tz=zoneName(zone), clock=asTime(now)??Date.now(), restricted=role==='Operator';
 const reqCatalog=new Map(requestStatuses.map(s=>[s.id,s]));
 const taskCatalog=new Map(statuses.map(s=>[s.id,s]));
 const typeCatalog=new Map(taskTypes.map(t=>[t.id,t]));
 const requestMap=new Map(unique(requests).filter(r=>!r.deletedAt&&!r.archivedAt).map(r=>[r.id,r]));
 const archivedFiles=new Set(files.filter(f=>f.archivedAt||f.deletedAt).map(f=>fileKey(f.request??f.requestId,f.id)));
 const taskList=unique(tasks).filter(t=>!t.deletedAt&&!t.archivedAt&&requestMap.has(t.request)&&!archivedFiles.has(fileKey(t.request,t.fileId)));
 const parents=new Set(taskList.map(t=>t.parentTask).filter(Boolean));
 const childrenByFile=new Map(), sessionsByFile=new Map(), perRequest=new Map(), sessionRequest=new Map(), fileRequest=new Map();
 const byMembership=new Map();
 for(const group of teamGroups)for(const name of group.members??[])addTo(byMembership,name,group.team??group.name);
 const taskRows=[],sessionRows=[],fileRows=[];
 const taskTeam=(task,person)=>{
  const memberTeams=byMembership.get(person)??[];
  return task.team||task.productionTeam||typeCatalog.get(task.type)?.productionTeam||typeCatalog.get(task.type)?.team||teamByType[task.type]||uniqueLabel(memberTeams);
 };
 const withDates=(created,due,done,group)=>{
  const adjusted=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)?localDay(value,tz)||null:asTime(value);
  const c=adjusted(created),d=adjusted(due),a=adjusted(done);
  const late=typeof d==='string'?d<localDay(clock,tz):d!=null&&d<clock;
  return {createdAt:c,createdMonth:localDay(c,tz).slice(0,7),due:d,completedAt:a,
   completedMonth:localDay(a,tz).slice(0,7),overdue:late&&group!=='Complete'};
 };
 const visibleRequestIds=new Set(),visibleFileKeys=new Set();
 const allOpenFileStatuses=new Map();
 for(const task of taskList){
  const req=requestMap.get(task.request),type=typeCatalog.get(task.type)?.label??task.type??'';
  const taskPhase=phaseLabel(task,taskCatalog);
  const sessions=(task.sessions??[]).map(s=>({...s,start:asTime(s.startedAt),end:asTime(s.endedAt)})).filter(closedSession);
  const finished=firstTime(task.completedAt,sessions.findLast(s=>/^(completed|complete|finished)$/i.test(s.closedWith??''))?.endedAt);
  const currentAssignee=task.person??task.assignee??'';
  const stageName=task.stage??task.taskStage??task.operation??type;
  const file=task.fileId?fileKey(task.request,task.fileId):null;
  let total=0,hasTime=false;
  const sessionIds=new Set();
  for(const s of sessions){
   // Ownership comes from the actor who actually logged the session, never a later reassignment.
   const actor=s.operator??'';
   const sessionId=JSON.stringify([task.id,s.id??[actor,s.start,s.end]]);
   if(sessionIds.has(sessionId)||restricted&&actor!==profile)continue;
   sessionIds.add(sessionId);
   const mins=(s.end-s.start)/60000;
   total+=mins;hasTime=true;
   const session={id:sessionId,title:task.title??task.file??task.id,route:'Task',target:task.id,request:task.request,account:req.account??'',
    operator:actor,stage:stageName,type,team:taskTeam(task,actor),status:statusLabel(task,taskCatalog),
    startedAt:s.start,endedAt:s.end,workedMonth:localDay(s.start,tz).slice(0,7),minutes:roundMinute(mins)};
   sessionRows.push(session);visibleRequestIds.add(task.request);
   addTo(sessionRequest,task.request,session);
   if(file){addTo(sessionsByFile,file,session);visibleFileKeys.add(file);}
  }
  if(parents.has(task.id)||task.workflowGroup||isCancelled(task,statuses))continue;
  if(file)addTo(allOpenFileStatuses,file,{task,taskPhase});
  if(restricted&&currentAssignee!==profile)continue;
  visibleRequestIds.add(task.request);if(file)visibleFileKeys.add(file);
  const blockedValue=taskPhase!=='Complete'&&Boolean(blockedTask(task,taskList,statuses));
  const row={id:task.id,title:task.title??task.file??task.id,route:'Task',target:task.id,request:task.request,
   account:req.account??'',owner:req.owner??'',assignee:currentAssignee,operator:currentAssignee,stage:stageName,type,
   team:taskTeam(task,currentAssignee),phase:taskPhase,status:statusLabel(task,taskCatalog),
   ...withDates(task.createdAt,task.due,finished,taskPhase),pages:number(task.pages),loggedMinutes:hasTime?roundMinute(total):null,
   estimatedMinutes:number(estimate(req.account,task.type,task.pages).minutes),blocked:blockedValue,ready:taskPhase==='To-do'&&!blockedValue};
  taskRows.push(row);addTo(perRequest,task.request,row);if(file)addTo(childrenByFile,file,row);
 }
 const fileEntries=new Map();
 for(const file of files){
  const requestId=file.request??file.requestId,key=fileKey(requestId,file.id);
  if(!file.id||archivedFiles.has(key)||!requestMap.has(requestId)||fileEntries.has(key))continue;
  fileEntries.set(key,{...file,requestId,stableId:file.id});
 }
 // Legacy data may have a stable task.fileId but no separate file row.
 for(const task of taskList){
  if(!task.fileId)continue;
  const key=fileKey(task.request,task.fileId);
  if(!fileEntries.has(key))fileEntries.set(key,{requestId:task.request,stableId:task.fileId,name:task.file});
 }
 for(const [key,file] of fileEntries){
  const req=requestMap.get(file.requestId);
  if(restricted&&!visibleFileKeys.has(key))continue;
  const children=childrenByFile.get(key)??[];
  const state=allOpenFileStatuses.get(key)??[];
  const complete=state.length>0&&state.every(s=>s.taskPhase==='Complete');
  const group=complete?'Complete':state.some(s=>s.taskPhase==='In progress'||s.taskPhase==='Complete')?'In progress':'To-do';
  const childPages=children.map(t=>t.pages).filter(n=>n!=null);
  const dueDates=children.map(t=>t.due).filter(n=>n!=null);
  const doneDates=children.map(t=>t.completedAt).filter(n=>n!=null);
  const work=sessionsByFile.get(key)??[];
  const row={id:file.stableId,key,title:file.name??file.title??file.stableId,route:'Request',target:file.requestId,request:file.requestId,
   account:req.account??'',owner:req.owner??'',assignee:uniqueLabel(children.map(t=>t.assignee)),status:group,phase:group,
   revision:file.revision??file.sourceRevision??'',...withDates(file.createdAt,firstTime(file.due,dueDates.length?Math.max(...dueDates):req.due),
    complete?firstTime(file.completedAt,doneDates.length===state.length?Math.max(...doneDates):null):null,group),
   pageCount:number(file.pages??file.pageCount)??(childPages.length?Math.max(...childPages):null),
   loggedMinutes:sumKnown(work,'minutes')};
  fileRows.push(row);addTo(fileRequest,file.requestId,row);
 }
 const requestRows=[];
 for(const req of requestMap.values()){
  if(restricted&&!visibleRequestIds.has(req.id))continue;
  const group=phaseLabel(req,reqCatalog),rr=fileRequest.get(req.id)??[];
  requestRows.push({id:req.id,title:req.title??req.id,route:'Request',target:req.id,account:req.account??'',
   owner:req.owner??'',phase:group,status:statusLabel(req,reqCatalog),...withDates(req.createdAt,req.due,req.completedAt,group),
   fileCount:restricted?rr.length:number(req.files??req.fileCount)??rr.length,registeredFiles:rr.length,
   pageCount:(!restricted?number(req.pageCount??req.pages):null)??sumKnown(rr,'pageCount'),
   loggedMinutes:sumKnown(sessionRequest.get(req.id)??[],'minutes'),risk:estimates[req.id]?.risk??req.risk??'Unscheduled'});
 }
 const defectRows=unique(defects).filter(d=>!d.archivedAt&&!d.deletedAt&&(!restricted||
  [d.createdBy,d.assignedTo,d.reviewedBy,...(d.taskAttributions??[]).map(a=>a.operator)].includes(profile))).map(d=>{
  const req=requestMap.get(d.request),created=asTime(d.createdAt);
  return {id:d.id,title:d.title??d.id,route:'Defect',target:d.id,request:d.request??'',account:d.account??req?.account??'',
   owner:req?.owner??'',status:d.status??'',severity:d.severity??'',assignedTo:d.assignedTo??'',createdAt:created,
   createdMonth:localDay(created,tz).slice(0,7)};
 });
 const audio=audioManagerReport({requests:[...requestMap.values()],tasks:taskList,statuses,taskTypes,teamGroups,defects:[],role,profile,zone,today:clock,isBlocked:blockedTask});
 const sourceById=new Map(taskList.map(t=>[t.id,t])), stageCounts=new Map();
 for(const row of audio.completed){
  const task=sourceById.get(row.id);if(!task?.fileId)continue;
  const key=fileKey(task.request,task.fileId);stageCounts.set(key,(stageCounts.get(key)??0)+1);
 }
 const audioRows=audio.output.map(output=>({id:output.fileId,key:fileKey(output.requestId,output.fileId),title:output.name,route:'Request',target:output.requestId,
  request:output.requestId,account:output.account,operator:output.operator,completedAt:output.completedAt,
  completedMonth:localDay(output.completedAt,tz).slice(0,7),due:output.due,fileCount:1,stageCount:restricted?null:stageCounts.get(fileKey(output.requestId,output.fileId))??null,onTime:output.onTime}));
 return {requests:requestRows,files:fileRows,tasks:taskRows,sessions:sessionRows,defects:defectRows,audioOutput:audioRows};
}

function asBoolean(value){
 if(value===true||['true','yes','1'].includes(lower(value)))return true;
 if(value===false||['false','no','0'].includes(lower(value)))return false;
 return null;
}
function compareValue(value,type,zone){
 switch(type){
  case 'boolean':return asBoolean(value);
  case 'number':return number(value);
  case 'date':return localDay(value,zone)||null;
  default:return empty(value)?null:lower(value);
 }
}
function matches(row,rule,fields,zone,today){
 const def=fields[rule?.field],op=rule?.op;
 if(!def||!FILTER_OPS[def.type]?.some(a=>a.id===op))return false;
 const value=row[rule.field];
 if(op==='empty')return empty(value);
 if(op==='not-empty')return !empty(value);
 const a=compareValue(value,def.type,zone);
 if(def.type==='date'){
  if(a==null)return false;
  if(op==='today')return a===today;
  if(op==='before-today')return a<today;
  if(op==='this-month')return a.slice(0,7)===today.slice(0,7);
  if(op==='this-year')return a.slice(0,4)===today.slice(0,4);
  if(op==='last-7-days')return a>=dayOffset(today,-6)&&a<=today;
 }
 const b=compareValue(rule.value,def.type,zone);
 if(b==null)return false;
 if(op==='is-not')return a!==b;
 if(op==='not-contains')return a==null||!String(a).includes(String(b));
 if(a==null)return false;
 if(op==='is'||op==='on')return a===b;
 if(op==='contains')return String(a).includes(String(b));
 if(op==='gt'||op==='after')return a>b;
 if(op==='gte')return a>=b;
 if(op==='lt'||op==='before')return a<b;
 if(op==='lte')return a<=b;
 return false;
}
export function formatField(value,definition,zone='Pacific'){
 const type=typeof definition==='string'?definition:definition?.type;
 if(empty(value))return '—';
 if(type==='boolean')return asBoolean(value)==null?'—':asBoolean(value)?'Yes':'No';
 if(type==='date')return localDay(value,zoneName(zone))||'—';
 if(type==='number')return Number(value).toLocaleString(undefined,{maximumFractionDigits:2});
 return String(value);
}
function bucketName(value,def,zone){
 const formatted=formatField(value,def,zone);
 return formatted==='—'?'Unspecified':formatted;
}
function stats(){return {count:0,sum:0,metricCount:0};}
function addStats(dest,src){
 dest.count+=src.count;dest.sum+=src.sum;dest.metricCount+=src.metricCount;
}
function metricValue(stat,aggregation){
 if(aggregation==='sum')return stat.metricCount?stat.sum:null;
 if(aggregation==='average')return stat.metricCount?stat.sum/stat.metricCount:null;
 return stat.count;
}

export function evaluateWidget(config,records,options={}){
 const dataset=Object.hasOwn(DATASETS,config?.source)?config.source:'requests',fields=DATASETS[dataset].fields;
 const all=Array.isArray(records)?records:records?.[dataset]??[];
 const zone=zoneName(options.zone),today=localDay(options.now??Date.now(),zone);
 const rules=Array.isArray(config?.filters)?config.filters:[];
 const useAny=config?.logic==='any';
 const matching=all.filter(row=>!rules.length||(useAny?rules.some(rule=>matches(row,rule,fields,zone,today)):rules.every(rule=>matches(row,rule,fields,zone,today))));
 const groupKey=Object.hasOwn(fields,config?.group)?config.group:'';
 const seriesKey=Object.hasOwn(fields,config?.series)&&config.series!==groupKey?config.series:'';
 const aggs=['average','sum'].includes(config?.aggregation)&&fields[config.measure]?.type==='number'?config.aggregation:'count';
 const totalStats=stats(),groupsMap=new Map(),allSeries=new Set();
 const order=config?.sort??'value-desc';
 const keyFor=row=>groupKey?bucketName(row[groupKey],fields[groupKey],zone):'All records';
 const seriesFor=row=>seriesKey?bucketName(row[seriesKey],fields[seriesKey],zone):'Total';
 const ensureGroup=key=>{
  if(!groupsMap.has(key))groupsMap.set(key,{name:key,stat:stats(),series:new Map(),rows:[]});
  return groupsMap.get(key);
 };
 if(groupKey&&config?.omitZero===false&&['vertical','horizontal','line','donut'].includes(config.display)){
  for(const row of all){ensureGroup(keyFor(row));allSeries.add(seriesFor(row));}
 }
 for(const row of matching){
  const key=keyFor(row);
  const seriesName=seriesFor(row);
  const value=aggs!=='count'?number(row[config.measure]):null;
  const weight={count:1,sum:value??0,metricCount:value==null?0:1};
  const group=ensureGroup(key);group.rows.push(row);
  if(!group.series.has(seriesName))group.series.set(seriesName,stats());
  addStats(group.stat,weight);addStats(group.series.get(seriesName),weight);addStats(totalStats,weight);
  allSeries.add(seriesName);
 }
 const names=[...allSeries].sort(cmp);
 const sorted=[...groupsMap.values()].filter(g=>!config?.omitZero||metricValue(g.stat,aggs)!==0||[...g.series.values()].some(s=>metricValue(s,aggs)!==0)).sort((a,b)=>{
  const av=!a.stat.count&&aggs==='sum'?0:metricValue(a.stat,aggs),bv=!b.stat.count&&aggs==='sum'?0:metricValue(b.stat,aggs);
  const delta=(av??0)-(bv??0);
  if(order==='label-desc')return cmp(b.name,a.name);
  if(order==='label-asc')return cmp(a.name,b.name);
  if((av==null)!==(bv==null))return av==null?1:-1;
  return (order==='value-asc'?delta:-delta)||cmp(a.name,b.name);
 });
 const running=stats(),runningSeries=new Map();
 const cumulative=Boolean(config?.cumulative)&&['vertical','horizontal','line'].includes(config?.display);
 const groups=sorted.map(g=>{
  if(cumulative)addStats(running,g.stat);
  const aggregate=cumulative?running:g.stat;
  const value=!aggregate.count&&aggs==='sum'?0:metricValue(aggregate,aggs);
  return {name:g.name,rows:g.rows,value,series:(seriesKey?names:[]).map(name=>{
   const s=g.series.get(name)??stats();
   if(cumulative){
    if(!runningSeries.has(name))runningSeries.set(name,stats());
    addStats(runningSeries.get(name),s);
   }
   const activeStat=cumulative?runningSeries.get(name):s;
   return {name,value:!activeStat.count&&aggs==='sum'?0:metricValue(activeStat,aggs)};
  })};
 });
 const sortField=config?.display==='table'?(Object.hasOwn(fields,config.tableSort)?config.tableSort:''):
  order.startsWith('label')?groupKey||'title':aggs==='count'?groupKey||'title':config.measure;
 const direction=(config?.display==='table'?config.tableDirection:order.endsWith('desc')?'desc':'asc')==='desc'?-1:1;
 const rows=sortField?[...matching].sort((a,b)=>{
  const av=a[sortField],bv=b[sortField];
  if(empty(av)!==empty(bv))return empty(av)?1:-1;
  const compared=fields[sortField]?.type==='date'?((asTime(av)??0)-(asTime(bv)??0)):
   fields[sortField]?.type==='number'?(Number(av)-Number(bv)):cmp(av,bv);
  return compared*direction||cmp(a.title,b.title)||cmp(a.id,b.id);
 }):matching;
 return {rows,groups,total:metricValue(totalStats,aggs),seriesNames:seriesKey?names:[],missing:aggs==='count'?0:totalStats.count-totalStats.metricCount};
}
