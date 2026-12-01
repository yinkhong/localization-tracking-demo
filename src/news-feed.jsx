import React,{useState} from 'react';
import {FilterTable} from './column-filters';
import {newsUrgencies} from './news-data';
import {cleanRca,RichEditor,useRichEditors} from './rca';

const urgencyColors={Routine:'gray',Important:'amber',Urgent:'red'};
const urgencyFor=update=>update.urgency??'Routine';

function Urgency({update}){
 const urgency=urgencyFor(update);
 return <span className={'badge '+urgencyColors[urgency]}><i/>{urgency}</span>;
}

function searchablePost(update){
 if(update.bodyFormat!=='rich')return update.title+' '+update.body;
 const content=document.createElement('template');
 content.innerHTML=cleanRca(update.body,'Update image');
 return update.title+' '+content.content.textContent;
}

function NewsEditor({accounts,publish,close}){
 const editor=useRichEditors({body:''},'Update image');
 const {editors,error,setError,pending}=editor;
 return <form className="news-form" onSubmit={event=>{
  event.preventDefault();
  if(pending)return;
  const fields=Object.fromEntries(new FormData(event.currentTarget));
  const body=editors.current.body;
  const markup=cleanRca(body.innerHTML,'Update image');
  if(!fields.title.trim()||(!body.textContent.trim()&&!markup.includes('<img'))){
   setError('Enter a title and add update text or an image.');return;
  }
  if(body.textContent.trim().length>4000){setError('Keep update text to 4,000 characters or fewer.');return;}
  publish({...fields,body:markup,bodyFormat:'rich'});
  close();
 }}>
  <div className="news-editor-fields">
   <label>Title<input name="title" required maxLength={120}/></label>
   <label>Account<select name="account" required defaultValue="">
    <option value="" disabled>Choose an account</option>
    {accounts.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
   </select></label>
   <label>Urgency<select name="urgency">{newsUrgencies.map(value=><option key={value}>{value}</option>)}</select></label>
  </div>
  <RichEditor keyName="body" label="Update" editor={editor}/>
  {error&&<p className="error" role="alert">{error}</p>}
  <button type="submit" className="primary" disabled={pending}>Publish to account</button>
 </form>;
}

function NewsContent({update,receipt,log,date,acknowledge}){
 return <div className="news-post-content">
  {update.bodyFormat==='rich'?
   <div className="rca-content" dangerouslySetInnerHTML={{__html:cleanRca(update.body,'Update image')}}/>:
   <p className="news-body">{update.body}</p>}
  {receipt?<p className="news-receipt">Acknowledged by {receipt.user} · {date(receipt.acknowledgedAt)}</p>:
   <button type="button" onClick={()=>acknowledge(update.id)} aria-label={'Acknowledge '+update.title}>Acknowledge</button>}
  {log&&<details className="news-log"><summary>Acknowledgment log ({log.length})</summary>
   {log.length?<ul>{log.map(item=><li key={item.user}>{item.user} · {date(item.acknowledgedAt)}</li>)}</ul>:
    <p className="news-meta">No acknowledgments yet.</p>}
  </details>}
 </div>;
}

export function NewsFeed({updates,accounts,receipts,user,date,canPublish,acknowledge,publish,openArchive,landing=false}){
 const [showForm,setShowForm]=useState(false);
 const mine=new Map(receipts.filter(receipt=>receipt.user===user).map(receipt=>[receipt.updateId,receipt]));
 const accountLabel=id=>accounts.find(item=>item.id===id)?.label??id;
 const pending=updates.filter(update=>!mine.has(update.id));
 return <section className="panel news-feed" aria-label={landing?'Account updates':'News archive'}>
  <div className="panel-header news-heading">
   <h2>{landing?'Account updates':'Updates archive'}</h2>
   {landing?<button type="button" onClick={openArchive}>View news archive</button>:
    canPublish&&<button type="button" className="primary" onClick={()=>setShowForm(value=>!value)}
     aria-expanded={showForm}>{showForm?'Close editor':'New update'}</button>}
  </div>
  {!landing&&showForm&&canPublish&&<NewsEditor {...{accounts,publish}} close={()=>setShowForm(false)}/>}
  {landing?(pending.length?<div className="news-cards">
   {pending.map(update=><article key={update.id} className="news-card">
    <details><summary>
     <span className="news-card-title">{update.title}</span>
     <span className="news-card-account">{accountLabel(update.account)}</span>
     <span className="news-card-urgency"><Urgency update={update}/></span>
     <span className="news-meta">{date(update.publishedAt)}</span>
     <span className="news-meta">Published by {update.publishedBy}</span>
    </summary>
    <NewsContent {...{update,date,acknowledge}}/>
    </details>
   </article>)}
  </div>:<p className="news-current">You’re up to date.</p>):updates.length?<div className="table-wrap">
   <FilterTable>
    <thead><tr><th>Post</th><th>Account</th><th>Urgency</th><th>Published date</th><th>Published by</th><th>Acknowledgment</th></tr></thead>
    <tbody>{updates.map(update=>{
     const receipt=mine.get(update.id);
     return <tr key={update.id}><td data-filter-value={update.title} data-filter-keywords={searchablePost(update)}><details className="news-archive-post">
      <summary>{update.title}</summary>
      <NewsContent {...{update,receipt,date,acknowledge}} log={canPublish?receipts.filter(item=>item.updateId===update.id):null}/>
     </details></td><td>{accountLabel(update.account)}</td><td><Urgency update={update}/></td>
      <td>{date(update.publishedAt)}</td><td>{update.publishedBy}</td><td>{receipt?'Acknowledged':'Unacknowledged'}</td>
     </tr>;
    })}</tbody>
   </FilterTable>
  </div>:<p className="empty">No account updates yet.</p>}
 </section>;
}
