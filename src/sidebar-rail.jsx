import React,{useState} from 'react';
import {Icon} from './icons';
import './sidebar-rail.css';

const sidebarKey='localization-workspace-sidebar-pinned-v1';
function readPinned(){
 try{return localStorage.getItem(sidebarKey)!=='false';}
 catch{return true;}
}

export function useSidebarRail(){
 const [pinned,setPinned]=useState(readPinned);
 const [hovering,setHovering]=useState(false);
 const [keyboardFocus,setKeyboardFocus]=useState(false);
 const [dismissed,setDismissed]=useState(false);
 const mode=pinned?'pinned':!dismissed&&(hovering||keyboardFocus)?'peek':'rail';
 return {pinned,mode,toggle:()=>{
  const next=!pinned;
  setPinned(next);
  // Keep the rail collapsed after unpinning, even if the pin button still has focus.
  setDismissed(!next);
  try{localStorage.setItem(sidebarKey,String(next));}catch{}
 },events:{
  onPointerEnter:event=>{
   if(event.pointerType==='touch')return;
   setHovering(true);
   setDismissed(false);
  },
  onPointerLeave:()=>setHovering(false),
  onFocus:event=>{
   const keyboard=event.target.matches(':focus-visible');
   setKeyboardFocus(keyboard);
   if(keyboard)setDismissed(false);
  },
  onBlur:event=>{
   if(!event.currentTarget.contains(event.relatedTarget))setKeyboardFocus(false);
  },
  onKeyDown:event=>{
   if(event.key==='Escape'&&mode==='peek'){
    event.stopPropagation();
    setDismissed(true);
   }
  },
 }};
}

// Distinguish the icons for routes that shared a single symbol before the rail.
const railGlyphs={
 inbox:<path d="M2 9 4.2 3.5h7.6L14 9v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Zm0 0h4l.75 1.5h2.5L10 9h4"/>,
 queue:<path d="M2 3.5h12M2 8h8.5M2 12.5h5M12 10v4m-2-2h4"/>,
 panels:<><rect x="2" y="2.5" width="5" height="4.5" rx="1"/><rect x="9" y="2.5" width="5" height="4.5" rx="1"/><rect x="2" y="9" width="5" height="4.5" rx="1"/><rect x="9" y="9" width="5" height="4.5" rx="1"/></>,
 admin:<><path d="M8 1.75 13 3.5V7c0 3.1-1.9 5.4-5 7.25C4.9 12.4 3 10.1 3 7V3.5z"/><path d="m6.25 7.95 1.1 1.15 2.4-2.5"/></>,
};
export function SidebarIcon({name}){
 if(!railGlyphs[name])return <Icon name={name}/>;
 return <svg className="ui-icon" width="16" height="16" viewBox="0 0 16 16" fill="none"
  stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
  {railGlyphs[name]}
 </svg>;
}
