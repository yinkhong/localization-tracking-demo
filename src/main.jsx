import {downloadCsv} from './csv';
import {Icon} from './icons';
import {FilterTable} from './column-filters';
import React, {useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {demoRequests,demoTasks,demoDefects,estimate,formatMinutes,operatorRanking,zones} from './data';
import {audit, bootstrapTimeline, Metadata, patchRecord, ResourceTimeline, SessionList, TimelineAdmin, timelineRoles} from './timeline';
import {ActivityLog, bulkWorkflowFields, bootstrapWorkflow, demoProfiles, FileKanban, FileWorkflows, InlineDue, TaskStatus, TaskTypePicker, withActivity, WorkflowIconAction, WorkflowOperator, ZonedInput} from './workflow';
import {blockedTask, bootstrapStatuses, dependencyError, dependencyIds, finalizingStatusId, initialStatuses, parentTaskIds, resolveTasks, rollUpRequestStatuses, StatusAdmin, StatusPicker, statusColor, statusGroup, workflowOrder} from './status';
import {DefectForm, RcaBody} from './rca';
import {Acknowledgment, bootstrapDefects, defectAttribution, defectChanges, DefectPerformance, defectSeverities, defectStatuses, eligibleDefectTasks, escalatedOperators, linkedTaskIds, canEditDefect, RcaTimeline, ReviewSelect, reviewRoles} from './defect-review';
import {formatPostedDate, formatZoned, zoneCode} from './time-zone';
import {TaskRelationships, updateRelationships} from './task-relations';
import {Reporting} from './reporting';
import {defaultTaskTypes,LabelCatalog,TaskTypeAdmin} from './task-types';
import {bulkWorkflowUpdate,moveWorkflowTask,removeWorkflowTasks,removeEmptyWorkflowGroups} from './workflow-order';
import {defaultTeamGroups,TeamOrg} from './team-org';
import {normalizeTeamGroups,teamMembers} from './team-memberships';
import {Productivity,ShiftSettings} from './productivity';
import {defaultShift,isCancelled} from './productivity-data';
import {Breaks,CorrectTime,TodayBreaks} from './time-entry-ui';
import {correctTaskTime,defaultCorrectionAccess,planBreak,todayBreaks} from './time-entry';
import {updateTaskDueDates} from './task-due';
import {requestEstimates} from './project-estimates';
import {planWork} from './auto-schedule';
import {useFloatingTimer} from './floating-timer';
import {Discussion,DiscussionCount} from './discussion';
import {NewsFeed} from './news-feed';
import {acknowledgeNews,newsAccounts,publishNews,sampleNews} from './news-data';
import './style.css';
import {SidebarIcon,useSidebarRail} from './sidebar-rail';
import {RequestWorkspace,TaskDrawer} from './request-workspace';
import {PersonalDashboard} from './personal-dashboard';
import {AudioManager} from './audio-manager';
import {WidgetStudio} from './widget-studio';
import {PMCommand} from './pm-command';
import {ManifestIntake} from './manifest-intake';
import {planManifest,applyManifest} from './manifest-intake-model';
import {buildPMRows,planPMBulk,makeQueueLab} from './pm-command-model';

const groups=[
 ['Workspace',['Command center','Batch intake','Overview','My work','Requests','News feed']],
 ['Production',['Planning','Productivity','Teams']],
 ['Quality & insights',['Dashboards','Reporting','Defects']],
];
const navIcons={'Command center':'queue','Batch intake':'inbox',Overview:'home','My work':'list-checks',Requests:'file','News feed':'megaphone',
 Planning:'calendar-clock',Productivity:'chart-no-axes-gantt',Teams:'users-round',Defects:'warning',Reporting:'bar-chart',Dashboards:'panels'};

const palette={'Delayed':'amber','In progress':'blue','Under review':'blue','Ready':'green','On track':'green','Complete':'green','Trained':'green','Fits':'green','At risk':'red','Major':'red','Waiting':'amber','Paused':'amber','Does not fit':'amber','Open':'amber','Unscheduled':'gray','Closed':'green','Historical':'blue','Page-based':'green'};
const badge = name => <span className={'badge '+(palette[name]||'gray')}><i/>{name}</span>;
const clock = n => [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');
const defaultAccounts=['Account A','Account B','Account C'].map(id=>({id,label:id}));
const canEditRequest=role=>['PM','Manager'].includes(role);
const audioStages=['Preprocessing','Tracklisting','Generation','Listening QC','Packaging'];
const isAudioOperation=task=>task?.type==='Audio'||task?.team==='Audio';
const dataKey='localization-workspace-review-v1';
const homeFor=role=>role==='Operator'?'My work':canEditRequest(role)?'Command center':'Overview';
function load(){
 try{
  const value=JSON.parse(localStorage.getItem(dataKey));
  if(value?.requests&&value?.tasks&&value?.defects)return bootstrapDefects(bootstrapStatuses(bootstrapWorkflow(bootstrapTimeline({...value,teamGroups:normalizeTeamGroups(value.teamGroups??defaultTeamGroups)},false))));
 }catch{}
 return bootstrapDefects(bootstrapStatuses(bootstrapWorkflow(bootstrapTimeline({requests:demoRequests,tasks:demoTasks,defects:demoDefects,teamGroups:defaultTeamGroups,zone:'Pacific',active:null},true))));
}
function App(){
 const [state,setState]=useState(load),[view,setView]=useState(()=>homeFor(state.profiles[state.profile].role)),[record,setRecord]=useState(''),[dialog,setDialog]=useState(null),[notice,setNotice]=useState(''),[workflowError,setWorkflowError]=useState(''),[now,setNow]=useState(Date.now()),[mode,setMode]=useState('Table'),[projectTab,setProjectTab]=useState('Tasks'),[fileFocus,setFileFocus]=useState(null);
 const [drawerId,setDrawerId]=useState(null),[queue,setQueue]=useState('Open');
 const [dashboardPane,setDashboardPane]=useState('personal');
 const [intakeBatchFilter,setIntakeBatchFilter]=useState(''),[requestFilePage,setRequestFilePage]=useState(0);
 const labOriginal=useRef(null),drawerAnchor=useRef(null);
 const [drawerQueue,setDrawerQueue]=useState([]);
 const mobileNavigation=useRef(null);
 const mobileNavigationClose=useRef(null);
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const {pinned,mode:sidebarMode,toggle:toggleSidebar,events:sidebarEvents}=useSidebarRail();
 useEffect(()=>{
  const desktop=window.matchMedia('(width > 650px)');
  function closeOnDesktop(event){
   if(event.matches)mobileNavigation.current?.close();
  }
  desktop.addEventListener('change',closeOnDesktop);
  return ()=>desktop.removeEventListener('change',closeOnDesktop);
 },[]);
 const {requests,tasks:allTasks,defects,timelineAccess,activityAccess,activeTimers,profile,profiles,workflowFiles,activity,statuses,requestStatuses,taskTypes=defaultTaskTypes,workflowOrders={},deletedTasks=[],teamGroups=defaultTeamGroups,accounts=defaultAccounts}=state;
 const {role,zone,autoFloatTaskTimer=true,qualifiedAccounts}=profiles[profile];
 const [qualificationPerson,setQualificationPerson]=useState(profile);
 const archivedFiles=new Set(workflowFiles.filter(file=>file.archivedAt).map(file=>file.id));
 const tasks=allTasks.filter(task=>!archivedFiles.has(task.fileId));
 const shifts=state.shifts??{}, timeOff=state.timeOff??{};
 const correctionAccess=state.correctionAccess??defaultCorrectionAccess;
 const breakPlans=state.breakPlans??{},breakLogs=state.breakLogs??{},activeBreaks=state.activeBreaks??{};
 const activeBreak=activeBreaks[profile];
 const anyBreak=Object.keys(activeBreaks).length>0;
 const shiftDefaults=Object.fromEntries(Object.keys(profiles).map(name=>[name,defaultShift(demoProfiles[name]?.zone??profiles[name].zone)]));
 const active=activeTimers[profile];
 const timers=Object.values(activeTimers);
 const isRunning=id=>timers.some(timer=>timer.id===id);
 const recordedSeconds=task=>{
  const running=timers.find(timer=>timer.id===task.id);
  return (task.spent??0)+(running?Math.max(0,Math.floor((now-running.started)/1000)):0);
 };
 const recordedEffort=task=>clock(recordedSeconds(task));
 const parents=parentTaskIds(tasks);
 const phase=id=>statusGroup(statuses,id);
 const statusBadge=(id,catalog=statuses)=><span className={'badge '+statusColor(statusGroup(catalog,id))} title={statusGroup(catalog,id)}><i/>{catalog.find(status=>status.id===id)?.label??id}</span>;
 const typeLabel=id=>taskTypes.find(type=>type.id===id)?.label??id;
 const canReview=reviewRoles.includes(role);
 const reviewers=Object.keys(profiles).filter(name=>reviewRoles.includes(profiles[name].role));
 const canSeeActivity=Boolean(activityAccess[role]);
 const canManage = role !== 'Operator';
 const canSeeResources = Boolean(timelineAccess[role]);
 const people = Object.keys(profiles);
 const planningMinute=Math.floor(now/60000)*60000;
 const showSchedule=['Profile','Planning','Productivity'].includes(view);
 const showForecast=['Command center','Overview','Requests','Request','Reporting','Dashboards'].includes(view);
 const estimates=useMemo(()=>showForecast?(state.labData?Object.fromEntries(requests.map(r=>[r.id,r.labForecast])):requestEstimates({
  requests,tasks,statuses,profiles,teamGroups,intakeBatches:state.intakeBatches,shifts:{...shiftDefaults,...shifts},leave:timeOff,breakPlans,activeBreaks,timers,
  now:planningMinute,toInstant,
 },workflowFiles)):{},[state,planningMinute,showForecast]);
 const workPlan=useMemo(()=>showSchedule?planWork({
  tasks,requests,statuses,shifts:{...shiftDefaults,...shifts},leave:timeOff,breakPlans,activeBreaks,timers,
  now:planningMinute,toInstant,
 }):null,[state,planningMinute,showSchedule]);

 const batches=state.intakeBatches??[];
 const pmRows=useMemo(()=>view==='Command center'?buildPMRows({requests,tasks,files:workflowFiles,statuses,requestStatuses,estimates,profile,zone,now:planningMinute,accountLabel:id=>accounts.find(a=>a.id===id)?.label??id,typeLabel:id=>taskTypes.find(t=>t.id===id)?.label??id}):[],[state,view,estimates,planningMinute]);
 const shiftEditors=role==='Manager'?people:role==='Team lead'?
  [...new Set(teamGroups.filter(group=>group.lead===profile).flatMap(group=>group.kind==='team'?teamMembers(teamGroups,group.team):group.members))]:[];
 const accountLabel=id=>accounts.find(account=>account.id===id)?.label??id;
 useEffect(()=>{if(state.labData)return;try{localStorage.setItem(dataKey,JSON.stringify(state));}catch{setNotice('Browser storage is full. These changes are available for this session.');}},[state]);
 useEffect(()=>{
  if(!showSchedule&&!showForecast&&view!=='My work'&&!Object.keys(activeTimers).length&&!anyBreak)return;
  setNow(Date.now());
  const id=setInterval(()=>setNow(Date.now()),Object.keys(activeTimers).length||anyBreak?1000:10000);
  return()=>clearInterval(id);
 },[activeTimers,view,anyBreak,showSchedule,showForecast]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),3200);return()=>clearTimeout(t);},[notice]);
 useEffect(()=>{const close=e=>{if(e.key==='Escape')setDialog(null);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[]);
 const displayTime={hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
 const historyDate=value=>formatZoned(value,zone,{...displayTime,year:'numeric',month:'short',day:'numeric',second:'2-digit'});
 const date=value=>formatZoned(value,zone,{...displayTime,month:'short',day:'numeric'});
 const short=value=>formatZoned(value,zone,displayTime);
 const navigate=(next,id='')=>{mobileNavigation.current?.close();setDialog(null);setDrawerId(null);setDrawerQueue([]);drawerAnchor.current=null;setWorkflowError('');setView(next);setRecord(id);setProjectTab('Tasks');setFileFocus(null);setIntakeBatchFilter('');setRequestFilePage(0);window.scrollTo(0,0);};
 useEffect(()=>{
  if(projectTab!=='Files & workflows'||!fileFocus)return;
  const workflow=document.getElementById('workflow-'+fileFocus);
  if(workflow){
   workflow.open=true;
   workflow.querySelector('summary')?.focus({preventScroll:true});
   workflow.scrollIntoView({block:'start'});
  }
  setFileFocus(null);
 },[projectTab,fileFocus,requestFilePage]);
 function previewManifest(input){
  if(state.labData)return {error:'Return to demo requests before using intake.'};
  return planManifest(input,state);
 }
 function commitManifest(preview){
  if(state.labData)return {error:'The practice queue is disposable. Return to demo requests to use intake.'};
  const result=applyManifest(preview,state);
  if(result.error)return {error:result.error};
  if(result.state!==state){
   try{localStorage.setItem(dataKey,JSON.stringify(result.state));}
   catch{return {error:'Browser storage could not save this batch. No files or tasks were added. Export the retry rows before leaving.'};}
   setState(result.state);
  }
  const {state:_,...receipt}=result;
  return receipt;
 }
 function toggleQueueLab(){
  if(state.labData){if(labOriginal.current){const original=labOriginal.current;labOriginal.current=null;setState(original);}}
  else{
   if(Object.keys(activeTimers).length||anyBreak){setNotice('Pause running timers and breaks before opening the practice data.');return;}
   labOriginal.current=state;
   setState(makeQueueLab(state,Date.now(),zone,toInstant));
  }
  setDrawerId(null);setDrawerQueue([]);setDialog(null);setNotice('');
 }
 function openQueueTask(id,ids){
  drawerAnchor.current=document.activeElement;
  setDrawerQueue([...new Set(ids??[])]);
  setWorkflowError('');
  setDrawerId(id);
 }
 function closeTaskDrawer(){
  setDrawerId(null);setDrawerQueue([]);setWorkflowError('');
  const anchor=drawerAnchor.current;drawerAnchor.current=null;
  if(anchor)requestAnimationFrame(()=>{if(anchor.isConnected)anchor.focus({preventScroll:true});});
 }
 function previewPMBulk(ids,assignee,operation){return planPMBulk({ids,assignee,operation,state});}
 function applyPMBulk(preview){
  const params={ids:preview.ids,assignee:preview.assignee,operation:preview.operation};
  const latest=planPMBulk({...params,state});
  if(latest.fingerprint!==preview.fingerprint)return {applied:0,stale:true};
  const count=latest.eligible.length;
  if(!count)return {applied:0};
  commit('Bulk reassigned tasks',(current,ts)=>{
   const check=planPMBulk({...params,state:current});
   // The accepted preview is atomic: a changed scope never silently becomes a different batch.
   if(check.fingerprint!==preview.fingerprint)return current;
   const accepted=new Set(check.eligible.map(item=>item.id));
   return {...current,tasks:current.tasks.map(t=>accepted.has(t.id)?patchRecord(t,{person:check.assignee},ts,'person'):t)};
  });
  setNotice(count+' task'+(count===1?'':'s')+' reassigned to '+latest.assignee);
  return {applied:count,skipped:latest.skipped.length};
 }
 function catalogDeleteReason(s,catalog,id){
  const savedTasks=[...s.tasks,...(s.deletedTasks??[])];
  if((catalog==='statuses'&&initialStatuses.some(status=>status.id===id))||(catalog==='requestStatuses'&&(id==='Ready'||id===finalizingStatusId(s.requestStatuses)))){
   return 'This status is used by workflow automation and can be renamed.';
  }
  const inUse=catalog==='requestStatuses'?s.requests.some(item=>item.status===id):
   catalog==='statuses'?savedTasks.some(item=>item.status===id):
   catalog==='accounts'?s.requests.some(item=>item.account===id)||s.defects.some(item=>item.account===id)||(s.newsUpdates??sampleNews).some(item=>item.account===id):
   savedTasks.some(item=>item.type===id)||s.requests.some(item=>item.types?.includes(id));
  if(inUse)return 'This label is still used by existing records. Choose another label on those records before deleting it.';
  const items=s[catalog]??(catalog==='accounts'?defaultAccounts:defaultTaskTypes);
  if((catalog==='accounts'||catalog==='taskTypes')&&items.length===1)return 'Keep at least one option in this catalog.';
  return '';
 }
 const saveCatalog=(catalog,next)=>setState(s=>{
  if(s.profiles[s.profile].role!=='Manager')return s;
  const current=s[catalog]??(catalog==='accounts'?defaultAccounts:defaultTaskTypes);
  const removed=current.find(item=>!next.some(option=>option.id===item.id));
  return removed&&catalogDeleteReason(s,catalog,removed.id)?s:{...s,[catalog]:next};
 });
 const catalogActions=catalog=>({save:next=>saveCatalog(catalog,next),deleteReason:id=>catalogDeleteReason(state,catalog,id)});
 const requestStatusEditor=role==='Manager'?<StatusAdmin title="Request status labels" statuses={requestStatuses} {...catalogActions('requestStatuses')}/>:null;
 const taskStatusEditor=role==='Manager'?<StatusAdmin title="Task status labels" statuses={statuses} {...catalogActions('statuses')}/>:null;
 const accountEditor=role==='Manager'?<LabelCatalog items={accounts} title="Account labels" itemName="account" {...catalogActions('accounts')}/>:null;
 const taskTypeEditor=role==='Manager'?<TaskTypeAdmin taskTypes={taskTypes} {...catalogActions('taskTypes')}/>:null;
 const requestOf=id=>requests.find(r=>r.id===id);
 const taskOf=id=>allTasks.find(t=>t.id===id)??deletedTasks.find(t=>t.id===id);
 const req=requestOf(record), requestEstimate=estimates[record], task=taskOf(record), defect=defects.find(d=>d.id===record);
 const defectEntries=defect?activity.filter(entry=>entry.recordId===defect.id&&entry.recordName==='Defect'):[];
 const defectLocked=defect?.status==='Closed';
 const requestTasks=req?tasks.filter(t=>t.request===req.id):[];
 const drawerTask=drawerId?tasks.find(t=>t.id===drawerId):null;
 const activeQueueIds=useMemo(()=>new Set(pmRows.flatMap(item=>item.exceptions.map(t=>t.id))),[pmRows]);
 const drawerIndex=drawerQueue.indexOf(drawerId);
 const prevException=drawerQueue.slice(0,Math.max(0,drawerIndex)).reverse().find(id=>activeQueueIds.has(id));
 const nextException=drawerQueue.slice(drawerIndex+1).find(id=>activeQueueIds.has(id));

 const requestFiles=req?workflowFiles.filter(f=>f.request===req.id&&!f.archivedAt):[];
 const requestBatches=req?batches.filter(b=>b.requestId===req.id):[];
 const filteredRequestFiles=intakeBatchFilter?requestFiles.filter(f=>f.intakeBatchId===intakeBatchFilter):requestFiles;
 const fileLimit=50;
 const requestMaxPage=Math.max(0,Math.ceil(filteredRequestFiles.length/fileLimit)-1);
 const filePage=Math.min(requestFilePage,requestMaxPage);
 const shownFiles=filteredRequestFiles.slice(filePage*fileLimit,(filePage+1)*fileLimit);
 const shownFileIds=new Set(shownFiles.map(f=>f.id));
 const requestTaskByFile=new Map();
 for(const task of requestTasks){
  if(!requestTaskByFile.has(task.fileId))requestTaskByFile.set(task.fileId,[]);
  requestTaskByFile.get(task.fileId).push(task);
 }
 const shownTasks=requestTasks.filter(t=>shownFileIds.has(t.fileId)||!t.fileId);

 const removedFiles=req?workflowFiles.filter(f=>f.request===req.id&&f.archivedAt):[];
 const activeTask=active&&taskOf(active.id);
 const elapsed=activeTask?recordedSeconds(activeTask):0;
 const taskTimerKey=(id,started)=>'task:'+profile+':'+id+':'+started;
 const breakTimerKey=id=>'break:'+profile+':'+id;
 const taskDeadline=activeTask?.due?new Date(activeTask.due).getTime():null;
 const plannedMinutes=activeTask?estimate(requestOf(activeTask.request)?.account,activeTask.type,activeTask.pages).minutes:null;
 const floating=useFloatingTimer(activeTask?{
  key:taskTimerKey(activeTask.id,active.started),title:'Task timer',name:activeTask.file,
  detail:typeLabel(activeTask.type)+' · '+activeTask.id,started:active.started,spent:activeTask.spent??0,
  deadline:taskDeadline,deadlineLabel:Number.isFinite(taskDeadline)?
   formatZoned(taskDeadline,zone,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).replace(/\s+(AM|PM)/,'$1'):'Not set',
  plannedSeconds:Number.isFinite(plannedMinutes)?Math.round(plannedMinutes*60):null,
  elapsedLabel:'Elapsed task time',pause:()=>stop(),finish:()=>stop(true),finishLabel:'Complete',
 }:activeBreak?{
  key:breakTimerKey(activeBreak.id),title:'Break timer',name:'On break',started:activeBreak.start,spent:0,
  elapsedLabel:'Elapsed break time',finish:endBreak,finishLabel:'End break',
 }:null,clock);
 const dailyBreaks=todayBreaks(breakLogs[profile]??[],now,zone,toInstant);
 const taskBlocked=(task,all=tasks)=>blockedTask(task,all,statuses);
 const stats=[['Open requests',requests.filter(r=>statusGroup(requestStatuses,r.status)!=='Complete').length,'Across all sample accounts'],['At risk',requests.filter(r=>estimates[r.id]?.risk==='At risk').length,'Needs PM attention'],['Ready to assign',tasks.filter(t=>!parents.has(t.id)&&phase(t.status)==='To-do'&&!taskBlocked(t)&&!t.person).length,'Unassigned operations'],['Defects in review',defects.filter(d=>d.status!=='Closed').length,'Awaiting a decision']];
 const editable=t=>canManage||t?.person===profile;
 function moveTask(file,source,target,placement,confirmed=false){
  if(!canManage)return;
  const timestamp=Date.now();
  const result=moveWorkflowTask(tasks,file,workflowOrders[file],source,target,placement,statuses,timers,timestamp);
  if(result.error){setWorkflowError(result.error);return;}
  if(!result.order)return;
  setWorkflowError('');
  const before=taskOf(source);
  const moved=result.tasks.find(item=>item.id===source);
  const parent=taskOf(moved.parentTask);
  if(!confirmed&&parent&&before.parentTask!==parent.id&&before.type!==parent.type){
   setDialog({kind:'confirm-task-move',file,source,target,placement,from:before.type,to:parent.type,parent:parent.id});
   return;
  }
  commit('Moved workflow task',(s,at)=>{
   const updated=moveWorkflowTask(s.tasks,file,s.workflowOrders?.[file],source,target,placement,s.statuses,Object.values(s.activeTimers),at);
   return updated.error||!updated.order?s:{...s,tasks:updated.tasks,workflowOrders:{...s.workflowOrders,[file]:updated.order}};
  },timestamp);
  if(confirmed)setDialog(null);
  setNotice(placement==='sequence'?'Task dependency saved':'Workflow position saved');
 }
 function removeDependency(id,prerequisite){
  if(!canManage)return;
  const task=tasks.find(item=>item.id===id);
  if(task?.dependsOn!==prerequisite)return;
  commit('Removed task prerequisite',(s,timestamp)=>{
   if(s.profiles[s.profile].role==='Operator')return s;
   const current=s.tasks.find(item=>item.id===id);
   if(current?.dependsOn!==prerequisite)return s;
   return {...s,tasks:s.tasks.map(item=>item===current?patchRecord(item,{dependsOn:null},timestamp):item)};
  });
  setWorkflowError('');setNotice('Prerequisite removed');
 }
 function confirmTaskDeletion(ids){
  if(!canManage)return;
  setDialog({kind:'delete-tasks',ids});
 }
 const tasksToDelete=dialog?.kind==='delete-tasks'?tasks.filter(item=>dialog.ids.includes(item.id)):[];
 function deleteWorkflowTasks(){
  if(!canManage||!tasksToDelete.length)return;
  if(tasksToDelete.some(item=>isRunning(item.id)))return;
  const ids=tasksToDelete.map(item=>item.id);
  commit(ids.length===1?'Deleted task':'Deleted selected tasks',(s,timestamp)=>
   s.profiles[s.profile].role==='Operator'?s:removeWorkflowTasks(s,ids,timestamp,profile));
  if(view==='Task'&&ids.includes(record))navigate('Request',task.request);
  else setDialog(null);
  setWorkflowError('');setNotice(ids.length===1?'Task deleted':ids.length+' tasks deleted');
 }
 function saveRelationships(changes){
  const result=updateRelationships(tasks,task.id,changes,statuses,timers,Date.now());
  if(result.error){setWorkflowError(result.error);return;}
  setWorkflowError('');
  commit('Updated workflow relationships',(s,timestamp)=>{
   const updated=updateRelationships(s.tasks,task.id,changes,s.statuses,Object.values(s.activeTimers),timestamp);
   return updated.error?s:{...s,tasks:updated.tasks};
  });
  setNotice('Relationships saved');
 }
 const taskIsParent=task&&parents.has(task.id);
 const canAddSubtask=task=>!isRunning(task.id)&&!(phase(task.status)==='Complete'&&tasks.some(
  item=>phase(item.status)!=='To-do'&&dependencyIds(item,tasks).includes(task.id)));
 function addSubtask(file,parent){
  if(!canManage||!file||file.archivedAt)return;
  if(!canAddSubtask(parent)){setNotice('Finish the active timer or downstream work before changing this workflow.');return;}
  setDialog({kind:'newtask',request:parent.request,file,parent});
 }
 function updateFile(file,action,name=''){
  if(!canManage)return;
  const nextName=name.trim();
  if(action==='rename'&&!nextName){setNotice('Enter a file name.');return;}
  const nameToCheck=action==='restore'?file.name:nextName;
  if(action!=='delete'&&workflowFiles.some(item=>item.id!==file.id&&item.request===file.request&&
    !item.archivedAt&&item.name.toLowerCase()===nameToCheck.toLowerCase())){
   setNotice('A file with that name is already on this request.');return;
  }
  if(action==='delete'&&allTasks.some(task=>task.fileId===file.id&&isRunning(task.id))){
   setNotice('Pause all running timers on this file before deleting it.');return;
  }
  const label={rename:'Renamed file',delete:'Deleted file',restore:'Restored file'}[action];
  commit(label,(s,timestamp)=>{
   const files=s.workflowFiles.map(item=>item.id!==file.id?item:patchRecord(item,
    action==='rename'?{name:nextName}:{archivedAt:action==='delete'?timestamp:null},timestamp));
   return {...s,workflowFiles:files,tasks:action==='rename'?s.tasks.map(task=>task.fileId===file.id?
    patchRecord(task,{file:nextName},timestamp):task):s.tasks};
  });
  setDialog(null);setNotice(label);
 }
 function predecessorChoices(file,parent){
  const byId=new Map(tasks.map(task=>[task.id,task]));
  function reachesParent(id,seen=new Set()){
   if(!parent||!id||seen.has(id))return false;
   if(id===parent.id)return true;
   seen.add(id);
   const item=byId.get(id);
   return item&&dependencyIds(item,tasks).some(predecessor=>reachesParent(predecessor,seen));
  }
  return tasks.filter(task=>task.fileId===file.id&&!reachesParent(task.id));
 }
 function commit(action, update, timestamp=Date.now()){
  setState(s=>{
   const result=update(s,timestamp);
   const updated=result.tasks===s.tasks?result:removeEmptyWorkflowGroups(result);
   if(updated===s)return s;
   const before=new Map(s.tasks.map(task=>[task.id,task]));
   const completed=task=>task&&statusGroup(updated.statuses,task.status)==='Complete'&&!isCancelled(task,updated.statuses);
   const next=updated.tasks===s.tasks?updated:{...updated,tasks:resolveTasks(updated.tasks,updated.statuses,timestamp).map(task=>{
    const old=before.get(task.id);
    if(completed(task)&&!completed(old))return {...task,completedAt:timestamp,completedBy:task.person};
    if(!completed(task)&&old?.completedAt)return {...task,completedAt:null,completedBy:null};
    return task;
   })};
   const rolledUp=next.tasks!==s.tasks||next.workflowFiles!==s.workflowFiles?rollUpRequestStatuses(next,timestamp,s):next;
   return withActivity(s,rolledUp,profile,timestamp,action);
  });
 }
 function updateDefect(id,fields,action='edit',label='Updated defect report'){
  commit(label,(s,timestamp)=>{
   const current=s.defects.find(item=>item.id===id);
   if(!current)return s;
   const changes=defectChanges(current,fields,{profile,role,profiles:s.profiles,requests:s.requests,tasks:s.tasks.filter(item=>!s.workflowFiles.some(file=>file.id===item.fileId&&file.archivedAt)),timestamp,teamGroups:s.teamGroups},action);
   if(!changes||!Object.keys(changes).length)return s;
   return {...s,defects:s.defects.map(item=>item===current?patchRecord(item,changes,timestamp,'assignedTo'):item)};
  });
 }
 function saveDefect(values){
  const existing=dialog.existing;
  const id=existing?.id||'DF-'+String(Math.max(87,...defects.map(d=>Number(d.id.split('-')[1])))+1).padStart(4,'0');
  if(existing){
   if(!canEditDefect(existing,profile,role))return;
   updateDefect(id,values,'edit',values.status!==existing.status&&values.status==='Closed'?'Closed defect report':'Updated defect report');
  }else{
   const ids=linkedTaskIds(values);
   const eligible=new Set(eligibleDefectTasks(values.request,tasks).map(item=>item.id));
   if(!ids.length||ids.some(id=>!eligible.has(id))){
    setNotice('Select at least one assigned task from this request.');return;
   }
   commit('Created defect report',(s,timestamp)=>({...s,defects:[{
    ...values,id,revision:1,acknowledgments:[],...defectAttribution(values.request,linkedTaskIds(values),s.requests,s.tasks,s.teamGroups),
    ...audit(timestamp,profile,Boolean(values.assignedTo)),
   },...s.defects]}));
  }
  navigate('Defect',id);setNotice('RCA report saved');
 }
 function changeProfilePreference(update){
  setState(s=>({...s,profiles:{...s.profiles,[profile]:{...s.profiles[profile],...update}}}));
 }
 function updateQualification(name,accountId,enabled){
  setState(s=>{
   if(s.profiles[s.profile].role!=='Manager'||!s.profiles[name]||
    !(s.accounts??defaultAccounts).some(account=>account.id===accountId))return s;
   const person=s.profiles[name],ids=new Set(person.qualifiedAccounts);
   if(enabled)ids.add(accountId);
   else ids.delete(accountId);
   return {...s,profiles:{...s.profiles,[name]:{...person,qualifiedAccounts:[...ids]}}};
  });
 }
 function saveTaskDueDates(ids,due,approved=false){
  if(!canManage||ids.some(id=>!tasks.some(task=>task.id===id)))return 'You need permission to edit these due dates.';
  const timestamp=Date.now();
  const result=updateTaskDueDates(tasks,ids,due,timestamp);
  if(result.error)return result.error;
  if(result.overwritten.length&&!approved){
   setDialog({kind:'confirm-due',ids,due,overwritten:result.overwritten});
   return;
  }
  commit('Updated task due dates',(s,at)=>{
   if(s.profiles[s.profile].role==='Operator')return s;
   const updated=updateTaskDueDates(s.tasks,ids,due,at);
   return updated.error?s:{...s,tasks:updated.tasks};
  },timestamp);
  setWorkflowError('');setDialog(null);setNotice('Due dates updated');
 }
 function changeTask(id,fields){
  const current=taskOf(id);
  if(!current||archivedFiles.has(current.fileId))return;
  if(Object.hasOwn(fields,'due')){
   const error=saveTaskDueDates([id],fields.due);
   if(error)setWorkflowError(error);
   return;
  }
  const typeBranch=fields.type?taskBranch(current.id,tasks):[];
  if(fields.type&&(current.parentTask||typeBranch.some(item=>item.type!==fields.type&&isRunning(item.id)))){
   setWorkflowError('Change the parent task type after pausing work in this branch.');return;
  }
  const error=fields.status&&phase(fields.status)!=='To-do'&&dependencyError(current,tasks,statuses);
  if(error){setWorkflowError(error);return;}
  if(fields.status&&phase(current.status)==='Complete'&&phase(fields.status)!=='Complete'){
   const reopened=resolveTasks(tasks.map(item=>item.id===id?{...item,status:fields.status}:item),statuses,Date.now());
   if(reopened.some(item=>phase(item.status)!=='To-do'&&taskBlocked(item,reopened)&&!taskBlocked(taskOf(item.id)))){
    setWorkflowError('This task cannot reopen while downstream work has already started.');return;
   }
  }
  setWorkflowError('');
  const action=Object.hasOwn(fields,'pages')?'Updated page count':Object.hasOwn(fields,'person')?'Changed assignee':Object.hasOwn(fields,'status')?'Changed status':'Updated task';
  commit(action,(s,timestamp)=>{
   const task=s.tasks.find(item=>item.id===id);
   if(!task||!editable(task))return s;
   if(fields.type&&!(s.taskTypes??defaultTaskTypes).some(type=>type.id===fields.type))return s;
   if(!canManage&&Object.keys(fields).some(key=>!['pages','status'].includes(key)))return s;
   if(Object.hasOwn(fields,'stage')&&(!isAudioOperation(task)||fields.stage&&!audioStages.includes(fields.stage)))return s;
   if(Object.values(s.activeTimers).some(timer=>timer.id===id)&&
      ['person','type','status'].some(key=>Object.hasOwn(fields,key)))return s;
   if(parentTaskIds(s.tasks).has(id)&&['person','status'].some(key=>Object.hasOwn(fields,key)))return s;
   if(fields.status&&(!phase(fields.status)||(taskBlocked(task,s.tasks)&&phase(fields.status)!=='To-do')))return s;
   if(!fields.type&&Object.entries(fields).every(([key,value])=>(task[key]??null)===(value??null)))return s;
   const branch=new Set(typeBranch.map(item=>item.id));
   const changed=s.tasks.map(item=>item.id===id?patchRecord(item,
    Object.hasOwn(fields,'pages')?{...fields,pagesManual:true}:fields,timestamp,'person'):
    branch.has(item.id)&&item.type!==fields.type?patchRecord(item,{type:fields.type},timestamp):item);
   const updated=fields.pages!=null?copyFirstPageCount(changed,task.fileId,id,s.workflowOrders?.[task.fileId],timestamp):changed;
   return {...s,tasks:updated};
  });
 }
 function start(task){
  if(task.person!==profile||parents.has(task.id)||phase(task.status)==='Complete')return;
  if(activeBreak){setWorkflowError('End your break before starting a task timer.');return;}
  const error=dependencyError(task,tasks,statuses);
  if(error){setWorkflowError(error);return;}
  setWorkflowError('');
  if(active){if(active.id!==task.id)setDialog({kind:'timer',target:task});return;}
  if(isRunning(task.id))return;
  const timestamp=Date.now();
  if(autoFloatTaskTimer)floating.open(taskTimerKey(task.id,timestamp),'Task timer');
  const openedWith=task.status==='Paused'?'Resumed':'Started';
  setNow(timestamp);
  commit(openedWith==='Resumed'?'Resumed timer':'Started timer',(s,started)=>{
   const current=s.tasks.find(item=>item.id===task.id);
   if(current?.person!==profile||s.activeTimers[profile]||s.activeBreaks?.[profile]||
      Object.values(s.activeTimers).some(timer=>timer.id===task.id))return s;
   return {...s,activeTimers:{...s.activeTimers,[profile]:{id:task.id,started,operator:profile,openedWith}},
    tasks:s.tasks.map(item=>item.id===task.id?patchRecord(item,{status:phase(item.status)==='In progress'&&item.status!=='Paused'?item.status:'In progress'},started):item)};
  },timestamp);
  setNotice(openedWith==='Resumed'?'Timer resumed':'Timer started');
 }
 function stop(complete=false){
  if(!active)return;
  commit(complete?'Completed task':'Paused timer',(s,endedAt)=>{
   const running=s.activeTimers[profile];
   if(!running)return s;
   const {[profile]:closed,...activeTimers}=s.activeTimers;
   const updated=s.tasks.map(t=>{
    if(t.id!==running.id)return t;
    const duration=Math.max(0,Math.floor((endedAt-running.started)/1000));
    const session={startedAt:running.started,endedAt,operator:profile,
     openedWith:running.openedWith??'Started',closedWith:complete?'Completed':'Paused'};
    return patchRecord(t,{spent:(t.spent??0)+duration,sessions:[...(t.sessions??[]),session],
     status:complete?'Complete':'Paused'},endedAt);
   });
   return {...s,activeTimers,tasks:updated};
  });
  setDialog(null);setNotice(complete?'Task completed':'Timer paused');
 }
 function saveCorrection(values,id=task?.id){
  const timestamp=Date.now();
  const check=correctTaskTime(state,id,values,profile,timestamp);
  if(check.error)return check.error;
  commit('Corrected work time',s=>correctTaskTime(s,id,values,profile,timestamp).state??s,timestamp);
  setNotice('Work time correction saved');
 }
 function bookBreak(start,end){
  const timestamp=Date.now(),id=crypto.randomUUID();
  const error=planBreak(breakPlans[profile]??[],start,end,timestamp);
  if(error)return error;
  setState(s=>{
   const plans=s.breakPlans?.[profile]??[];
   if(planBreak(plans,start,end,timestamp))return s;
   return {...s,breakPlans:{...s.breakPlans,[profile]:[...plans,{id,start,end}]}};
  });
  setNotice('Break booked');
 }
 function cancelBreak(id){
  setState(s=>{
   if(s.activeBreaks?.[profile]?.booking===id)return s;
   return {...s,breakPlans:{...s.breakPlans,[profile]:(s.breakPlans?.[profile]??[]).filter(plan=>plan.id!==id||plan.used)}};
  });
 }
 function startBreak(booking=null){
  if(active){setWorkflowError('Pause or complete your task timer before starting a break.');return;}
  if(activeBreak||booking&&!breakPlans[profile]?.some(plan=>plan.id===booking&&!plan.used))return;
  setWorkflowError('');
  const start=Date.now(),id=crypto.randomUUID();
  floating.open(breakTimerKey(id),'Break timer');
  setNow(start);
  setState(s=>{
   if(s.activeTimers[profile]||s.activeBreaks?.[profile])return s;
   if(booking&&!s.breakPlans?.[profile]?.some(plan=>plan.id===booking&&!plan.used))return s;
   return {...s,activeBreaks:{...s.activeBreaks,[profile]:{id,start,booking}}};
  });
 }
 function endBreak(){
  const end=Date.now();
  setWorkflowError('');
  setState(s=>{
   const running=s.activeBreaks?.[profile];
   if(!running)return s;
   const {[profile]:removed,...activeBreaks}=s.activeBreaks;
   const logged=[...(s.breakLogs?.[profile]??[]),{...running,end:Math.max(running.start,end)}];
   const plans=(s.breakPlans?.[profile]??[]).map(plan=>plan.id===running.booking?{...plan,used:true}:plan);
   return {...s,activeBreaks,breakLogs:{...s.breakLogs,[profile]:logged},breakPlans:{...s.breakPlans,[profile]:plans}};
  });
  setNotice('Break recorded');
 }
 const riskSummary = requests.filter(r=>estimates[r.id]?.risk==='At risk');
 const tabs = (values,selected,onSelect) => <div className="segments">{values.map(v=><button key={v} aria-pressed={selected===v} className={selected===v?'selected':''} onClick={()=>onSelect(v)}>{v}</button>)}</div>;
 function taskAction(t){
  if(active?.id===t.id)return <button onClick={()=>stop()}>Pause</button>;
  if(parents.has(t.id)||phase(t.status)==='Complete'||!editable(t))return <button onClick={()=>navigate('Task',t.id)}>View</button>;
  if(taskBlocked(t))return <button onClick={()=>view==='My work'?setDrawerId(t.id):navigate('Task',t.id)}>View blocker</button>;
  if(t.person&&t.person!==profile)return <button onClick={()=>navigate('Task',t.id)}>View</button>;
  if(!t.person)return <button onClick={()=>navigate('Task',t.id)}>View</button>;
  return <button onClick={()=>start(t)}>{t.status==='Paused'?'Resume':'Start timer'}</button>;
 }
 function suggestOperator(task){
  if(canManage&&!parents.has(task.id)&&!isRunning(task.id))setDialog({kind:'rank',task});
 }
 function fileWorkflows(files,request,parentId){
  return <FileWorkflows key={parentId??request.id} files={files} tasks={tasks.filter(item=>item.request===request.id)}
   taskDiscussionCount={id=>discussionCount('task',id)} account={request.account} parentId={parentId} openTask={id=>view==='Request'?setDrawerId(id):navigate('Task',id)} locked={isRunning}
   addTask={file=>setDialog({kind:'newtask',request:request.id,file})}
   editFile={file=>setDialog({kind:'renamefile',file})} deleteFile={file=>setDialog({kind:'deletefile',file})}
   orders={workflowOrders} deleteTasks={confirmTaskDeletion} editSelected={(ids,field)=>setDialog({kind:'bulk-edit',ids,field})}
   showError={setWorkflowError} {...{moveTask,taskTypes,typeLabel,taskStatusEditor,taskTypeEditor,removeDependency,recordedEffort,
    people,canManage,editable,changeTask,taskAction,statusBadge,statuses,date,zone,localValue,toInstant,addSubtask,canAddSubtask,suggestOperator}}/>;
 }
 function requestTable(items){
  return <div className="table-wrap"><FilterTable exportName={view==='Overview'?'recent-requests':'requests'}><thead><tr><th>Request</th><th>Account</th><th>Due</th><th>Forecast</th><th>Status</th><th>Delivery risk</th></tr></thead><tbody>{items.map(r=><tr key={r.id}><td><button className="link record" onClick={()=>navigate('Request',r.id)}>{r.title}</button><DiscussionCount count={discussionCount('request',r.id)}/><small>{r.id} · {estimates[r.id]?.fileCount??0} created / {r.files} planned</small></td><td>{accountLabel(r.account)}</td><td data-sort-value={r.due?Date.parse(r.due):undefined}>{date(r.due)}</td><td data-sort-value={estimates[r.id]?.forecast}>{date(estimates[r.id]?.forecast)}{estimates[r.id]?.provisional&&estimates[r.id].forecast!=null&&<small>Provisional</small>}</td><td>{statusBadge(r.status,requestStatuses)}</td><td>{badge(estimates[r.id]?.risk??'Unscheduled')}</td></tr>)}</tbody></FilterTable>{!items.length&&<div className="empty">No matching requests.</div>}</div>;
 }
 function taskTable(items){
  return <div className="table-wrap"><FilterTable exportName={view==='Planning'?'team-dispatch':'tasks'}><thead><tr><th>File / operation</th><th>Assignee</th><th>Due</th><th title="Estimated effort">Est.</th><th title="Recorded work time">Recorded</th><th>Status</th><th>Action</th></tr></thead><tbody>{items.map(t=>{const e=estimate(requestOf(t.request)?.account,t.type,t.pages);return <tr key={t.id}><td><button className="link record" onClick={()=>view==='My work'?setDrawerId(t.id):navigate('Task',t.id)}>{t.file}</button><DiscussionCount count={discussionCount('task',t.id)}/><small>{t.parentTask?'Subtask · ':''}{typeLabel(t.type)} · {t.id}</small></td><td>{parents.has(t.id)?'Subtasks only':canManage&&view==='Planning'?
  <WorkflowOperator task={t} {...{people,suggestOperator}} disabled={isRunning(t.id)} save={fields=>changeTask(t.id,fields)}/>:
  t.person||'Unassigned'}</td><td data-sort-value={t.due?Date.parse(t.due):undefined}>{date(t.due)}</td><td>{parents.has(t.id)?'—':formatMinutes(e.minutes)}{!parents.has(t.id)&&e.source==='Historical'&&<small>Historical</small>}</td><td className="recorded-effort">{t.workflowGroup?'—':recordedEffort(t)}</td><td>{statusBadge(t.status)}</td><td>{taskAction(t)}</td></tr>;})}</tbody></FilterTable>{!items.length&&<div className="empty">No matching tasks.</div>}</div>;
 }
 function defectTable(items){
  return <div className="table-wrap"><FilterTable exportName="defect-reports"><thead><tr>
   <th>Finding</th><th>Related request</th><th>Related tasks</th><th>Escalated operators</th><th>Severity</th><th>Status</th>
  </tr></thead><tbody>{items.map(d=><tr key={d.id}>
   <td><button className="link record" onClick={()=>navigate('Defect',d.id)}>{d.title}</button>
    <DiscussionCount count={discussionCount('defect',d.id)}/><small>{d.id}</small></td>
   <td><button className="link" onClick={()=>navigate('Request',d.request)}>{d.request}</button></td>
   <td>{linkedTaskIds(d).join(', ')||'—'}</td><td>{escalatedOperators(d).join(', ')||'—'}</td>
   <td>{badge(d.severity)}</td><td>{badge(d.status)}</td>
  </tr>)}</tbody></FilterTable>{!items.length&&<div className="empty">No findings to show.</div>}</div>;
 }
 const canNavigate=name=>name==='Batch intake'?canEditRequest(role)&&!state.labData:name==='Command center'?canEditRequest(role):name==='Productivity'?role==='Manager':
  canManage||['Requests','My work','Defects','News feed','Dashboards'].includes(name)||canSeeResources&&name==='Planning';
 const heading={'Batch intake':['Batch intake','Preview a CSV manifest before creating files or releasing work.'],'Command center':['PM Command Center','Triage delivery exceptions, inspect the work behind them, and reassign eligible tasks.'],Dashboards:['Personal dashboards','Build the reporting view you need without changing anyone else’s workspace.'],'News feed':['News feed','Find and revisit updates for your accounts.'],Productivity:['Team productivity','Review completed tasks, scheduled work, and shift utilization.'],Profile:[profile+'’s profile','Review recorded work sessions in your selected time zone.'],Teams:['Team organization','View team leads, subteams, and operator assignments.'],Reporting:['Reporting','Review request and task records saved in this workspace.'],Admin:['Admin console','Manage demo role permissions.'],Overview:['Delivery overview','Monitor commitments, available work, and quality in one place.'],Requests:['Requests','Manage project intake, effort estimates, and delivery commitments.'],Planning:['Team dispatch','Review ready work and choose an available operator.'],'My work':['My work','Review your assignments and record active work.'],Defects:['Escalations & defects','Review findings and trace them to the affected work.'],Request:[req?.title,req?.id+' · '+accountLabel(req?.account)],Task:[task?.file,task?.id+' · '+typeLabel(task?.type)],Defect:[defect?.title,defect?.id+' · Defect report']}[view];
 const visibleNewsAccounts=newsAccounts(state,accounts);
 const discussionCount=(kind,id)=>state.discussions?.[kind+':'+id]?.length??0;
 const mentionUsers=Object.entries(profiles).filter(([,person])=>person.active!==false&&person.disabled!==true).map(([name])=>name).sort();
 const discussionFor=key=>({
  entries:state.discussions?.[key]??[],
  date:historyDate,mentionUsers,
  onPost:body=>{
   const entry={id:crypto.randomUUID(),author:profile,createdAt:Date.now(),body};
   setState(current=>({...current,discussions:{...current.discussions,
    [key]:[...(current.discussions?.[key]??[]),entry],
   }}));
  },
 });
 const discussionKey=view==='Request'&&req?'request:'+req.id:view==='Task'&&task?'task:'+task.id:
  view==='Defect'&&defect?'defect:'+defect.id:null;
 const newsProps={
  updates:(state.newsUpdates??sampleNews).filter(update=>visibleNewsAccounts.has(update.account))
   .sort((a,b)=>b.publishedAt-a.publishedAt),
  accounts:accounts.filter(account=>visibleNewsAccounts.has(account.id)),
  discussionFor:id=>discussionFor('announcement:'+id), postedDate:value=>formatPostedDate(value,zone),
  receipts:state.newsReceipts??[],user:profile,date:historyDate,canPublish:role==='Manager',
  acknowledge:id=>{
   const timestamp=Date.now();
   setState(current=>acknowledgeNews(current,current.accounts??defaultAccounts,id,timestamp));
   setNotice('Update acknowledged');
  },
  publish:fields=>{
   const timestamp=Date.now(),id=crypto.randomUUID();
   setState(current=>publishNews(current,current.accounts??defaultAccounts,fields,id,timestamp));
   setNotice('Account update published');
  },
 };
 const relatedRequest=req??requestOf(task?.request??defect?.request);
 const trail=[['Workspace',homeFor(role),'']];
 if(relatedRequest){
  trail.push(['Requests','Requests','']);
  trail.push([relatedRequest.title,'Request',relatedRequest.id]);
  const currentTask=task??taskOf(defect?.task);
  const chain=[],seen=new Set();
  for(let step=currentTask;step&&!seen.has(step.id);step=taskOf(step.parentTask)){
   seen.add(step.id);chain.unshift([typeLabel(step.type)+' · '+step.id,'Task',step.id]);
  }
  trail.push(...chain);
 }
 if((!relatedRequest&&view!=='Overview')||view==='Defect')trail.push([view,view,record]);
 const brand=<div className="brand"><span className="logo" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 6h14M5 12h9M5 18h5"/><circle cx="18" cy="17" r="2.5"/></svg></span>
  <span className="sidebar-brand-label">Production<small>Localization tracker</small></span></div>;
 const navigation=<>
 <nav className="workspace-nav" aria-label="Main navigation">{groups.map(([label,items])=>{
  const visible=items.filter(canNavigate);
  if(!visible.length)return null;
  return <div className="workspace-nav-group" key={label}>
   <p className="workspace-nav-label">{label}</p>
   {visible.map(name=>{
    const active=view===name||view==='Request'&&name==='Requests'||view==='Task'&&name===(role==='Operator'?'My work':'Requests')||view==='Defect'&&name==='Defects';
    return <button key={name} className={active?'current':undefined} aria-label={name} title={sidebarMode==='rail'?name:undefined} aria-current={active?'page':undefined} onClick={()=>navigate(name)}>
     <SidebarIcon name={navIcons[name]}/><span className="sidebar-nav-text">{name}</span>
    </button>;
   })}
  </div>;
 })}</nav>
 <div className="sidebar-bottom">{role==='Manager'&&<button className="sidebar-link" aria-label="Admin console" title={sidebarMode==='rail'?'Admin console':undefined} aria-current={view==='Admin'?'page':undefined} onClick={()=>navigate('Admin')}><SidebarIcon name="admin"/><span className="sidebar-nav-text">Admin console</span></button>}
 <button className="account" aria-current={view==='Profile'?'page':undefined} onClick={()=>navigate('Profile')} aria-label={'Open '+profile+'’s profile'} title={sidebarMode==='rail'?'Open '+profile+'’s profile':undefined}><span className="avatar" aria-hidden="true">{profile[0]}</span><span className="sidebar-account-label"><strong>{profile}</strong><small>{role} · Demo</small></span></button></div>
 </>;
 return <div className="app">
 <aside className="sidebar sidebar-desktop" data-mode={sidebarMode} aria-label="Workspace sidebar" {...sidebarEvents}>
  {brand}
  <button type="button" className="sidebar-pin" aria-label={pinned?'Collapse sidebar':'Pin sidebar open'}
   title={pinned?'Collapse sidebar':'Pin sidebar open'} onClick={toggleSidebar}>
   <Icon name={pinned?'chevron-left':'chevron-right'} size={18}/>
   <span className="sidebar-nav-text">{pinned?'Collapse sidebar':'Pin sidebar open'}</span>
  </button>
  {navigation}
 </aside>
 <div className="mobile-navigation-bar">
  {brand}
  <button type="button" className="mobile-navigation-toggle" aria-controls="mobile-navigation"
   aria-expanded={mobileMenuOpen} onClick={event=>{
    event.currentTarget.focus();
    mobileNavigation.current.showModal();
    mobileNavigationClose.current.focus();
    setMobileMenuOpen(true);
   }}>
   <Icon name="menu" size={19}/>Menu
  </button>
 </div>
 <dialog id="mobile-navigation" ref={mobileNavigation} className="mobile-navigation" aria-label="Workspace navigation"
  onClose={()=>setMobileMenuOpen(false)}
  onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close();}}>
  <div className="sidebar">
   <div className="mobile-navigation-heading">{brand}
    <button type="button" className="mobile-navigation-toggle" aria-label="Close navigation"
     ref={mobileNavigationClose} onClick={()=>mobileNavigation.current.close()}><Icon name="x" size={20}/></button>
   </div>
   {navigation}
  </div>
 </dialog>
 <div className="body">
 <header className="top"><nav className="crumb" aria-label="Breadcrumb"><ol>{trail.map(([label,page,id],index)=>
  <li key={page+id}>{index===trail.length-1?<span aria-current="page">{label}</span>:
   <button type="button" className="link" onClick={()=>navigate(page,id)}>{label}</button>}</li>)}</ol></nav><div className="controls"><span className="demo-tag review-preview-tag">Design review · Sample data</span><label>Profile <select value={profile} onChange={e=>{
 const name=e.target.value;setDialog(null);setState(s=>({...s,profile:name}));
 navigate(homeFor(profiles[name].role));
 }}>{Object.keys(demoProfiles).map(name=><option key={name}>{name}</option>)}</select></label>
 <label>Role <select value={role} onChange={e=>{const r=e.target.value;setDialog(null);changeProfilePreference({role:r});navigate(homeFor(r));}}>{timelineRoles.map(x=><option key={x}>{x}</option>)}</select></label><label>Time zone <select value={zone} onChange={e=>changeProfilePreference({zone:e.target.value})}>{Object.keys(zones).map(z=><option key={z} value={z}>{zoneCode(z,now)}</option>)}</select></label></div></header>
 <main>
 {state.labData&&view!=='Command center'&&<div className="pm-lab-return"><span>Practice data · changes aren’t saved</span><button onClick={()=>navigate('Command center')}>Return to command center</button></div>}
 {dialog?.kind==='defect'?<>
  <div className="heading"><div><h1>{dialog.existing?'Edit RCA report':'New RCA report'}</h1></div></div>
  <DefectForm key={dialog.existing?.id||'new'} requests={requests} tasks={tasks} config={dialog}
   save={saveDefect} {...{reviewers,canReview,typeLabel,accountLabel,teamGroups}} cancel={()=>setDialog(null)}/>
 </>:<>
 {['Request','Task','Defect'].includes(view)&&<button className="link back" onClick={()=>navigate(view==='Request'?'Requests':view==='Task'?(task?.parentTask?'Task':role==='Operator'?'My work':'Request'):'Defects',task?.parentTask||task?.request)}>‹ Back</button>}
 {view!=='Batch intake'&&<div className={view==='Request'?'heading review-project-heading':'heading'}><div>{view==='Request'&&req&&<span className="review-kicker">{req.id} · {accountLabel(req.account)}</span>}<h1>{heading?.[0]}</h1>
 {view==='Request'&&req&&<div className="request-heading-status">
  <div><small>Request status</small>{canManage?<StatusPicker label="Request status"
   statuses={requestStatuses} value={req.status}
   editor={requestStatusEditor} editLabel="Edit request status labels"
   onChange={status=>commit('Changed request status',(s,timestamp)=>({...s,requests:s.requests.map(r=>r.id===req.id?patchRecord(r,{status},timestamp):r)}))}/>:statusBadge(req.status,requestStatuses)}</div>
  <div><small>Estimated project completion</small><span className="completion-status">{badge(requestEstimate.risk)} {requestEstimate.forecast!=null&&<strong>{date(requestEstimate.forecast)}</strong>}</span>
   {requestEstimate.reason?<small>{requestEstimate.reason}</small>:requestEstimate.provisional?<small>Provisional · unassigned work uses qualified team members’ shifts.</small>:null}
   {requestEstimate.unsizedFiles>0&&<small>{requestEstimate.unsizedFiles} created file(s) have no active or completed tasks.</small>}
  </div>
 </div>}
 {view!=='Request'&&<p>{heading?.[1]}</p>}</div>{(['Command center','Overview','Requests'].includes(view)&&canEditRequest(role))&&<button className="primary" onClick={()=>setDialog({kind:'request'})}><Icon name="plus"/> New request</button>}{view==='Request'&&req&&canEditRequest(role)&&<button onClick={()=>setDialog({kind:'edit-request',id:req.id})}>Edit request</button>}{view==='Defects'&&<button className="primary" onClick={()=>setDialog({kind:'defect'})}><Icon name="plus"/> New report</button>}</div>}
 {workflowError&&<div className="workflow-error" role="alert"><span>{workflowError}</span><button aria-label="Dismiss error" onClick={()=>setWorkflowError('')}>Dismiss</button></div>}
 {activeTask&&<div className="timer review-active-timer"><div>{badge('In progress')} <button className="link" onClick={()=>navigate('Task',activeTask.id)}>{activeTask.file} · {typeLabel(activeTask.type)}</button></div>
 <div><strong>{clock(elapsed)}</strong>
  {floating.control}
  <button onClick={()=>stop()}>Pause</button><button className="primary" onClick={()=>stop(true)}>Complete</button>
 </div></div>}
 {activeBreak&&view!=='My work'&&<div className="timer"><div>{badge('On break')}</div>
  <div><strong>{clock(Math.max(0,Math.floor((now-activeBreak.start)/1000)))}</strong>{floating.control}<button onClick={endBreak}>End break</button></div>
 </div>}
 {floating.card}
 {view==='My work'&&<NewsFeed key={profile+'-landing'} {...newsProps} landing openArchive={()=>navigate('News feed')}/>}
 {view==='News feed'&&<NewsFeed key={profile+'-archive'} {...newsProps}/>}
 {view==='Overview'&&<>
 <div className="panel-header overview-export">
  <button type="button" onClick={()=>downloadCsv('delivery-overview',['Metric','Count'],stats.map(([label,value])=>[label,value]))}>Export delivery summary CSV</button>
 </div>
 <div className="metrics" aria-label="Delivery summary">{stats.map(([label,value,detail],index)=>
  <button type="button" className="metric" key={label} onClick={()=>navigate(['Requests','Requests','Planning','Defects'][index])}>
   <span className="metric-top">{label}</span><strong>{value}</strong><small>{detail}</small>
  </button>
 )}</div>
 <div className="overview-grid overview-priority">
  <section className="panel attention"><div className="panel-header"><h2>Needs attention</h2></div>
   {riskSummary.map(r=><div className="attention-item" key={r.id}><div>
    <button className="link record" onClick={()=>navigate('Request',r.id)}>{r.title}</button><DiscussionCount count={discussionCount('request',r.id)}/>
    <small>{r.id} · Due {date(r.due)}</small>
   </div>{badge('At risk')}</div>)}
   {stats[2][1]>0&&<div className="attention-item"><div><button className="link record" onClick={()=>navigate('Planning')}>Unassigned work</button>
    <small>{stats[2][1]} ready to assign</small></div>{badge('Ready')}</div>}
   {stats[3][1]>0&&<div className="attention-item"><div><button className="link record" onClick={()=>navigate('Defects')}>Defect review queue</button>
    <small>{stats[3][1]} open findings</small></div>{badge('Under review')}</div>}
   {!riskSummary.length&&!stats[2][1]&&!stats[3][1]&&<p className="empty">No items need attention.</p>}
  </section>
  <NewsFeed key={profile+'-landing'} {...newsProps} landing openArchive={()=>navigate('News feed')}/>
 </div>
 <section className="panel"><div className="panel-header"><h2>Recent requests</h2><button onClick={()=>navigate('Requests')}>View all requests</button></div>{requestTable(requests.slice(0,4))}</section>
 <section className="panel chart overview-quality"><div className="panel-header"><div><h2>Quality trend</h2><p>Confirmed defects per 100 inspected pages</p></div><button type="button" onClick={()=>downloadCsv('sample-quality-trend',['Week','Sample defects per 100 inspected pages'],
  [1.2,.9,.7,.6].map((value,index)=>[index+1,value]))}>Export CSV</button></div><div className="bars" aria-label="Example quality trend: 1.2, 0.9, 0.7, 0.6"><div className="chart-grid"/>{[1.2,.9,.7,.6].map((v,i)=><div className="bar-column" key={i}><div style={{height:(v/1.2)*86+'%'}} className="chart-bar"><span>{v.toFixed(1)}</span></div><small>Week {i+1}</small></div>)}</div></section></>}

 {view==='Productivity'&&role==='Manager'&&<Productivity workPlan={workPlan} tasks={allTasks} shifts={{...shiftDefaults,...shifts}} {...{timers,statuses,now,teamGroups,profiles,zone,toInstant,navigate,typeLabel,archivedFiles,timeOff,breakPlans,breakLogs,activeBreaks}}/>}
 {view==='Dashboards'&&<>
  {canManage&&<div className="am-entry-tabs" aria-label="Dashboard views">
   <button type="button" aria-pressed={dashboardPane==='personal'} onClick={()=>setDashboardPane('personal')}>Personal dashboards</button>
   <button type="button" aria-pressed={dashboardPane==='studio'} onClick={()=>setDashboardPane('studio')}>Widget Studio</button>
   <button type="button" aria-pressed={dashboardPane==='audio'} onClick={()=>setDashboardPane('audio')}>Audio Manager</button>
  </div>}
  {canManage&&dashboardPane==='studio'?<WidgetStudio {...{profile,role,requests,tasks,defects,taskTypes,statuses,requestStatuses,teamGroups,zone,estimates,navigate,now}} files={workflowFiles} blockedTask={blockedTask} accessLevel={profiles[profile].accessLevel}/>:
   canManage&&dashboardPane==='audio'?<AudioManager {...{profile,role,requests,tasks,defects,taskTypes,statuses,teamGroups,zone,typeLabel,accountLabel,navigate,now}} isBlocked={blockedTask}/>:
    <PersonalDashboard key={profile} {...{profile,role,requests,tasks,taskTypes,teamGroups,zone,people,typeLabel,accountLabel,navigate,estimates}} taskStatuses={statuses}/>}
 </>}
 {view==='Reporting'&&canManage&&<Reporting {...{discussionCount}} taskStatuses={statuses} requests={requests.map(request=>({...request,initialMinutes:estimates[request.id]?.missing?null:estimates[request.id]?.effort}))} {...{tasks,requestStatuses,taskTypes,people,typeLabel,date,zone,navigate,teamGroups,accountLabel}}/>}
 {(view==='Reporting'&&canManage||view==='Overview'&&role==='Manager')&&<DefectPerformance records={defects} profiles={profiles} groups={teamGroups} {...{accountLabel,zone}}/>}
 {view==='Batch intake'&&canEditRequest(role)&&!state.labData&&<ManifestIntake key={profile} requests={requests.filter(r=>!r.archivedAt&&statusGroup(requestStatuses,r.status)!=='Complete')} {...{batches,previewManifest,commitManifest}} onOpenRequest={id=>navigate('Request',id)}/>}
 {view==='Command center'&&canEditRequest(role)&&<PMCommand key={profile+':'+!!state.labData}
  {...{profile,zone,date,accountLabel,typeLabel,now}} rows={pmRows} onOpenRequest={id=>navigate('Request',id)} onOpenTask={openQueueTask}
  assignees={people.filter(p=>profiles[p].active!==false&&profiles[p].disabled!==true)}
  planBulk={previewPMBulk} onApplyBulk={applyPMBulk} loadLab={toggleQueueLab} labActive={!!state.labData}/>}
 {view==='Requests'&&<section className="panel">{requestTable(requests)}</section>}
 {view==='Request'&&req&&<><section className="panel summary review-project-facts"><div><small>Account</small>{canManage?<AccountPicker
  value={req.account} accounts={accounts} editor={accountEditor} onChange={account=>{
   if(account===req.account)return;
   commit('Changed request account',(s,timestamp)=>({...s,requests:s.requests.map(item=>item.id===req.id?patchRecord(item,
    {account,initialMinutes:null,forecast:null,risk:'Unscheduled'},timestamp):item)}));
  }}/>:<strong>{accountLabel(req.account)}</strong>}</div><div><small>Project owner</small>{canManage?<select aria-label="Project owner" value={req.owner||''} onChange={e=>{
 const owner=e.target.value;
 commit('Changed project owner',(s,timestamp)=>({...s,requests:s.requests.map(r=>r.id===req.id?patchRecord(r,{owner},timestamp,'owner'):r)}));
 }}><option value="">Unassigned</option>{people.map(person=><option key={person}>{person}</option>)}</select>:<strong>{req.owner||'Unassigned'}</strong>}</div><div><small>Committed due date</small><strong>{date(req.due)}</strong></div><div><small>{requestEstimate.remainingMissing?'Known remaining effort':'Estimated remaining effort'}</small><strong>{requestEstimate.taskCount?formatMinutes(requestEstimate.remainingEffort):'—'}</strong>
  <small>{requestEstimate.fileCount} created files · {requestEstimate.taskCount} tasks{requestEstimate.missing>0?' · '+requestEstimate.missing+' without estimates':''}</small></div></section>
 <div className="review-sectionbar">
 {['Tasks','Files & workflows','Kanban view','Escalations & defects',...(canSeeActivity?['Activity log']:[])].map((key,i)=><button aria-pressed={key===projectTab} className={key===projectTab?'primary':undefined} key={key} onClick={()=>setProjectTab(key)}>{['Workspace views','File setup','File board','Escalations & defects','Activity log'][i]}</button>)}
 {projectTab==='Escalations & defects'&&<button onClick={()=>setDialog({kind:'defect',request:req.id})}>New report</button>}
 {canManage&&['Tasks','Files & workflows','Kanban view'].includes(projectTab)&&<button className="primary" onClick={()=>setDialog({kind:'newfile',request:req.id})}><Icon name="plus"/> Add file</button>}
 </div>
 {projectTab==='Activity log'&&canSeeActivity&&<ActivityLog key={req.id} entries={activity.filter(entry=>entry.requestIds.includes(req.id))} date={historyDate}/>}
 {projectTab==='Escalations & defects'&&<section className="panel">{defectTable(defects.filter(d=>d.request===req.id))}</section>}
 {['Tasks','Files & workflows','Kanban view'].includes(projectTab)&&(requestFiles.length>fileLimit||requestBatches.length>0)&&<div className="panel panel-header filters">
  {requestBatches.length>0&&<label>Batch <select aria-label="Filter files by intake batch" value={intakeBatchFilter} onChange={e=>{setIntakeBatchFilter(e.target.value);setRequestFilePage(0);}}><option value="">All files</option>{requestBatches.map(b=><option key={b.id} value={b.id}>{b.label} ({b.counts.accepted} accepted)</option>)}</select></label>}
  <span>{shownFiles.length?filePage*fileLimit+1:0}–{filePage*fileLimit+shownFiles.length} of {filteredRequestFiles.length} files</span>
  <button disabled={filePage===0} onClick={()=>setRequestFilePage(filePage-1)}>Previous files</button>
  <button disabled={filePage===requestMaxPage} onClick={()=>setRequestFilePage(filePage+1)}>Next files</button>
 </div>}
 {projectTab==='Kanban view'&&<FileKanban files={shownFiles} tasks={shownTasks} statuses={statuses}
  openFile={id=>{setFileFocus(id);setProjectTab('Files & workflows');}}/>}
 {projectTab==='Tasks'&&<RequestWorkspace key={profile+':'+req.id} request={req} files={shownFiles} profile={profile}
  tasks={shownFiles.flatMap(file=>workflowOrder(requestTaskByFile.get(file.id)??[],workflowOrders[file.id]??[])).concat(shownTasks.filter(t=>!t.fileId))}
  {...{phase,statusBadge,typeLabel,date,now}} blocked={taskBlocked} openTask={setDrawerId}
  actions={<button onClick={()=>setProjectTab('Files & workflows')}>Manage files & workflow</button>}/>}
 {projectTab==='Files & workflows'&&fileWorkflows(shownFiles,req)}
 {canManage&&['Tasks','Files & workflows'].includes(projectTab)&&removedFiles.length>0&&
  <details className="panel removed-files"><summary>Deleted files ({removedFiles.length})</summary>
   {removedFiles.map(file=><div key={file.id}><span>{file.name}</span><button onClick={()=>updateFile(file,'restore')}>Restore</button></div>)}
  </details>}
 <Metadata record={req} date={historyDate}/></>}
 {view==='Planning'&&canManage&&<>
 {canSeeResources&&<div className="planning-tabs">{tabs(['Dispatch','Team resources'],projectTab==='Team resources'?'Team resources':'Dispatch',setProjectTab)}</div>}
 {projectTab==='Team resources'&&canSeeResources ?
  <ResourceTimeline workPlan={workPlan} active={timers} {...{tasks,now,zone,date,navigate,toInstant,statuses,typeLabel}} groups={teamGroups}/> :
  <section className="panel">{taskTable(tasks.filter(t=>!parents.has(t.id)&&phase(t.status)==='To-do'&&!taskBlocked(t)))}</section>}
 </>}
 {view==='Planning'&&!canManage&&canSeeResources&&<ResourceTimeline workPlan={workPlan} active={timers} {...{tasks,now,zone,date,navigate,toInstant,statuses,typeLabel}} groups={teamGroups}/>}
 {view==='Profile'&&<>
  <section className="panel">
   <div className="panel-header"><h2>Account qualifications</h2></div>
   <div className="panel-header qualification-labels">
    {accounts.filter(account=>qualifiedAccounts.includes(account.id)).map(account=><span key={account.id}>{badge(account.label)}</span>)}
    {!accounts.some(account=>qualifiedAccounts.includes(account.id))&&<span className="muted">No account qualifications.</span>}
   </div>
  </section>
  <section className="panel"><div className="panel-header"><h2>Timer preferences</h2></div>
   <label className="timer-preference"><input type="checkbox" checked={autoFloatTaskTimer}
    onChange={event=>changeProfilePreference({autoFloatTaskTimer:event.target.checked})}/>
    <span><strong>Automatically open the floating task timer</strong><small>Break timers always open when you start a break.</small></span>
   </label>
  </section>
  <section className="panel break-section"><TodayBreaks {...{dailyBreaks,date,clock}} expanded/></section>
  <ResourceTimeline key={profile} workPlan={workPlan} person={profile} active={timers} {...{tasks,now,zone,date,navigate,toInstant,statuses,typeLabel}} groups={teamGroups}/>
 </>}
 {view==='Teams'&&canManage&&<>
 {role==='Manager'&&<section className="panel">
  <div className="panel-header"><h2>Account qualifications</h2></div>
  <div className="panel-header filters qualification-labels">
   <label>Team member <select value={qualificationPerson} onChange={event=>setQualificationPerson(event.target.value)}>
    {people.map(name=><option key={name}>{name}</option>)}
   </select></label>
   <label>Add qualification <select value="" onChange={event=>updateQualification(qualificationPerson,event.target.value,true)}>
    <option value="">Select an account</option>
    {accounts.filter(account=>!profiles[qualificationPerson].qualifiedAccounts.includes(account.id))
     .map(account=><option key={account.id} value={account.id}>{account.label}</option>)}
   </select></label>
   {accounts.filter(account=>profiles[qualificationPerson].qualifiedAccounts.includes(account.id)).map(account=>
    <button key={account.id} type="button" className="secondary" aria-label={'Remove '+account.label+' qualification'}
     onClick={()=>updateQualification(qualificationPerson,account.id,false)}>{account.label} ×</button>)}
  </div>
 </section>}
 {shiftEditors.length>0&&<ShiftSettings people={shiftEditors} profiles={profiles} timeOff={timeOff} viewerZone={zone}
  updateTimeOff={(name,change)=>{
   if(!shiftEditors.includes(name))return;
   setState(s=>({...s,timeOff:{...s.timeOff,[name]:change(s.timeOff?.[name]??[])}}));
  }} shifts={{...shiftDefaults,...shifts}} save={(name,shift)=>{
  if(!shiftEditors.includes(name))return;
  setState(s=>({...s,shifts:{...s.shifts,[name]:shift}}));setNotice('Shift saved');
 }}/>}
 <TeamOrg groups={teamGroups} profiles={profiles} editable={role==='Manager'}
  save={change=>setState(s=>s.profiles[s.profile].role==='Manager'?{...s,teamGroups:change(s.teamGroups??defaultTeamGroups)}:s)}/></>}
 {view==='Admin'&&role==='Manager'&&<>
 <div className="admin-grid">{requestStatusEditor}{taskStatusEditor}{accountEditor}{taskTypeEditor}</div>
 <div className="admin-grid">
 <TimelineAdmin access={timelineAccess} onChange={(name,enabled)=>setState(s=>({...s,timelineAccess:{...s.timelineAccess,[name]:enabled}}))}/>
 <TimelineAdmin title="Work time correction access" description="Choose which roles can add or correct backdated task work sessions."
  access={correctionAccess} onChange={(name,enabled)=>setState(s=>({...s,correctionAccess:{...correctionAccess,[name]:enabled}}))}/>
 <TimelineAdmin title="Activity log access" description="Choose which demo roles can review changes on requests and tasks."
  access={activityAccess} onChange={(name,enabled)=>setState(s=>({...s,activityAccess:{...s.activityAccess,[name]:enabled}}))}/>
 </div></>}
 {view==='My work'&&<><Breaks plans={breakPlans[profile]??[]} running={activeBreak} floatControl={activeBreak&&floating.control} dailyBreaks={dailyBreaks}
  {...{zone,toInstant,date,now,clock}} book={bookBreak} start={startBreak} end={endBreak} remove={cancelBreak}/>
 <section className="panel"><div className="review-queue-head"><h2>Work queue</h2><p className="review-scope-help">Your assignments, with ready and blocked work separated.</p></div>
 <div className="panel-header filters">{tabs(['Open','Ready','In progress','Blocked','Complete'],queue,setQueue)}{tabs(['Table','Cards'],mode,setMode)}</div>
 {(()=>{const bucket=t=>phase(t.status)==='Complete'?'Complete':taskBlocked(t)?'Blocked':phase(t.status)==='In progress'?'In progress':'Ready';
 const items=tasks.filter(t=>!parents.has(t.id)&&!t.workflowGroup&&!isCancelled(t,statuses)&&t.person===profile&&(queue==='Open'?bucket(t)!=='Complete':bucket(t)===queue));
 return mode==='Table'?taskTable(items):<div className="task-cards">{items.map(t=><article key={t.id}><small>{typeLabel(t.type)} · {t.request}</small><button className="link record" onClick={()=>setDrawerId(t.id)}>{t.file}</button><DiscussionCount count={discussionCount('task',t.id)}/>{bucket(t)==='Blocked'?<span className="review-pill blocked">Blocked</span>:statusBadge(t.status)}<p>{date(t.due)}</p>{taskAction(t)}</article>)}{!items.length&&<p className="empty">No matching tasks.</p>}</div>;})()}</section></>}

 {view==='Task'&&task&&(task.deletedAt!=null||archivedFiles.has(task.fileId))&&<section className="panel"><p className="note">{task.deletedAt!=null?'This task was deleted.':'This task belongs to a deleted file.'}</p>
  <button className="link" onClick={()=>navigate('Request',task.request)}>Open related request</button></section>}
 {view==='Task'&&task&&task.deletedAt==null&&!archivedFiles.has(task.fileId)&&<><section className="panel details"><div className="panel-header"><div>{(taskIsParent||!editable(task))&&statusBadge(task.status)} <button className="link" onClick={()=>navigate('Request',task.request)}>{task.request}</button></div><div className="workflow-actions">{taskAction(task)}{canManage&&<WorkflowIconAction icon="trash" danger label={'Delete task '+task.id} onClick={()=>confirmTaskDeletion([task.id])}/>}</div></div>
 <div className="properties"><div><small>Account</small><strong>{accountLabel(requestOf(task.request)?.account)}</strong></div><div><small>Assignee</small>{taskIsParent?<strong>Subtasks only</strong>:canManage?<WorkflowOperator {...{task,people,suggestOperator}} label="Task assignee"
  disabled={isRunning(task.id)} save={fields=>changeTask(task.id,fields)}/>:<strong>{task.person||'Unassigned'}</strong>}</div><div><small>Due</small>{canManage?<InlineDue task={task} zone={zone} showError={setWorkflowError} localValue={localValue} toInstant={toInstant} save={fields=>changeTask(task.id,fields)}/>:<strong>{date(task.due)}</strong>}</div>
 {canManage&&<div><small>Task type</small>{task.parentTask?<strong>{typeLabel(task.type)}</strong>:<TaskTypePicker value={task.type} taskTypes={taskTypes} editor={taskTypeEditor} disabled={isRunning(task.id)} onChange={type=>changeTask(task.id,{type})}/>}</div>}
 {!taskIsParent&&editable(task)&&<div><small>Status</small><TaskStatus task={task} statuses={statuses} locked={isRunning(task.id)} blocked={taskBlocked(task)} editor={taskStatusEditor} save={fields=>changeTask(task.id,fields)}/></div>}
 {isAudioOperation(task)&&!taskIsParent&&<div><small>Audio stage</small>{canManage?<select aria-label="Audio task stage" value={task.stage||''} onChange={e=>changeTask(task.id,{stage:e.target.value||null})}><option value="">Not specified</option>{audioStages.map(stage=><option key={stage}>{stage}</option>)}</select>:<strong>{task.stage||'Not specified'}</strong>}</div>}
 {taskIsParent&&<div><small>Progress</small><strong>{tasks.filter(t=>t.parentTask===task.id&&phase(t.status)==='Complete').length} of {tasks.filter(t=>t.parentTask===task.id).length} subtasks complete</strong></div>}<div><small>Recorded effort</small><strong>{recordedEffort(task)}</strong></div></div>
 <TaskFields key={task.id+':'+task.pages} task={task} account={requestOf(task.request)?.account} editable={editable(task)} save={pages=>{changeTask(task.id,{pages});setNotice('Page count saved');}}/>
 {canManage&&<ScheduleFields key={task.id} task={task} zone={zone} save={fields=>{
  changeTask(task.id,fields);setNotice('Schedule saved');
 }}/>}
 {task.parentTask&&<div className="note">Parent task <button className="link" onClick={()=>navigate('Task',task.parentTask)}>{task.parentTask}</button></div>}
 {task.dependsOn&&<div className="note">Depends on <button className="link" onClick={()=>navigate('Task',task.dependsOn)}>{task.dependsOn}</button></div>}</section>
 {canManage&&<TaskRelationships key={[task.id,task.fileId,task.parentTask,task.dependsOn,...tasks.filter(item=>item.parentTask===task.id).map(item=>item.id)].join(':')} task={task} typeLabel={typeLabel} tasks={tasks.filter(item=>item.request===task.request)}
  files={workflowFiles.filter(file=>file.request===task.request&&!file.archivedAt)} save={saveRelationships}/>}
 <Metadata record={task} date={historyDate}/>
 {canSeeActivity&&<details className="task-activity"><summary>Activity log</summary>
  <ActivityLog key={task.id} entries={activity.filter(entry=>entry.taskIds.includes(task.id))} date={historyDate}/>
 </details>}
 <SessionList task={task} active={timers} date={historyDate} clock={clock} now={now}>
  {correctionAccess[role]&&!taskIsParent&&<CorrectTime key={task.id} {...{task,people,zone,toInstant,localValue}}
   running={timers.find(timer=>timer.id===task.id)} date={historyDate} save={saveCorrection}/>}
 </SessionList>
 {(canManage||taskIsParent)&&<section className="panel"><div className="panel-header"><h2>Subtasks</h2>{canManage&&<WorkflowIconAction icon="plus" label={'Add subtask to '+task.id} disabled={!canAddSubtask(task)}
  onClick={()=>addSubtask(workflowFiles.find(file=>file.id===task.fileId),task)}/>}</div>
  {fileWorkflows(workflowFiles.filter(file=>file.id===task.fileId),requestOf(task.request),task.id)}</section>}
 <section className="panel"><div className="panel-header"><h2>Related defects</h2><button onClick={()=>setDialog({kind:'defect',request:task.request,task:task.id})}>New report</button></div>{defectTable(defects.filter(d=>d.task===task.id||d.relatedTasks?.includes(task.id)))}</section></>}
 {view==='Defects'&&<section className="panel">{defectTable(defects)}</section>}
 {view==='Defect'&&defect&&<>
  <section className="panel rca-record">
   <div className="panel-header"><div>{badge(defect.severity)} {defectLocked&&<span className="badge gray">Locked</span>}</div>
    {defectLocked?role==='Manager'&&<button onClick={()=>updateDefect(defect.id,{},'reopen','Reopened defect report')}>Reopen report</button>:
     canEditDefect(defect,profile,role)&&<button onClick={()=>setDialog({kind:'defect',existing:defect})}>Edit report</button>}</div>
   <div className="properties">
    <div><small>Assigned to</small><ReviewSelect label="Assigned to" values={[...new Set([...reviewers,defect.assignedTo].filter(Boolean))]}
     value={defect.assignedTo} placeholder="Unassigned" disabled={defectLocked||!canReview}
     onChange={assignedTo=>updateDefect(defect.id,{assignedTo},'edit','Changed RCA assignee')}/></div>
    <div><small>Reviewed by</small><ReviewSelect label="Reviewed by" values={[...new Set([...reviewers,defect.reviewedBy].filter(Boolean))]}
     value={defect.reviewedBy} placeholder="Not reviewed" disabled={defectLocked||!canReview}
     onChange={reviewedBy=>updateDefect(defect.id,{reviewedBy},'edit','Changed RCA reviewer')}/></div>
    <div><small>Status</small><ReviewSelect label="RCA status" className={'status-picker '+palette[defect.status]} optionColors={palette} values={defectStatuses} value={defect.status} disabled={defectLocked||!canReview}
     onChange={status=>updateDefect(defect.id,{status},'edit',status==='Closed'?'Closed defect report':'Changed RCA status')}/></div>
    <div><small>Severity</small><ReviewSelect label="RCA severity" values={defectSeverities} value={defect.severity} disabled={defectLocked||!canReview}
     onChange={severity=>updateDefect(defect.id,{severity},'edit','Changed RCA severity')}/></div>
   </div>
   <div className="properties rca-related">
    <div><small>Related request</small><button className="link" onClick={()=>navigate('Request',defect.request)}>{requestOf(defect.request)?.title||defect.request}</button></div>
    <div><small>Related tasks</small>{linkedTaskIds(defect).map(id=>{
     const item=taskOf(id);
     const label=item?[item.file,typeLabel(item.type),id].join(' · '):id;
     return item&&tasks.includes(item)?<button className="link" key={id} onClick={()=>navigate('Task',id)}>{label}</button>:
      <strong key={id}>{label}</strong>;
    })}{!linkedTaskIds(defect).length&&<strong>—</strong>}</div>
    <div><small>Escalated operators</small><strong>{escalatedOperators(defect).join(', ')||'—'}</strong></div>
    <div><small>Teams</small><strong>{[...new Set(defect.taskAttributions.map(item=>item.team).filter(Boolean))].join(', ')||'—'}</strong></div>
    <div><small>Account</small><strong>{accountLabel(defect.account)||'—'}</strong></div>
   </div>
  </section>
  <div className="rca-layout">
   <div>
    <section className="panel"><RcaBody record={defect}/></section>
    <Acknowledgment key={defect.id+':'+defect.revision+':'+profile} record={defect} profile={profile} date={historyDate}
     sign={signature=>updateDefect(defect.id,{signature},'sign','Operator signed acknowledgment')}/>
    <Metadata record={{...defect,modifiedBy:defect.modifiedBy??defectEntries[0]?.actor}} date={historyDate}/>
    {canSeeActivity&&<ActivityLog key={defect.id} entries={defectEntries} date={historyDate}/>}
   </div>
   <RcaTimeline record={defect} entries={defectEntries} date={historyDate}/>
  </div>
 </>}
 </>}
 {!dialog&&discussionKey&&
  <div className="panel discussion-panel"><Discussion key={discussionKey} {...discussionFor(discussionKey)}/></div>}
 </main><footer>Production Workspace <span>Prototype · Changes stay in this browser</span></footer>
 </div>
 {drawerTask&&<TaskDrawer key={drawerTask.id} task={drawerTask} label={drawerTask.workflowGroup?'Workflow group':typeLabel(drawerTask.type)} onClose={closeTaskDrawer} onFull={()=>navigate('Task',drawerTask.id)}>
  {drawerQueue.length>0&&<div className="pm-drawer-steps" aria-label="Exception navigation"><button disabled={!prevException} onClick={()=>{setWorkflowError('');setDrawerId(prevException);}}>Previous exception</button><span>{drawerIndex>=0?(drawerIndex+1)+' of '+drawerQueue.length:'Prerequisite'}</span><button disabled={!nextException} onClick={()=>{setWorkflowError('');setDrawerId(nextException);}}>Next exception</button></div>}
  <section className="panel">
   <div className="panel-header"><div>{statusBadge(drawerTask.status)} {taskBlocked(drawerTask)&&<span className="review-pill blocked">Blocked</span>}</div>
    {active?.id===drawerTask.id?<div className="workflow-actions"><strong>{clock(elapsed)}</strong><button onClick={()=>stop()}>Pause</button><button className="primary" onClick={()=>stop(true)}>Complete</button></div>:
    drawerTask.person===profile&&!parents.has(drawerTask.id)&&!drawerTask.workflowGroup&&phase(drawerTask.status)!=='Complete'&&!taskBlocked(drawerTask)&&
      <button className="primary" disabled={!!active||!!activeBreak||isRunning(drawerTask.id)} onClick={()=>start(drawerTask)}>{drawerTask.status==='Paused'?'Resume':'Start timer'}</button>}</div>
   {drawerTask.person===profile&&active?.id!==drawerTask.id&&(active||activeBreak)&&<p className="note">Pause your current timer or end your break before starting another.</p>}
   <div className="properties">
    <div><small>Assignee</small>{canManage&&!parents.has(drawerTask.id)&&!drawerTask.workflowGroup?<label><select aria-label="Drawer assignee" disabled={isRunning(drawerTask.id)} value={drawerTask.person||''} onChange={e=>changeTask(drawerTask.id,{person:e.target.value||null})}><option value="">Unassigned</option>{people.map(name=><option key={name}>{name}</option>)}</select></label>:<strong>{drawerTask.person||'Unassigned'}</strong>}</div>
    <div><small>Due</small>{canManage?<InlineDue task={drawerTask} zone={zone} showError={setWorkflowError} localValue={localValue} toInstant={toInstant} save={fields=>changeTask(drawerTask.id,fields)}/>:<strong>{date(drawerTask.due)}</strong>}</div>
    <div><small>Work logged</small><strong>{recordedEffort(drawerTask)}</strong></div>
    {isAudioOperation(drawerTask)&&!parents.has(drawerTask.id)&&<div><small>Audio stage</small>{canManage?<select aria-label="Audio task stage" value={drawerTask.stage||''} onChange={e=>changeTask(drawerTask.id,{stage:e.target.value||null})}><option value="">Not specified</option>{audioStages.map(stage=><option key={stage}>{stage}</option>)}</select>:<strong>{drawerTask.stage||'Not specified'}</strong>}</div>}
    {editable(drawerTask)&&!drawerTask.workflowGroup&&!parents.has(drawerTask.id)&&<div><small>Status</small><TaskStatus task={drawerTask} statuses={statuses} locked={isRunning(drawerTask.id)} blocked={taskBlocked(drawerTask)} save={fields=>changeTask(drawerTask.id,fields)}/></div>}
   </div>
   {workflowError&&<p className="note" role="alert">{workflowError}</p>}
  </section>
  <section className="panel review-deps"><h2>Dependencies</h2>
    {dependencyIds(drawerTask,tasks).length?dependencyIds(drawerTask,tasks).map(id=>{const step=taskOf(id);return step?<div key={id}><button className="link" onClick={()=>setDrawerId(id)}>{typeLabel(step.type)} · {step.file}</button> {statusBadge(step.status)}</div>:<p key={id}>Missing prerequisite · {id}</p>;}):<p>No prerequisites.</p>}
  </section>
  <SessionList task={drawerTask} active={timers} date={historyDate} clock={clock} now={now}>
   {correctionAccess[role]&&!parents.has(drawerTask.id)&&!drawerTask.workflowGroup&&<CorrectTime key={drawerTask.id} task={drawerTask} {...{people,zone,toInstant,localValue}} running={timers.find(timer=>timer.id===drawerTask.id)} date={historyDate} save={values=>saveCorrection(values,drawerTask.id)}/>}
  </SessionList>
  <section className="panel review-deps"><h2>Related defects</h2>{defects.filter(d=>linkedTaskIds(d).includes(drawerTask.id)).map(d=><button key={d.id} className="link" onClick={()=>navigate('Defect',d.id)}>{d.title}</button>)}{!defects.some(d=>linkedTaskIds(d).includes(drawerTask.id))&&<p>No linked defects.</p>}</section>
  <Discussion key={'drawer:'+drawerTask.id} {...discussionFor('task:'+drawerTask.id)}/>
 </TaskDrawer>}
 {notice&&<div className="toast" role="status">{notice}</div>}
 {dialog&&dialog.kind!=='defect'&&<div className="overlay" onMouseDown={e=>{if(e.target===e.currentTarget)setDialog(null);}}><div className={'modal '+(dialog.kind==='rank'?'wide':'')} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
 <div className="dialog-head"><h2 id="dialog-title">{{request:'New request','edit-request':'Edit request',rank:'Ranked operator suggestions',timer:'Another timer is running',newfile:'Add file',renamefile:'Rename file',deletefile:'Delete file','confirm-due':'Update subtask due dates?','bulk-edit':'Set '+bulkWorkflowFields[dialog.field]+' for selected tasks','delete-tasks':tasksToDelete.length===1?'Delete task?':'Delete selected tasks?','confirm-task-move':'Change task type and move?',newtask:dialog.parent?'Add subtask':'Add file task'}[dialog.kind]}</h2><button aria-label="Close dialog" onClick={()=>setDialog(null)}><Icon name="x"/></button></div>
 {dialog.kind==='edit-request'&&req?.id===dialog.id&&canEditRequest(role)&&<EditRequestForm key={req.id+':'+zone} request={req} zone={zone} save={fields=>{
  commit('Edited request',(current,timestamp)=>{
   if(!canEditRequest(current.profiles[current.profile]?.role))return current;
   return {...current,requests:current.requests.map(item=>item.id===dialog.id?patchRecord(item,fields,timestamp):item)};
  });
  setDialog(null);setNotice('Request updated');
 }}/>}
 {dialog.kind==='request'&&canEditRequest(role)&&<RequestForm zone={zone} {...{taskTypes,accounts,accountEditor}} save={values=>{
  const id='RQ-'+(Math.max(1045,...requests.map(r=>Number(r.id.split('-')[1])))+1);
  commit('Created request',(s,timestamp)=>canEditRequest(s.profiles[s.profile]?.role)?({...s,requests:[{...values,id,status:'Ready',risk:'Unscheduled',
   forecast:null,owner:profile,...audit(timestamp,profile,true)},...s.requests]}):s);
  setDialog(null);navigate('Request',id);setNotice('Request created');
 }}/>}
 {dialog.kind==='newfile'&&<form onSubmit={e=>{
  e.preventDefault();
  const input=e.currentTarget.elements.file;
  const name=input.value.trim();
  if(!name){input.setCustomValidity('Enter a file name.');input.reportValidity();return;}
  if(workflowFiles.some(file=>file.request===dialog.request&&!file.archivedAt&&file.name.toLowerCase()===name.toLowerCase())){
   input.setCustomValidity('This file is already on the request.');input.reportValidity();return;
  }
  const id='file-'+crypto.randomUUID();
  commit('Added file',(s,timestamp)=>({...s,workflowFiles:[...s.workflowFiles,
   {id,request:dialog.request,name,...audit(timestamp,profile)}]}));
  setDialog(null);setNotice('File added');
 }}><label>File name<input name="file" required maxLength="180" onInput={e=>e.currentTarget.setCustomValidity('')}/></label>
 <div className="actions"><button className="primary" type="submit">Add file</button></div></form>}
 {dialog.kind==='renamefile'&&<form onSubmit={event=>{
  event.preventDefault();updateFile(dialog.file,'rename',event.currentTarget.elements.file.value);
 }}><label>File name<input name="file" defaultValue={dialog.file.name} required maxLength="180"/></label>
  <div className="actions"><button type="button" onClick={()=>setDialog(null)}>Cancel</button><button className="primary">Save file name</button></div>
 </form>}
 {dialog.kind==='deletefile'&&<>
  <p>Delete <strong>{dialog.file.name}</strong> and its workflow from this request? You can restore it from Deleted files.</p>
  <div className="actions"><button onClick={()=>setDialog(null)}>Cancel</button>
   <button className="file-danger" onClick={()=>updateFile(dialog.file,'delete')}>Delete file</button></div>
 </>}
 {dialog.kind==='bulk-edit'&&<BulkTaskForm key={dialog.field} {...{dialog,people,statuses,taskTypes,zone,toInstant,typeLabel,tasks}}
  cancel={()=>setDialog(null)} save={value=>{
   if(!canManage)return 'You need permission to edit workflows.';
   if(dialog.field==='due')return saveTaskDueDates(dialog.ids,value);
   const timestamp=Date.now();
   const planned=bulkWorkflowUpdate(tasks,dialog.ids,dialog.field,value,statuses,timers,timestamp);
   if(planned.error)return planned.error;
   commit('Updated selected tasks',(s,at)=>{
    if(s.profiles[s.profile].role==='Operator')return s;
    const result=bulkWorkflowUpdate(s.tasks,dialog.ids,dialog.field,value,s.statuses,Object.values(s.activeTimers),at);
    if(result.error)return s;
    return {...s,tasks:result.tasks};
   },timestamp);
   setDialog(null);setNotice('Selected tasks updated');
  }}/>}
 {dialog.kind==='confirm-due'&&<>
  <p>This change will overwrite the existing due {dialog.overwritten.length===1?'date on 1 subtask':'dates on '+dialog.overwritten.length+' subtasks'}.
   {dialog.due?' Subtasks will inherit '+date(dialog.due)+'.':' The affected due dates will be cleared.'}</p>
  <div className="actions"><button type="button" onClick={()=>setDialog(null)}>Cancel</button>
   <button type="button" className="primary" onClick={()=>{
    const error=saveTaskDueDates(dialog.ids,dialog.due,true);
    if(error)setWorkflowError(error);
   }}>Update due dates</button></div>
 </>}
 {dialog.kind==='delete-tasks'&&<>
  <p>{tasksToDelete.map(item=>typeLabel(item.type)+' · '+item.id).join(', ')}</p>
  <p>Unselected subtasks become top-level tasks and dependencies on deleted tasks are removed. The request’s activity log and linked defect reports retain a record of the deleted tasks.</p>
  {tasksToDelete.some(item=>isRunning(item.id))&&<p className="error" role="alert">Pause the running timers on these tasks before deleting them.</p>}
  <div className="actions"><button type="button" onClick={()=>setDialog(null)}>Cancel</button>
   <button type="button" className="file-danger" disabled={!tasksToDelete.length||tasksToDelete.some(item=>isRunning(item.id))}
    onClick={deleteWorkflowTasks}>{tasksToDelete.length===1?'Delete task':'Delete selected tasks'}</button></div>
 </>}
 {dialog.kind==='confirm-task-move'&&<>
  <p role="alert"><strong>{dialog.source}</strong> is {typeLabel(dialog.from)}. Moving it under <strong>{dialog.parent}</strong> will change
   its type to <strong>{typeLabel(dialog.to)}</strong> and apply that type to any subtasks it contains.</p>
  {workflowError&&<p className="error" role="alert">{workflowError}</p>}
  <div className="actions"><button onClick={()=>setDialog(null)}>Cancel</button>
   <button className="primary" onClick={()=>moveTask(dialog.file,dialog.source,dialog.target,dialog.placement,true)}>Change type and move</button></div>
 </>}
 {dialog.kind==='newtask'&&<form onSubmit={e=>{
  e.preventDefault();
  const d=new FormData(e.currentTarget);
  const id='FT-'+(Math.max(1056,...[...allTasks,...deletedTasks].filter(t=>!t.workflowGroup).map(t=>Number(t.id.split('-')[1])))+1);
  const {parent,file}=dialog;
  if(!canManage||file.archivedAt||parent&&!canAddSubtask(parent))return;
  const selectedType=taskTypes.find(type=>type.id===dialog.type)??taskTypes[0];
  const dependsOn=d.get('dependsOn')||null;
  const pages=d.get('pages')===''?null:Number(d.get('pages'));
  commit(parent?'Added subtask':'Added task',(s,timestamp)=>{
   const entry={
   id,request:dialog.request,file:file.name,fileId:file.id,type:parent?.type??selectedType.id,
   parentTask:parent?.id,dependsOn,pages,
   due:parent?(s.tasks.find(item=>item.id===parent.id)?.due??null):requestOf(dialog.request)?.due,status:dependsOn&&phase(taskOf(dependsOn)?.status)!=='Complete'?'Waiting':'Ready',
   person:d.get('person'),spent:0,sessions:[],...audit(timestamp,profile,Boolean(d.get('person'))),
   };
   const rows=workflowOrder(s.tasks.filter(item=>item.fileId===file.id),s.workflowOrders?.[file.id]);
   const existingFirst=rows[0];
   const order=[...rows.map(item=>item.id),id];
   if(entry.pages==null&&existingFirst?.pages!=null)entry.pages=existingFirst.pages;
   const next=[...s.tasks,entry];
   return {...s,tasks:copyFirstPageCount(next,file.id,id,order,timestamp),workflowOrders:{...s.workflowOrders,[file.id]:order}};
  });
  setDialog(null);setNotice(parent?'Subtask added':'Task added');
 }}><label>File<input value={dialog.file.name} readOnly/></label>
 {dialog.parent?<label>Task type<input value={typeLabel(dialog.parent.type)} readOnly/><small>Inherited from the parent task</small></label>:
  <div><small>Task type</small><TaskTypePicker value={taskTypes.some(type=>type.id===dialog.type)?dialog.type:taskTypes[0]?.id} taskTypes={taskTypes} editor={taskTypeEditor}
   onChange={type=>setDialog(current=>({...current,type}))}/></div>}
 <label>Start after <select name="dependsOn"><option value="">No dependency</option>
 {predecessorChoices(dialog.file,dialog.parent).map(t=><option key={t.id} value={t.id}>{typeLabel(t.type)} · {t.id}</option>)}</select></label>
 <label>Assignee <select name="person"><option value="">Unassigned</option>{people.map(person=><option key={person}>{person}</option>)}</select></label>
 <label>Page count<input name="pages" type="number" min="1" max="100000" placeholder="Optional"/></label>
 <div className="actions"><button type="submit" className="primary">{dialog.parent?'Add subtask':'Add task'}</button></div></form>}
 {dialog.kind==='timer'&&<><p>Pause or complete <strong>{activeTask?.file}</strong> before starting {dialog.target.file}.</p><div className="actions"><button onClick={()=>setDialog(null)}>Cancel</button><button className="primary" onClick={()=>stop()}>Pause current timer</button></div></>}
 {dialog.kind==='rank'&&(()=>{const t=dialog.task,account=requestOf(t.request)?.account,e=estimate(account,t.type,t.pages);return <><p>{t.file} · {accountLabel(account)} · {formatMinutes(e.minutes)} · Due {date(t.due)}</p><div className="table-wrap"><FilterTable><thead><tr><th>Operator</th><th>Account training</th><th>Free before due</th><th>Earliest start</th><th>Due fit</th><th></th></tr></thead><tbody>{operatorRanking(account,t.due,e.minutes,profiles).map(p=><tr key={p.name}><td>{p.name}</td><td>{badge(p.trained?'Trained':'Untrained')}</td><td>{formatMinutes(p.free)}</td><td data-sort-value={p.free>0?Date.parse(p.start):undefined}>{p.free>0?short(p.start):'—'}</td><td>{badge(p.fits==null?'Unknown':p.fits?'Fits':'Does not fit')}</td><td><button onClick={()=>{changeTask(t.id,{person:p.name});setDialog(null);setNotice('Assigned to '+p.name);}}><Icon name="user-round-plus"/> Assign</button></td></tr>)}</tbody></FilterTable></div><p className="note">Sample calendars rank by account training, then free time before due, then earliest start.</p></>;})()}

 </div></div>}
 </div>;
}

