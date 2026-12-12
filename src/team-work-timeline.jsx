import {downloadCsv} from './csv';
import {Icon} from './icons';
import {FilterTable} from './column-filters';
import React, {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {zones} from './data';
import {formatZoned} from './time-zone';
import {dayAt,dayOffset,memberMetrics,shiftWindows,unavailableWindows} from './productivity-data';

const steps=[60,30,15,5,1];
const tickWidth=48;
const buffer=7;
const size=15;
const labelWidth=122;
const kinds={shift:'Shift',unavailable:'Unavailable',scheduled:'Scheduled',actual:'Worked',completed:'Completed',plannedBreak:'Booked break',actualBreak:'Break taken'};
const time=(value,zone)=>formatZoned(value,zone,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const calendar=(value,zone)=>new Intl.DateTimeFormat('en-US',{timeZone:zones[zone],weekday:'short',month:'short',day:'numeric'}).format(value);
const labelFor=(event,zone,typeLabel)=>[
 kinds[event.kind],event.task&&typeLabel(event.task.type),event.task?.file,event.task?.id,
 time(event.start,zone)+(event.end>event.start?' – '+time(event.end,zone):''),event.detail,
].filter(Boolean).join(' · ');

export function TeamWorkTimeline({day,people,team,teamGroups,events,shifts,timeOff,zone,now,toInstant,typeLabel,navigate,archivedFiles}){
 const [window,setWindow]=useState(()=>({day,at:Date.now(),revision:0}));
 const [visibleDay,setVisibleDay]=useState(day);
 const [expanded,setExpanded]=useState(()=>new Set());
 const toggleMember=name=>setExpanded(current=>{
  const next=new Set(current);
  if(next.has(name))next.delete(name);
  else next.add(name);
  return next;
 });
 const [zoom,setZoom]=useState(steps.indexOf(15));
 const [viewport,setViewport]=useState([0,1000]);
 const anchor=useRef(null);
 const zoomWheel=useRef(null);
 const tickMinutes=steps[zoom];
 const msPerPixel=tickMinutes*60000/tickWidth;
 const pane=useRef(null);
 const lastDate=useRef(day);
 const dates=useMemo(()=>Array.from({length:size+1},(_,index)=>{
  const key=dayOffset(window.day,index-buffer);
  return {key,start:Date.parse(toInstant(key+'T00:00',zone))};
 }),[window.day,zone,toInstant]);
 const leftDay=dates[0],rightDay=dates.at(-1);
 const chartWidth=(rightDay.start-leftDay.start)/msPerPixel;
 const position=value=>Math.max(0,Math.min(chartWidth,(value-leftDay.start)/msPerPixel));
 function jump(target,at=null){
  setVisibleDay(target);
  setWindow(previous=>({day:target,at,revision:previous.revision+1}));
 }
 useLayoutEffect(()=>{
  if(day===lastDate.current)return;
  lastDate.current=day;
  jump(day);
 },[day]);
 useLayoutEffect(()=>{
  const element=pane.current;
  if(!element)return;
  const available=element.clientWidth-labelWidth;
  const center=position(window.at??(dates[buffer].start+dates[buffer+1].start)/2);
  const point=anchor.current;
  anchor.current=null;
  element.scrollLeft=Math.max(0,point?position(point.time)-point.offset:center-available/2);
  setViewport([element.scrollLeft,element.clientWidth]);
 },[window,zone,zoom]);
 function changeZoom(direction,offset){
  const next=Math.max(0,Math.min(steps.length-1,zoom+direction));
  if(next===zoom)return;
  const element=pane.current;
  const focal=offset??(element.clientWidth-labelWidth)/2;
  const coordinate=Math.max(0,Math.min(chartWidth-1,element.scrollLeft+focal));
  anchor.current={offset:focal,time:leftDay.start+coordinate*msPerPixel};
  setZoom(next);
 }
 zoomWheel.current=event=>{
  if(!event.shiftKey||event.ctrlKey||event.metaKey)return;
  const movement=event.deltaY||event.deltaX;
  if(!movement)return;
  event.preventDefault();
  const bounds=pane.current.getBoundingClientRect();
  const offset=Math.max(0,event.clientX-bounds.left-labelWidth);
  changeZoom(movement<0?1:-1,offset);
 };
 useLayoutEffect(()=>{
  const element=pane.current;
  const wheel=event=>zoomWheel.current(event);
  const observer=new ResizeObserver(()=>setViewport([element.scrollLeft,element.clientWidth]));
  observer.observe(element);
  element.addEventListener('wheel',wheel,{passive:false});
  return ()=>{element.removeEventListener('wheel',wheel);observer.disconnect();};
 },[]);
 function onScroll(){
  const element=pane.current;
  setViewport([element.scrollLeft,element.clientWidth]);
  const center=element.scrollLeft+(element.clientWidth-labelWidth)/2;
  const instant=leftDay.start+center*msPerPixel;
  const index=dates.findIndex(date=>date.start>instant)-1;
  if(index<0)return;
  const day=dates[index].key;
  setVisibleDay(day);
  if(index<=1||index>=size-2)jump(day,instant);
 }
 const showNow=now>=leftDay.start&&now<rightDay.start;
 const windows=Object.fromEntries(people.map(name=>[name,shiftWindows(leftDay.key,rightDay.key,shifts[name],zones,toInstant,zone,timeOff[name])]));
 const rows=memberMetrics(people,teamGroups,events,windows,leftDay.start,rightDay.start,team);
 const focusedDay=dates.find(date=>date.key===visibleDay)??dates[buffer];
 const detailEnd=dates[dates.indexOf(focusedDay)+1].start;
 function exportTimeline(){
  const data=rows.flatMap(row=>timelineItems(
   row.rows,row.shifts,
   unavailableWindows(timeOff[row.name]??[],toInstant,focusedDay.start,detailEnd),focusedDay.start,detailEnd,
  ).map(item=>[row.name,kinds[item.kind],formatZoned(Math.max(focusedDay.start,item.start),zone,{dateStyle:'short',timeStyle:'short'}),
   formatZoned(Math.min(detailEnd,item.end),zone,{dateStyle:'short',timeStyle:'short'}),item.task?.id,
   item.task?.file,item.task&&typeLabel(item.task.type),item.detail]));
  downloadCsv('team-timeline-'+focusedDay.key,['Member','Type','Start','End','Task ID','File','Task type','Detail'],data);
 }
 return <section className="panel team-timeline">
  <div className="panel-header filters">
   <div><h2>Team work timeline</h2>
    <p>{calendar(focusedDay.start,zone)} · {time(focusedDay.start,zone).split(' ').at(-1)}</p></div>
   <div className="timeline-controls">
    <button aria-label="Previous timeline day" onClick={()=>jump(dayOffset(visibleDay,-1))}><Icon name="chevron-left"/></button>
    <button aria-label="Next timeline day" onClick={()=>jump(dayOffset(visibleDay,1))}><Icon name="chevron-right"/></button>
    <div className="timeline-zoom" aria-label="Horizontal zoom" title="Hold Shift and scroll to zoom">
     <button aria-label="Zoom out" disabled={zoom===0} onClick={()=>changeZoom(-1)}><Icon name="minus"/></button>
     <output aria-label="Timeline resolution">{tickMinutes===60?'1 hour':tickMinutes+' min'}</output>
     <button aria-label="Zoom in" disabled={zoom===steps.length-1} onClick={()=>changeZoom(1)}><Icon name="plus"/></button>
    </div>
    <button type="button" onClick={exportTimeline}>Export CSV</button>
    <button className="timeline-now-button" onClick={()=>{const instant=Date.now();jump(dayAt(instant,zones[zone]),instant);}}>Now</button>
   </div>
  </div>
  <div className="timeline-legend">{Object.entries(kinds).map(([kind,label])=>
   <span key={kind}><i className={'productivity-'+kind}/>{label}</span>)}
   <span><i className="timeline-off-hours"/>Outside shift</span></div>
  <div className="team-timeline-scroll" role="region" aria-label="Scrollable timeline" tabIndex="0" ref={pane} onScroll={onScroll}>
   <div className="team-timeline-grid" style={{'--timeline-name':labelWidth+'px','--timeline-tick':tickWidth+'px',width:labelWidth+chartWidth}}>
    {showNow&&<div className="team-now-line" aria-label={'Current time '+time(now,zone)}
     style={{left:labelWidth+position(now)}}><span>{time(now,zone)}</span></div>}
    <div className="team-timeline-row team-timeline-axis">
     <div className="team-timeline-name">Member</div>
     <div className="team-timeline-track">{dates.slice(0,-1).map(({key,start},index)=>{
      const left=position(start), width=position(dates[index+1].start)-left;
      return <div className="team-timeline-date" key={key} style={{left,width}}>
       <strong>{calendar(start,zone)}</strong>
       <div>{visibleTicks(left,width,viewport).map(tick=><span key={tick} style={{left:tick*tickWidth}}>
        {time(start+tick*tickMinutes*60000,zone).split(' ')[0]}</span>)}</div>
      </div>;
     })}</div>
    </div>
    {rows.map(row=>{
     const absences=unavailableWindows(timeOff[row.name]??[],toInstant,leftDay.start,rightDay.start);
     const isExpanded=expanded.has(row.name);
     const detailId='member-timeline-'+encodeURIComponent(row.name);
     const groups=compactEvents(row.rows,position,chartWidth);
     return <React.Fragment key={row.name}><div className="team-timeline-row">
      <div className="team-timeline-name"><button className="link" aria-expanded={isExpanded}
       aria-controls={isExpanded?detailId:undefined} onClick={()=>toggleMember(row.name)}>
       <span aria-hidden="true" className="member-toggle"><Icon name={isExpanded?'chevron-down':'chevron-right'} size={13}/></span><span className="timeline-member-avatar" aria-hidden="true">{row.name.slice(0,1)}</span>{row.name}</button></div>
      <div className="team-timeline-track">
       {absences.map((bar,index)=><div key={index} className="team-absence productivity-unavailable"
        style={{left:position(bar.start),width:position(bar.end)-position(bar.start)}} title={'Unavailable · '+bar.reason}>
        <span>Unavailable · {bar.reason}</span></div>)}
       {row.shifts.map(([start,end])=><span key={start} className="team-event productivity-shift"
        style={{left:position(start),width:position(end)-position(start)}} title={'Shift · '+time(start,zone)+' – '+time(end,zone)}/>)}
       {groups.map(group=>{
        const caption=group.events.map(event=>labelFor(event,zone,typeLabel)).join('\n');
        const task=group.events[0].task;
        return <button key={group.kind+':'+group.left} className={'team-event productivity-'+group.kind}
         style={{left:group.left,width:group.end-group.left}} title={caption} aria-label={caption}
         onClick={()=>{
          if(group.events.length===1&&task&&!archivedFiles.has(task.fileId))navigate('Task',task.id);
          else setExpanded(current=>new Set([...current,row.name]));
         }}>{group.kind==='scheduled'&&group.events.length>1&&<span aria-hidden="true">{group.events.length}</span>}</button>;
       })}
      </div>
     </div>
     {isExpanded&&<div id={detailId} className="team-member-details" style={{width:viewport[1]}}>
      <TimelineDetails rows={row.rows} shifts={row.shifts} absences={absences}
       from={focusedDay.start} through={detailEnd} {...{zone,typeLabel,navigate,archivedFiles}}/>
     </div>}
     </React.Fragment>;
    })}
   </div>
  </div>
 </section>;
}

function visibleTicks(dayStart,dayWidth,[left,width]){
 const start=Math.max(0,Math.floor((left-dayStart)/tickWidth)-2);
 const end=Math.min(Math.ceil(dayWidth/tickWidth),Math.ceil((left+width-dayStart)/tickWidth)+2);
 return Array.from({length:Math.max(0,end-start)},(_,index)=>start+index);
}

function compactEvents(events,position,chartWidth){
 const groups=[];
 for(const kind of ['plannedBreak','scheduled','actual','actualBreak','completed']){
  const bars=events.filter(event=>event.kind===kind).map(event=>{
   const minimum=kind==='scheduled'?4:kind==='plannedBreak'||kind==='actualBreak'?12:22;
   const left=Math.min(position(event.start),chartWidth-minimum);
   return {kind,left,end:Math.max(left+minimum,position(event.end)),events:[event]};
  }).sort((a,b)=>a.left-b.left);
  let previous;
  for(const bar of bars){
   if(previous&&bar.left<previous.end){
    previous.end=Math.max(previous.end,bar.end);
    previous.events.push(...bar.events);
   }else{
    groups.push(bar);
    previous=bar;
   }
  }
 }
 return groups;
}

function timelineItems(rows,shifts,absences,from,through){
 return[
  ...shifts.map(([start,end])=>({kind:'shift',start,end})),
  ...absences.map(item=>({...item,kind:'unavailable',detail:item.reason??item.detail})),
  ...rows,
 ].filter(item=>item.kind==='completed'?item.start>=from&&item.start<through:item.end>from&&item.start<through)
  .sort((a,b)=>a.start-b.start);
}

function TimelineDetails({rows,shifts,absences,from,through,zone,typeLabel,navigate,archivedFiles}){
 const times=(start,end)=>time(start,zone)+(end>start?' – '+time(end,zone):'');
 const items=timelineItems(rows,shifts,absences,from,through);
 return <div className="timeline-details">
  <h3>{calendar(from,zone)} details</h3>
  {items.length?<div className="table-wrap"><FilterTable exportName={'timeline-details-'+dayAt(from,zones[zone])}><thead><tr><th>Type</th><th>Time</th><th>Task or availability</th></tr></thead>
   <tbody>{items.map((item,index)=><tr key={index}><td>{kinds[item.kind]}</td>
    <td>{times(Math.max(from,item.start),Math.min(through,item.end))}</td>
    <td>{item.task&&!archivedFiles.has(item.task.fileId)?
     <button className="link" onClick={()=>navigate('Task',item.task.id)}>{typeLabel(item.task.type)} · {item.task.file} · {item.task.id}</button>:
     item.task?typeLabel(item.task.type)+' · '+item.task.file:item.detail??(item.kind==='shift'?'Working hours':kinds[item.kind])}
     {item.task&&item.detail&&<small>{item.detail}</small>}</td></tr>)}</tbody></FilterTable></div>:
   <p className="empty">No shifts or tasks on this day.</p>}
 </div>;
}
