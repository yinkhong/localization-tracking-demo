import React,{useMemo,useRef,useState} from 'react';
import {MANIFEST_TEMPLATE,sampleManifest,exportExceptions} from './manifest-intake-model.js';
import './manifest-intake.css';

const rowStates={
 added:['Add accepted file','good'],awaiting:['Awaiting source','wait'],held:['On hold','wait'],released:['Release source','good'],
 unchanged:['Unchanged','neutral'],conflict:['Conflict','bad'],rejected:['Rejected','bad'],
};
const summaryFields=[['expected','Expected files'],['accepted','Accepted'],['awaiting','Awaiting source'],['held','On hold']];
const previewFields=[['added','New accepted'],['awaiting','Awaiting source'],['held','On hold'],['released','Sources to release'],['unchanged','Unchanged'],['conflict','Conflicts'],['rejected','Rejected']];
const pageSize=50;
const number=n=>Number(n??0).toLocaleString();
const defaultTarget={requestId:'',batchId:'',batchLabel:'',requestTitle:''};
const practiceTitle='Manifest intake practice';
const shortId=id=>String(id??'').length>23?String(id).slice(0,14)+'…':id;
const safeName=value=>String(value||'batch').replace(/[^A-Za-z0-9_.-]/g,'-').slice(0,64)||'batch';
function saveCsv(name,text){
 const href=URL.createObjectURL(new Blob([text.startsWith('\uFEFF')?'':'\uFEFF',text],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=href;link.download=name;document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(href),1000);
}
function Tallies({items,counts,className='',label}){
 return <dl className={'mi-tallies '+className} aria-label={label}>
  {items.map(([key,text])=><div key={key} className={'mi-tally mi-count-'+key}><dt>{text}</dt><dd>{number(counts?.[key])}</dd></div>)}
 </dl>;
}

export function ManifestIntake({requests=[],batches=[],previewManifest,commitManifest,onOpenRequest}){
 const [target,setTarget]=useState(defaultTarget);
 const [input,setInput]=useState({csv:'',label:''});
 const [preview,setPreview]=useState(null);
 const [receipt,setReceipt]=useState(null);
 const [needsRefresh,setNeedsRefresh]=useState(false);
 const [error,setError]=useState('');
 const [filePending,setFilePending]=useState(false);
 const [filter,setFilter]=useState('');
 const [page,setPage]=useState(1);
 const fileRef=useRef(null);
 const fileGeneration=useRef(0);
 const previewTitle=useRef(null);
 const savedBatches=useMemo(()=>[...batches].sort((a,b)=>(new Date(b.lastImportAt).getTime()||0)-(new Date(a.lastImportAt).getTime()||0)||String(a.label).localeCompare(String(b.label))),[batches]);
 const requestById=useMemo(()=>new Map(requests.map(request=>[request.id,request])),[requests]);
 const selectedRequest=requestById.get(target.requestId);
 const requestBatches=target.requestId?savedBatches.filter(batch=>batch.requestId===target.requestId):[];
 const filtered=useMemo(()=>preview?.rows?.filter(row=>!filter||row.status===filter)??[],[preview,filter]);
 const pageCount=Math.max(1,Math.ceil(filtered.length/pageSize));
 const displayPage=Math.min(page,pageCount);
 const exceptionCount=['conflict','rejected','awaiting','held'].reduce((sum,key)=>sum+Number(preview?.counts?.[key]??0),0);
 const writableCount=['added','awaiting','held','released'].reduce((sum,key)=>sum+Number(preview?.counts?.[key]??0),0);
 function clearReview(){setPreview(null);setReceipt(null);setNeedsRefresh(false);setError('');setFilter('');setPage(1);}
 function changeTarget(next){setTarget(old=>({...old,...next}));clearReview();}
 function clearFile(){
  fileGeneration.current++;setFilePending(false);
  if(fileRef.current)fileRef.current.value='';
 }
 function useSample(kind){
  clearFile();
  const label=kind==='am'?'AM':'PM';
  const practice=requests.find(request=>request.title===practiceTitle&&request.hubOnly);
  const known=practice&&savedBatches.find(batch=>batch.requestId===practice.id&&String(batch.label).toLowerCase()===label.toLowerCase());
  clearReview();
  setTarget({requestId:practice?.id??'',batchId:known?.id??'',batchLabel:known?.label??label,requestTitle:practice?'':practiceTitle});
  setInput({csv:sampleManifest(kind),label:{am:'Sample AM · 2,000 rows',pm:'Sample PM · 2,000 rows',late:'Sample PM · Late source',conflict:'Sample PM · Changed revision'}[kind]});
 }
 async function upload(event){
  const file=event.target.files?.[0];
  if(!file)return;
  const token=++fileGeneration.current;
  clearReview();
  setInput({csv:'',label:''});
  setFilePending(false);
  if(!/\.csv$/i.test(file.name)){
   setError('Choose a .csv file. In Excel, save as CSV UTF-8 before uploading.');
   return;
  }
  if(file.size>4_000_000){setError('This review build accepts CSV files up to 4 MB. Split larger manifests into partial uploads for the same batch.');return;}
  setFilePending(true);
  try{
   const csv=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   if(fileGeneration.current!==token)return;
   setInput({csv,label:file.name});
   if(!csv.trim())setError('The file is empty. Add data rows to the template first.');
  }catch{
   if(fileGeneration.current===token)setError('This file could not be read as UTF-8. Save a fresh CSV UTF-8 copy and try again.');
  }finally{if(fileGeneration.current===token)setFilePending(false);}
 }
 function runPreview(event){
  event.preventDefault();
  if(filePending||!input.csv.trim())return;
  clearReview();
  try{
   const value=previewManifest({...target,csv:input.csv});
   if(!value||value.error){setError(value?.error||'The preview could not be generated. No files were changed.');return;}
   setPreview(value);
   requestAnimationFrame(()=>previewTitle.current?.focus());
  }catch(ex){setError(ex?.message||'The CSV could not be previewed. No files were changed.');}
 }
 function confirm(){
  if(!preview||!writableCount||receipt||needsRefresh)return;
  setError('');
  try{
   const result=commitManifest(preview);
   if(!result?.ok){
    setError(result?.error||'Intake changed after this preview. Generate a fresh preview; nothing was applied.');
    setNeedsRefresh(true);
    return;
   }
   setReceipt(result);
   if(result.requestId||result.batchId){
    setTarget(old=>({...old,requestId:result.requestId??old.requestId,batchId:result.batchId??old.batchId,batchLabel:preview.batchLabel??old.batchLabel}));
   }
  }catch(ex){setNeedsRefresh(true);setError(ex?.message||'The import could not be committed. Generate a new preview.');}
 }
 function pickBatch(batch){
  setTarget({...defaultTarget,requestId:batch.requestId,batchId:batch.id,batchLabel:batch.label});
  clearReview();
 }
 return <section className="mi-intake" aria-label="Manifest intake">
  <header className="mi-hero">
   <div><span className="mi-eyebrow">Production intake</span><h1>Batch manifest intake</h1><p>Preview which files can enter production, reconcile missing sources, and retry only the rows that need attention.</p></div>
   <button type="button" onClick={()=>saveCsv('production-manifest-template.csv',MANIFEST_TEMPLATE)}>Download CSV template</button>
  </header>
  <p className="mi-banner"><strong>Local review build.</strong> Intake stays in this browser. It does not upload documents, verify external file presence, or update the CRM. Source status is declared in the CSV. Use synthetic or sanitized CSVs only.</p>
  <form className="mi-panel" onSubmit={runPreview}>
   <div className="mi-section-heading"><div><span className="mi-eyebrow">Step 1</span><h2>Choose a request and batch</h2></div><span>Each preview targets one batch</span></div>
   <div className="mi-form-grid">
    <label><span>Request</span><select value={target.requestId} onChange={event=>changeTarget({requestId:event.target.value,batchId:'',batchLabel:''})}>
     <option value="">New hub-only request</option>
     {requests.map(request=><option key={request.id} value={request.id} title={request.id}>{request.title||request.id}{request.account?' · '+request.account:''}{request.title&&request.title!==request.id?' · '+shortId(request.id):''}</option>)}
    </select></label>
    {!selectedRequest&&<label><span>New request title</span><input required maxLength={100} value={target.requestTitle} placeholder="e.g., Manifest intake practice" onChange={event=>changeTarget({requestTitle:event.target.value})}/></label>}
    <label><span>Batch</span><select value={target.batchId} onChange={event=>{const batch=requestBatches.find(item=>item.id===event.target.value);changeTarget({batchId:batch?.id??'',batchLabel:batch?.label??''});}}>
     <option value="">New batch</option>
     {requestBatches.map(batch=><option key={batch.id} value={batch.id}>{batch.label}</option>)}
    </select></label>
    {!target.batchId&&<label><span>Batch label</span><input required maxLength={64} value={target.batchLabel} placeholder="e.g., AM or 2026-12-17-PM" onChange={event=>changeTarget({batchLabel:event.target.value})}/></label>}
   </div>
   <p className="mi-help">Choose the same batch for replays and partial retries. File keys identify rows within that batch; filenames and row order do not. Keep leading zeros as text in Excel. Only available sources start Preflight.</p>
   <div className="mi-section-heading mi-source-heading"><div><span className="mi-eyebrow">Step 2</span><h2>Load a CSV manifest</h2></div></div>
   <div className="mi-source">
    <div><label className="mi-upload"><span>Manifest CSV</span><input type="file" accept=".csv,text/csv" ref={fileRef} onChange={upload}/></label>
     <small>Excel: Save As → CSV UTF-8. Keep the template headers.</small>
    </div>
    <span className="mi-loaded" role="status">{filePending?'Reading CSV…':input.label||'No manifest loaded'}</span>
   </div>
   <div className="mi-samples">
    <span>Try sample data:</span>
    <button type="button" onClick={()=>useSample('am')}>Load AM sample</button>
    <button type="button" onClick={()=>useSample('pm')}>Load PM sample</button>
    <button type="button" onClick={()=>useSample('late')}>Load late source</button>
    <button type="button" onClick={()=>useSample('conflict')}>Load changed revision</button>
   </div>
   <p className="mi-help">Start with AM and PM, then use late source and changed revision against the saved PM batch. AM and PM deliberately contain the same file keys.</p>
   <div className="mi-actions"><button className="primary" type="submit" disabled={filePending||!input.csv.trim()}>Preview manifest</button><span>Preview never changes saved work.</span></div>
  </form>
  {error&&<p className="mi-error" role="alert">{error}</p>}
  {preview&&<section className="mi-panel mi-preview" aria-labelledby="mi-preview-title">
   <div className="mi-section-heading"><div><span className="mi-eyebrow">Step 3</span><h2 id="mi-preview-title" ref={previewTitle} tabIndex={-1}>{receipt?'Import committed':'Review import preview'}</h2><p>{preview.requestTitle||requestById.get(preview.requestId)?.title||preview.requestId||'New request'} · {preview.batchLabel||target.batchLabel}</p></div>
    {exceptionCount>0&&<button type="button" onClick={()=>saveCsv(safeName(preview.batchLabel)+'-retry-exceptions.csv',exportExceptions(preview.rows))}>Download retry CSV ({number(exceptionCount)})</button>}
   </div>
   <Tallies items={previewFields} counts={preview.counts} label="Rows in this upload"/>
   <div className="mi-projected"><h3>{receipt?'Batch totals after this import':'Projected batch totals'}</h3>
    <Tallies items={summaryFields} counts={preview.summary} label="Cumulative totals for this batch" className="mi-small-tallies"/>
   </div>
   <div className="mi-table-tools"><label><span>Filter preview rows</span><select value={filter} onChange={event=>{setFilter(event.target.value);setPage(1);}}>
    <option value="">All rows</option>{Object.entries(rowStates).map(([id,[text]])=><option value={id} key={id}>{text}</option>)}
   </select></label><span>{number(filtered.length)} row{filtered.length===1?'':'s'}</span></div>
   <div className="mi-table-wrap"><table><thead><tr><th scope="col">CSV line</th><th scope="col">File key</th><th scope="col">File</th><th scope="col">Revision</th><th scope="col">Disposition</th><th scope="col">Details</th></tr></thead>
    <tbody>{filtered.slice((displayPage-1)*pageSize,displayPage*pageSize).map((row,i)=>{
     const [text,tone]=rowStates[row.status]??[row.status,'neutral'];
     return <tr key={row.line+'-'+i}><td>{row.line}</td><td><code>{row.key||'—'}</code></td><td>{row.filename||'—'}</td><td>{row.revision||'—'}</td><td><span className={'mi-pill mi-'+tone}>{text}</span></td><td>{row.message||'—'}</td></tr>;
    })}</tbody></table>
    {!filtered.length&&<p className="mi-empty">No rows match this filter.</p>}
   </div>
   {pageCount>1&&<div className="mi-pager" aria-label="Preview pagination">
    <button type="button" disabled={displayPage===1} onClick={()=>setPage(displayPage-1)}>Previous page</button><span>Page {displayPage} of {pageCount}</span>
    <button type="button" disabled={displayPage===pageCount} onClick={()=>setPage(displayPage+1)}>Next page</button>
   </div>}
   {receipt?<div className="mi-receipt" role="status"><strong>{number(receipt.applied)} row{receipt.applied===1?'':'s'} applied.</strong> Existing work logs and QC records were not updated. Preview the same CSV again to verify replay.</div>:
    <div className="mi-actions"><button className="primary" type="button" onClick={confirm} disabled={!writableCount||needsRefresh}>Commit valid rows ({number(writableCount)})</button>
     <span>{needsRefresh?'Generate a fresh preview before committing.':!writableCount?'Nothing to commit. Unchanged rows and exceptions do not create work.':'Conflicts and rejected rows will not be imported.'}</span></div>}
  </section>}
  <section className="mi-panel" aria-labelledby="mi-batches-title">
   <div className="mi-section-heading"><div><span className="mi-eyebrow">Reconciliation</span><h2 id="mi-batches-title">Saved batches</h2></div><span>Cumulative totals, not just the latest upload</span></div>
   {savedBatches.length?<div className="mi-table-wrap"><table><thead><tr><th scope="col">Batch</th><th scope="col">Request</th><th scope="col">Expected</th><th scope="col">Accepted</th><th scope="col">Awaiting source</th><th scope="col">On hold</th><th scope="col">Actions</th></tr></thead>
    <tbody>{savedBatches.map(batch=><tr key={batch.id}>
     <td><strong>{batch.label}</strong><small className="mi-batch-id" title={batch.id}>{batch.id}</small></td><td>{requestById.get(batch.requestId)?.title||batch.requestId}</td>
     {summaryFields.map(([key])=><td key={key}>{number(batch.counts?.[key])}</td>)}
     <td className="mi-batch-actions"><button type="button" onClick={()=>pickBatch(batch)}>Select batch</button>{onOpenRequest&&<button type="button" onClick={()=>onOpenRequest(batch.requestId)}>Open request</button>}</td>
    </tr>)}</tbody></table></div>:<p className="mi-empty">No saved batches yet. Commit valid rows from a preview to create one.</p>}
  </section>
 </section>;
}
