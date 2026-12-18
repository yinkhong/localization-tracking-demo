import React,{Fragment,useEffect,useMemo,useRef,useState} from 'react';
import './pm-command.css';

const buckets=[
 ['all','All requests','All tracked work','neutral'],
 ['action','Needs My Action','Requests assigned to me that need attention','amber'],
 ['due','Due Today','Commitments in my workspace time zone','neutral'],
 ['atRisk','At Risk','Forecast exceeds the committed due date','red'],
 ['unknown','Unknown Forecast','No reliable completion forecast yet','purple'],
 ['ready','Ready to Deliver','Completed work awaiting delivery','green']
];
const fieldNames={account:'Account',owner:'Owner',due:'Due',forecast:'Forecast',status:'Status',reason:'What needs attention'};
const builtin=[
 {name:'Daily triage',config:{bucket:'all',account:'',owner:'',query:'',sort:'priority',columns:Object.keys(fieldNames)}},
 {name:'Delivery desk',config:{bucket:'ready',account:'',owner:'',query:'',sort:'due',columns:['account','owner','due','status','reason']}}
];
const initial={config:builtin[0].config,views:[],preset:'Daily triage'};
const normalize=value=>String(value??'').trim().toLocaleLowerCase();
const cmp=(a,b)=>String(a??'').localeCompare(String(b??''),undefined,{numeric:true,sensitivity:'base'});
const asMillis=value=>value==null||value===''?Infinity:(Number.isFinite(+value)?+value:(Date.parse(value)||Infinity));
const rank=row=>row.flags?.atRisk?0:row.flags?.action?1:row.flags?.unknown?2:row.flags?.due?3:row.flags?.ready?4:5;
const sortFns={
 priority:(a,b)=>rank(a)-rank(b)||asMillis(a.due)-asMillis(b.due),
 due:(a,b)=>asMillis(a.due)-asMillis(b.due),
 forecast:(a,b)=>asMillis(a.forecast)-asMillis(b.forecast),
 request:(a,b)=>cmp(a.id,b.id),
 account:(a,b)=>cmp(a.account,b.account)
};
const uniqueTags=values=>[...new Set(values.filter(Boolean))].sort(cmp);
const riskTone={ 'At risk':'red','At Risk':'red',Unknown:'purple','Unknown forecast':'purple',Unscheduled:'purple',Delayed:'amber','On track':'green','Ready to deliver':'green',Finalizing:'green',Complete:'green',Delivered:'green' };
const displayStatus=row=>row.flags?.ready?'Ready to deliver':row.open===false?row.status||'Complete':row.flags?.unknown?'Unknown forecast':row.risk||row.status||'—';
function flag(row,name){return name==='all'||Boolean(row.flags?.[name]);}
function searchable(row){return normalize([row.id,row.title,row.account,row.accountLabel,row.owner].filter(Boolean).join(' '));}
function taskSearchable(task){return normalize([task.id,task.label,task.type,task.person,task.status].filter(Boolean).join(' '));}
function matches(query,subject){return !query||query.split(/\s+/).every(term=>subject.includes(term));}
function scopedFiles(row,q){
 const all=row.files??[];
 if(!q||matches(q,searchable(row)))return all;
 return all.filter(f=>matches(q,[searchable(row),normalize(f.name),...(f.tasks??[]).map(taskSearchable)].join(' ')));
}
function isExceptionFile(file){return file.exception??(file.tasks??[]).some(t=>t.exception);}
function readPreferences(key){
 try{
  const p=JSON.parse(localStorage.getItem(key));
  if(p?.config&&Array.isArray(p.views))return {...initial,...p,config:{...initial.config,...p.config,columns:Array.isArray(p.config.columns)?p.config.columns.filter(x=>x in fieldNames):initial.config.columns}};
 }catch{}
 return initial;
}
const labelFor=(task)=>task.label||task.name||task.title||task.type||task.id;
function TaskCheckbox({label,checked,partial=false,disabled=false,onChange}){
 const ref=useRef(null);
 useEffect(()=>{if(ref.current)ref.current.indeterminate=partial;},[partial]);
 return <input ref={ref} type="checkbox" aria-label={label} title={label} checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/>;
}
function BulkDialog({people,taskIds,taskLabels,previewBulk,applyBulk,onClose,onComplete}){
 const dialog=useRef(null);
 const [operator,setOperator]=useState('');
 const [preview,setPreview]=useState(null);
 const [failure,setFailure]=useState('');
 const [pending,setPending]=useState(false);
 const [showAll,setShowAll]=useState(false);
 useEffect(()=>{const el=dialog.current;el.showModal();return()=>{if(el.open)el.close();};},[]);
 function resolve(item){const id=typeof item==='string'?item:item.id;return [id,(typeof item==='string'?null:item.label)||taskLabels.get(id)||id];}
 async function review(e){
  e.preventDefault(); if(!operator||pending)return;
  setPending(true);setPreview(null);setFailure('');setShowAll(false);
  try {
   const result=await previewBulk(taskIds,operator);
   if(!result||!Array.isArray(result.eligible)||!Array.isArray(result.skipped))throw new Error('The preview was not available. No assignments changed.');
   setPreview(result);
  }catch(error){setFailure(error.message||'Could not preview this batch. Nothing changed.');}
  finally{setPending(false);}
 }
 async function confirm(){
  if(!preview?.eligible?.length||pending)return;
  setPending(true);setFailure('');
  try{
   const result=await applyBulk(preview);
   if(result?.error){setPreview(null);setFailure(result.error);return;}
   onComplete({skipped:preview.skipped.length,...result,updated:result?.updated??result?.applied??preview.eligible.length});
  }catch(error){setFailure(error.message||'Could not apply this batch. Refresh the preview before retrying.');setPreview(null);}
  finally{setPending(false);}
 }
 const reasons=new Map();
 for(const item of preview?.skipped??[]){const reason=item.reason||'Not eligible';reasons.set(reason,(reasons.get(reason)??0)+1);}
 return <dialog ref={dialog} className="pm-bulk-dialog" aria-labelledby="pm-bulk-title" onCancel={e=>{e.preventDefault();if(!pending)onClose();}}>
  <header><div><p className="pm-eyebrow">Review before applying</p><h2 id="pm-bulk-title">Bulk reassign</h2><p>{taskIds.length.toLocaleString()} selected task{taskIds.length===1?'':'s'}. Nothing changes until you confirm.</p></div><button className="pm-text-button" type="button" aria-label="Close bulk reassignment" disabled={pending} onClick={onClose}>Close</button></header>
  <form className="pm-bulk-form" onSubmit={review}>
   <label>Assign eligible work to<select aria-label="Bulk assignee" value={operator} onChange={e=>{setOperator(e.target.value);setPreview(null);setFailure('');}} disabled={pending}><option value="">Choose an operator</option>{people.map(person=>{const id=typeof person==='string'?person:person.id??person.name;return <option key={id} value={id}>{typeof person==='string'?person:person.label??person.name??id}</option>;})}</select></label>
   <button type="submit" disabled={!operator||pending}>{preview?'Refresh preview':'Preview changes'}</button>
  </form>
  {failure&&<p role="alert" className="pm-bulk-error">{failure}</p>}
  {preview&&<div className="pm-bulk-result">
   <div className="pm-bulk-numbers" role="status"><div><strong>{preview.eligible.length}</strong><span>Eligible</span></div><div><strong>{preview.skipped.length}</strong><span>Will be skipped</span></div></div>
   {reasons.size>0&&<div className="pm-bulk-reasons"><h3>Why items are skipped</h3>{[...reasons].map(([reason,count])=><p key={reason}><strong>{count}</strong> {reason}</p>)}</div>}
   <div className="pm-bulk-items"><h3>Assignment preview</h3><ul>
    {(showAll?preview.eligible:preview.eligible.slice(0,8)).map(item=>{const [id,label]=resolve(item);return <li key={id}><b>Assign</b> {label}{id!==label?' · '+id:''}</li>;})}
    {(showAll?preview.skipped:preview.skipped.slice(0,8)).map(item=>{const [id,label]=resolve(item);return <li key={id}><b>Skip</b> {label}{id!==label?' · '+id:''} <small>{item.reason}</small></li>;})}
   </ul>{(preview.eligible.length>8||preview.skipped.length>8)&&<button type="button" className="pm-text-button" onClick={()=>setShowAll(!showAll)}>{showAll?'Show fewer items':'Show every item'}</button>}</div>
  </div>}
  <footer><button type="button" disabled={pending} onClick={onClose}>Cancel</button><button className="primary" type="button" disabled={!preview?.eligible?.length||pending} onClick={confirm}>{preview?.eligible?.length?`Confirm ${preview.eligible.length} assignment${preview.eligible.length===1?'':'s'}`:'Confirm reassignment'}</button></footer>
 </dialog>;
}

