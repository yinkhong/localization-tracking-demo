import {Icon} from './icons';
import {downloadCsv} from './csv';
import React,{useId,useLayoutEffect,useRef,useState} from 'react';

export function matchesKeyword(value,keyword){
 return String(value??'').toLocaleLowerCase().includes((keyword??'').trim().toLocaleLowerCase());
}

const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});

export function compareColumn(a,b,direction){
 const blank=value=>value==null||value===''||value==='—';
 if(blank(a)||blank(b))return Number(blank(a))-Number(blank(b));
 const amount=value=>{
  const clock=/^(\d+):(\d{2}):(\d{2})$/.exec(value);
  if(clock)return Number(clock[1])*3600+Number(clock[2])*60+Number(clock[3]);
  const effort=/^(?:(\d+(?:\.\d+)?) h(?: (\d+(?:\.\d+)?) min)?|(\d+(?:\.\d+)?) min)(?: Historical)?$/.exec(value);
  return effort?Number(effort[1]??0)*3600+Number(effort[2]??effort[3]??0)*60:null;
 };
 const x=amount(a),y=amount(b);
 return (direction==='descending'?-1:1)*(x!=null&&y!=null?x-y:
  typeof a==='number'&&typeof b==='number'?a-b:collator.compare(a,b));
}

export function ColumnFilter({label,active,direction,onSort,children}){
 const id=useId(),popover=useRef(null);
 return <>
  <button type="button" className="column-filter-trigger" aria-label={'Filter '+label} title={'Filter '+label}
   data-active={Boolean(active)} popoverTarget={id} onClick={event=>{
    const anchor=event.currentTarget.getBoundingClientRect();
    const panel=popover.current;
    panel.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-256))+'px';
    panel.style.top=Math.min(anchor.bottom+5,Math.max(8,window.innerHeight-260))+'px';
    panel.style.maxHeight=(window.innerHeight-parseFloat(panel.style.top)-8)+'px';
   }}><Icon name="list-filter" size={15}/></button>
  <div id={id} ref={popover} popover="auto" className="column-filter-menu" onClick={event=>event.stopPropagation()}>
   <strong>{label}</strong>
   {onSort&&<details className="column-sort">
    <summary>Sort{direction==='ascending'?' · ↑':direction==='descending'?' · ↓':''}</summary>
    <button type="button" aria-pressed={direction==='ascending'} onClick={()=>onSort('ascending')}>Sort ascending</button>
    <button type="button" aria-pressed={direction==='descending'} onClick={()=>onSort('descending')}>Sort descending</button>
    {direction&&<button type="button" onClick={()=>onSort(null)}>Clear sort</button>}
   </details>}{children}
   <button type="button" popoverTarget={id} popoverTargetAction="hide">Done</button>
  </div>
 </>;
}

export function KeywordInput({value='',onChange}){
 return <label>Find keyword<input type="search" value={value} onKeyDown={event=>{if(event.key==='Enter')event.preventDefault();}} onChange={event=>onChange(event.target.value)}/></label>;
}

function cellValue(cell){
 if(!cell)return '';
 if(cell.dataset.filterValue!=null)return cell.dataset.filterValue;
 function read(node){
  if(node.nodeType===3)return node.textContent;
  if(node.nodeType!==1||node.getAttribute('aria-hidden')==='true')return '';
  if(node.tagName==='SELECT')return node.selectedOptions[0]?.textContent??'';
  if(node.tagName==='INPUT')return ['checkbox','radio','file','hidden'].includes(node.type)?'':node.value;
  return Array.from(node.childNodes,read).join(' ');
 }
 return read(cell).replace(/\s+/g,' ').trim();
}

