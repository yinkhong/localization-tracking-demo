import React,{useLayoutEffect,useRef} from 'react';

// Native top-layer dialog supplies modal focus, background inertness and Escape.
export function WorkspaceDialog({wide,close,children}){
 const el=useRef(null);
 const trigger=useRef(null);
 useLayoutEffect(()=>{
  const dialog=el.current;
  trigger.current=document.activeElement;
  dialog.showModal();
  const preferred=dialog.querySelector('input:not([type="hidden"]):not([readonly]):not([disabled]),textarea:not([disabled])')
   ??dialog.querySelector('.dialog-head button');
  preferred?.focus({preventScroll:true});
  return ()=>{
   if(dialog.open)dialog.close();
   if(trigger.current?.isConnected&&trigger.current.getClientRects().length)trigger.current.focus({preventScroll:true});
  };
 },[]);
 return <dialog className={'modal workspace-dialog'+(wide?' wide':'')} ref={el} aria-labelledby="dialog-title"
  onCancel={event=>{event.preventDefault();close();}}
  onClick={event=>{
   if(event.target!==event.currentTarget)return;
   const b=event.currentTarget.getBoundingClientRect();
   if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)close();
  }}>{children}</dialog>;
}
