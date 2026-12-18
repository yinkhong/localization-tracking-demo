import React,{useEffect,useMemo,useRef,useState} from 'react';
import {blockedTask} from './status';
import {formatZoned} from './time-zone.js';
import {dashboardRows,runWidget,defaultCard,prefsDefault,presets,metricLabels,groupLabels,dateLabels,calcLabels,periodLabels,
 calcsFor,groupsFor,datesFor,sourceFor,numericMetric} from './personal-dashboard-model.js';
import './personal-dashboard.css';

const optionPairs=(keys,labels)=>keys.map(key=>[key,labels[key]]);
const allScope={account:'',period:'all',from:'',to:''};
const distinct=values=>[...new Set(values.filter(Boolean))].sort();
const labelValue=(source,props,value)=>source==='account'?props.accountLabel(value):source==='type'?props.typeLabel(value):source==='status'?props.taskStatuses.find(x=>x.id===value)?.label??value:value;
const formatValue=(value,metric)=>numericMetric(metric)?
 (value===0?'0 min':value>=60?`${new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(value/60)} h`:`${new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value)} min`):
 new Intl.NumberFormat().format(value);

function Choice({title,value,options,onChange,any}){
 return <label className="pd-field"><span>{title}</span><select value={value} onChange={e=>onChange(e.target.value)}>
  {any!=null&&<option value="">{any}</option>}{options.map(([key,name])=><option key={key} value={key}>{name}</option>)}
 </select></label>;
}
function Period({item,patch,label='Period'}){
 return <><Choice title={label} value={item.period} options={Object.entries(periodLabels)} onChange={period=>patch({period})}/>
  {item.period==='custom'&&<><label className="pd-field">From<input type="date" value={item.from} max={item.to||undefined} onChange={e=>patch({from:e.target.value})}/></label>
   <label className="pd-field">Through<input type="date" value={item.to} min={item.from||undefined} onChange={e=>patch({to:e.target.value})}/></label>
  </>}</>;
}
function Dialog({title,onClose,children}){
 const ref=useRef(null);
 useEffect(()=>{
  const el=ref.current;
  if(!el.open)el.showModal();
  return ()=>{if(el.open)el.close();};
 },[]);
 return <dialog ref={ref} aria-label={title} className="pd-dialog" onCancel={e=>{e.preventDefault();onClose();}}>
  <div className="pd-dialog-header"><h2>{title}</h2><button type="button" aria-label="Close dialog" onClick={onClose}>×</button></div>
  {children}
 </dialog>;
}
function WidgetEditor({card,opts,onClose,onSave}){
 const [draft,setDraft]=useState(card);
 const patch=value=>setDraft(d=>({...d,...value}));
 const fields=sourceFor(draft.metric)!=='Requests';
 const changeMetric=metric=>{
  const next={metric};
  if(!calcsFor(metric).includes(draft.calc))next.calc=calcsFor(metric)[0];
  if(!groupsFor(metric).includes(draft.group))next.group='none';
  if(!datesFor(metric).includes(draft.dateBasis))next.dateBasis=datesFor(metric)[0];
  patch(next);
 };
 return <Dialog title={card.id?'Configure widget':'Add a widget'} onClose={onClose}>
  <form onSubmit={e=>{e.preventDefault();onSave(draft);}}>
   <p>Choose what to measure and how this card breaks it down.</p>
   <div className="pd-form-grid">
    <label className="pd-field">Widget title <input value={draft.title} placeholder={metricLabels[draft.metric]} onChange={e=>patch({title:e.target.value})} maxLength={70}/></label>
    <Choice title="Metric" value={draft.metric} options={Object.entries(metricLabels)} onChange={changeMetric}/>
    <Choice title="Calculation" value={draft.calc} options={optionPairs(calcsFor(draft.metric),calcLabels)} onChange={calc=>patch({calc})}/>
    <Choice title="Group by" value={draft.group} options={optionPairs(groupsFor(draft.metric),groupLabels)} onChange={group=>patch({group})}/>
    <Choice title="Date basis" value={draft.dateBasis} options={optionPairs(datesFor(draft.metric),dateLabels)} onChange={dateBasis=>patch({dateBasis})}/>
    <Choice title="Card width" value={draft.width} options={[['half','Half width'],['wide','Full width']]} onChange={width=>patch({width})}/>
   </div>
   <fieldset><legend>Card filters</legend><div className="pd-form-grid">
    <Choice title="Card account" value={draft.account} options={opts.accounts} any="Any account" onChange={account=>patch({account})}/>
    <Period item={draft} patch={patch} label="Card period"/>
    {fields&&<>
     <Choice title="Card operator" value={draft.operator} options={[['@me','Me'],...opts.people]} any="Any operator" onChange={operator=>patch({operator})}/>
     <Choice title="Card team" value={draft.team} options={opts.teams} any="Any team" onChange={team=>patch({team})}/>
     <Choice title="Card task type" value={draft.type} options={opts.types} any="Any task type" onChange={type=>patch({type})}/>
     <Choice title="Card task status" value={draft.status} options={opts.statuses} any="Any task status" onChange={status=>patch({status})}/>
    </>}
   </div></fieldset>
   <div className="pd-actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary" type="submit">Save widget</button></div>
  </form>
 </Dialog>;
}
function Details({title,rows,card,group,onClose,navigate,zone,display}){
 const [limit,setLimit]=useState(25);
 const stamp=value=>Number.isFinite(value)?formatZoned(value,zone,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'No date';
 return <Dialog title={title} onClose={onClose}>
  <p>{group||'All matching records'} · {rows.length} {card.metric==='worked'?(card.group==='day'?'work segments':'work sessions'):'records'}</p>
  <div className="table-wrap"><table><thead><tr><th>Record</th><th>Account</th><th>{card.metric==='worked'?'Time included':dateLabels[card.dateBasis]}</th>{numericMetric(card.metric)&&<th>Effort</th>}</tr></thead>
   <tbody>{rows.slice(0,limit).map(row=><tr key={row.key}><td><button className="link record" onClick={()=>{onClose();navigate(row.route,row.target);}}>{row.name}</button><small>{row.target}{row.operator?' · '+row.operator:''}</small></td>
    <td>{row.account?display('account',row.account):'—'}</td><td>{card.metric==='worked'?stamp(row.segmentStart)+' to '+stamp(row.segmentEnd):stamp(row[card.dateBasis])}</td>
    {numericMetric(card.metric)&&<td>{row.value==null?'Not estimated':formatValue(row.value,card.metric)}</td>}</tr>)}</tbody>
  </table></div>
  {!rows.length&&<p>No records match the current filters.</p>}
  {rows.length>limit&&<div className="pd-actions"><button type="button" onClick={()=>setLimit(n=>n+25)}>Show 25 more</button></div>}
 </Dialog>;
}

export function PersonalDashboard(props){
 return <DashboardProfile key={props.profile+':'+props.role} {...props}/>;
}
function DashboardProfile(props){
 const {requests=[],tasks=[],estimates={},teamGroups=[],profile,role,zone,people=[],taskTypes=[],taskStatuses=[],navigate}=props;
 const storageKey='production-workspace:personal-dashboards:v1:'+profile;
 const [prefs,setPrefs]=useState(()=>{
  try{
   const saved=JSON.parse(localStorage.getItem(storageKey));
   if(saved&&Object.hasOwn(presets,saved.active)&&saved.layouts&&typeof saved.layouts==='object')return saved;
  }catch{}
  return prefsDefault(role);
 });
 const [custom,setCustom]=useState(false),[editing,setEditing]=useState(null),[detail,setDetail]=useState(null),[saved,setSaved]=useState('');
 const layout=prefs.layouts[prefs.active], cards=layout?.cards??presets[prefs.active], scope={...allScope,...layout?.scope};
 const store=next=>{
  setPrefs(next);
  try{localStorage.setItem(storageKey,JSON.stringify(next));setSaved('Saved for '+profile+' on this browser.');}
  catch{setSaved('Changes are available for this session only. Browser storage is unavailable.');}
 };
 const update=change=>store({...prefs,layouts:{...prefs.layouts,[prefs.active]:{cards,scope,...change}}});
 const data=useMemo(()=>dashboardRows({requests,tasks,estimates,teamGroups,profile,role,taskStatuses,blockedTask}),[requests,tasks,estimates,teamGroups,profile,role,taskStatuses]);
 const display=(dim,val)=>labelValue(dim,{...props,taskStatuses},val);
 const opts={
  accounts:distinct(data.Requests.map(x=>x.account).concat(data.Tasks.map(x=>x.account))).map(id=>[id,display('account',id)]),
  people:(role==='Operator'?[profile]:distinct([...people,...data['Work sessions'].map(x=>x.operator)])).map(x=>[x,x]),
  teams:distinct([...teamGroups.map(x=>x.team),...data.Tasks.map(x=>x.team)]).map(x=>[x,x]),
  types:taskTypes.map(x=>[x.id,x.label]),statuses:taskStatuses.map(x=>[x.id,x.label]),
 };
 const move=(i,offset)=>{
  const next=[...cards],other=i+offset;
  if(other<0||other>=cards.length)return;
  [next[i],next[other]]=[next[other],next[i]];
  update({cards:next});
 };
 function saveCard(draft){
  update({cards:draft.id?cards.map(c=>c.id===draft.id?draft:c):[...cards,{...draft,id:crypto.randomUUID()}]});
  setEditing(null);
 }
 return <section className="pd-shell" aria-label="Personal dashboards">
  <div className="pd-banner">
   <div><span className="pd-kicker">Personal workspace</span><h2>{prefs.active}</h2>
    <p>{prefs.active==='PM Delivery'?'Spot delivery risk and open the requests behind it.':prefs.active==='Team Capacity'?'Compare ready workload, estimates and completed work sessions.':'See what is ready, what is waiting, and where your time went.'}</p></div>
   <div className="pd-actions"><button type="button" aria-pressed={custom} onClick={()=>setCustom(!custom)}>{custom?'Done customizing':'Customize dashboard'}</button>
    <button className="primary" type="button" onClick={()=>setEditing({...defaultCard})}>+ Add widget</button></div>
  </div>
  <div className="pd-toolbar">
   <div className="pd-tabs" aria-label="Dashboard templates">
    {Object.keys(presets).map(template=><button key={template} type="button" aria-pressed={prefs.active===template} onClick={()=>{store({...prefs,active:template});setDetail(null);}}>{template}</button>)}
   </div>
   <div className="pd-filters" aria-label="Dashboard filters">
    <Choice title="Dashboard account" value={scope.account} options={opts.accounts} any="All accounts" onChange={account=>update({scope:{...scope,account}})}/>
    <Period item={scope} label="Dashboard period" patch={patch=>update({scope:{...scope,...patch}})}/>
   </div>
  </div>
  <div className="pd-caption"><small>Dashboard filters combine with each card’s filters. Settings are private to this demo profile and browser.</small>
   <small aria-live="polite">{saved}</small></div>
  {custom&&<div className="pd-edit-note"><span>Use the arrows to move widgets and the width button to resize. Changes save automatically.</span>
   <button type="button" onClick={()=>update({cards:presets[prefs.active],scope:allScope})}>Restore template</button></div>}
  <div className="pd-grid">
   {cards.map((card,idx)=>{
    const result=runWidget(data,card,scope,profile,zone);
    const title=card.title.trim()||metricLabels[card.metric];
    const max=Math.max(1,result.groups[0]?.value??0,...result.groups.map(g=>g.value));
    const selection=(rows,group)=>setDetail({title,rows,card,group});
    const visibleFilters=[card.account&&display('account',card.account),card.period!=='all'&&periodLabels[card.period],
     ...(sourceFor(card.metric)!=='Requests'?[card.team,card.type&&display('type',card.type),card.status&&display('status',card.status),card.operator==='@me'?'Me':card.operator]:[])].filter(Boolean);
    return <article className={'pd-card '+(card.width==='wide'?'pd-wide':'')} key={card.id}>
     <div className="pd-card-heading"><div><small>{sourceFor(card.metric)} · {calcLabels[card.calc]}</small><h3>{title}</h3></div>
      {custom&&<button type="button" aria-label={'Configure '+title} onClick={()=>setEditing(card)}>Edit</button>}</div>
     <button className="pd-total" type="button" onClick={()=>selection(result.rows)} aria-label={'Drill into '+title}>{formatValue(result.total,card.metric)}</button>
     <small className="pd-meta">{result.count} {card.metric==='worked'?'sessions':'records'} · {dateLabels[card.dateBasis]}{visibleFilters.length?' · '+visibleFilters.join(' / '):''}</small>
     {result.missing>0&&<small>{result.missing} records lack an estimate.</small>}
     {card.metric==='worked'&&<small>Closed sessions only; running timers and undated legacy totals are excluded.</small>}
     {card.group!=='none'&&result.groups.length>0&&<div className="pd-bars">
      {result.groups.slice(0,8).map(group=><button key={group.key} type="button" className="pd-bar" aria-label={title+' — '+display(card.group,group.key)} onClick={()=>selection(group.rows,display(card.group,group.key))}>
       <span>{display(card.group,group.key)}</span><i aria-hidden="true"><b style={{width:(group.value/max*100)+'%'}}/></i><strong>{formatValue(group.value,card.metric)}</strong>
      </button>)}
      {result.groups.length>8&&<small>Showing 8 groups. Open the total for all matching records.</small>}
     </div>}
     {!result.count&&<div className="pd-empty">No records in this view.</div>}
     {custom&&<div className="pd-widget-tools">
      <button type="button" aria-label={'Move earlier: '+title} disabled={idx===0} onClick={()=>move(idx,-1)}>↑</button>
      <button type="button" aria-label={'Move later: '+title} disabled={idx===cards.length-1} onClick={()=>move(idx,1)}>↓</button>
      <button type="button" aria-label={'Resize '+title} onClick={()=>update({cards:cards.map(c=>c.id===card.id?{...c,width:c.width==='wide'?'half':'wide'}:c)})}>{card.width==='wide'?'Half width':'Full width'}</button>
      <button type="button" aria-label={'Remove '+title} onClick={()=>update({cards:cards.filter(c=>c.id!==card.id)})}>Remove</button>
     </div>}
    </article>;
   })}
  </div>
  {!cards.length&&<div className="pd-empty">No widgets in this dashboard. Add one or restore the template.</div>}
  {editing&&<WidgetEditor card={editing} opts={opts} onSave={saveCard} onClose={()=>setEditing(null)}/>}
  {detail&&<Details {...detail} zone={zone} display={display} navigate={navigate} onClose={()=>setDetail(null)}/>}
 </section>;
}
