import React,{useLayoutEffect,useRef,useState} from 'react';
import './widget-studio-charts.css';

const PALETTE=['#6476d8','#54a990','#dc9a46','#ad72ca','#df7787','#4e96b7','#8d9c48','#a67759','#7485a7','#b75ca1'];
const accent={violet:'#7658cf',blue:'#487fc4',green:'#398875',amber:'#ba7723'};
const numeric=n=>Number.isFinite(Number(n))?Number(n):0;
const rawName=(name)=>String(name==null||name===''?'Not specified':name);
const formatDefault=value=>new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(numeric(value));
const limitLabel=(s,n=18)=>s.length>n?s.slice(0,n-1)+'…':s;
const prettyValue=(format,value)=>format?.(value)??formatDefault(value);

function ChartKey({items=[],color,label=x=>x}){
 if(items.length<1)return null;
 return <ul className="ws-chart-legend" aria-label="Chart legend">
  {items.map((item,i)=><li key={item+'-'+i}><span className="ws-chart-key" aria-hidden="true" style={{background:color(item,i)}}/>{label(item)}</li>)}
 </ul>;
}

function TableVisual({config,rows,fields,formatCell,openRecord}){
 const [limit,setLimit]=useState(20);
 const configured=Array.isArray(config.columns)?config.columns.filter(id=>Object.hasOwn(fields,id)):[];
 const columns=configured.length?configured:Object.keys(fields).slice(0,5);
 if(!rows.length)return <div className="ws-viz-empty">No records match this widget’s filters.</div>;
 if(!columns.length)return <div className="ws-viz-empty">Select a column to show matching records.</div>;
 const activeRows=rows.slice(0,limit);
 return <>
  <div className="ws-viz-table-shell">
   <table className="ws-viz-table" aria-label={config.title||'Matching records'}>
    <thead><tr>{columns.map(key=><th key={key} scope="col">{fields[key]?.label??key}</th>)}</tr></thead>
    <tbody>{activeRows.map((row,index)=><tr key={String(row.id??row.key??'row')+'-'+index}>{columns.map((key,columnIndex)=>{
     const display=formatCell?.(row,key)??(Array.isArray(row[key])?row[key].join(', '):String(row[key]??'—'));
     const canOpen=typeof openRecord==='function'&&!!(row.target??row.id);
     return <td key={key} title={typeof display==='string'?display:undefined}>{columnIndex===0&&canOpen?
      <button type="button" className="ws-viz-record" onClick={()=>openRecord(row)}>{display}</button>:display}</td>;
    })}</tr>)}</tbody>
   </table>
  </div>
  <div className="ws-viz-footer"><small>{activeRows.length.toLocaleString()} of {rows.length.toLocaleString()} matching records</small>{limit<rows.length&&<button type="button" onClick={()=>setLimit(num=>num+20)}>Show {Math.min(20,rows.length-limit)} more</button>}</div>
 </>;
}

function GroupValues({groups,series,groupLabel,seriesLabel,formatValue,onGroup,summary='Chart values'}){
 return <details className="ws-viz-detail"><summary>{summary}</summary>
  <div className="ws-viz-table-shell"><table className="ws-viz-table" aria-label={summary}>
   <thead><tr><th scope="col">Group</th>{series.map(s=><th key={s} scope="col">{seriesLabel(s)}</th>)}<th scope="col">{series.length?'Overall':'Value'}</th></tr></thead>
   <tbody>{groups.map((group,i)=><tr key={rawName(group.name)+'-'+i}><th scope="row">{onGroup?<button type="button" className="ws-viz-record" onClick={()=>onGroup(group.name,group)}>{groupLabel(group.name)}</button>:groupLabel(group.name)}</th>
   {series.map(s=><td key={s}>{group.series?.some(value=>String(value.name)===s)?prettyValue(formatValue,group.series?.find(value=>String(value.name)===s)?.value):'—'}</td>)}
   <td>{prettyValue(formatValue,group.value)}</td></tr>)}</tbody>
  </table></div>
 </details>;
}

