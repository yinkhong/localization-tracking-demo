import {FilterTable} from './column-filters';
import React, {useState} from 'react';
import {groups} from './timeline';
import {parentTaskIds} from './status';
import {dayAt, dayOffset, reportPeriod} from './productivity-data';
import {demoDefects, zones} from './data';

export const defectStatuses=['Open','Under review','Closed'];
export const defectSeverities=['Minor','Major','Critical'];
export const reviewRoles=['Team lead','PM','Manager'];
export const rcaSteps={
 description:'Incident summary',steps:'Steps & operators',rootCause:'Root cause',
 corrective:'Corrective actions',preventive:'Preventive actions',
};
const signableFields=['title','request','task','relatedTasks','severity','filePath',...Object.keys(rcaSteps),'attachments'];

export const linkedTaskIds=record=>[...new Set([record.task,...(record.relatedTasks??[])].filter(Boolean))];

export function eligibleDefectTasks(request,tasks){
 const parents=parentTaskIds(tasks);
 return tasks.filter(task=>task.request===request&&task.person&&!task.workflowGroup&&!parents.has(task.id));
}

export function defectAttribution(request,ids,requests,tasks,roster=groups,existing){
 const eligible=new Map(eligibleDefectTasks(request,tasks).map(task=>[task.id,task]));
 const previous=new Map((existing?.taskAttributions??[]).map(item=>[item.task,item]));
 const taskAttributions=ids.flatMap(id=>{
  if(previous.has(id))return [previous.get(id)];
  const task=eligible.get(id);
  if(!task)return [];
  const teamHint={Preflight:'DTP',Formatting:'DTP',QC:'QC',Audio:'Audio',Braille:'Braille'}[task.type];
  const memberships=roster.filter(group=>group.members.includes(task.person));
  return [{task:id,operator:task.person,team:(memberships.find(group=>group.team===teamHint)??memberships[0])?.team||''}];
 });
 return {taskAttributions,account:requests.find(item=>item.id===request)?.account||existing?.account||''};
}

export const escalatedOperators=record=>[...new Set(record.taskAttributions.map(item=>item.operator))];

export function defectRevision(record,fields){
 const changed=signableFields.some(key=>Object.hasOwn(fields,key)&&
  JSON.stringify(fields[key]??'')!==JSON.stringify(record[key]??''));
 return (record.revision??1)+(changed?1:0);
}

export function bootstrapDefects(state){
 return {...state,defects:state.defects.map(record=>{
  const seed=record.operator&&record.task?[{task:record.task,operator:record.operator,team:record.team||''}]:[];
  const snapshot=record.taskAttributions?{}:defectAttribution(
   record.request,linkedTaskIds(record),state.requests,[...state.tasks,...(state.deletedTasks??[])],state.teamGroups,
   {...record,taskAttributions:seed},
  );
  const createdAt=record.createdAt??demoDefects.find(sample=>sample.id===record.id)?.createdAt;
  return {assignedTo:'',reviewedBy:'',revision:1,acknowledgments:[],relatedTasks:[],...record,...snapshot,createdAt};
 })};
}

export function currentAcknowledgment(record,operator){
 return record.acknowledgments?.findLast(entry=>entry.revision===record.revision&&entry.operator===operator);
}

export function canEditDefect(record,profile,role){
 return record.status!=='Closed'&&(reviewRoles.includes(role)||record.createdBy===profile);
}

export function defectChanges(record,fields,context,action){
 const {profile,role,profiles,requests,tasks,timestamp,teamGroups}=context;
 if(action==='reopen'){
  return record.status==='Closed'&&role==='Manager'?{status:'Under review'}:null;
 }
 if(action==='sign'){
  return record.status!=='Closed'&&escalatedOperators(record).includes(profile)&&fields.signature===profile&&!currentAcknowledgment(record,profile)
   ? {acknowledgments:[...record.acknowledgments,{operator:profile,signature:profile,revision:record.revision,signedAt:timestamp}]}:null;
 }
 if(!canEditDefect(record,profile,role))return null;
 const updates={...fields};
 const canReview=reviewRoles.includes(role);
 for(const key of ['status','severity','assignedTo','reviewedBy']){
  if(!Object.hasOwn(updates,key))continue;
  if(!canReview&&updates[key]!==record[key])return null;
  if(['assignedTo','reviewedBy'].includes(key)&&updates[key]&&updates[key]!==record[key]&&
     !reviewRoles.includes(profiles[updates[key]]?.role))return null;
 }
 if((updates.status&&!defectStatuses.includes(updates.status))||(updates.severity&&!defectSeverities.includes(updates.severity)))return null;
 if(['request','task','relatedTasks'].some(key=>Object.hasOwn(updates,key))){
  const request=updates.request??record.request;
  const ids=linkedTaskIds({...record,...updates});
  const previous=linkedTaskIds(record);
  const linksChanged=request!==record.request||ids.length!==previous.length||ids.some(id=>!previous.includes(id));
  if(linksChanged){
   const eligible=new Set(eligibleDefectTasks(request,tasks).map(item=>item.id));
   if(!requests.some(item=>item.id===request)||!ids.length||
      ids.some(id=>!eligible.has(id)&&!(request===record.request&&previous.includes(id))))return null;
   Object.assign(updates,defectAttribution(request,ids,requests,tasks,teamGroups,request===record.request?record:undefined));
  }
  updates.task=ids[0]??'';
  updates.relatedTasks=ids.slice(1);
 }
 updates.revision=defectRevision(record,updates);
 return Object.fromEntries(Object.entries(updates).filter(([key,value])=>JSON.stringify(value??'')!==JSON.stringify(record[key]??'')));
}

