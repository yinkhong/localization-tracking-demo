import {csvText} from './csv.js';
import {statusGroup,finalizingStatusId} from './status-lookup.js';

const columns=['file_key','filename','revision','source_status','pages'];
const countKeys=['added','accepted','awaiting','held','released','unchanged','conflict','rejected'];
const states=new Set(['available','missing','hold']);
const token=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const reportColumns=new Set(['exception','reason','line']);
const error=message=>({error:message,rows:[],counts:{}});
const clean=value=>String(value??'').trim();
const batchRef=value=>clean(value).normalize('NFC').toLowerCase();
const permitted=state=>['PM','Manager'].includes(state.profiles?.[state.profile]?.role);
const uuid=()=>crypto.randomUUID();

export const MANIFEST_TEMPLATE=csvText(columns,[
 ['000001','example-cover.pdf','v1','available','6'],
 ['000002','example-insert.pdf','v1','missing',''],
 ['000003','example-held.pdf','v1','hold','']
]);

// Small, strict CSV reader: commas, quoted commas/newlines, doubled quotes, and Excel UTF-8 BOM.
export function parseManifest(csv){
 if(typeof csv!=='string'||csv.length>4_000_000)throw new Error('Use a UTF-8 CSV no larger than 4 MB.');
 const source=csv.replace(/^\uFEFF/,'');
 const records=[];let row=[],cell='',quoted=false,closed=false,line=1,start=1;
 function field(){row.push(cell);cell='';closed=false;}
 function next(){field();if(row.some(value=>value.trim()))records.push({line:start,values:row});row=[];start=line+1;if(records.length>10001)throw new Error('Limit one upload to 10,000 data rows. Use the same batch for the next chunk.');}
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(quoted){
   if(c==='"'){if(source[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}
   else{cell+=c;if(c==='\n')line++;}
  }else if(c===',')field();
  else if(c==='\n'||c==='\r'){if(c==='\r'&&source[i+1]==='\n')i++;next();line++;}
  else if(c==='"'&&!cell&&!closed)quoted=true;
  else if(c==='"'||closed)throw new Error('Malformed quoting near CSV line '+line+'.');
  else cell+=c;
 }
 if(quoted)throw new Error('Unclosed quote near CSV line '+start+'.');
 if(cell||row.length||closed)next();
 if(!records.length)throw new Error('The manifest is empty.');
 const headers=records.shift().values.map(v=>clean(v).toLowerCase());
 if(new Set(headers).size!==headers.length||!columns.slice(0,4).every(key=>headers.includes(key))||headers.some(key=>!columns.includes(key)&&!reportColumns.has(key)))
  throw new Error('Use the supplied headers: file_key, filename, revision, source_status, pages (optional).');
 if(!records.length)throw new Error('The manifest has headers but no data rows.');
 return records.map(({line,values})=>{
  const raw=Object.fromEntries(columns.map(key=>[key,values[headers.indexOf(key)]??'']));
  return {line,raw,wrongWidth:values.length!==headers.length,key:clean(raw.file_key),filename:clean(raw.filename),revision:clean(raw.revision),sourceStatus:clean(raw.source_status).toLowerCase(),
   pages:clean(raw.pages)===''?null:Number(raw.pages)};
 });
}

export function exportExceptions(items){
 return '\uFEFF'+csvText([...columns,'line','exception','reason'],items.filter(row=>['rejected','conflict','awaiting','held'].includes(row.status)).map(row=>[
  ...columns.map(key=>row.raw?.[key]??''),row.line,row.status,row.message
 ]));
}

export function sampleManifest(kind){
 const one=(i,file,status='available',revision='v1')=>[String(i).padStart(6,'0'),file,revision,status,8];
 let list;
 if(kind==='late')list=[one(1999,'sample-001999.pdf')];
 else if(kind==='conflict')list=[one(0,'cover.pdf','available','v2')];
 else list=Array.from({length:2000},(_,i)=>one(i,i===0?'cover.pdf':'sample-'+String(i).padStart(6,'0')+'.pdf',kind==='pm'&&i===1999?'missing':'available'));
 return '\uFEFF'+csvText(columns,list);
}

export function batchCounts(slots={}){
 const totals={expected:0,accepted:0,awaiting:0,held:0};
 for(const slot of Object.values(slots)){
  totals.expected++;
  totals[slot.disposition]++;
 }
 return totals;
}
const plain=Object.create;
const validName=value=>value&&value.length<=180&&!/[\/\\\u0000-\u001f\u007f]/.test(value)&&!['.','..'].includes(value)&&!/^\s*[=+\-@]/.test(value);
const actionFor=status=>['added','awaiting','held','released'].includes(status);
const canAcceptRequest=(request,state)=>!request.archivedAt&&statusGroup(state.requestStatuses??[],request.status)!=='Complete';

export function planManifest(input,state){
 if(!permitted(state))return error('Only a PM or manager can import a manifest.');
 const requestId=clean(input.requestId),requestTitle=clean(input.requestTitle);
 const batchId=clean(input.batchId),label=clean(input.batchLabel);
 const batches=state.intakeBatches??[];
 const request=requestId?state.requests.find(r=>r.id===requestId):null;
 if(requestId&&(!request||!canAcceptRequest(request,state)))return error('Choose an active request. Delivered or archived requests cannot receive new intake.');
 if(!requestId&&(!requestTitle||requestTitle.length>120))return error('Enter a title for the new hub-only request (120 characters max).');
 if(!batchId&&(!label||label.length>75))return error('Enter a batch reference (75 characters max).');
 const selected=batchId?batches.find(b=>b.id===batchId):batches.find(b=>b.requestId===requestId&&b.reference===batchRef(label));
 if(batchId&&(!selected||selected.requestId!==requestId))return error('That batch does not belong to the selected request.');
 let parsed;try{parsed=parseManifest(input.csv);}catch(e){return error(e.message);}
 const hits=new Map();for(const row of parsed)if(row.key)hits.set(row.key,(hits.get(row.key)??0)+1);
 const existingSlots=selected?.slots??{};
 const slots=Object.assign(plain(null),existingSlots);
 const counts=Object.fromEntries(countKeys.map(k=>[k,0]));
 const workflowType=(state.taskTypes??[]).find(t=>t.id==='Preflight'&&!t.archivedAt);
 const initialType=workflowType?.id??(!state.taskTypes?'Preflight':null);
 const fileIds=new Set(state.workflowFiles.map(f=>f.id));
 const taskIds=new Set([...state.tasks,...(state.deletedTasks??[])].map(t=>t.id));
 const fixedBatchId=selected?.id??input.proposedBatchId??'IB-'+uuid();
 const fixedRequestId=requestId||input.proposedRequestId||'IR-'+uuid();
 const planned=[];
 const rows=parsed.map(row=>{
  let status,message,slot;
  const old=Object.hasOwn(existingSlots,row.key)?existingSlots[row.key]:undefined;
  const durableId=fixedBatchId+':'+row.key;
  if(row.wrongWidth){status='rejected';message='Column count does not match the header.';}
  else if(!token.test(row.key)){status='rejected';message='File key must be 1–80 letters, digits, dots, underscores or hyphens, starting with a letter or digit.';}
  else if(hits.get(row.key)>1){status='rejected';message='Duplicate file key in this CSV. Submit one row per key.';}
  else if(!validName(row.filename)){status='rejected';message='Enter a file name only, not an absolute path, formula, or folder path.';}
  else if(!token.test(row.revision)){status='rejected';message='Enter an explicit source revision, for example v1.';}
  else if(!states.has(row.sourceStatus)){status='rejected';message='Source status must be available, missing, or hold.';}
  else if(row.pages!=null&&(!/^\d+$/.test(clean(row.raw.pages))||!Number.isSafeInteger(row.pages)||row.pages<1||row.pages>100000)){
   status='rejected';message='Pages must be blank or an integer from 1 to 100,000.';
  }else if(old){
   const fillPages=old.disposition==='awaiting'&&old.pages==null&&row.sourceStatus==='available';
   const differs=row.filename!==old.filename||row.revision!==old.revision||(!fillPages&&row.pages!==old.pages);
   if(differs){status='conflict';message='The file name, revision, or pages changed. No existing work was overwritten.';}
   else if(row.sourceStatus===old.sourceStatus){status='unchanged';message='Already reconciled. No file or task will be created.';}
   else if(old.disposition==='awaiting'&&row.sourceStatus==='available'&&initialType&&!fileIds.has(durableId)&&!taskIds.has(durableId+':preflight')){
    status='released';message='Late source accepted. One Preflight task will be created.';
    slot={...old,pages:row.pages??old.pages,sourceStatus:'available',disposition:'accepted'};
   }else{status='conflict';message='Existing disposition cannot be changed by this retry. A separate reviewed resolution is required.';}
  }else if(row.sourceStatus==='available'&&(!initialType||fileIds.has(durableId)||taskIds.has(durableId+':preflight'))){
   status='conflict';message='Preflight is unavailable or a file/task ID already exists. No work will be overwritten.';
  }else{
   status=row.sourceStatus==='available'?'added':row.sourceStatus==='missing'?'awaiting':'held';
   message=status==='added'?'Create one file and one Preflight task.':status==='awaiting'?'Record the expected file. No task will start.':'Hold the file. No task will start.';
   slot={filename:row.filename,revision:row.revision,pages:row.pages,sourceStatus:row.sourceStatus,disposition:status==='added'?'accepted':status};
  }
  counts[status]++;
  if(status==='added'||status==='released')counts.accepted++;
  if(slot){slots[row.key]=slot;planned.push({key:row.key,fileId:durableId,slot});}
  return {...row,status,message};
 });
 const fingerprint=JSON.stringify([state.profile,request?.id??null,request?.status??null,selected?.id??null,selected?.version??0,initialType,rows.map(r=>[r.line,r.key,r.status])]);
 return {rows,counts,summary:batchCounts(slots),batchId:fixedBatchId,batchLabel:selected?.label??label,requestId:fixedRequestId,requestTitle:request?.title??requestTitle,
  planned,initialType,fingerprint,selectedId:selected?.id??null,requestExists:!!request,confirmable:rows.some(r=>actionFor(r.status)),
  input:{requestId,batchId,batchLabel:label,requestTitle,csv:input.csv,proposedBatchId:fixedBatchId,proposedRequestId:fixedRequestId}};
}

export function applyManifest(preview,state,timestamp=Date.now()){
 if(!preview?.input)return {error:'Preview the manifest first.'};
 const check=planManifest(preview.input,state);
 if(check.error)return {error:check.error};
 if(check.fingerprint!==preview.fingerprint)return {error:'The batch changed after preview. Preview again before applying.'};
 if(!check.confirmable)return {ok:true,applied:0,counts:check.counts,batchId:check.batchId,requestId:check.requestId,state};
 const old=(state.intakeBatches??[]).find(b=>b.id===check.batchId);
 const slots=Object.assign(plain(null),old?.slots??{});
 const files=[],tasks=[];
 const actor=state.profile;
 const audit={createdAt:timestamp,createdBy:actor,modifiedAt:timestamp,modifiedBy:actor};
 for(const {key,fileId,slot} of check.planned){
  slots[key]=slot;
  if(slot.disposition!=='accepted')continue;
  files.push({id:fileId,request:check.requestId,name:slot.filename,intakeBatchId:check.batchId,sourceKey:key,sourceRevision:slot.revision,...audit});
  tasks.push({id:fileId+':preflight',request:check.requestId,fileId,file:slot.filename,type:check.initialType,person:'',status:'Ready',spent:0,pages:slot.pages,dependsOn:null,parentTask:null,...audit});
 }
 const batch={id:check.batchId,requestId:check.requestId,label:check.batchLabel,reference:batchRef(check.batchLabel),version:(old?.version??0)+1,
  createdAt:old?.createdAt??timestamp,lastImportAt:timestamp,slots,counts:batchCounts(slots)};
 const intakeBatches=[...(state.intakeBatches??[]).filter(b=>b.id!==batch.id),batch];
 let requests=state.requests;
 if(!check.requestExists){
  const account=(state.accounts??[])[0]?.id??'Account A';
  requests=[...requests,{id:check.requestId,title:check.requestTitle,account,owner:actor,files:0,types:['Preflight'],status:'Ready',hubOnly:true,...audit}];
 }
 requests=requests.map(r=>r.id===check.requestId?{...r,files:Math.max(r.files??0,state.workflowFiles.filter(f=>f.request===r.id&&!f.archivedAt&&!f.intakeBatchId).length+intakeBatches.filter(b=>b.requestId===r.id).reduce((n,b)=>n+b.counts.expected,0)),modifiedAt:timestamp,modifiedBy:actor,
  ...(r.status===finalizingStatusId(state.requestStatuses??[])?{status:'In progress'}:{})}:r);
 const receipt={actor,timestamp,action:'Reconciled batch intake',requestIds:[check.requestId],taskIds:[],recordId:batch.id,recordName:'Batch',label:batch.label,
  changes:[{key:'intake',from:null,to:check.planned.length+' recorded · '+check.counts.accepted+' newly accepted · '+check.counts.conflict+' conflicts · '+check.counts.rejected+' rejected'}]};
 return {ok:true,applied:check.planned.length,counts:check.counts,batchId:batch.id,requestId:check.requestId,
  state:{...state,requests,intakeBatches,workflowFiles:[...state.workflowFiles,...files],tasks:[...state.tasks,...tasks],activity:[receipt,...(state.activity??[])]}};
}
