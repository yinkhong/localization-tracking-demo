import {Icon} from './icons';
import React,{useEffect,useId,useRef,useState} from 'react';
import {Discussion,DiscussionCount} from './discussion';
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

function PostedLabel({update,postedDate}){
 const label='Posted: '+postedDate(update.publishedAt)+' '+update.publishedBy;
 return <span className="posted-label" title={label}>{label}</span>;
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
  if(!fields.title.trim()||(!body.textContent.trim()&&!/<(?:img|table)\b/.test(markup))){
   setError('Enter a title and add update text, an image, or a table.');return;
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
  <RichEditor keyName="body" label="Update" editor={editor} allowTable/>
  {error&&<p className="error" role="alert">{error}</p>}
  <button type="submit" className="primary" disabled={pending}>Publish to account</button>
 </form>;
}

function NewsReader({update,receipt,log,date,acknowledge,close,account,discussion,postedDate}){
 const dialog=useRef(null),scrollArea=useRef(null),end=useRef(null);
 const [reachedEnd,setReachedEnd]=useState(false);
 const title=useId();
 useEffect(()=>{
  const element=dialog.current;
  const trigger=document.activeElement;
  element.showModal();
  return ()=>{element.close();if(trigger?.isConnected)trigger.focus();};
 },[]);
 useEffect(()=>{
  if(reachedEnd)return;
  const observer=new IntersectionObserver(([entry])=>{
   if(entry.isIntersecting)setReachedEnd(true);
  },{root:scrollArea.current,threshold:1});
  const marker=end.current;
  const images=[...scrollArea.current.querySelectorAll('img')];
  const controller=new AbortController();
  function observeWhenReady(){
   if(images.every(image=>image.complete))observer.observe(marker);
  }
  for(const image of images){
   image.addEventListener('load',observeWhenReady,{signal:controller.signal});
   image.addEventListener('error',observeWhenReady,{signal:controller.signal});
  }
  observeWhenReady();
  return ()=>{controller.abort();observer.disconnect();};
 },[reachedEnd]);
 return <dialog ref={dialog} className="news-reader" aria-labelledby={title} onCancel={event=>{event.preventDefault();close();}}>
  <header>
   <div><h2 id={title}>{update.title}</h2>
    <p className="news-reader-meta">{account} <Urgency update={update}/> <PostedLabel {...{update,postedDate}}/></p>
   </div>
   <button type="button" aria-label="Close update" autoFocus onClick={close}><Icon name="x"/></button>
  </header>
  <div className="news-reader-scroll" ref={scrollArea} tabIndex={0} aria-label="Update content">
   {update.bodyFormat==='rich'?
    <div className="rca-content" dangerouslySetInnerHTML={{__html:cleanRca(update.body,'Update image')}}/>:
    <p className="news-body">{update.body}</p>}
   <div ref={end} className="news-end-marker" aria-hidden="true"/>

   {log&&<details className="news-log"><summary>Acknowledgment log ({log.length})</summary>
    {log.length?<ul>{log.map(item=><li key={item.user}>{item.user} · {date(item.acknowledgedAt)}</li>)}</ul>:
     <p className="news-meta">No acknowledgments yet.</p>}
   </details>}
   {discussion&&<Discussion {...discussion}/>}
  </div>
  {(receipt||reachedEnd)&&<footer className="news-reader-footer">
   {receipt?<p className="news-receipt">Acknowledged by {receipt.user} · {date(receipt.acknowledgedAt)}</p>:
    <button className="primary" type="button" onClick={()=>acknowledge(update.id)}>Acknowledge</button>}
  </footer>}
 </dialog>;
}

export function NewsFeed({updates,accounts,receipts,user,date,canPublish,acknowledge,publish,openArchive,discussionFor,postedDate,landing=false}){
 const [showForm,setShowForm]=useState(false);
 const [openedId,setOpenedId]=useState(null);
 const opened=updates.find(update=>update.id===openedId);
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
    <button type="button" className="news-card-open" title={update.title} onClick={()=>setOpenedId(update.id)}>
     <span className="news-card-title-row"><span className="news-card-title">{update.title}</span>
      <DiscussionCount count={discussionFor?.(update.id).entries.length}/></span>
     <span className="news-card-account">{accountLabel(update.account)}</span>
     <span className="news-card-urgency"><Urgency update={update}/></span>
     <PostedLabel {...{update,postedDate}}/>
    </button>
   </article>)}
  </div>:<p className="news-current">You’re up to date.</p>):updates.length?<div className="table-wrap">
   <FilterTable>
    <thead><tr><th>Post</th><th>Account</th><th>Urgency</th><th>Posted</th><th>Acknowledgment</th></tr></thead>
    <tbody>{updates.map(update=>{
     const receipt=mine.get(update.id);
     return <tr key={update.id}><td data-filter-value={update.title} data-filter-keywords={searchablePost(update)}><button type="button" className="link record" onClick={()=>setOpenedId(update.id)}>{update.title}</button><DiscussionCount count={discussionFor?.(update.id).entries.length}/></td><td>{accountLabel(update.account)}</td><td data-sort-value={newsUrgencies.indexOf(urgencyFor(update))}><Urgency update={update}/></td>
      <td data-sort-value={update.publishedAt}><PostedLabel {...{update,postedDate}}/></td><td>{receipt?'Acknowledged':'Unacknowledged'}</td>
     </tr>;
    })}</tbody>
   </FilterTable>
  </div>:<p className="empty">No account updates yet.</p>}
  {opened&&<NewsReader key={opened.id} update={opened} receipt={mine.get(opened.id)} discussion={discussionFor?.(opened.id)} account={accountLabel(opened.account)}
   log={canPublish&&!landing?receipts.filter(item=>item.updateId===opened.id):null} {...{date,postedDate,acknowledge}} close={()=>setOpenedId(null)}/>}
 </section>;
}
