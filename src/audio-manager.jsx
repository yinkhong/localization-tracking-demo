import React,{useEffect,useMemo,useRef,useState} from 'react';
import {zones,formatMinutes} from './data';
import {downloadCsv} from './csv';
import {dayAt,dayOffset} from './productivity-data';
import {formatZoned} from './time-zone';
import {audioManagerReport} from './audio-manager-model';
import {sampleAudioDashboard} from './audio-manager-fixture';
import './audio-manager.css';

const defaults={period:'all',from:'',through:'',account:'',operator:'',stage:'',layout:['trend','stages','operators','account','work','quality','output'],wide:['trend','work','output']};
const names={trend:'Production trend',stages:'Stage workload',operators:'Operator output and time',account:'Account breakdown',work:'Action queue',quality:'Quality reports',output:'Completed files'};
const fmt=value=>new Intl.NumberFormat().format(value??0);
const elapsed=min=>formatMinutes(Math.round(min??0));
const label=(value,titles)=>titles?.(value)||value||'Unassigned';
const distinct=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b));
const calendars={'all':'All dates','7':'Last 7 days','30':'Last 30 days',custom:'Custom range'};

function stored(key){
 try {
  const item=JSON.parse(localStorage.getItem(key));if(!item)return defaults;
  return {...defaults,...item,layout:Array.isArray(item.layout)?[...new Set(item.layout.filter(id=>Object.hasOwn(names,id)))]:defaults.layout,wide:Array.isArray(item.wide)?item.wide:defaults.wide};
 }catch{return defaults;}
}

function Chooser({name,empty,choices,value,change,display}){
 return <label className="am-field">{name}<select aria-label={name} value={value} onChange={e=>change(e.target.value)}>
  {empty&&<option value="">{empty}</option>}{choices.map(item=><option key={item} value={item}>{display?.(item)||item}</option>)}</select></label>;
}

function DataTable({columns,rows,render,empty='No records match these filters.',initial=8,label:title}){
 const [limit,setLimit]=useState(initial);
 if(!rows.length)return <p className="am-empty">{empty}</p>;
 return <><div className="am-table-wrap"><table aria-label={title}><thead><tr>{columns.map(name=><th key={name} scope="col">{name}</th>)}</tr></thead>
  <tbody>{rows.slice(0,limit).map(render)}</tbody></table></div>
 {rows.length>limit&&<button type="button" className="link am-more" onClick={()=>setLimit(n=>n+initial)}>Show {Math.min(initial,rows.length-limit)} more</button>}</>;
}

function Trend({rows}){
 const [measure,setMeasure]=useState('files');
 const visible=rows.slice(-14);
 const max=Math.max(1,...visible.map(r=>r[measure]??0));
 return <>
  <div className="am-trend-tabs" aria-label="Trend measure">
   <button type="button" aria-pressed={measure==='files'} onClick={()=>setMeasure('files')}>Completed files</button>
   <button type="button" aria-pressed={measure==='minutes'} onClick={()=>setMeasure('minutes')}>Logged time</button>
  </div>
  {!visible.length?<p className="am-empty">No dated output or closed sessions in this period.</p>:
   <ul className="am-trend">{visible.map(row=><li key={row.day}>
    <span>{row.day.slice(5)}</span><span className="am-trend-track" aria-hidden="true"><b style={{width:((row[measure]??0)*100/max)+'%'}}/></span>
    <strong>{measure==='files'?fmt(row.files):elapsed(row.minutes)}</strong>
   </li>)}</ul>}
  {rows.length>14&&<p className="am-muted">Showing the most recent 14 dates with activity. Totals still cover the whole selection.</p>}
 </>;
}

