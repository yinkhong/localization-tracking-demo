import React,{useState} from 'react';
import {cleanRca,RichEditor,useRichEditors} from './rca';

export function DiscussionCount({count}){
 if(!count)return null;
 const label=count+(count===1?' comment':' comments');
 return <span className="discussion-count" aria-label={label} title={label} role="img">
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z M8 9h8 M8 12h5"/></svg>{count}
 </span>;
}

export function Discussion({entries=[],date,onPost,mentionUsers}){
 const [writing,setWriting]=useState(false);
 return <section className="discussion" aria-label="Discussion">
  <div className="discussion-heading"><h2>Discussion <small>{entries.length}</small></h2>
   {!writing&&<button type="button" onClick={()=>setWriting(true)}>Add comment</button>}
  </div>
  {entries.length===0&&<p className="discussion-empty">No comments yet.</p>}
  {entries.map(entry=><article className="discussion-entry" key={entry.id}>
   <span className="avatar" aria-hidden="true">{entry.author.slice(0,1)}</span>
   <div><header><strong>{entry.author}</strong><small>{date(entry.createdAt)}</small></header>
    <div className="rca-content" dangerouslySetInnerHTML={{__html:cleanRca(entry.body,'Comment image')}}/>
   </div>
  </article>)}
  {writing&&<CommentForm save={body=>{onPost(body);setWriting(false);}} cancel={()=>setWriting(false)} mentionUsers={mentionUsers}/>}
 </section>;
}

function CommentForm({save,cancel,mentionUsers}){
 const editor=useRichEditors({comment:''},'Comment image');
 const {editors,pending,error,setError}=editor;
 return <form onSubmit={event=>{
  event.preventDefault();
  if(pending)return;
  const field=editors.current.comment;
  const body=cleanRca(field.innerHTML,'Comment image');
  if(!field.textContent.trim()&&!/<(?:img|table)\b/.test(body)){setError('Add text or an image to your comment.');return;}
  if(field.textContent.trim().length>4000||body.length>3_500_000){setError('Keep comments under 4,000 characters and use smaller images.');return;}
  save(body);
 }}>
  <RichEditor keyName="comment" label="Comment" editor={editor} mentionUsers={mentionUsers}/>
  {error&&<p role="alert" className="error">{error}</p>}
  <div className="actions"><button type="button" onClick={cancel}>Cancel</button><button className="primary" disabled={pending}>Post comment</button></div>
 </form>;
}
