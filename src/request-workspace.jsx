import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Icon} from './icons';
import './workspace-review.css';

const columns={status:'Status',person:'Assignee',due:'Due',spent:'Work logged'};
const layouts=['Table','Board','Timeline'];
const defaults={layout:'Table',group:'file',sort:'workflow',filter:'',columns:Object.keys(columns)};
const keyFor=(profile,request)=>'localization-review.request-view.v1:'+JSON.stringify([profile,request]);
const instant=value=>value==null||value===''?NaN:new Date(value).getTime();

export function RequestWorkspace({request,profile,tasks,files,phase,statusBadge,typeLabel,date,blocked,openTask,actions,now}){
 const key=keyFor(profile,request.id);
 const [prefs,setPrefs]=useState(()=>{
  try{const saved=JSON.parse(localStorage.getItem(key));return {...defaults,...saved};}catch{return defaults;}
 });
 const [search,setSearch]=useState('');
 const [saveError,setSaveError]=useState(false);
 const set=(name,value)=>setPrefs(p=>({...p,[name]:value}));
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(prefs));setSaveError(false);}catch{setSaveError(true);}},[key,prefs]);
 const filesById=useMemo(()=>new Map(files.map(f=>[f.id,f.name])),[files]);
 const fileName=t=>filesById.get(t.fileId)||t.file||'Untitled file';
 const status=t=>blocked(t)&&phase(t.status)!=='Complete'?'Blocked':phase(t.status)??'To-do';
 const getGroup=t=>prefs.group==='file'?fileName(t):prefs.group==='status'?status(t):prefs.group==='person'?(t.person||'Unassigned'):'All tasks';
 const text=search.trim().toLowerCase();
 const rows=tasks.filter(t=>(!prefs.filter||status(t)===prefs.filter)&&(!text||[fileName(t),t.id,t.person,typeLabel(t.type)].some(x=>String(x??'').toLowerCase().includes(text))));
 if(prefs.sort==='due')rows.sort((a,b)=>(Number.isFinite(instant(a.due))?instant(a.due):Infinity)-(Number.isFinite(instant(b.due))?instant(b.due):Infinity));
 if(prefs.sort==='file')rows.sort((a,b)=>fileName(a).localeCompare(fileName(b),undefined,{numeric:true}));
 const groups=new Map();
 for(const t of rows){const group=getGroup(t);if(!groups.has(group))groups.set(group,[]);groups.get(group).push(t);}
 const states=['To-do','Blocked','In progress','Complete'];
 const label=t=>t.workflowGroup?'Workflow group':typeLabel(t.type);
 const line=t=><button type="button" className="link record review-task-link" onClick={()=>openTask(t.id)}>{label(t)} {t.parentTask&&<span className="review-subtask">Subtask</span>}</button>;
 return <section className="review-surface" aria-label="Request workspace views">
  <div className="review-viewbar"><div className="review-segments" aria-label="Request layout">{layouts.map((name,i)=><button key={name} type="button" aria-pressed={prefs.layout===name} onClick={()=>set('layout',name)}><Icon name={['list-checks','chart-no-axes-gantt','calendar-clock'][i]}/>{name}</button>)}</div>{actions}</div>
  <div className="review-filterbar">
   <label><span>Find tasks</span><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search file, task or person"/></label>
   <label><span>Status</span><select value={prefs.filter} onChange={e=>set('filter',e.target.value)}><option value="">All statuses</option>{states.map(x=><option key={x}>{x}</option>)}</select></label>
   <label><span>Sort</span><select value={prefs.sort} onChange={e=>set('sort',e.target.value)}><option value="workflow">Workflow order</option><option value="due">Due first</option><option value="file">File name</option></select></label>
   {prefs.layout==='Table'&&<><label><span>Group by</span><select value={prefs.group} onChange={e=>set('group',e.target.value)}><option value="file">File</option><option value="status">Status</option><option value="person">Assignee</option><option value="none">No grouping</option></select></label>
   <details className="review-column-picker"><summary>Columns</summary><div>{Object.entries(columns).map(([id,name])=><label key={id}><input type="checkbox" checked={prefs.columns.includes(id)} onChange={e=>set('columns',e.target.checked?[...prefs.columns,id]:prefs.columns.filter(k=>k!==id))}/>{name}</label>)}</div></details></>}
  </div>
  <div className="review-view-meta"><span>{rows.length} of {tasks.length} tasks · {files.length} files</span><span>{saveError?'Could not save this view':'View saved to this profile in this browser'}</span></div>
  {!rows.length?<p className="empty">No tasks match. Add a file or task in File setup, or clear the view filters.</p>:prefs.layout==='Table'?
  <div className="table-wrap"><table className="review-table"><thead><tr><th>Task / file</th>{Object.entries(columns).filter(([id])=>prefs.columns.includes(id)).map(([id,name])=><th key={id}>{name}</th>)}</tr></thead>
  {[...groups].map(([group,items])=><tbody key={group}>{prefs.group!=='none'&&<tr className="review-group-row"><th scope="rowgroup" colSpan={1+prefs.columns.length}>{group} <small>{items.length}</small></th></tr>}
   {items.map(t=><tr key={t.id}><td>{line(t)}<small>{prefs.group!=='file'&&fileName(t)+' · '}{t.id}</small></td>{prefs.columns.includes('status')&&<td>{status(t)==='Blocked'?<span className="review-pill blocked">Blocked</span>:statusBadge(t.status)}</td>}{prefs.columns.includes('person')&&<td>{t.person||'—'}</td>}{prefs.columns.includes('due')&&<td>{date(t.due)}</td>}{prefs.columns.includes('spent')&&<td>{t.workflowGroup?'—':Math.round((t.spent??0)/60)+' min'}</td>}</tr>)}</tbody>)}</table></div>:
  prefs.layout==='Board'?<div className="review-board">{states.map(state=>{const items=rows.filter(t=>status(t)===state);return <section key={state}><h3>{state} <span>{items.length}</span></h3>{items.map(t=><article key={t.id}>{line(t)}<small>{fileName(t)} · {t.person||'Unassigned'}</small><small>Due {date(t.due)}</small></article>)}</section>;})}</div>:
  <RequestTimeline {...{rows,line,date,fileName,now}}/>}
 </section>;
}
function RequestTimeline({rows,line,date,fileName,now}){
 const day=86400000;
 const dated=rows.map(t=>({t,start:instant(t.scheduledStart),end:instant(t.scheduledEnd),due:instant(t.due)}));
 const marks=dated.flatMap(row=>[row.start,row.end,row.due].filter(Number.isFinite));
 const from=marks.length?Math.min(...marks):now;
 const to=Math.max(from+day,...marks);
 const position=n=>100*(n-from)/(to-from);
 return <div className="review-timeline">
  <div className="review-tline-legend"><span><i/> Scheduled work</span><span><b/> Task due date</span><span>Times use your workspace time zone.</span></div>
  <div className="review-tline-scroll"><div className="review-tline-inner"><div className="review-tline-row"><strong>Task</strong><div className="review-tline-axis">{[0,.25,.5,.75,1].map(f=><span key={f}>{date(from+f*(to-from))}</span>)}</div></div>
  {dated.map(({t,start,end,due})=><div className="review-tline-row" key={t.id}><div>{line(t)}<small>{fileName(t)}</small></div><div className="review-tline-track">
   {Number.isFinite(start)&&end>start&&<span className="review-tline-bar" style={{left:position(start)+'%',width:(position(end)-position(start))+'%'}} title={date(start)+' – '+date(end)} />}
   {Number.isFinite(due)&&<span className="review-tline-due" style={{left:position(due)+'%'}} title={'Due '+date(due)} />}
   {(!Number.isFinite(start)||!Number.isFinite(end))&&!Number.isFinite(due)&&<small>Unscheduled · no due date</small>}
  </div></div>)}</div></div>
 </div>;
}

export function TaskDrawer({task,label,onClose,onFull,children}){
 const ref=useRef(null);
 useEffect(()=>{const el=ref.current;const trigger=document.activeElement;el.showModal();return()=>{el.close();if(trigger?.isConnected)trigger.focus();};},[]);
 return <dialog ref={ref} className="review-drawer" aria-labelledby="review-task-title" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===ref.current){const box=ref.current.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)onClose();}}}>
  <header><div><small>{task.id} · {task.request}</small><h2 id="review-task-title">{label}</h2><p>{task.file}</p></div><button aria-label="Close task drawer" autoFocus onClick={onClose}><Icon name="x" size={20}/></button></header>
  <div className="review-drawer-body"><button onClick={onFull}>Open full task <Icon name="arrow-up-right"/></button>{children}</div>
 </dialog>;
}