function Donut({groups,total,groupLabel,formatValue,color,onGroup,chartLabel,average,partial}){
 const positive=groups.filter(g=>numeric(g.value)>0);
 const groupSum=positive.reduce((n,g)=>n+numeric(g.value),0);
 const distinct=positive.map((g,i)=>({g,color:color(g.name,i)}));
 if(average)return <div className="ws-viz-empty">Averages are not additive. Choose a bar chart or open the chart values.</div>;
 if(groups.some(g=>numeric(g.value)<0))return <div className="ws-viz-empty">A donut can’t display negative values. Choose a bar chart or open the chart values.</div>;
 if(!groupSum)return <div className="ws-viz-empty">No positive values to plot.</div>;
 let offset=0;
 const circumference=2*Math.PI*45;
 const rawTotal=total??groupSum;
 return <div className="ws-viz-donut">
  <svg viewBox="0 0 120 120" role="img" aria-label={chartLabel+': '+prettyValue(formatValue,rawTotal)+(partial?' shown, ':' overall, ')+positive.length+' slices'}>
   <circle cx="60" cy="60" r="45" fill="none" stroke="#e9edf4" strokeWidth="14"/>
   {distinct.map(({g,color},i)=>{
    const size=numeric(g.value)/groupSum*circumference, start=offset;
    offset+=size;
    return <circle key={rawName(g.name)+'-'+i} cx="60" cy="60" fill="none" stroke={color} strokeWidth="14" r="45"
       strokeDasharray={size+' '+Math.max(0,circumference-size)} strokeDashoffset={-start} transform="rotate(-90 60 60)"><title>{groupLabel(g.name)}: {prettyValue(formatValue,g.value)}</title></circle>;
   })}
   <foreignObject x="15" y="38" width="90" height="44"><div className="ws-viz-ring-label"><strong>{prettyValue(formatValue,rawTotal)}</strong><span>{partial?'Shown subtotal':'Overall'}</span></div></foreignObject>
  </svg>
  <ul className="ws-viz-donut-list" aria-label="Donut legend">{distinct.map(({g,color},i)=>{
   const contents=<><span aria-hidden="true" className="ws-chart-key" style={{background:color}}/><span className="ws-viz-donut-name">{groupLabel(g.name)}</span><strong>{prettyValue(formatValue,g.value)}</strong></>;
   return <li key={rawName(g.name)+'-'+i}>{onGroup?<button type="button" className="ws-viz-donut-item" onClick={()=>onGroup(g.name,g)}>{contents}</button>:<span className="ws-viz-donut-item">{contents}</span>}</li>;
  })}</ul>
 </div>;
}

function chartDomain(values,reference){
 let min=Math.min(0,...values,reference??0),max=Math.max(0,...values,reference??0);
 if(min===max)max=1;
 return [min,max];
}
function chartParts(group,series){
 if(!series.length)return [{name:null,value:numeric(group.value)}];
 return series.map(name=>({name,value:numeric(group.series?.find(item=>String(item.name)===name)?.value)}));
}
function stackDomain(groups,series,reference){
 const totals=groups.flatMap(group=>{
  const parts=chartParts(group,series);
  return [parts.reduce((n,s)=>n+Math.max(0,s.value),0),parts.reduce((n,s)=>n+Math.min(0,s.value),0)];
 });
 return chartDomain(totals,reference);
}

function Horizontal({groups,series,groupLabel,formatValue,color,onGroup,reference,average}){
 const separate=average&&series.length>0;
 const [min,max]=separate?chartDomain(groups.flatMap(group=>chartParts(group,series).map(p=>p.value)),reference):stackDomain(groups,series,reference);
 const pct=value=>100*(value-min)/(max-min);
 return <div className="ws-hbars" role="list" aria-label="Horizontal bars">
  {groups.map((g,i)=>{
   let pos=0,neg=0;
   const parts=chartParts(g,series);
   return <div className="ws-hbar-row" role="listitem" key={rawName(g.name)+'-'+i}>
    <div className="ws-hbar-title">{onGroup?<button className="ws-viz-record" type="button" onClick={()=>onGroup(g.name,g)}>{groupLabel(g.name)}</button>:groupLabel(g.name)}</div>
    <div className="ws-hbar-track" style={separate?{height:Math.min(48,Math.max(13,parts.length*5))}:undefined} aria-hidden="true">
     {min<0&&<span className="ws-hbar-zero" style={{left:pct(0)+'%'}}/>}
     {parts.map((part,j)=>{
      const start=separate?0:part.value>=0?pos:neg;
      if(!separate){if(part.value>=0)pos+=part.value;else neg+=part.value;}
      const end=start+part.value;
      return part.value?<span key={part.name??j} className="ws-hbar-chip" style={{left:pct(Math.min(start,end))+'%',width:(100*Math.abs(part.value)/(max-min))+'%',background:color(part.name??g.name,series.length?j:i),...(separate?{top:(j*100/parts.length)+'%',bottom:'auto',height:'calc('+100/parts.length+'% - 1px)'}:{})}}/>:null;
     })}
     {reference!=null&&<span className="ws-hbar-reference" title={'Reference: '+prettyValue(formatValue,reference)} style={{left:pct(reference)+'%'}}/>}
    </div>
    <strong>{prettyValue(formatValue,g.value)}</strong>
   </div>;
  })}
  {reference!=null&&<small className="ws-viz-reference-note">Reference: {prettyValue(formatValue,reference)}</small>}
 </div>;
}