const sameOptions=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function FilterTable({children,onVisibleRows,exportName,exportColumns=[],...props}){
 const table=useRef(null);
 const [filters,setFilters]=useState({});
 const [options,setOptions]=useState({});
 const [empty,setEmpty]=useState(false);
 const [sort,setSort]=useState(null);
 const [sortValues,setSortValues]=useState({});
 const hasSort=Boolean(sort);


 useLayoutEffect(()=>{
  const node=table.current;
  function apply(){
   const headers=Array.from(node.tHead?.rows[0]?.cells??[]);
   const values=headers.map(()=>new Set());
   let rowCount=0,visibleCount=0;
   const visibleIds=[];
   const nextSortValues=sort?{}:null;
   for(const body of node.tBodies){
    let groupHeader=null,visibleInGroup=0;
    for(const row of body.rows){
     if(row.cells.length===1&&row.cells[0].colSpan>1){
      if(groupHeader)groupHeader.hidden=!visibleInGroup;
      groupHeader=row;visibleInGroup=0;continue;
     }
     if(row.cells.length!==headers.length)continue;
     rowCount++;
     if(sort){
      const cell=row.cells[sort.column];
      const value=cell.dataset.sortValue;
      nextSortValues[row.dataset.columnSortId]=value!=null&&value!==''&&Number.isFinite(Number(value))?Number(value):value??cellValue(cell);
     }
     let show=true;
     headers.forEach((header,index)=>{
      if(!header.hasAttribute('data-column-filter'))return;
      const value=cellValue(row.cells[index]);
      if(values[index].size<=30)values[index].add(value);
      const {keyword,exact}=filters[index]??{};
      if(!matchesKeyword(row.cells[index]?.dataset.filterKeywords??value,keyword)||(exact!=null&&exact!==value))show=false;
     });
     row.hidden=!show;
     if(show){
      visibleCount++;visibleInGroup++;
      if(row.dataset.filterRowId)visibleIds.push(row.dataset.filterRowId);
     }
    }
    if(groupHeader)groupHeader.hidden=!visibleInGroup;
   }
   const next=Object.fromEntries(values.map((items,index)=>[index,items.size<=30?[...items].sort((a,b)=>a.localeCompare(b)):[]]));
   setOptions(current=>sameOptions(current,next)?current:next);
   if(sort)setSortValues(current=>sameOptions(current,nextSortValues)?current:nextSortValues);
   onVisibleRows?.(visibleIds);
   setEmpty(rowCount>0&&visibleCount===0);
  }
  apply();
  const observer=new MutationObserver(records=>{
   if(records.some(record=>record.target===node||record.target.closest?.('tbody')||record.target.parentElement?.closest('tbody')))apply();
  });
  observer.observe(node,{subtree:true,childList:true,characterData:true});
  node.addEventListener('input',apply);
  node.addEventListener('change',apply);
  return ()=>{observer.disconnect();node.removeEventListener('input',apply);node.removeEventListener('change',apply);};
 },[children,filters,onVisibleRows,sort,sortValues]);

 function sortableBody(body,bodyIndex){
  const rows=React.Children.toArray(body.props.children);
  const output=[];
  let group=[];
  function flush(){
   if(sort)group.sort((a,b)=>compareColumn(sortValues[a.props['data-column-sort-id']],sortValues[b.props['data-column-sort-id']],sort.direction));
   output.push(...group);
   group=[];
  }
  rows.forEach((row,index)=>{
   if(!React.isValidElement(row)||row.type!=='tr')return;
   const cells=React.Children.toArray(row.props.children);
   if(cells.length===1&&Number(cells[0].props?.colSpan)>1){flush();output.push(row);return;}
   group.push(React.cloneElement(row,{'data-column-sort-id':bodyIndex+'/'+(row.key??index)}));
  });
  flush();
  return React.cloneElement(body,{},output);
 }

 function withFilters(part,partIndex){
  if(!React.isValidElement(part))return part;
  if(part.type==='tbody')return sortableBody(part,partIndex);
  if(part.type==='thead'||part.type===React.Fragment)return React.cloneElement(part,{},React.Children.map(part.props.children,withFilters));
  if(part.type!=='tr')return part;
  let index=0;
  function header(cell){
   if(!React.isValidElement(cell))return cell;
   if(cell.type===React.Fragment)return React.cloneElement(cell,{},React.Children.map(cell.props.children,header));
   const column=index++;
   const label=cell.props['data-filter-label']??(typeof cell.props.children==='string'?cell.props.children:'');
   if(cell.type!=='th'||!label||/^(select|selection|actions?)$/i.test(label))return cell;
   const {keyword='',exact}=filters[column]??{};
   const choices=options[column]??[];
   const direction=sort?.column===column?sort.direction:null;
   const change=patch=>setFilters(current=>({...current,[column]:{...current[column],...patch}}));
   return React.cloneElement(cell,{'data-column-filter':label,'aria-sort':direction??undefined},cell.props.children,
    <ColumnFilter {...{label,direction}} active={keyword||exact!=null||direction}
     onSort={next=>{setSortValues({});setSort(next?{column,direction:next}:null);}}>
     <KeywordInput value={keyword} onChange={value=>change({keyword:value})}/>
     {(choices.length>0||exact!=null)&&<label>Value<select value={exact??'__all'} onChange={event=>change({
      exact:event.target.selectedIndex===0?undefined:event.target.value,
     })}>
      <option value="__all">All values</option>
      {[...new Set([...choices,...(exact==null?[]:[exact])])].map(value=><option key={value} value={value}>{value||'Blank'}</option>)}
     </select></label>}
     {(keyword||exact!=null)&&<button type="button" onClick={()=>change({keyword:'',exact:undefined})}>Clear filter</button>}
    </ColumnFilter>);
  }
  return React.cloneElement(part,{},React.Children.map(part.props.children,header));
 }
 function exportVisible(){
  const node=table.current;
  const columns=Array.from(node.tHead.rows[0].cells).flatMap((header,index)=>{
   const label=header.dataset.filterLabel??header.dataset.columnFilter??cellValue(header);
   return label&&!/^(select|selection|actions?)$/i.test(label)?[{label,index}]:[];
  });
  const data=[];
  for(const body of node.tBodies){
   for(const row of body.rows){
    if(row.hidden||row.cells.length!==node.tHead.rows[0].cells.length)continue;
    data.push([...exportColumns.map(([,value])=>value),...columns.map(({index})=>
     row.cells[index].dataset.exportValue??cellValue(row.cells[index]))]);
   }
  }
  downloadCsv(exportName,[...exportColumns.map(([label])=>label),...columns.map(({label})=>label)],data);
 }
 return <table ref={table} {...props} data-column-sorted={hasSort||undefined}>
  {(empty||exportName)&&<caption className={exportName?'table-export':'column-filter-empty'}>
   {empty&&<span>No records match these filters.</span>}
   {exportName&&<button type="button" onClick={exportVisible}>Export CSV</button>}
  </caption>}
  {React.Children.map(children,withFilters)}
 </table>;
}