export function PMCommand({profile,rows,assignees,date,accountLabel,onOpenRequest,onOpenTask,planBulk,onApplyBulk,loadLab,labActive,canBulk=true}){
 const decorated=useMemo(()=>rows.map(row=>({...row,accountLabel:accountLabel?.(row.account)||row.accountLabel||row.account})),[rows,accountLabel]);
 return <CommandProfile key={profile+':'+Boolean(labActive)} rows={decorated} {...{profile,date,loadLab,labActive,canBulk}}
  people={assignees} openRequest={onOpenRequest} openTask={onOpenTask}
  previewBulk={planBulk?(ids,assignee)=>planBulk(ids,assignee,'assign'):undefined}
  applyBulk={onApplyBulk?async plan=>{const r=await onApplyBulk(plan);return r?.stale?{error:'The queue changed. Generate a new preview before continuing.'}:r;}:undefined}/>;
}
function CommandProfile({profile,rows=[],people=[],date=value=>value??'—',openRequest,openTask,previewBulk,applyBulk,canBulk=true,loadLab,labActive=false}){
 const storageKey='tracker-review:pm-command:v1:'+profile+(labActive?':lab':':sample');
 const [preferences,setPreferences]=useState(()=>readPreferences(storageKey));
 const [storageFailed,setStorageFailed]=useState(false);
 const [page,setPage]=useState(0);
 const [pageSize,setPageSize]=useState(25);
 const [expanded,setExpanded]=useState({});
 const [selected,setSelected]=useState(()=>new Set());
 const [includeAll,setIncludeAll]=useState(false);
 const [bulkIds,setBulkIds]=useState(null);
 const [bulkMessage,setBulkMessage]=useState('');
 const [saveOpen,setSaveOpen]=useState(false);
 const [savedName,setSavedName]=useState('');
 const [viewError,setViewError]=useState('');
 const [focused,setFocused]=useState('');
 const rowRefs=useRef(new Map());
 const focusNext=useRef('');
 const scrollRef=useRef(null);
 const {config,views,preset}=preferences;
 const {query,bucket,account,owner,sort,columns}=config;
 const q=normalize(query);
 const counts=useMemo(()=>Object.fromEntries(buckets.map(([id])=>[id,rows.reduce((n,r)=>n+(flag(r,id)?1:0),0)])),[rows]);
 const accounts=useMemo(()=>uniqueTags(rows.map(r=>r.account)),[rows]);
 const owners=useMemo(()=>uniqueTags(rows.map(r=>r.owner)),[rows]);
 const accountLabels=useMemo(()=>new Map(rows.map(r=>[r.account,r.accountLabel||r.account])),[rows]);
 const matching=useMemo(()=>{
  const filtered=rows.filter(r=>flag(r,bucket)&&(!account||r.account===account)&&(!owner||(owner==='@me'?r.owner===profile:owner==='@unassigned'?!r.owner:r.owner===owner))&&
   (!q||matches(q,searchable(r))||scopedFiles(r,q).length>0));
  return filtered.sort((a,b)=>(sortFns[sort]??sortFns.priority)(a,b)||cmp(a.id,b.id));
 },[rows,q,bucket,account,owner,profile,sort]);
 const lastPage=Math.max(0,Math.ceil(matching.length/pageSize)-1);
 const visiblePage=Math.min(page,lastPage);
 const shown=matching.slice(visiblePage*pageSize,(visiblePage+1)*pageSize);
 const visibleColumns=Object.keys(fieldNames).filter(key=>columns.includes(key));
 const allCandidates=useMemo(()=>{
  const out=new Map();
  for(const r of matching){
   const tasks=scopedFiles(r,q).filter(f=>includeAll||isExceptionFile(f)).flatMap(f=>f.tasks??[])
    .filter(t=>t.id&&t.candidate!==false&&!t.workflowGroup);
   out.set(r.id,[...new Map(tasks.map(t=>[t.id,t])).values()]);
  }
  return out;
 },[matching,q,includeAll]);
 const allTaskIds=[...new Set([...allCandidates.values()].flat().map(t=>t.id))];
 const pageTaskIds=[...new Set(shown.flatMap(r=>allCandidates.get(r.id)??[]).map(t=>t.id))];
 const valid=new Set(allTaskIds);
 const selectedIds=[...selected].filter(id=>valid.has(id));
 const visibleSelected=new Set(selectedIds);
 const exceptions=useMemo(()=>[...new Set(matching.flatMap(r=>{
  const fileTasks=scopedFiles(r,q).flatMap(f=>f.tasks??[]);
  const visibleExceptions=new Set(fileTasks.filter(t=>t.exception&&t.id).map(t=>t.id));
  const ordered=r.exceptions?.map(t=>t.id).filter(id=>visibleExceptions.has(id));
  return ordered?.length?ordered:[...visibleExceptions];
 }))],[matching,q]);
 const taskLabels=useMemo(()=>new Map(rows.flatMap(r=>(r.files??[]).flatMap(f=>(f.tasks??[]).map(t=>[t.id,`${f.name} · ${labelFor(t)}`])))),[rows]);
 useEffect(()=>{
  try{localStorage.setItem(storageKey,JSON.stringify(preferences));setStorageFailed(false);}catch{setStorageFailed(true);}
 },[storageKey,preferences]);
 useEffect(()=>{
  if(focusNext.current&&rowRefs.current.has(focusNext.current)){
   rowRefs.current.get(focusNext.current).focus();focusNext.current='';
  }
 },[visiblePage,matching,pageSize]);
 function patch(next){
  if('bucket'in next||'account'in next||'owner'in next||'query'in next){
   setPage(0);setSelected(new Set());setBulkMessage('');
   if(scrollRef.current)scrollRef.current.scrollTop=0;
  }
  if('sort'in next){setPage(0);if(scrollRef.current)scrollRef.current.scrollTop=0;}
  setPreferences(p=>({...p,config:{...p.config,...next},preset:''}));
 }
 function chooseView(name){
  const view=[...builtin,...views].find(item=>item.name===name);
  if(!view)return;
  setPreferences(p=>({...p,preset:name,config:{...initial.config,...view.config}}));setPage(0);setSelected(new Set());setBulkMessage('');
  if(scrollRef.current)scrollRef.current.scrollTop=0;
 }
 function saveView(e){
  e.preventDefault();
  const name=savedName.trim();
  if(!name)return;
  if(builtin.some(v=>normalize(v.name)===normalize(name))){
   setViewError('Choose a different name from the built-in presets.');return;
  }
  if(views.some(v=>normalize(v.name)===normalize(name))){
   setViewError('A personal view already has that name. Choose a new name.');return;
  }
  setPreferences(p=>({...p,preset:name,views:[...p.views,{name,config:{...p.config}}]}));setViewError('');setSavedName('');setSaveOpen(false);
 }
 function toggle(id){setExpanded(prev=>({...prev,[id]:prev[id]?undefined:'exceptions'}));}
 function selectMany(ids,on){setSelected(old=>{const next=new Set([...old].filter(id=>valid.has(id)));for(const id of ids){if(on)next.add(id);else next.delete(id);}return next;});}
 function goPage(index){
  setPage(Math.max(0,Math.min(lastPage,index)));
  if(scrollRef.current)scrollRef.current.scrollTop=0;
 }
 function keyRow(e,row){
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  e.preventDefault();
  const pos=matching.findIndex(r=>r.id===row.id);
  const index=e.key==='Home'?0:e.key==='End'?matching.length-1:Math.max(0,Math.min(matching.length-1,pos+(e.key==='ArrowUp'?-1:1)));
  const item=matching[index];if(!item)return;
  setFocused(item.id);
  if(Math.floor(index/pageSize)!==visiblePage){focusNext.current=item.id;goPage(Math.floor(index/pageSize));return;}
  rowRefs.current.get(item.id)?.focus();
 }
 function taskOpen(task){const queue=exceptions.includes(task.id)?exceptions:[task.id,...exceptions];openTask?.(task.id,queue);}
 const dates=value=>value==null||value===''?'—':date(value);
 const start=matching.length?visiblePage*pageSize+1:0;
 const end=Math.min((visiblePage+1)*pageSize,matching.length);
 return <section className="pm-command" aria-label="PM Command Center">
  {loadLab&&<aside className="pm-lab"><span><b>{labActive?'1,000-request practice queue':'Sample request queue'}</b><small>{labActive?'20 seeded exceptions with fixed synthetic forecasts. Assignments do not recalculate those forecasts. Demo requests stay separate.':'Try triage and reassignment without affecting the demo requests.'}</small></span><button type="button" onClick={loadLab}>{labActive?'Return to demo requests':'Open 1,000-request practice queue'}</button></aside>}
  <div className="pm-metrics" aria-label="Request queues">
   {buckets.map(([id,title,hint,tone])=><button key={id} type="button" className={'pm-metric pm-'+tone} title={hint} aria-pressed={bucket===id} onClick={()=>patch({bucket:id})}><span>{title}</span><strong>{counts[id].toLocaleString()}</strong></button>)}
  </div>
  <div className="pm-surface">
   <div className="pm-toolbar">
    <div className="pm-toolbar-row">
     <label className="pm-search"><span>Find requests or files</span><div><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2"/><path d="m15.2 15.2 4 4"/></svg><input type="search" value={query} placeholder="Request ID, account, file name…" onChange={e=>patch({query:e.target.value})}/></div></label>
     <label><span>Account</span><select aria-label="Queue account" value={account} onChange={e=>patch({account:e.target.value})}><option value="">All accounts</option>{accounts.map(a=><option key={a} value={a}>{accountLabels.get(a)||a}</option>)}</select></label>
     <label><span>Owner</span><select aria-label="Queue owner" value={owner} onChange={e=>patch({owner:e.target.value})}><option value="">Any owner</option><option value="@me">Me</option><option value="@unassigned">Unassigned</option>{owners.map(o=><option key={o}>{o}</option>)}</select></label>
     <label><span>Sort</span><select aria-label="Queue sort" value={sort} onChange={e=>patch({sort:e.target.value})}><option value="priority">Exception priority</option><option value="due">Due first</option><option value="forecast">Forecast first</option><option value="request">Request ID</option><option value="account">Account</option></select></label>
    </div>
    <div className="pm-toolbar-row pm-views">
     <label><span>View</span><select aria-label="Saved queue view" value={preset} onChange={e=>chooseView(e.target.value)}><option value="">Current changes</option><optgroup label="Team presets">{builtin.map(v=><option key={v.name}>{v.name}</option>)}</optgroup>{views.length>0&&<optgroup label="My saved views">{views.map(v=><option key={v.name}>{v.name}</option>)}</optgroup>}</select></label>
     <button type="button" onClick={()=>{setSaveOpen(!saveOpen);setViewError('');}}>Save personal view</button>
     <details className="pm-columns"><summary>Columns</summary><div>{Object.entries(fieldNames).map(([key,label])=><label key={key}><input type="checkbox" checked={columns.includes(key)} onChange={e=>patch({columns:e.target.checked?[...columns,key]:columns.filter(c=>c!==key)})}/>{label}</label>)}</div></details>
     {matching.length>0&&exceptions.length>0&&openTask&&<button type="button" className="pm-first-exception" onClick={()=>openTask(exceptions[0],exceptions)}>Review first exception</button>}
     <span className="pm-local">{storageFailed?'View changes are not saved.':'Settings saved for this profile in this browser.'}</span>
    </div>
    {saveOpen&&<form className="pm-save" onSubmit={saveView}><label><span>Personal view name</span><input value={savedName} onChange={e=>{setSavedName(e.target.value);setViewError('');}} maxLength={35} required autoFocus/></label><button type="submit" className="primary">Save view</button><button type="button" onClick={()=>setSaveOpen(false)}>Cancel</button>{viewError&&<span role="alert">{viewError}</span>}</form>}
   </div>
   {canBulk&&previewBulk&&applyBulk&&<div className="pm-selection">
    <div className="pm-selection-controls">
     <button type="button" disabled={!pageTaskIds.length} onClick={()=>selectMany(pageTaskIds,true)}>Select page tasks <span>{pageTaskIds.length}</span></button>
     <button type="button" disabled={!allTaskIds.length} onClick={()=>selectMany(allTaskIds,true)}>Select all matching tasks <span>{allTaskIds.length}</span></button>
     <label><input type="checkbox" checked={includeAll} onChange={e=>{setIncludeAll(e.target.checked);setSelected(new Set());setBulkMessage('');}}/> Include non-exception files</label>
    </div>
    <div className="pm-selection-controls"><strong aria-live="polite">{selectedIds.length} selected</strong><button type="button" className="pm-text-button" disabled={!selectedIds.length} onClick={()=>setSelected(new Set())}>Clear</button><button type="button" className="primary" disabled={!selectedIds.length} onClick={()=>setBulkIds(selectedIds)}>Preview bulk reassignment</button></div>
    <p>{includeAll?'Selection includes tasks in all matching files.':'Selection includes tasks on exception files only.'} Eligibility is checked in the preview.{bulkMessage&&<strong role="status"> {bulkMessage}</strong>}</p>
   </div>}
   <div className="pm-queue-meta"><strong>{matching.length.toLocaleString()} matching requests</strong><small>↑ / ↓ to move between rows · Enter to expand</small></div>
   {shown.length?<div className="pm-table-scroll" ref={scrollRef}>
    <table className="pm-table"><thead><tr><th scope="col" className="pm-sticky">Request</th>{visibleColumns.map(key=><th scope="col" key={key}>{fieldNames[key]}</th>)}</tr></thead><tbody>
      {shown.map(r=>{
       const rowCandidateIds=(allCandidates.get(r.id)??[]).map(t=>t.id);
       const rowSelected=rowCandidateIds.filter(id=>visibleSelected.has(id)).length;
       const allFiles=scopedFiles(r,q);
       const exceptionFiles=allFiles.filter(isExceptionFile);
       const shownFiles=(expanded[r.id]==='all'?allFiles:exceptionFiles).slice(0,expanded[r.id]==='all'?undefined:30);
       return <Fragment key={r.id}>
        <tr data-request-id={r.id} className={expanded[r.id]?'pm-row-open':undefined}>
         <th scope="row" className="pm-sticky"><div className="pm-row-main">
          {canBulk&&previewBulk&&applyBulk&&<TaskCheckbox label={`Select tasks for ${r.id}`} checked={!!rowCandidateIds.length&&rowSelected===rowCandidateIds.length} partial={rowSelected>0&&rowSelected<rowCandidateIds.length} disabled={!rowCandidateIds.length} onChange={on=>selectMany(rowCandidateIds,on)}/>}
          <button type="button" className="pm-row-expand" aria-expanded={Boolean(expanded[r.id])} aria-controls={expanded[r.id]?`pm-expand-${r.id}`:undefined} ref={el=>{if(el)rowRefs.current.set(r.id,el);else rowRefs.current.delete(r.id);}} tabIndex={focused===r.id||(!shown.some(x=>x.id===focused)&&shown[0]?.id===r.id)?0:-1} onFocus={()=>setFocused(r.id)} onKeyDown={e=>keyRow(e,r)} onClick={()=>toggle(r.id)}><span className="pm-chevron" aria-hidden="true">{expanded[r.id]?'▾':'▸'}</span><span><strong>{r.title||r.id}</strong><small>{r.id}{exceptionFiles.length>0?` · ${exceptionFiles.length} exception file${exceptionFiles.length===1?'':'s'}`:''}</small></span></button>
         </div></th>
         {visibleColumns.map(key=><td key={key} data-label={fieldNames[key]} className={'pm-'+key}>{key==='account'?(r.accountLabel||accountLabels.get(r.account)||r.account||'—'):key==='owner'?(r.owner||'Unassigned'):['due','forecast'].includes(key)?dates(r[key]):key==='status'?<><span className={'pm-pill pm-'+(riskTone[displayStatus(r)]||'neutral')}>{displayStatus(r)}</span>{r.status&&r.status!==displayStatus(r)&&<small>{r.status}</small>}</>:r.reason||'—'}</td>)}
        </tr>
        {expanded[r.id]&&<tr id={`pm-expand-${r.id}`} className="pm-expanded"><td colSpan={1+visibleColumns.length}><div className="pm-expanded-body">
         <div className="pm-expanded-header"><div><strong>{expanded[r.id]==='all'?'All matching files':'Exception files'}</strong><small>{exceptionFiles.length} exception files · {allFiles.length} matching files</small></div>
         <button type="button" onClick={()=>setExpanded(old=>({...old,[r.id]:old[r.id]==='all'?'exceptions':'all'}))}>{expanded[r.id]==='all'?'Show exceptions only':'Show all files'}</button>
         {openRequest&&<button type="button" onClick={()=>openRequest(r.id)}>Open full request</button>}</div>
         {!shownFiles.length&&<p className="pm-empty-inline">No exceptions in these files. Show all files to review normal work.</p>}
         {shownFiles.length<exceptionFiles.length&&expanded[r.id]!=='all'&&<p className="pm-empty-inline">Showing the first {shownFiles.length} exception files. Show all files to see the rest.</p>}
         {shownFiles.map(file=><section className="pm-file" key={file.id||file.name}><div className="pm-file-title"><strong>{file.name||file.id}</strong>{isExceptionFile(file)&&<span className="pm-pill pm-amber">Needs review</span>}</div>
          {(file.tasks??[]).slice().sort((a,b)=>Number(!!b.exception)-Number(!!a.exception)).map(task=><div className="pm-task" key={task.id}>
           {canBulk&&previewBulk&&applyBulk&&rowCandidateIds.includes(task.id)&&<TaskCheckbox label={'Select task '+task.id} checked={visibleSelected.has(task.id)} onChange={on=>selectMany([task.id],on)}/>}
           <span><button type="button" className="pm-text-button" onClick={()=>taskOpen(task)} disabled={!openTask}>{labelFor(task)}</button><small>{task.id} · {task.person||'Unassigned'}</small></span><span className={task.exception?'pm-task-exception':''}>{task.reason||task.statusLabel||task.status||'—'}</span>
          </div>)}
         </section>)}
        </div></td></tr>}
       </Fragment>;
      })}
    </tbody></table>
   </div>:<div className="pm-empty"><h3>No requests match</h3><p>Try a different queue or clear the search and filters.</p><button type="button" onClick={()=>patch({bucket:'all',query:'',account:'',owner:''})}>Clear filters</button></div>}
   <div className="pm-pages">
    <span>{start.toLocaleString()}–{end.toLocaleString()} of {matching.length.toLocaleString()}</span>
    <label>Rows per page <select aria-label="Rows per page" value={pageSize} onChange={e=>{setPageSize(+e.target.value);goPage(0);}}><option>25</option><option>50</option><option>100</option></select></label>
    <div><button type="button" disabled={visiblePage===0} onClick={()=>goPage(visiblePage-1)}>Previous</button><span>Page {visiblePage+1} of {lastPage+1}</span><button type="button" disabled={visiblePage===lastPage} onClick={()=>goPage(visiblePage+1)}>Next</button></div>
   </div>
  </div>
  {bulkIds&&<BulkDialog {...{people,taskIds:bulkIds,taskLabels,previewBulk,applyBulk}} onClose={()=>setBulkIds(null)} onComplete={result=>{setBulkIds(null);setSelected(new Set());setBulkMessage(`${result.updated??result.applied??0} updated; ${Array.isArray(result.skipped)?result.skipped.length:result.skipped??0} skipped.`);}}/>}
 </section>;
}