export function ReviewSelect({label,values,value,onChange,disabled=false,placeholder,className,optionColors,labelValue=id=>id}){
 return <select className={className} aria-label={label} value={value??''} disabled={disabled} onChange={event=>onChange(event.target.value)}>
  {placeholder&&<option value="">{placeholder}</option>}
  {values.map(item=><option key={item} value={item} className={optionColors?.[item]}>{labelValue(item)}</option>)}
 </select>;
}

export function Acknowledgment({record,profile,date,sign}){
 const [name,setName]=useState('');
 const [accepted,setAccepted]=useState(false);
 const operators=escalatedOperators(record);
 const archived=record.acknowledgments.filter(entry=>!operators.includes(entry.operator)||entry!==currentAcknowledgment(record,entry.operator));
 const canSign=operators.includes(profile)&&record.status!=='Closed'&&!currentAcknowledgment(record,profile);
 return <section className="panel acknowledgment"><div className="panel-header"><h2>Operator acknowledgment</h2></div>
  <div className="review-padding">
  {!operators.length&&<p>Link an assigned task to identify the signing operator.</p>}
  {operators.map(operator=>{
   const signed=currentAcknowledgment(record,operator);
   return <p key={operator}>{signed?<><strong>{signed.signature}</strong> accepted revision {signed.revision} on {date(signed.signedAt)}.</>:
    <>Awaiting acknowledgment from <strong>{operator}</strong>.</>}</p>;
  })}
  {canSign&&<form onSubmit={e=>{e.preventDefault();if(accepted&&name.trim()===profile)sign(name.trim());}}>
   <label>Type your profile name<input aria-label="Signature name" value={name} onChange={e=>setName(e.target.value)} required /></label>
   <label className="signature-consent"><input type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)}/>
    I acknowledge and accept this RCA report.</label>
   <button className="primary" disabled={!accepted||name.trim()!==profile}>Sign acknowledgment</button>
  </form>}
  {archived.length>0&&<details><summary>Previous acknowledgments</summary><ul>{archived.map((entry,index)=>
   <li key={index}>{entry.signature} signed revision {entry.revision} · {date(entry.signedAt)}</li>)}</ul></details>}
  </div>
 </section>;
}

export function RcaTimeline({record,entries,date}){
 const statusOrder=defectStatuses.indexOf(record.status);
 const hasCreation=entries.some(entry=>entry.action==='Created defect report');
 const history=entries.map(entry=>{
  const status=entry.changes.find(change=>change.key==='status');
  const steps=entry.changes.filter(change=>Object.hasOwn(rcaSteps,change.key)).map(change=>rcaSteps[change.key]);
  const followups=entry.changes.filter(change=>['assignedTo','reviewedBy'].includes(change.key)).map(change=>
   (change.key==='assignedTo'?'Assigned to ':'Reviewed by ')+(change.to||'—'));
  return {...entry,summary:[status?(status.from?status.from+' → ':'')+status.to:'',...followups,...steps].filter(Boolean).join(' · '),
   stage:status?'status':steps.length?'step':'event'};
 });
 if(!hasCreation&&record.createdAt)history.push({action:'Report created',actor:record.createdBy,timestamp:record.createdAt,stage:'event'});
 return <aside className="panel rca-timeline"><div className="panel-header"><h2>RCA timeline</h2></div>
  <ol className="rca-progress" aria-label="RCA status progress">{defectStatuses.map((status,index)=><li key={status}
   className={index<=statusOrder?'reached':''} aria-current={index===statusOrder?'step':undefined}>{status}</li>)}</ol>
  <ol className="rca-events" aria-label="RCA milestones">
   {history.length?history.map((entry,index)=><li key={index} className={entry.stage}>
    <strong>{entry.action}</strong>{entry.summary&&<p>{entry.summary}</p>}
    <small>{date(entry.timestamp)}{entry.actor?' · '+entry.actor:''}</small>
   </li>):<li>Activity will appear here as this report changes.</li>}
  </ol>
 </aside>;
}

export function defectPeriod(day,mode){
 return mode==='Year'?[day.slice(0,4)+'-01-01',(Number(day.slice(0,4))+1)+'-01-01']:reportPeriod(day,mode);
}

