import React, {useRef,useState} from 'react';
import {defectAttribution, defectSeverities, defectStatuses, eligibleDefectTasks, escalatedOperators, linkedTaskIds} from './defect-review';

export const rcaSections = [
 ['description','Incident summary'],
 ['steps','Steps & operators'],
 ['rootCause','Root cause'],
 ['corrective','Corrective actions'],
 ['preventive','Preventive actions'],
];
const imageData = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i;
const allowedTags = new Set(['B','STRONG','I','EM','U','BR','P','DIV','UL','OL','LI','H1','H2','H3','H4','BLOCKQUOTE','SPAN','MARK','CODE','PRE','S','STRIKE','HR','TABLE','CAPTION','THEAD','TBODY','TFOOT','TR','TH','TD']);
const textColors={Default:'',Teal:'#19645b',Blue:'#2751a6',Red:'#a1273a',Purple:'#68419b'};
const highlights={None:'',Yellow:'#fff0a8',Mint:'#d9f3e9',Blue:'#deebff',Pink:'#fce0e6'};
const allowedColors=new Set(['#202526',...Object.values(textColors),...Object.values(highlights)].filter(Boolean));
const maxImages = 5;
const maxImageBytes = 500000;

export function cleanRca(markup='',imageLabel='Incident evidence') {
 const input=document.createElement('template');
 input.innerHTML=markup;
 const output=document.createElement('div');
 function append(source,target){
  if(source.nodeType===Node.TEXT_NODE){target.append(document.createTextNode(source.textContent));return;}
  if(source.nodeType!==Node.ELEMENT_NODE)return;
  if(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','MATH','TEMPLATE'].includes(source.tagName))return;
  if(source.tagName==='IMG'){
   const src=source.getAttribute('src');
   if(imageData.test(src??'')&&src.length<=Math.ceil(maxImageBytes/3)*4+40&&output.querySelectorAll('img').length<maxImages){
    const image=document.createElement('img');
    image.src=src;
    image.alt=(source.getAttribute('alt')||imageLabel).slice(0,160);
    target.append(image);
   }
   return;
  }
  const tag=source.tagName==='FONT'?'SPAN':source.tagName;
  const element=allowedTags.has(tag)?document.createElement(tag):target;
  const mention=tag==='SPAN'?source.getAttribute('data-mention'):null;
  if(mention&&/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,79}$/u.test(mention)&&source.textContent==='@'+mention){
   element.dataset.mention=mention;
   element.contentEditable='false';
  }
  if(element!==target){
   for(const property of ['color','backgroundColor']){
    const raw=source.style?.[property]||(property==='color'?source.getAttribute('color'):'');
    const rgb=/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(raw??'');
    const hex=rgb?'#'+rgb.slice(1).map(value=>Number(value).toString(16).padStart(2,'0')).join(''):(raw??'').toLowerCase();
    if(allowedColors.has(hex))element.style[property]=hex;
   }
  }
  if(element!==target)target.append(element);
  for(const child of source.childNodes)append(child,element);
 }
 for(const child of input.content.childNodes)append(child,output);
 return output.innerHTML;
}

function legacyImage(attachment) {
 const bytes=attachment.url?.split(',')[1];
 if(!bytes)return null;
 const type=bytes.startsWith('iVBORw0KGgo')?'png':bytes.startsWith('/9j/')?'jpeg':
  bytes.startsWith('R0lGOD')?'gif':/^UklGR.{5}XRUJQ/.test(bytes)?'webp':null;
 const data=type&&'data:image/'+type+';base64,'+bytes;
 return data&&imageData.test(data)?data:null;
}
function rcaMarkup(record,key) {
 const markup=cleanRca(record?.[key]);
 if(key!=='description')return markup;
 const images=(record?.attachments??[]).flatMap(attachment=>{
  const src=legacyImage(attachment);
  if(!src)return [];
  const image=document.createElement('img');
  image.src=src;image.alt=attachment.name;
  return [image.outerHTML];
 });
 return markup+images.join('');
}

export function RcaBody({record}) {
 return <div className="report-body rca-document">
  {record.filePath&&<p><strong>File path </strong><span>{record.filePath}</span></p>}
  {rcaSections.map(([key,label])=>{
   const markup=rcaMarkup(record,key);
   return <section key={key}><h2>{label}</h2>
    {markup?<div className="rca-content" dangerouslySetInnerHTML={{__html:markup}}/>:<p className="rca-placeholder">—</p>}
   </section>;
  })}
  {record.attachments?.some(item=>!legacyImage(item))&&<section><h2>Previous supporting files</h2><ul>
   {record.attachments.filter(item=>!legacyImage(item)).map((item,index)=><li key={index}>
    <a download={item.name} href={item.url}>{item.name}</a>
   </li>)}</ul></section>}
 </div>;
}

