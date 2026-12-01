import React,{useId,useLayoutEffect,useRef,useState} from 'react';

export function matchesKeyword(value,keyword){
 return String(value??'').toLocaleLowerCase().includes((keyword??'').trim().toLocaleLowerCase());
}

export function ColumnFilter({label,active,children}){
 const id=useId(),popover=useRef(null);
 return <>
  <button type="button" className="column-filter-trigger" aria-label={'Filter '+label} title={'Filter '+label}
   data-active={Boolean(active)} popoverTarget={id} onClick={event=>{
    const anchor=event.currentTarget.getBoundingClientRect();
    const panel=popover.current;
    panel.style.left=Math.max(8,Math.min(anchor.left,window.innerWidth-256))+'px';
    panel.style.top=Math.min(anchor.bottom+5,Math.max(8,window.innerHeight-260))+'px';
    panel.style.maxHeight=(window.innerHeight-parseFloat(panel.style.top)-8)+'px';
   }}><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 4h12M4 8h8m-6 4h4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>
  <div id={id} ref={popover} popover="auto" className="column-filter-menu" onClick={event=>event.stopPropagation()}>
   <strong>{label}</strong>{children}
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

export function FilterTable({children,onVisibleRows,...props}){
 const table=useRef(null);
 const [filters,setFilters]=useState({});
 const [options,setOptions]=useState({});
 const [empty,setEmpty]=useState(false);

 useLayoutEffect(()=>{
  const node=table.current;
  function apply(){
   const headers=Array.from(node.tHead?.rows[0]?.cells??[]);
   const values=headers.map(()=>new Set());
   let rowCount=0,visibleCount=0;
   const visibleIds=[];
   for(const body of node.tBodies){
    let groupHeader=null,visibleInGroup=0;
    for(const row of body.rows){
     if(row.cells.length===1&&row.cells[0].colSpan>1){
      if(groupHeader)groupHeader.hidden=!visibleInGroup;
      groupHeader=row;visibleInGroup=0;continue;
     }
     if(row.cells.length!==headers.length)continue;
     rowCount++;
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
 },[children,filters,onVisibleRows]);

 function withFilters(part){
  if(!React.isValidElement(part))return part;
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
   const change=patch=>setFilters(current=>({...current,[column]:{...current[column],...patch}}));
   return React.cloneElement(cell,{'data-column-filter':''},cell.props.children,
    <ColumnFilter {...{label}} active={keyword||exact!=null}>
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
 return <table ref={table} {...props}>
  {empty&&<caption className="column-filter-empty">No records match these filters.</caption>}
  {React.Children.map(children,withFilters)}
 </table>;
}