function Cartesian({groups,series,line,groupLabel,seriesLabel,formatValue,color,onGroup,reference,chartLabel,average}){
 const separate=average&&series.length>0;
 const wrap=useRef(null);
 const [available,setAvailable]=useState(0);
 useLayoutEffect(()=>{
  const node=wrap.current;
  if(!node)return;
  const measure=()=>{const next=Math.floor(node.clientWidth);if(next>0)setAvailable(next);};
  measure();
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;
  observer?.observe(node);
  if(!observer)window.addEventListener('resize',measure);
  return ()=>{observer?.disconnect();if(!observer)window.removeEventListener('resize',measure);};
 },[]);
 // Coordinate space and display space use the same dimensions. A compact
 // card only scrolls when its categories need more room than the card allows.
 const left=62,right=15,top=14,bottom=56;
 const slots=groups.length*(separate?Math.max(46,series.length*9):46);
 const width=Math.max(available||280,left+right+slots),height=230;
 const w=width-left-right,h=height-top-bottom;
 const lineKeys=series.length?series:[null];
 const read=(group,name)=>name==null?group.value:group.series?.find(s=>String(s.name)===name)?.value;
 const [min,max]=line||separate?chartDomain(groups.flatMap(g=>lineKeys.map(key=>numeric(read(g,key)))),reference):stackDomain(groups,series,reference);
 const step=w/Math.max(1,groups.length);
 const x=i=>left+step*(i+.5),y=value=>top+(max-value)/(max-min)*h;
 const tickVals=Array.from({length:5},(_,i)=>max-(max-min)*i/4);
 const useHands=group=>({
  role:'button',tabIndex:0, 'aria-label':groupLabel(group.name)+': '+prettyValue(formatValue,group.value)+'. View matching records',
  onClick:()=>onGroup(group.name,group),
  onKeyDown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onGroup(group.name,group);}}
 });
 return <div className="ws-cartesian-wrap" ref={wrap}>
  <svg className="ws-cartesian" width={width} height={height} viewBox={'0 0 '+width+' '+height} aria-label={chartLabel} role={onGroup?'group':'img'}>
   {tickVals.map((v,i)=><g key={i} aria-hidden="true"><line x1={left} y1={y(v)} x2={width-right} y2={y(v)} className="ws-chart-grid"/>
    <text className="ws-chart-axis" x={left-7} y={y(v)+4} textAnchor="end">{prettyValue(formatValue,v)}</text></g>)}
   {min<0&&<line aria-hidden="true" x1={left} y1={y(0)} x2={width-right} y2={y(0)} className="ws-chart-zero"/>}
   {line?lineKeys.map((s,j)=>{
    const points=groups.map((g,i)=>({value:read(g,s),i})).filter(point=>point.value!=null&&Number.isFinite(Number(point.value)));
    const stroke=color(s??null,j);
    return <g key={s??'overall'} fill={stroke} aria-hidden="true">
     <polyline stroke={stroke} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" points={points.map(p=>[x(p.i),y(numeric(p.value))].join(',')).join(' ')}/>
     {points.map(p=><circle r="3.4" key={p.i} cx={x(p.i)} cy={y(numeric(p.value))}><title>{groupLabel(groups[p.i].name)}{s!=null?' · '+seriesLabel(s):''}: {prettyValue(formatValue,p.value)}</title></circle>)}
    </g>;
   }):groups.map((g,i)=>{
    let pos=0,neg=0;
    return <g key={rawName(g.name)+'-'+i} aria-hidden="true">{chartParts(g,series).map((part,j)=>{
     const start=separate?0:part.value>=0?pos:neg;
     if(!separate){if(part.value>=0)pos+=part.value;else neg+=part.value;}
     const end=start+part.value,slotWidth=Math.min(82,step*.62),barWidth=separate?slotWidth/parts.length:slotWidth;
     return !part.value?null:<rect key={part.name??j} x={x(i)-slotWidth/2+(separate?j*barWidth:0)} y={Math.min(y(start),y(end))} width={Math.max(1,barWidth-(separate?1:0))} height={Math.abs(y(start)-y(end))} rx={series.length?0:2}
        fill={color(part.name??g.name,series.length?j:i)}><title>{groupLabel(g.name)}{part.name!=null?' · '+seriesLabel(part.name):''}: {prettyValue(formatValue,part.value)}</title></rect>;
    })}</g>;
   })}
   {reference!=null&&<g aria-hidden="true"><line x1={left} y1={y(reference)} x2={width-right} y2={y(reference)} className="ws-chart-reference"/></g>}
   {groups.map((g,i)=><g key={rawName(g.name)+'-'+i} className={onGroup?'ws-svg-group':''} {...(onGroup?useHands(g):{'aria-hidden':true})}>
    {onGroup&&<rect x={x(i)-step/2+2} y={top} width={Math.max(0,step-4)} height={h+21} className="ws-svg-interactive"/>}
    <text x={x(i)+2} y={top+h+13} textAnchor={step<112?'end':'middle'} transform={step<112?'rotate(-33 '+(x(i)+2)+' '+(top+h+13)+')':undefined} className="ws-chart-axis">
      {limitLabel(groupLabel(g.name),step<112?17:Math.min(36,Math.floor(step/6.5)))}<title>{groupLabel(g.name)}</title>
    </text>
   </g>)}
  </svg>
  {reference!=null&&<small className="ws-viz-reference-note">Reference: {prettyValue(formatValue,reference)}</small>}
 </div>;
}