export function defectReportRows(records,{dimension,team,account,operator,from,through,zone}){
 const rows=new Map();
 for(const record of records){
  const timestamp=record.createdAt==null?NaN:new Date(record.createdAt).getTime();
  if(!Number.isFinite(timestamp)||(account&&record.account!==account))continue;
  const day=dayAt(timestamp,zones[zone]);
  if(day<from||day>=through)continue;
  const links=record.taskAttributions.filter(item=>(!team||item.team===team)&&(!operator||item.operator===operator));
  if((team||operator)&&!links.length)continue;
  const keys=dimension==='Account'?[record.account]:[...new Set(links.map(item=>item[dimension.toLowerCase()]))];
  for(const key of keys){
   const matching=dimension==='Account'?links:links.filter(item=>item[dimension.toLowerCase()]===key);
   const name=key||'Unspecified';
   const row=rows.get(name)??{name,total:0,errors:0,open:0,critical:0,acknowledged:0};
   row.total++;
   row.errors+=new Set(matching.map(item=>item.task)).size;
   row.open+=Number(record.status!=='Closed');
   row.critical+=Number(record.severity==='Critical');
   row.acknowledged+=Number(matching.length>0&&matching.every(item=>currentAcknowledgment(record,item.operator)));
   rows.set(name,row);
  }
 }
 return [...rows.values()].sort((a,b)=>b.errors-a.errors||a.name.localeCompare(b.name));
}

export function DefectPerformance({records,profiles,groups:roster=groups,accountLabel=id=>id,zone}){
 const [dimension,setDimension]=useState('Operator');
 const [account,setAccount]=useState('');
 const [team,setTeam]=useState('');
 const [operator,setOperator]=useState('');
 const [period,setPeriod]=useState('Month');
 const [selectedDay,setSelectedDay]=useState('');
 const latest=records.filter(record=>record.createdAt!=null).map(record=>new Date(record.createdAt).getTime()).filter(Number.isFinite).reduce((max,at)=>Math.max(max,at),-Infinity);
 const day=selectedDay||dayAt(Number.isFinite(latest)?latest:Date.now(),zones[zone]);
 const [from,through]=defectPeriod(day,period);
 const last=dayOffset(through,-1);
 const accounts=[...new Set(records.map(record=>record.account).filter(Boolean))].sort();
 const links=records.flatMap(record=>record.taskAttributions);
 const teams=[...new Set([...roster.map(group=>group.team),...links.map(item=>item.team).filter(Boolean)])].sort();
 const operators=[...new Set([...Object.keys(profiles),...links.map(item=>item.operator)])].sort();
 const rows=defectReportRows(records,{dimension,team,account,operator,from,through,zone});
 const max=Math.max(1,...rows.map(row=>row.errors));
 const options=(name,items,value,change,display=id=>id)=><label>{name}<select value={value} onChange={e=>change(e.target.value)}>
  <option value="">All</option>{items.map(item=><option key={item} value={item}>{display(item)}</option>)}</select></label>;
 return <section className="panel defect-performance">
  <div className="panel-header"><div><h2>Task errors by {dimension.toLowerCase()}</h2>
   <p>Counts each linked task once per report, using the report’s creation date in your time zone.</p></div></div>
  <div className="timeline-controls defect-report-controls">
   <label>Period<ReviewSelect label="Reporting period" values={['Day','Week','Month','Year']} value={period} onChange={setPeriod}/></label>
   <label>Date<input type="date" value={day} onChange={e=>setSelectedDay(e.target.value)}/></label>
   <label>Group by<ReviewSelect label="Group RCA reports by" values={['Operator','Team','Account']} value={dimension} onChange={setDimension}/></label>
   {options('Operator',operators,operator,setOperator)}
   {options('Team',teams,team,setTeam)}
   {options('Account',accounts,account,setAccount,accountLabel)}
  </div>
  <p className="productivity-note">{from}{last!==from&&' – '+last}</p>
  <div className="table-wrap"><FilterTable exportName={'task-errors-'+period.toLowerCase()+'-'+from}
   exportColumns={[['Period start',from],['Period end',last]]}><thead><tr>
   <th data-filter-label={dimension}>{dimension}</th><th>Task errors</th><th>Reports</th><th>Open</th><th>Critical</th><th>Acknowledged</th></tr></thead>
   <tbody>{rows.map(row=><tr key={row.name}><th scope="row">{dimension==='Account'?accountLabel(row.name):row.name}</th>
    <td className="defect-bar-cell"><span>{row.errors}</span><span className="defect-bar" aria-hidden="true"><i style={{width:row.errors/max*100+'%'}}/></span></td>
    <td>{row.total}</td><td>{row.open}</td><td>{row.critical}</td><td>{row.acknowledged}</td></tr>)}</tbody></FilterTable></div>
  {!rows.length&&<p className="empty">No reports match these filters.</p>}
 </section>;
}
