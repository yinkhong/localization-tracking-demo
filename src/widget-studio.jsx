import React,{useEffect,useMemo,useRef,useState} from 'react';
import {DATASETS,makeWidget,widgetRows,evaluateWidget,FILTER_OPS,formatField} from './widget-studio-model';
import {WidgetVisual} from './widget-studio-charts';
import {insertWidget,moveWidget,sizeWidget,widgetSpan,widgetHeight,MIN_WIDGET_HEIGHT,MAX_WIDGET_HEIGHT} from './widget-layout';
import {useWidgetLayoutGestures} from './widget-layout-gestures';
import {studioExample} from './widget-studio-fixture';
import {downloadCsv} from './csv';
import './widget-studio.css';

const displays={donut:['◉','Donut'],vertical:['▥','Vertical bar'],horizontal:['▤','Horizontal bar'],line:['⌁','Line'],table:['▦','Table'],number:['#','Number']};
const sorts={'label-asc':'Category A–Z / earliest first','label-desc':'Category Z–A / latest first','value-desc':'Highest value first','value-asc':'Lowest value first'};
const aggs={count:'Count records',sum:'Sum a property',average:'Average a property'};
const filtersNoValue=new Set(['empty','not-empty','this-month','this-year','before-today','today','last-7-days']);
const sampleSettings=[
 ['active',{title:'Active requests',display:'donut',group:'status',filters:[{field:'phase',op:'is-not',value:'Complete'}]}],
 ['status',{title:'Requests by status',display:'donut',group:'status'}],
 ['month',{title:'Requests by account (monthly)',display:'vertical',group:'account',sort:'label-asc',filters:[{field:'createdAt',op:'this-month',value:''}]}],
 ['open',{title:'Open requests (prioritized)',display:'table',tableSort:'due',columns:['id','account','title','status','due'],filters:[{field:'phase',op:'is-not',value:'Complete'}],wide:true}],
 ['overdue',{title:'Overdue requests',display:'table',tableSort:'due',columns:['id','account','title','status','due'],filters:[{field:'overdue',op:'is',value:true}],wide:true}],
 ['stacked',{title:'Monthly requests by account and status',display:'vertical',group:'account',series:'phase',sort:'label-asc',filters:[{field:'createdAt',op:'this-month',value:''}],wide:true,full:true}],
 ['files',{title:'Monthly file count by account',display:'line',group:'account',series:'createdMonth',aggregation:'sum',measure:'fileCount',sort:'label-asc',wide:true,full:true}],
 ['ytd',{title:'Requests by account (year to date)',display:'horizontal',group:'account',filters:[{field:'createdAt',op:'this-year',value:''}],wide:true,full:true}],
];
const initial=()=>sampleSettings.map(([id,config])=>({...makeWidget('requests',config),...config,id}));
const distinct=values=>[...new Set(values.filter(x=>x!=null&&x!==''))].sort((a,b)=>String(a).localeCompare(String(b),undefined,{numeric:true}));
const fmt=n=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n??0);
function read(key){
 try {
  const p=JSON.parse(localStorage.getItem(key));if(!Array.isArray(p?.widgets))return {widgets:initial(),account:''};
  return {...p,widgets:p.widgets.filter(w=>DATASETS[w.source]&&displays[w.display])};
 }catch{return {widgets:initial(),account:''};}
}
function Select({label,value,set,options,empty,aria=label}){
 return <label className="ws-field"><span>{label}</span><select aria-label={aria} value={value} onChange={e=>set(e.target.value)}>
  {empty!=null&&<option value="">{empty}</option>}{options.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>;
}
function Toggle({children,value,set}){
 return <label className="ws-check"><input type="checkbox" checked={Boolean(value)} onChange={e=>set(e.target.checked)}/>{children}</label>;
}
const pairs=obj=>Object.entries(obj);
const fieldPairs=(fields,check=()=>true)=>pairs(fields).filter(([id,f])=>check(f,id)).map(([id,f])=>[id,f.label]);
const numeric=f=>f.type==='number';
const category=f=>f.type!=='number'&&f.type!=='date';
const metricValue=(config,n)=>config.measure==='loggedMinutes'||config.measure==='minutes'||config.measure==='estimatedMinutes'?fmt(n)+' min':fmt(n);

function RowsDialog({heading,rows,fields,zone,close,navigate,example}){
 const dialog=useRef(null);
 const [limit,setLimit]=useState(25);
 useEffect(()=>{const d=dialog.current;const trigger=document.activeElement;d.showModal();return()=>{d.close();if(trigger?.isConnected)trigger.focus({preventScroll:true});};},[]);
 const cols=['id','title','account','status','due'].filter(id=>fields[id]);
 return <dialog ref={dialog} className="ws-rows" aria-label="Widget records" onCancel={e=>{e.preventDefault();close();}}>
  <header><div><span className="ws-eyebrow">Filtered records</span><h2>{heading}</h2><p>{rows.length.toLocaleString()} matching record{rows.length===1?'':'s'}</p></div><button onClick={close}>Close</button></header>
  {rows.length?<div className="ws-record-table"><table><thead><tr>{cols.map(id=><th key={id} scope="col">{fields[id].label}</th>)}</tr></thead><tbody>
   {rows.slice(0,limit).map((row,i)=><tr key={row.key??row.id+':'+i}>{cols.map(id=><td key={id}>{id==='title'&&!example&&row.route&&row.target?<button className="link" onClick={()=>{close();navigate(row.route,row.target);}}>{formatField(row[id],fields[id],zone)}</button>:formatField(row[id],fields[id],zone)}</td>)}</tr>)}
  </tbody></table></div>:<p className="ws-empty">No records match these filters.</p>}
  {rows.length>limit&&<button className="ws-more" onClick={()=>setLimit(n=>n+25)}>Show 25 more</button>}
 </dialog>;
}

function WidgetEditor({starting,data,account,zone,now,mode,onCancel,onSave}){
 const [draft,setDraft]=useState(starting);
 const dlg=useRef(null),filterTitle=useRef(null);
 useEffect(()=>{const d=dlg.current;const trigger=document.activeElement;d.showModal();if(mode==='filters')filterTitle.current?.focus();return()=>{d.close();if(trigger?.isConnected)trigger.focus({preventScroll:true});};},[]);
 const fields=DATASETS[draft.source].fields;
 const current=data[draft.source]??[];
 const rows=account?current.filter(r=>r.account===account):current;
 const result=evaluateWidget(draft,rows,{zone,now});
 const chart=['donut','vertical','horizontal','line'].includes(draft.display);
 const change=delta=>setDraft(w=>({...w,...delta}));
 const switchSource=source=>{
  const old=DATASETS[draft.source]?.label;
  const title=draft.title&&draft.title!==old?draft.title:DATASETS[source].label;
  setDraft({...makeWidget(source),source,title,id:draft.id,display:draft.display,wide:draft.wide,full:draft.full,span:draft.span,height:draft.height,color:draft.color});
 };
 const alterFilter=(i,updates)=>{
  change({filters:draft.filters.map((f,j)=>i===j?{...f,...updates}:f)});
 };
 const setField=(i,field)=>{
  const meta=fields[field];const ops=FILTER_OPS[meta.type]??FILTER_OPS.text;
  alterFilter(i,{field,op:ops[0].id,value:meta.type==='boolean'?true:''});
 };
 const addFilter=()=>{
  const field=fields.account?'account':Object.keys(fields)[0],meta=fields[field];
  change({filters:[...draft.filters,{field,op:(FILTER_OPS[meta.type]??FILTER_OPS.text)[0].id,value:meta.type==='boolean'?true:''}]});
 };
 const save=e=>{
  e.preventDefault();if(!draft.title.trim())return;
  if((draft.filters??[]).some(f=>!filtersNoValue.has(f.op)&&(f.value===''||f.value==null)))return;
  onSave({...draft,title:draft.title.trim()});
 };
 return <dialog ref={dlg} className="ws-editor" aria-label="Widget settings" onCancel={e=>{e.preventDefault();onCancel();}}>
  <header className="ws-editor-header"><div><span className="ws-eyebrow">{draft.id?'Edit widget':'New widget'}</span><h2>View settings</h2></div><button type="button" aria-label="Close widget settings" onClick={onCancel}>Close</button></header>
  <form onSubmit={save}>
   <label className="ws-field">Widget title<input aria-label="Widget title" value={draft.title} onChange={e=>change({title:e.target.value})} maxLength={80} required/></label>
   <Select label="Source database" value={draft.source} set={switchSource} options={pairs(DATASETS).map(([key,m])=>[key,m.label])}/>
   <fieldset className="ws-section"><legend>Layout</legend><div className="ws-displays" aria-label="Chart type">
    {pairs(displays).map(([id,[icon,text]])=><button key={id} type="button" aria-pressed={draft.display===id} onClick={()=>change({display:id})}><span aria-hidden="true">{icon}</span>{text}</button>)}
   </div>
   <div className="ws-editor-size">
    <Select label="Widget width" value={String(widgetSpan(draft))} set={span=>change({span:Number(span)})} options={[["2","1/3"],["3","1/2"],["4","2/3"],["5","5/6"],["6","Full width"]]}/>
    <label className="ws-field">Widget height (px)<input aria-label="Widget height" type="number" min={MIN_WIDGET_HEIGHT} max={MAX_WIDGET_HEIGHT} value={draft.height??''} placeholder="Auto" onChange={e=>change({height:e.target.value===''?null:Number(e.target.value)})}/></label>
   </div></fieldset>
   {chart&&<fieldset className="ws-section"><legend>Category axis</legend>
    <Select label="Group by property" value={draft.group} set={group=>change({group,series:group===draft.series?'':draft.series})} options={fieldPairs(fields,category)} empty="All records"/>
    <Select label="Sort categories" value={draft.sort} set={sort=>change({sort})} options={pairs(sorts)}/>
    <Toggle value={draft.omitZero} set={omitZero=>change({omitZero})}>Omit zero values</Toggle>
   </fieldset>}
   {draft.display!=='table'&&<fieldset className="ws-section"><legend>Values and series</legend>
    <Select label="Calculation" value={draft.aggregation} set={aggregation=>change({aggregation,measure:aggregation==='count'?'':fieldPairs(fields,numeric)[0]?.[0]||'',cumulative:aggregation==='average'?false:draft.cumulative})} options={pairs(aggs).filter(([id])=>id==='count'||fieldPairs(fields,numeric).length)}/>
    {draft.aggregation!=='count'&&<Select label="Value property" value={draft.measure} set={measure=>change({measure})} options={fieldPairs(fields,numeric)}/>}
    {chart&&draft.display!=='donut'&&<Select label="Group into series" value={draft.series??''} set={series=>change({series})} options={fieldPairs(fields,(f,id)=>category(f)&&id!==draft.group)} empty="None"/>}
    {chart&&draft.display!=='donut'&&draft.aggregation!=='average'&&<Toggle value={draft.cumulative} set={cumulative=>change({cumulative})}>Cumulative values</Toggle>}
    {chart&&draft.display!=='donut'&&<label className="ws-field">Reference line (optional)<input aria-label="Reference line" inputMode="decimal" type="number" step="any" value={draft.referenceLine??''} onChange={e=>change({referenceLine:e.target.value===''?'':Number(e.target.value)})}/></label>}
    {chart&&<p className="ws-muted">Chart colors: D3 Category10</p>}
   </fieldset>}
   {draft.display==='table'&&<fieldset className="ws-section"><legend>Table properties</legend>
    <div className="ws-column-list">{pairs(fields).map(([id,f])=><Toggle key={id} value={draft.columns.includes(id)} set={on=>change({columns:on?[...draft.columns,id]:draft.columns.filter(x=>x!==id)})}>{f.label}</Toggle>)}</div>
    <Select label="Sort table by" value={draft.tableSort??''} set={tableSort=>change({tableSort})} options={fieldPairs(fields)} empty="Source order"/>
    {draft.tableSort&&<Select label="Table direction" value={draft.tableDirection??'asc'} set={tableDirection=>change({tableDirection})} options={[["asc","Ascending"],["desc","Descending"]]}/>}
   </fieldset>}
   <fieldset className="ws-section ws-filter-settings"><legend ref={filterTitle} tabIndex={-1}>Filters</legend>
    <Select label="Match filter rules" value={draft.logic??'all'} set={logic=>change({logic})} options={[["all","All rules (AND)"],["any","Any rule (OR)"]]}/>
    {(draft.filters??[]).map((f,i)=>{
     const meta=fields[f.field];if(!meta)return null;
     const ops=FILTER_OPS[meta.type]??FILTER_OPS.text;
     return <div className="ws-rule" key={i}>
      <Select label="Property" aria={'Filter '+(i+1)+' property'} value={f.field} set={field=>setField(i,field)} options={fieldPairs(fields)}/>
      <Select label="Condition" aria={'Filter '+(i+1)+' condition'} value={f.op} set={op=>alterFilter(i,{op,value:meta.type==='boolean'?true:''})} options={ops.map(o=>[o.id,o.label])}/>
      {!filtersNoValue.has(f.op)&&(meta.type==='boolean'?
       <Select label="Value" aria={'Filter '+(i+1)+' value'} value={String(f.value)} set={v=>alterFilter(i,{value:v==='true'})} options={[["true","Yes"],["false","No"]]}/>:
       meta.type==='select'&&!['contains','not-contains'].includes(f.op)?
       <Select label="Value" aria={'Filter '+(i+1)+' value'} value={f.value??''} set={value=>alterFilter(i,{value})} options={distinct(current.map(r=>r[f.field]).concat(f.value)).map(v=>[v,formatField(v,meta,zone)])} empty="Select value"/>:
       <label className="ws-field">Value<input aria-label={'Filter '+(i+1)+' value'} type={meta.type==='number'?'number':meta.type==='date'?'date':'text'} value={f.value??''} onChange={e=>alterFilter(i,{value:meta.type==='number'&&e.target.value!==''?Number(e.target.value):e.target.value})} required/></label>)}
      <button type="button" className="ws-rule-remove" aria-label={'Remove filter '+(i+1)} onClick={()=>change({filters:draft.filters.filter((_,j)=>j!==i)})}>Remove</button>
     </div>;
    })}
    <button type="button" onClick={addFilter}>+ Add filter</button>
   </fieldset>
   <fieldset className="ws-section"><legend>Live preview</legend>
    <p className="ws-muted" role="status">{result.rows.length.toLocaleString()} matching records</p>
    {result.missing>0&&<p className="ws-muted">{fmt(result.missing)} matching records lack this numeric value and are not included in the calculation.</p>}
    <WidgetVisual config={draft} result={result} fields={fields} formatValue={n=>metricValue(draft,n)} formatCell={(row,id)=>formatField(row[id],fields[id],zone)}/>
   </fieldset>
   <footer><button type="button" onClick={onCancel}>Cancel</button><button type="submit" className="primary">Save widget</button></footer>
  </form>
 </dialog>;
}

export function WidgetStudio(props){
 return <StudioForProfile key={props.profile+':'+props.role} {...props}/>;
}
function StudioForProfile({profile,role,accessLevel,zone='Pacific',now=Date.now(),navigate,defaultExample=false,...dataProps}){
 const key='production-workspace:widget-studio:v1:'+profile;
 const [prefs,setPrefs]=useState(()=>read(key));
 const [example,setExample]=useState(defaultExample);
 const canEdit=accessLevel==='admin'||accessLevel==='superadmin';
 const [editingRequested,setEditing]=useState(false);
 const editing=canEdit&&editingRequested;
 const [draft,setDraft]=useState(null);
 const [details,setDetails]=useState(null);
 const [notice,setNotice]=useState('');
 const gridRef=useRef(null);
 const addAnchor=useRef(null);
 const minute=Math.floor(now/60000)*60000;
 const fictional=useMemo(()=>example?studioExample(minute):null,[example,minute]);
 const data=useMemo(()=>widgetRows({...dataProps,...fictional,profile,role,zone,now:minute}),[dataProps.requests,dataProps.tasks,dataProps.files,dataProps.defects,dataProps.statuses,dataProps.requestStatuses,dataProps.teamGroups,dataProps.taskTypes,dataProps.estimates,dataProps.blockedTask,fictional,profile,role,zone,minute]);
 const available=distinct(Object.values(data).flatMap(rows=>rows.map(r=>r.account)));
 const account=available.includes(prefs.account)?prefs.account:'';
 const save=patch=>{
  const next={...prefs,...patch};setPrefs(next);
  try{localStorage.setItem(key,JSON.stringify(next));setNotice('Saved for this profile on this browser.');}catch{setNotice('Changes are saved for this visit only.');}
 };
 const commitOrder=(id,targetId,after)=>{
  const widgets=moveWidget(prefs.widgets,id,targetId,after);
  if(widgets!==prefs.widgets)save({widgets});
 };
 const commitSize=(id,span,height)=>save({widgets:sizeWidget(prefs.widgets,id,span,height)});
 const gesture=useWidgetLayoutGestures({editing,gridRef,onMove:commitOrder,onResize:commitSize});
 const saveWidget=item=>{
  if(!canEdit||!editing)return;
  const placement=addAnchor.current;addAnchor.current=null;
  const widgets=item.id?prefs.widgets.map(w=>w.id===item.id?item:w):
   insertWidget(prefs.widgets,{...item,id:crypto.randomUUID()},placement?.id,placement?.after??true);
  save({widgets});setDraft(null);
 };
 const position=(i,delta)=>{
  const next=prefs.widgets[i+delta],current=prefs.widgets[i];if(!next||!current)return;
  commitOrder(current.id,next.id,delta>0);
 };
 const configure=(item,mode='full')=>{if(editing){addAnchor.current=null;setDraft({item,mode});}};
 const add=(id=null,after=true)=>{
  if(!editing)return;
  addAnchor.current={id,after};
  setDraft({item:{...makeWidget('requests'),title:'New widget'}});
 };
 const editLayout=()=>{if(!canEdit)return;gesture.cancel();setEditing(s=>!s);};
 function keyResize(e,w,span,height){
  let nextWidth=span,nextHeight=height;
  if(e.key==='ArrowLeft')nextWidth--;
  else if(e.key==='ArrowRight')nextWidth++;
  else if(e.key==='ArrowUp'||e.key==='ArrowDown')nextHeight=(height??e.currentTarget.closest('article').offsetHeight)+(e.key==='ArrowUp'?-30:30);
  else return;
  e.preventDefault();commitSize(w.id,nextWidth,nextHeight);
 }
 const scope=rows=>account?rows.filter(r=>r.account===account):rows;
 const outcomes=useMemo(()=>prefs.widgets.map(w=>[w,evaluateWidget(w,scope(data[w.source]??[]),{zone,now:minute})]),[prefs.widgets,data,account,zone,minute]);
 const rowView=(widget,result,group,entry)=>{
  const cumulative=widget.cumulative&&['vertical','horizontal','line'].includes(widget.display)&&widget.aggregation!=='average';
  let rows=result.rows;
  let suffix=group;
  if(entry?.rows){
   if(cumulative){
    const index=result.groups.findIndex(g=>g.name===group);
    rows=index>=0?result.groups.slice(0,index+1).flatMap(g=>g.rows??[]):entry.rows;
    suffix='Cumulative through '+group;
   }else rows=entry.rows;
  }
  setDetails({heading:suffix?widget.title+' · '+suffix:widget.title,fields:DATASETS[widget.source].fields,rows});
 };
 return <section className="ws-studio" aria-label="Widget Studio">
  <header className="ws-heading"><div><span className="ws-eyebrow">Dashboard builder</span><h2>Request metrics</h2><p>Charts and tables are individual widgets. Choose their source, properties and filters.</p></div><div className="ws-actions">
   <button onClick={()=>{setExample(!example);setDetails(null);}} aria-pressed={example}>{example?'Use tracker records':'Load sample data'}</button>
   {canEdit&&<button onClick={editLayout} aria-pressed={editing}>{editing?'Done editing':'Edit layout'}</button>}
   {editing&&<button className="primary" onClick={()=>add()}>+ Add widget</button>}
  </div></header>
  {example&&<div className="ws-demo">Fictional examples only. No records from the reference screenshots are included.</div>}
  <div className="ws-toolbar"><Select label="Dashboard account" value={account} set={account=>save({account})} options={available.map(a=>[a,a])} empty="All accounts"/><span className="ws-muted" aria-live="polite">{notice||'The dashboard account filter combines with each widget’s own rules.'}</span>
   {editing&&<button onClick={()=>save({widgets:initial()})}>Load request metrics starter layout</button>}
  </div>
  {editing&&<div className="ws-edit-banner"><div><strong>Edit mode</strong><span>Drag a widget by its handle. Use + Insert after or drag the corner to resize. Arrow controls work without dragging.</span></div><button onClick={()=>add(null,false)}>+ Insert at beginning</button></div>}
  <div className={'ws-grid'+(editing?' ws-grid-editing':'')} ref={gridRef}>{outcomes.map(([w,result],i)=>{
   const fields=DATASETS[w.source].fields;
   const over=gesture.moving?.overId===w.id&&gesture.moving?.id!==w.id;
   const effective=gesture.resizing?.id===w.id?gesture.resizing:null;
   const span=effective?.span??widgetSpan(w),height=effective?.height??widgetHeight(w);
   return <article className={'ws-widget'+(over?(gesture.moving.after?' ws-drop-after':' ws-drop-before')+(gesture.moving.axis==='y'?' ws-drop-vertical':''):'')+(gesture.moving?.id===w.id?' ws-widget-moving':'')+(height?' ws-widget-sized':'')+(effective?' ws-widget-sizing':'')} key={w.id} aria-label={w.title} data-widget-id={w.id} data-span={span} data-height={height??''} style={{'--ws-span':span,'--ws-tablet-span':span>=4?2:1,...(height?{'--ws-height':height+'px'}:{})}}>
    <header><div className="ws-widget-title">
     {editing&&<button type="button" className="ws-grab" aria-label={'Drag '+w.title} title="Drag to move; arrow keys also work" onPointerDown={e=>gesture.startMove(e,w)} onKeyDown={e=>{if(e.key.startsWith('Arrow')){e.preventDefault();position(i,['ArrowLeft','ArrowUp'].includes(e.key)?-1:1);}}}><span aria-hidden="true">⠿</span></button>}
     <div><h3>{w.title}</h3><small>{DATASETS[w.source].label}</small></div></div>
     {editing&&<div className="ws-card-actions">
      <button type="button" aria-label={'Filters for '+w.title} onClick={()=>configure(w,'filters')}>Filters</button>
      <button type="button" aria-label={'Settings for '+w.title} onClick={()=>configure(w)}>Settings</button>
     </div>}
    </header>
    <div className="ws-widget-body">
    {result.missing>0&&<p className="ws-muted ws-missing">{fmt(result.missing)} missing values excluded</p>}
    <WidgetVisual config={w} result={result} fields={fields} formatValue={n=>metricValue(w,n)} formatCell={(r,id)=>formatField(r[id],fields[id],zone)} onGroup={(group,entry)=>rowView(w,result,group,entry)}
     openRecord={r=>!example&&r.route&&r.target?navigate(r.route,r.target):rowView(w,{rows:[r]})}/>
    </div>
    <footer>
     <button className="link" onClick={()=>rowView(w,result)}>View {result.rows.length.toLocaleString()} records</button>
     {editing&&<><button aria-label={'Move '+w.title+' earlier'} disabled={!i} onClick={()=>position(i,-1)}>↑</button><button aria-label={'Move '+w.title+' later'} disabled={i===prefs.widgets.length-1} onClick={()=>position(i,1)}>↓</button>
      <button aria-label={'Insert after '+w.title} onClick={()=>add(w.id)}>+ Insert after</button>
      <button onClick={()=>save({widgets:insertWidget(prefs.widgets,{...w,title:w.title+' copy',id:crypto.randomUUID()},w.id)})}>Duplicate</button>
      <button onClick={()=>save({widgets:prefs.widgets.filter(x=>x.id!==w.id)})}>Remove</button></>}
     {w.display==='table'&&<button disabled={!result.rows.length} className="link" onClick={()=>downloadCsv('widget-records',w.columns.filter(id=>fields[id]).map(id=>fields[id].label),result.rows.map(row=>w.columns.filter(id=>fields[id]).map(id=>formatField(row[id],fields[id],zone))))}>CSV</button>}
     {editing&&<button type="button" className="ws-resize" aria-label={'Resize '+w.title} title="Drag to resize; Left/Right changes width, Up/Down changes height" onPointerDown={e=>gesture.startResize(e,w,span)} onKeyDown={e=>keyResize(e,w,span,height)}><span aria-hidden="true">◢</span></button>}
    </footer>
   </article>;
  })}</div>
  {gesture.moving&&<span className="ws-drag-preview" aria-hidden="true" style={{left:gesture.moving.x,top:gesture.moving.y}}>{gesture.moving.title}</span>}
  {!prefs.widgets.length&&<p className="ws-empty">{editing?'Add a widget to start a dashboard.':canEdit?'Enter Edit layout to add your first widget.':'No widgets are available in this view.'}</p>}
  {canEdit&&editing&&draft&&<WidgetEditor starting={draft.item} mode={draft.mode} {...{data,account,zone,now:minute}} onCancel={()=>setDraft(null)} onSave={saveWidget}/>}
  {details&&<RowsDialog {...details} {...{zone,navigate,example}} close={()=>setDetails(null)}/>}
 </section>;
}