function readImage(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=reject;
  reader.readAsDataURL(file);
 });
}

export function useRichEditors(original,imageLabel='Incident evidence'){
 const [error,setError]=useState('');
 const [pending,setPending]=useState(false);
 const editors=useRef({});
 const selections=useRef({});
 const refs=useRef(Object.fromEntries(Object.keys(original).map(key=>[key,node=>{
  editors.current[key]=node;
  if(node)node.innerHTML=original[key];
 }])));
 function edit(key,command,value,replacementRange) {
  const editor=editors.current[key];
  const selection=window.getSelection();
  editor.focus();
  selection.removeAllRanges();
  let range=replacementRange??selections.current[key];
  if(!range||!editor.contains(range.commonAncestorContainer)){
   range=document.createRange();range.selectNodeContents(editor);range.collapse(false);
  }
  selection.addRange(range);
  if(command==='inlineCode'){
   const code=document.createElement('code');
   code.textContent=selection.toString()||'code';
   document.execCommand('insertHTML',false,code.outerHTML);
  }else document.execCommand(command,false,value);
  remember(key);
 }
 function remember(key){
  const selection=window.getSelection();
  if(selection.rangeCount&&editors.current[key]?.contains(selection.getRangeAt(0).commonAncestorContainer)){
   selections.current[key]=selection.getRangeAt(0).cloneRange();
  }
 }
 async function insertImages(key,files) {
  if(!files.length||pending)return;
  const count=Object.values(editors.current).reduce((total,node)=>total+(node?.querySelectorAll('img').length??0),0);
  if(count+files.length>maxImages||files.some(file=>!/^image\/(png|jpeg|webp|gif)$/.test(file.type)||file.size>maxImageBytes)){
   setError('Use up to five PNG, JPEG, WebP, or GIF images, each 500 KB or smaller.');return;
  }
  remember(key);setPending(true);
  try{
   const images=await Promise.all(files.map(async file=>{
    const src=await readImage(file);
    if(!imageData.test(src))throw new Error('Invalid image');
    const image=document.createElement('img');image.src=src;image.alt=file.name||imageLabel;
    return image.outerHTML;
   }));
   if(editors.current[key])edit(key,'insertHTML',images.join('<br>')+'<br>');
   setError('');
  }catch{setError('The image could not be inserted.');}
  finally{setPending(false);}
 }
 return {editors,refs,edit,remember,insertImages,error,setError,pending};
}