export function WidgetVisual({config={},result={},fields={},formatValue=formatDefault,formatCell,formatGroup,openRecord,onGroup}){
 const [groupLimit,setGroupLimit]=useState(20);
 const rows=Array.isArray(result.rows)?result.rows:[];
 const groups=Array.isArray(result.groups)?result.groups:[];
 const hasSeries=Boolean(config.series)&&config.series!==config.group;
 const seriesAll=hasSeries?[...new Set((Array.isArray(result.seriesNames)?result.seriesNames:[]).map(String))]:[];
 const total=result.total;
 const label=config.title||'Widget chart';
 const series=seriesAll.slice(0,12);
 const color=(key,index=0)=>!series.length&&config.color&&accent[config.color]?accent[config.color]:index===0&&config.color&&accent[config.color]?accent[config.color]:PALETTE[index%PALETTE.length];
 const groupLabel=name=>String(formatGroup?.(name,config.group)??rawName(name));
 const seriesLabel=name=>String(formatGroup?.(name,config.series)??rawName(name));
 const visible=groups.slice(0,groupLimit);
 const referenceInput=config.reference??config.referenceLine;
 const reference=referenceInput!==''&&referenceInput!=null&&Number.isFinite(Number(referenceInput))?Number(referenceInput):null;
 if(config.display==='table')return <TableVisual {...{config,rows,fields,formatCell,openRecord}}/>;
 if(config.display==='number')return <div className="ws-viz-number" aria-label={label}>
  <strong>{total==null||(!rows.length&&!groups.length)?'—':prettyValue(formatValue,total)}</strong><small>{rows.length.toLocaleString()} matching records</small>
 </div>;
 if(!groups.length)return <div className="ws-viz-empty">No chart values match this widget’s filters.</div>;
 const shared={groups:visible,series,groupLabel,seriesLabel,formatValue,color,onGroup,reference,chartLabel:label,average:config.aggregation==='average'};
 const donut=config.display==='donut';
 const horizontal=config.display==='horizontal';
 return <figure className="ws-viz-figure" aria-label={label}>
  {donut?<Donut {...shared} total={visible.length===groups.length?total:undefined} partial={visible.length<groups.length}/>:horizontal?<Horizontal {...shared}/>:<Cartesian {...shared} line={config.display==='line'}/>}
  {!donut&&<ChartKey items={series} color={color} label={seriesLabel}/>}
  {(visible.length<groups.length||(!donut&&series.length<seriesAll.length))&&<div className="ws-viz-footer">
   <small>{visible.length<groups.length?'Showing '+visible.length+' of '+groups.length+' groups. ':''}{!donut&&series.length<seriesAll.length?'Plot limited to '+series.length+' of '+seriesAll.length+' series.':''}</small>
   {visible.length<groups.length&&<button type="button" onClick={()=>setGroupLimit(n=>n+20)}>Show {Math.min(20,groups.length-visible.length)} more groups</button>}
  </div>}
  <GroupValues groups={visible} series={donut?[]:series} {...{groupLabel,seriesLabel,formatValue,onGroup}}/>
 </figure>;
}