function BulkTaskForm({dialog,people,statuses,taskTypes,zone,toInstant,typeLabel,tasks,save,cancel}){
 const [error,setError]=useState('');
 const {field,ids}=dialog;
 const selected=tasks.filter(task=>ids.includes(task.id));
 const file=selected[0]?.fileId;
 const related=selected.every(task=>task.fileId===file)?tasks.filter(task=>task.fileId===file&&!ids.includes(task.id)):[];
 const options={
  type:taskTypes.map(item=>[item.id,item.label]),
  person:[['','Unassigned'],...people.map(name=>[name,name])],
  status:statuses.filter(item=>!item.automatic&&!['Waiting','Assigned','Pending'].includes(item.id)).map(item=>[item.id,item.label]),
  parentTask:[['','Top level'],...related.map(task=>[task.id,typeLabel(task.type)+(task.workflowGroup?' group':' · '+task.id)])],
  dependsOn:[['','No prerequisite'],...related.map(task=>[task.id,typeLabel(task.type)+(task.workflowGroup?' group':' · '+task.id)])],
 }[field];
 return <form onSubmit={event=>{
  event.preventDefault();
  const form=new FormData(event.currentTarget);
  let value=form.get('value');
  if(value==='__clear')value='';
  if(field==='pages')value=value===''?null:Number(value);
  if(field==='due'){
   value=value?toInstant(value,zone):null;
   if(form.get('value')&&!value){setError('Enter a valid due date and time.');return;}
  }
  if(field==='schedule'){
   const schedule=readSchedule(form,zone);
   if(schedule.error){setError(schedule.error);return;}
   value=schedule.fields;
  }
  setError(save(value)??'');
 }}>
  {options?<label>{bulkWorkflowFields[field]}<select name="value" defaultValue="" required>
   <option value="" disabled>Choose an option</option>
   {options.map(([id,label])=><option key={id} value={id||'__clear'}>{label}</option>)}
  </select></label>:field==='pages'?<label>Pages<input name="value" type="number" min="1" max="100000" placeholder="Leave blank to clear"/></label>:
   field==='due'?<label>Due date<ZonedInput zone={zone} toInstant={toInstant} name="value"/></label>:
   <><label>Scheduled start<ZonedInput zone={zone} toInstant={toInstant} name="start"/></label>
    <label>Scheduled end<ZonedInput zone={zone} toInstant={toInstant} name="end"/></label><small>Enter one time to estimate the other.</small></>}
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button type="button" onClick={cancel}>Cancel</button><button type="submit" className="primary">Apply to {ids.length} tasks</button></div>
 </form>;
}