function OpenDetails({details,close,navigate,example,zone,accountLabel,typeLabel}){
 const ref=useRef(null);
 useEffect(()=>{const node=ref.current;node.showModal();return()=>{if(node.open)node.close();};},[]);
 if(!details)return null;
 if(!details.item)return null;
 const item=details.item;
 const date=value=>value!=null&&Number.isFinite(new Date(value).getTime())?formatZoned(value,zone,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Not recorded';
 return <dialog ref={ref} className="am-dialog" aria-label="Audio record detail" onCancel={e=>{e.preventDefault();close();}}>
  <header><div><span className="am-kicker">{details.kind}</span><h2>{item.name||item.title||item.id}</h2></div><button aria-label="Close Audio record detail" onClick={close}>Close</button></header>
  <dl><div><dt>Account</dt><dd>{label(item.account,accountLabel)}</dd></div>{item.operator&&<div><dt>Operator</dt><dd>{item.operator}</dd></div>}
   {item.stage&&<div><dt>Stage</dt><dd>{label(item.stage,typeLabel)}</dd></div>}
   {item.reason&&<div><dt>Attention</dt><dd>{item.reason}</dd></div>}
   {item.status&&<div><dt>Status</dt><dd>{item.status}</dd></div>}
   {item.completedAt!=null&&<div><dt>Completed</dt><dd>{date(item.completedAt)}</dd></div>}
   {item.due!=null&&<div><dt>Due</dt><dd>{date(item.due)}</dd></div>}</dl>
  {!example&&navigate&&<button className="primary" onClick={()=>{close();navigate(details.route,details.route==='Request'?item.requestId:item.id);}}>Open {details.route.toLowerCase()}</button>}
  {example&&<p className="am-muted">This is a fictional record for testing the dashboard.</p>}
 </dialog>;
}

export function AudioManager(props){
 return <AudioProfile key={props.profile+':'+props.role} {...props}/>;
}

function AudioProfile({tasks=[],requests=[],defects=[],statuses=[],taskTypes=[],teamGroups=[],profile,role,zone='Pacific',accountLabel,typeLabel,navigate,isBlocked,now}){
 const storage='production-workspace:audio-manager:v1:'+profile;
 const [view,setView]=useState(()=>stored(storage));
 const [editing,setEditing]=useState(false);
 const [example,setExample]=useState(false);
 const [details,setDetails]=useState(null);
 const [notice,setNotice]=useState('');
 const day=Math.floor((now??Date.now())/60000)*60000;
 const exampleData=useMemo(()=>example?sampleAudioDashboard(day):null,[example,day]);
 const active=exampleData??{tasks,requests,defects,statuses,taskTypes,teamGroups};
 const today=dayAt(day,zones[zone]??zones.Pacific);
 const from=view.period==='custom'?view.from:view.period==='all'?'':dayOffset(today,-(Number(view.period)||7)+1);
 const through=view.period==='custom'?view.through:view.period==='all'?'':today;
 const opts=useMemo(()=>audioManagerReport({...active,profile,role,zone,today:day,isBlocked:example?t=>t.exampleBlocked:isBlocked}),[active.tasks,active.requests,active.defects,active.statuses,active.taskTypes,active.teamGroups,profile,role,zone,day,example,isBlocked]);
 const availableAccounts=distinct([...opts.scopes.accounts,...opts.accounts.map(a=>a.name)]);const availableOperators=distinct([...opts.scopes.operatorNames,...opts.operators.map(o=>o.name)]);const availableStages=distinct([...opts.scopes.stageNames,...opts.stages.map(s=>s.name)]);
 const scope={account:availableAccounts.includes(view.account)?view.account:'',operator:availableOperators.includes(view.operator)?view.operator:'',stage:availableStages.includes(view.stage)?view.stage:''};
 const badDates=!!(from&&through&&from>through);
 const report=useMemo(()=>audioManagerReport({...active,profile,role,zone,today:day,...scope,from,through,isBlocked:example?t=>t.exampleBlocked:isBlocked}),
  [active.tasks,active.requests,active.defects,active.statuses,active.taskTypes,active.teamGroups,profile,role,zone,day,scope.account,scope.operator,scope.stage,from,through,example,isBlocked]);
 const patch=fields=>{
  const next={...view,...fields};setView(next);
  try{localStorage.setItem(storage,JSON.stringify(next));setNotice('Saved for this profile in this browser.');}catch{setNotice('Layout changes apply for this visit only.');}
 };
 const reposition=(i,dir)=>{
  const order=[...view.layout];if(i+dir<0||i+dir>=order.length)return;
  [order[i],order[i+dir]]=[order[i+dir],order[i]];patch({layout:order});
 };
 const key=[example,scope.account,scope.operator,scope.stage,from,through].join('|');
 const {kpis}=report;
 const date=v=>v!=null&&Number.isFinite(new Date(v).getTime())?formatZoned(v,zone,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'—';
 const onTime=kpis.onTimeEligible>0?Math.round(kpis.onTime*100/kpis.onTimeEligible)+'%':'—';
 const tile=[
  ['Files completed',fmt(kpis.completedFiles),'All required Audio stages finished; one count per file.'],
  ['Stages completed',fmt(kpis.completedTasks),'Individual completed subtasks.'],
  ['Logged work',elapsed(kpis.loggedMinutes),'Closed human work sessions only.'],
  ['Open workload',fmt(kpis.openTasks),fmt(kpis.blockedTasks)+' blocked · current snapshot'],
  ['On time',onTime,kpis.onTimeEligible?fmt(kpis.onTime)+' of '+fmt(kpis.onTimeEligible)+' completed files with due dates':'No dated completions with a due date.'],
  ['Quality reports',fmt(kpis.reports),fmt(kpis.openReports)+' currently open or under review · not defects confirmed']
 ];
 const detail=(item,kind,route)=>setDetails({item,kind,route});
 const views={
  trend:<Trend rows={report.trend}/>,
  stages:<DataTable label="Audio stage workload" columns={['Stage','Ready','Active','Blocked','Complete']} rows={report.stages} render={r=><tr key={r.name}><th scope="row">{label(r.name,typeLabel)}</th><td>{fmt(r.ready)}</td><td>{fmt(r.active)}</td><td>{fmt(r.blocked)}</td><td>{fmt(r.complete)}</td></tr>}/>,
  operators:<DataTable label="Audio operator output and time" columns={['Operator','Files finished','Stages','Logged']} rows={report.operators} render={r=><tr key={r.name}><th scope="row">{r.name}</th><td>{fmt(r.files)}</td><td>{fmt(r.tasks)}</td><td>{elapsed(r.minutes)}</td></tr>}/>,
  account:<DataTable label="Audio account breakdown" columns={['Account','Files','Stages','Logged','Reports']} rows={report.accounts} render={r=><tr key={r.name}><th scope="row">{label(r.name,accountLabel)}</th><td>{fmt(r.files)}</td><td>{fmt(r.tasks)}</td><td>{elapsed(r.minutes)}</td><td>{fmt(r.reports)}</td></tr>}/>,
  work:<DataTable label="Open audio actions" columns={['File / task','Stage','Assignee','Due','What needs attention']} rows={report.work} render={r=><tr key={r.id}><th scope="row"><button className="link" onClick={()=>detail(r,'Audio task','Task')}>{r.name}</button><small>{label(r.account,accountLabel)}</small></th><td>{label(r.stage,typeLabel)}</td><td>{r.operator||'Unassigned'}</td><td>{date(r.due)}</td><td className={r.blocked?'am-alert':''}>{r.reason}</td></tr>}/>,
  quality:<DataTable label="Audio quality reports" columns={['Report','Account','Status']} rows={report.reports} render={r=><tr key={r.id}><th scope="row"><button className="link" onClick={()=>detail(r,'Quality report','Defect')}>{r.title}</button></th><td>{label(r.account,accountLabel)}</td><td>{r.status}</td></tr>}/>,
  output:<DataTable label="Completed audio files" columns={['File','Account','Last completion by','Completed']} rows={report.output} render={r=><tr key={r.id}><th scope="row"><button className="link" onClick={()=>detail(r,'Completed audio file','Request')}>{r.name}</button></th><td>{label(r.account,accountLabel)}</td><td>{r.operator||'Not recorded'}</td><td>{date(r.completedAt)}</td></tr>}/>
 };
 const descriptors={trend:'Completion date or date worked, in your time zone.',stages:'Open stages are a current snapshot. Completed stages follow the date filter.',operators:'Files are attributed to the final Audio stage completer; time to the person who logged it.',account:'Group output, recorded time, and quality reports by account.',work:'Current snapshot. Date filters do not hide overdue or blocked work.',quality:'Reports linked to Audio, by opened date. Status is current; a report is not a confirmed defect.',output:'One row per file after all its Audio stages finished. This does not confirm client delivery.'};
 return <section className="am-shell" aria-label="Audio production manager dashboard">
  <header className="am-header"><div><span className="am-kicker">Production · Audio</span><h2>Audio Manager</h2><p>See output, time, blockers, and quality in one place.</p></div>
   <div className="am-header-actions"><button type="button" onClick={()=>setExample(x=>!x)} aria-pressed={example}>{example?'Use tracker records':'Load sample data'}</button><button className="primary" type="button" aria-pressed={editing} onClick={()=>setEditing(v=>!v)}>{editing?'Done customizing':'Customize widgets'}</button></div>
  </header>
  {example&&<p className="am-demo">Fictional example data · Does not add tasks or change your tracker.</p>}
  <div className="am-filters">
   <Chooser name="Audio account" choices={availableAccounts} empty="All accounts" value={scope.account} change={account=>patch({account})} display={accountLabel}/>
   <Chooser name="Audio operator" choices={availableOperators} empty="All operators" value={scope.operator} change={operator=>patch({operator})}/>
   <Chooser name="Audio stage" choices={availableStages} empty="All stages" value={scope.stage} change={stage=>patch({stage})} display={typeLabel}/>
   <Chooser name="Audio period" choices={Object.keys(calendars)} value={view.period} change={period=>patch({period})} display={id=>calendars[id]}/>
   {view.period==='custom'&&<><label className="am-field">From<input aria-label="Audio from date" type="date" value={view.from} onChange={e=>patch({from:e.target.value})}/></label><label className="am-field">Through<input aria-label="Audio through date" type="date" value={view.through} onChange={e=>patch({through:e.target.value})}/></label></>}
  </div>
  <p className="am-muted" aria-live="polite">{badDates?'The start date must come before the end date.':notice||'Filters and widget layout are saved for this profile in this browser.'}</p>
  {editing&&<section className="am-layout" aria-label="Audio widget settings"><div><strong>Visible widgets</strong><button type="button" onClick={()=>patch({layout:defaults.layout,wide:defaults.wide})}>Restore default layout</button></div><div className="am-layout-choices">{Object.keys(names).map(id=><label key={id}><input type="checkbox" checked={view.layout.includes(id)} onChange={e=>patch({layout:e.target.checked?[...view.layout,id]:view.layout.filter(x=>x!==id)})}/>{names[id]}</label>)}</div></section>}
  {badDates?<p className="am-empty">Select a valid date range to see results.</p>:<>
   <div className="am-kpis" aria-label="Audio key figures">{tile.map(([title,value,note])=><article key={title}><h3>{title}</h3><strong>{value}</strong><p>{note}</p></article>)}</div>
   {!example&&!kpis.completedFiles&&!kpis.completedTasks&&!kpis.openTasks&&!kpis.loggedMinutes&&!kpis.reports&&<div className="am-demo">No matching Audio records. Clear filters or load sample data to try the widgets.</div>}
   {(report.warnings.missingFileCompletion||report.warnings.missingFileIdentity||report.warnings.missingDueDate)>0&&<p className="am-muted" aria-label="Audio data coverage">Data coverage: {fmt(report.warnings.missingFileCompletion)} files missing a completion timestamp, {fmt(report.warnings.missingFileIdentity)} stages without a stable file ID, and {fmt(report.warnings.missingDueDate)} completed files without a due date. Rates exclude missing dates.</p>}
   <div className="am-widgets">{view.layout.map((id,i)=><article key={id} className={'am-widget'+(view.wide.includes(id)?' am-wide':'')}>
    <header><div><h3>{names[id]}</h3><p>{descriptors[id]}</p></div>{id==='account'&&<button type="button" disabled={!report.accounts.length} onClick={()=>downloadCsv('audio-account-breakdown',['Account','Completed files','Completed stages','Logged minutes','Quality reports'],report.accounts.map(a=>[label(a.name,accountLabel),a.files,a.tasks,a.minutes,a.reports]))}>Export CSV</button>}{editing&&<div className="am-widget-controls"><button aria-label={'Move '+names[id]+' earlier'} disabled={i===0} onClick={()=>reposition(i,-1)}>↑</button><button aria-label={'Move '+names[id]+' later'} disabled={i===view.layout.length-1} onClick={()=>reposition(i,1)}>↓</button><button aria-label={'Change width of '+names[id]} onClick={()=>patch({wide:view.wide.includes(id)?view.wide.filter(x=>x!==id):[...view.wide,id]})}>{view.wide.includes(id)?'Half width':'Full width'}</button></div>}</header>
    <React.Fragment key={key+id}>{views[id]}</React.Fragment>
   </article>)}</div>
  </>}
  {details&&<OpenDetails {...{details,navigate,example,zone,accountLabel,typeLabel}} close={()=>setDetails(null)}/>}
 </section>;
}