export function RichEditor({keyName:key,label,editor,allowTable=false,mentionUsers}){
 const {refs,edit,remember,insertImages,pending}=editor;
 const [tableSize,setTableSize]=useState(null);
 const [mention,setMention]=useState(null);
 function findMention(event){
  if(!mentionUsers)return;
  const selection=window.getSelection();
  const node=selection.anchorNode,offset=selection.anchorOffset;
  const match=node?.nodeType===Node.TEXT_NODE&&selection.isCollapsed&&event.currentTarget.contains(node)
   ?/(?:^|\s)@([\p{L}\p{N}._'-]*)$/u.exec(node.textContent.slice(0,offset)):null;
  if(!match){setMention(null);return;}
  const range=document.createRange();
  range.setStart(node,offset-match[1].length-1);
  range.setEnd(node,offset);
  setMention({query:match[1],range});
 }
 function insertMention(name){
  const chip=document.createElement('span');
  chip.dataset.mention=name;
  chip.contentEditable='false';
  chip.textContent='@'+name;
  edit(key,'insertHTML',chip.outerHTML+'&nbsp;',mention.range);
  setMention(null);
 }
 function addTable(){
  const [columns,rows]=tableSize;
  const heading='<th><br></th>'.repeat(columns);
  const row='<tr>'+'<td><br></td>'.repeat(columns)+'</tr>';
  edit(key,'insertHTML','<table><thead><tr>'+heading+'</tr></thead><tbody>'+row.repeat(rows)+'</tbody></table><p><br></p>');
  setTableSize(null);
 }
 function choose(label,options,apply){
  return <select aria-label={label+' in '+labelText} title={label} value="" onChange={event=>apply(event.target.value)}>
   <option value="" disabled>{label}</option>
   {Object.entries(options).map(([name,value])=><option key={name} value={value||'reset'}>{name}</option>)}
  </select>;
 }
 const labelText=label;
 return <div className="editor">
    <div className="editor-tools" role="group" aria-label={'Formatting for '+label}>
     {choose('Style',{Paragraph:'P','Heading 1':'H1','Heading 2':'H2','Heading 3':'H3','Heading 4':'H4',Quote:'BLOCKQUOTE','Code block':'PRE'},value=>edit(key,'formatBlock',value))}
     {[['Bold','bold','B'],['Italic','italic','𝑰'],['Underline','underline','U̲'],['Strikethrough','strikeThrough','S̶'],
       ['Bulleted list','insertUnorderedList','•≡'],['Numbered list','insertOrderedList','1≡'],['Inline code','inlineCode','</>']].map(([name,command,icon])=>
      <button type="button" key={command} aria-label={name} title={name} onMouseDown={event=>event.preventDefault()}
       onClick={()=>edit(key,command)}>{icon}</button>)}
     {choose('Text color',textColors,value=>edit(key,'foreColor',value==='reset'?'#202526':value))}
     {choose('Highlight',highlights,value=>edit(key,'hiliteColor',value==='reset'?'transparent':value))}
     <label className="insert-image">Insert image<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple
      aria-label={'Insert image in '+label} disabled={pending} onChange={e=>{insertImages(key,[...e.target.files]);e.target.value='';}}/></label>
     {mentionUsers&&<button type="button" aria-expanded={Boolean(mention)} onMouseDown={event=>event.preventDefault()}
      onClick={()=>{remember(key);setMention(mention?null:{query:'',range:null});}}>@ Mention</button>}
     {allowTable&&<button type="button" aria-expanded={Boolean(tableSize)} onMouseDown={event=>event.preventDefault()}
      onClick={()=>{remember(key);setTableSize(size=>size?null:[3,3]);}}>Insert table</button>}
    </div>
    {tableSize&&<div className="editor-tools" role="group" aria-label="Table size">
     {['Columns','Body rows'].map((name,index)=><label key={name}>{name}<select value={tableSize[index]} onChange={event=>{
      const value=Number(event.target.value);setTableSize(size=>size.map((part,position)=>position===index?value:part));
     }}>{Array.from({length:index===0?8:20},(_,offset)=><option key={offset}>{offset+1}</option>)}</select></label>)}
     <button type="button" onClick={addTable}>Add table</button>
    </div>}
    <div className="rca-content" contentEditable suppressContentEditableWarning role="textbox" aria-label={label} aria-multiline="true"
     ref={refs.current[key]} onInput={findMention} onKeyDown={event=>{
      if(event.key==='Escape'&&mention){event.preventDefault();event.stopPropagation();setMention(null);}
     }} onKeyUp={()=>remember(key)} onMouseUp={()=>remember(key)} onBlur={()=>remember(key)}
     onDrop={e=>{e.preventDefault();insertImages(key,[...e.dataTransfer.files]);}}
     onPaste={e=>{e.preventDefault();const files=[...e.clipboardData.files];if(files.length)insertImages(key,files);
      else{
       const html=e.clipboardData.getData('text/html');
       if(html){
        const sanitized=document.createElement('template');
        sanitized.innerHTML=cleanRca(html);
        sanitized.content.querySelectorAll('img').forEach(image=>image.remove());
        document.execCommand('insertHTML',false,sanitized.innerHTML);
       }else document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
      }}}/>
    {mention&&<div className="mention-picker" role="group" aria-label="Choose a workspace user">
     <input type="search" aria-label="Find active users" placeholder="Find active users" value={mention.query}
      onChange={event=>setMention({...mention,query:event.target.value})}/>
     <div className="mention-results">{mentionUsers.filter(name=>name.toLocaleLowerCase().includes(mention.query.toLocaleLowerCase())).slice(0,12).map(name=>
      <button key={name} type="button" onMouseDown={event=>event.preventDefault()} onClick={()=>insertMention(name)}>@{name}</button>
     )}{!mentionUsers.some(name=>name.toLocaleLowerCase().includes(mention.query.toLocaleLowerCase()))&&<small>No matching active users</small>}</div>
    </div>}
   </div>;
}

export function DefectForm({requests,tasks,config,save,cancel,reviewers,canReview,typeLabel=id=>id,teamGroups}) {
 const initial=config.existing;
 const [request,setRequest]=useState(initial?.request||config.request||requests[0]?.id||'');
 const eligible=eligibleDefectTasks(request,tasks);
 const [selected,setSelected]=useState(()=>initial?linkedTaskIds(initial):eligible.some(item=>item.id===config.task)?[config.task]:[]);
 const [keyword,setKeyword]=useState('');
 const linked=defectAttribution(request,selected,requests,tasks,teamGroups,request===initial?.request?initial:undefined);
 const operators=escalatedOperators(linked);
 const legacy=selected.filter(id=>!eligible.some(item=>item.id===id));
 const labelFor=task=>[task.file,typeLabel(task.type),task.id,task.person].join(' · ');
 const filtered=eligible.filter(task=>labelFor(task).toLocaleLowerCase().includes(keyword.trim().toLocaleLowerCase()));
 const reviewerOptions=current=>[...new Set(['',...reviewers,current||''])];
 const [original]=useState(()=>Object.fromEntries(rcaSections.map(([key])=>[key,rcaMarkup(initial,key)])));
 const editor=useRichEditors(original);
 const {editors,error,setError,pending}=editor;
 return <form className="panel rca-form" onSubmit={event=>{
  event.preventDefault();
  if(pending)return;
  const fields=new FormData(event.currentTarget);
  const content=Object.fromEntries(rcaSections.map(([key])=>[key,cleanRca(editors.current[key].innerHTML)]));
  if(!fields.get('title').trim()||(!editors.current.description.textContent.trim()&&!editors.current.description.querySelector('img,table'))){
   setError('Enter a title and an incident summary or image.');return;
  }
  if(!selected.length&&(!initial||linkedTaskIds(initial).length||request!==initial.request)){
   setError('Select at least one assigned task for this report.');return;
  }
  save({...content,title:fields.get('title').trim(),filePath:fields.get('filePath').trim(),request,task:selected[0]??'',relatedTasks:selected.slice(1),
   severity:fields.get('severity')??initial?.severity??'Major',status:fields.get('status')??initial?.status??'Open',
   assignedTo:fields.get('assignedTo')??initial?.assignedTo??'',reviewedBy:fields.get('reviewedBy')??initial?.reviewedBy??'',attachments:(initial?.attachments??[]).filter(item=>!legacyImage(item))});
 }}>
  <div className="form-grid">
   <label>Incident title<input name="title" defaultValue={initial?.title} required maxLength="120"/></label>
   <label>File path<input name="filePath" defaultValue={initial?.filePath} maxLength="400"/></label>
   <label>Related request<select value={request} required onChange={e=>{setRequest(e.target.value);setSelected([]);setKeyword('');}}>
    {requests.map(r=><option key={r.id} value={r.id}>{r.id} · {r.title}</option>)}</select></label>
   <div className="reported-operator"><small>Escalated operators</small><strong>{operators.join(', ')||'—'}</strong></div>
   <label>Assigned to<select name="assignedTo" defaultValue={initial?.assignedTo||''} disabled={!canReview}>
    {reviewerOptions(initial?.assignedTo).map(person=><option key={person} value={person}>{person||'Unassigned'}</option>)}</select></label>
   <label>Reviewed by<select name="reviewedBy" defaultValue={initial?.reviewedBy||''} disabled={!canReview}>
    {reviewerOptions(initial?.reviewedBy).map(person=><option key={person} value={person}>{person||'Not reviewed'}</option>)}</select></label>
   <label>Severity<select name="severity" disabled={Boolean(initial)&&!canReview} defaultValue={initial?.severity||'Major'}>{defectSeverities.map(item=><option key={item}>{item}</option>)}</select></label>
   <label>Status<select name="status" disabled={!canReview} defaultValue={initial?.status||'Open'}>{defectStatuses.map(item=><option key={item}>{item}</option>)}</select></label>
  </div>
  <fieldset className="rca-task-picker">
   <legend>Related tasks ({selected.length})</legend>
   <p>Select one or more assigned tasks. Each selected task adds its operator to the escalation.</p>
   <input type="search" aria-label="Find related tasks" placeholder="Find by file, task type, ID, or operator" value={keyword} onChange={e=>setKeyword(e.target.value)}/>
   <div className="rca-task-options">
    {legacy.map(id=><label key={id}><input type="checkbox" checked onChange={()=>setSelected(ids=>ids.filter(item=>item!==id))}/>
     {tasks.find(item=>item.id===id)?.file||id} · Previously linked</label>)}
    {filtered.map(item=><label key={item.id}><input type="checkbox" checked={selected.includes(item.id)} onChange={e=>
     setSelected(ids=>e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))}/>{labelFor(item)}</label>)}
    {!filtered.length&&<small>{eligible.length?'No assigned tasks match your search.':'This request has no assigned tasks available to link.'}</small>}
   </div>
  </fieldset>
  {rcaSections.map(([key,label])=><section key={key}><h2>{label}</h2>
   <RichEditor {...{keyName:key,label,editor}} allowTable/></section>)}
  {error&&<p className="error" role="alert">{error}</p>}
  <div className="actions"><button type="button" onClick={cancel}>Cancel</button><button className="primary" disabled={pending}>Save RCA report</button></div>
 </form>;
}