function readSchedule(form,zone){
 const start=form.get('start'),end=form.get('end');
 const scheduledStart=start?Date.parse(toInstant(start,zone)):null;
 const scheduledEnd=end?Date.parse(toInstant(end,zone)):null;
 if((start&&!Number.isFinite(scheduledStart))||(end&&!Number.isFinite(scheduledEnd))){
  return {error:'Enter a valid local date and time.'};
 }
 if(start&&end&&scheduledEnd<=scheduledStart)return {error:'The scheduled end must be after the start.'};
 return {fields:{scheduledStart,scheduledEnd}};
}

function ScheduleFields({task, zone, save}){
 const [error,setError]=useState('');
 return <form className="task-fields" key={zone} onSubmit={e=>{
  e.preventDefault();
  const schedule=readSchedule(new FormData(e.currentTarget),zone);
  if(schedule.error){setError(schedule.error);return;}
  setError('');save(schedule.fields);
 }}>
  <label>Scheduled start<ZonedInput name="start" zone={zone} toInstant={toInstant} initial={localValue(task.scheduledStart,zone)}/></label>
  <label>Scheduled end<ZonedInput name="end" zone={zone} toInstant={toInstant} initial={localValue(task.scheduledEnd,zone)}/></label>
  <button type="submit">Save schedule</button>
  {!task.workflowGroup&&<small>Enter one time to estimate the other, or both for a fixed slot. Clear both to schedule automatically.</small>}
  {error&&<p className="error" role="alert">{error}</p>}
 </form>;
}

function TaskFields({task,account,editable,save}){
 const [pages,setPages]=useState(task.pages??'');
 const e=estimate(account,task.type,pages===''?null:Number(pages));
 return <form className="task-fields" onSubmit={ev=>{ev.preventDefault();if(editable)save(pages===''?null:Number(pages));}}>
 <label>Page count<input type="number" min="1" step="1" placeholder="Not set" value={pages} onChange={ev=>setPages(ev.target.value)} readOnly={!editable}/><small>{editable?'Optional. Leave blank to use matching history.':'Read only for this demo role.'}</small></label>
 <div className="estimate"><small>Estimated effort</small><strong>{formatMinutes(e.minutes)}</strong>{badge(e.source)}{e.samples&&<small>{e.samples} matching files · 180 days {e.samples<5?'· Low sample':''}</small>}</div>
 {editable&&<button className="primary" type="submit">Save details</button>}
 </form>;
}
function copyFirstPageCount(tasks,fileId,sourceId,order,timestamp){
 const [first,...downstream]=workflowOrder(tasks.filter(task=>task.fileId===fileId),order);
 if(!first||first.id!==sourceId||first.pages==null)return tasks;
 const blanks=new Set(downstream.filter(task=>task.pages==null&&!task.pagesManual).map(task=>task.id));
 return tasks.map(task=>blanks.has(task.id)?patchRecord(task,{pages:first.pages},timestamp):task);
}
function taskBranch(id,tasks){
 const result=new Set([id]);
 for(let pass=0;pass<tasks.length;pass++){
  const size=result.size;
  for(const task of tasks)if(result.has(task.parentTask))result.add(task.id);
  if(result.size===size)break;
 }
 return tasks.filter(task=>result.has(task.id));
}
function localValue(timestamp,zone){
 if(timestamp==null)return '';
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zones[zone],year:'numeric',
  month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 return fmt.format(new Date(timestamp)).replace(' ','T');
}
function toInstant(value,zone){
 const target=Date.parse(value+'Z');
 if(!Number.isFinite(target))return null;
 const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zones[zone],year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const asUTC=n=>{const a=Object.fromEntries(fmt.formatToParts(new Date(n)).map(p=>[p.type,p.value]));return Date.UTC(a.year,a.month-1,a.day,a.hour,a.minute);};
 let result=target;
 for(let i=0;i<4;i++){const offset=target-asUTC(result);if(!offset)break;result+=offset;}
 if(asUTC(result)!==target)return null;
 return new Date(result).toISOString();
}
function AccountPicker({value,accounts,onChange,editor}){
 return <StatusPicker {...{value,onChange,editor}} label="Account" editLabel="Edit account labels" groupOrder={['Accounts']}
  statuses={accounts.map(account=>({...account,group:'Accounts'}))}/>;
}
function EditRequestForm({request,zone,save}){
 const [error,setError]=useState('');
 return <form onSubmit={event=>{
  event.preventDefault();
  const fields=new FormData(event.currentTarget);
  const title=fields.get('title').trim();
  const due=toInstant(fields.get('due'),zone);
  if(!title||!due){setError('Enter a request name and a valid local due date and time.');return;}
  save({title,due});
 }}>
  <label>Request name<input name="title" defaultValue={request.title} required maxLength={80}/></label>
  <label>Request due<ZonedInput zone={zone} toInstant={toInstant} name="due" initial={request.due?localValue(request.due,zone):''} required/></label>
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button className="primary">Save request</button></div>
 </form>;
}
function RequestForm({save,taskTypes,accounts,accountEditor,zone='Pacific'}){
 const [selectedAccount,setAccount]=useState(accounts[0]?.id??''),[files,setFiles]=useState(12),[counts,setCounts]=useState({Formatting:null,QC:null}),[error,setError]=useState('');
 const account=accounts.some(item=>item.id===selectedAccount)?selectedAccount:accounts[0]?.id??'';
 const selected=taskTypes.filter(type=>Object.hasOwn(counts,type.id)).map(type=>type.id);
 const rows=selected.map(t=>{const qty=counts[t]??files,e=estimate(account,t,null);return {type:t,qty,...e};});
 const partial=rows.some(r=>r.qty>0&&r.minutes===null);
 const sum=rows.reduce((total,r)=>total+(r.minutes??0)*r.qty,0);
 return <form onSubmit={e=>{e.preventDefault();if(!selected.length)return setError('Select at least one task type.');const d=new FormData(e.currentTarget);const due=toInstant(d.get('due'),zone);if(!due)return setError('Choose a valid local date and time.');save({title:d.get('title').trim(),account,files,types:selected,due,initialMinutes:partial?null:sum});}}>
 <label>Request title<input name="title" placeholder="e.g. Member handbook refresh" required maxLength="80"/></label>
 <div className="form-grid"><div><small>Account</small><AccountPicker value={account} accounts={accounts} editor={accountEditor} onChange={setAccount}/></div>
 <label>Planned files<input type="number" min="1" max="10000" required value={files} onChange={e=>{const qty=Number(e.target.value);setFiles(qty);setCounts(c=>Object.fromEntries(Object.entries(c).map(([t,n])=>[t,n===null?null:Math.min(n,qty)])));}}/></label></div>
 <label>Target due<ZonedInput zone={zone} toInstant={toInstant} name="due" initial="2026-11-27T17:00" required/></label>
 <fieldset><legend>Task types</legend><div className="check-row">{taskTypes.map(({id:t,label})=><label key={t}><input type="checkbox" checked={t in counts} onChange={()=>setCounts(c=>{const next={...c};if(t in next)delete next[t];else next[t]=null;return next;})}/>{label}</label>)}</div></fieldset>
 <div className="table-wrap preview-table"><FilterTable><thead><tr><th>Task type</th><th>Files</th><th>Average / file</th><th>Effort</th></tr></thead><tbody>{rows.map(r=><tr key={r.type}><td>{taskTypes.find(type=>type.id===r.type)?.label??r.type}</td><td><input aria-label={r.type+' applicable files'} type="number" min="1" max={files} required value={r.qty} onChange={e=>setCounts(c=>({...c,[r.type]:Number(e.target.value)}))}/></td><td>{formatMinutes(r.minutes)}{r.samples&&<small>{r.samples} historical files</small>}</td><td>{formatMinutes(r.minutes===null?null:r.qty*r.minutes)}</td></tr>)}</tbody></FilterTable></div>
 <div className="note"><strong>{partial?'Known subtotal':'Estimated active effort'}: {formatMinutes(sum)}</strong><br/>{partial?'Some task types have no matching history.':'Forecast finish depends on calendars and dependencies.'}</div>
 {error&&<p className="error" role="alert">{error}</p>}
 <div className="actions"><button type="submit" className="primary">Create request</button></div>
 </form>;
}
createRoot(document.querySelector('#root')).render(<App/>);
