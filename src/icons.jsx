import React,{useId} from 'react';
/* Hairline UI 16 px outline icons. https://hairlineui.com/icons
MIT License

Copyright (c) 2026 Hairline UI

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
*/
const icons={
 'menu':()=><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>,
 'home':()=><><path d="M3.02 5.60 L5.51 3.48 C7.64 1.66 8.35 1.66 10.48 3.48 L12.97 5.60 C14.06 6.54 14.25 6.93 14.25 8.4 L14.25 10.21 C14.25 13.24 13.76 13.75 10.81 13.75 L5.18 13.75 C2.23 13.75 1.75 13.24 1.75 10.21 L1.75 8.4 C1.75 6.93 1.93 6.54 3.02 5.60 Z"/><path d="M6.33 10.75 L9.66 10.75"/></>,
 'list-checks':()=><><path d="M1.96 4.54 L2.76 5.32 C3.13 5.68 3.71 5.68 4.08 5.32 L5.92 3.50 M1.96 11.04 L2.76 11.84 C3.13 12.20 3.71 12.20 4.08 11.84 L5.92 10.03 M8.41 4.75 L14.03 4.75 M8.41 11.25 L14.03 11.25"/></>,
 'file':()=><><path d="M8.57 1.75 L6.15 1.75 C3.66 1.75 3.25 2.16 3.25 4.66 L3.25 10.70 C3.25 13.75 3.76 14.25 6.85 14.25 L8.94 14.25 C12.20 14.25 12.75 13.75 12.75 10.70 L12.75 5.73 A1.2 1.2 0 0 0 12.38 4.90 L9.40 2.09 A1.2 1.2 0 0 0 8.57 1.75 Z"/><path d="M9.25 2.13 L9.25 3.69 A1.6 1.6 0 0 0 10.89 5.25 L12.33 5.25"/><path d="M5.96 8.75 L9.86 8.75 M5.96 11.25 L8.28 11.25"/></>,
 'megaphone':()=><><path d="M3.29 5.75 L5.17 5.75 A0.91 0.91 0 0 0 5.59 5.65 L9.35 3.81 C12.69 2.14 13.25 2.49 13.25 6.20 L13.25 9.79 C13.25 13.51 12.69 13.85 9.35 12.18 L5.59 10.34 A0.91 0.91 0 0 0 5.17 10.25 L3.29 10.25 C1.54 10.25 1.25 9.96 1.25 8.22 L1.25 7.77 C1.25 6.03 1.54 5.75 3.29 5.75 Z"/><path d="M3.75 10.25 L3.75 12.30 A1.93 1.93 0 0 0 7.75 12.30 L7.75 11.39"/></>,
 'calendar-clock':(id)=><><mask id={id + "-m0"} maskUnits="userSpaceOnUse" x="0" y="0" width="16" height="16" stroke="none"><rect width="16" height="16" fill="#fff"/><path d="M8.56 11.85 A3 3 0 1 0 14.75 11.85 A3 3 0 1 0 8.56 11.85 Z" fill="#000" stroke="#000" strokeWidth="4" strokeLinejoin="round"/></mask><g mask={"url(#" + id + "-m0)"}><path d="M6.81 3.25 L9.18 3.25 C13.13 3.25 13.75 3.89 13.75 7.79 L13.75 9.91 C13.75 13.63 13.13 14.25 9.18 14.25 L6.81 14.25 C2.92 14.25 2.25 13.63 2.25 9.91 L2.25 7.79 C2.25 3.89 2.92 3.25 6.81 3.25 Z"/><path d="M2.25 7.25 L13.75 7.25"/></g><path d="M5.75 1.85 L5.75 4.72 M10.25 1.85 L10.25 4.72"/><circle cx="11.75" cy="11.85" r="3"/><path d="M11.75 10.45 L11.75 11.32 C11.75 11.65 11.92 11.95 12.2 12.12 L12.75 12.45"/></>,
 'chart-no-axes-gantt':()=><><path d="M5.6 4.25 L12 4.25 M3.8 8.25 L9.8 8.25 M7.6 12.25 L12.8 12.25"/></>,
 'users-round':()=><><circle cx="6" cy="5" r="2.4"/><path d="M1.4 14 A4.6 4 0 0 1 10.6 14"/><path d="M10.8 2.2 A2.6 2.6 0 0 1 10.8 7.4 M12.6 10.2 C13.8 10.88 14.6 12.24 14.6 14"/></>,
 'warning':()=><><path d="M10.92 6.46 L11.86 8.09 C14.65 12.94 14.18 13.75 8.59 13.75 L7.90 13.75 C2.31 13.75 1.85 12.94 4.63 8.09 L5.57 6.46 C7.87 2.46 8.63 2.46 10.92 6.46 Z"/><path d="M8.25 6.22 L8.25 9.10"/><circle cx="8.25" cy="11.31" r="1" fill="currentColor" stroke="none"/></>,
 'bar-chart':()=><><path d="M3.5 8.45 L3.5 8.45 A1.25 1.25 0 0 1 4.75 9.71 L4.75 13.13 A1.25 1.25 0 0 1 3.5 14.38 L3.5 14.38 A1.25 1.25 0 0 1 2.25 13.13 L2.25 9.71 A1.25 1.25 0 0 1 3.5 8.45 Z"/><path d="M8 2.07 L8 2.07 A1.25 1.25 0 0 1 9.25 3.32 L9.25 13.13 A1.25 1.25 0 0 1 8 14.38 L8 14.38 A1.25 1.25 0 0 1 6.75 13.13 L6.75 3.32 A1.25 1.25 0 0 1 8 2.07 Z"/><path d="M12.5 5.72 L12.5 5.72 A1.25 1.25 0 0 1 13.75 6.97 L13.75 13.13 A1.25 1.25 0 0 1 12.5 14.38 L12.5 14.38 A1.25 1.25 0 0 1 11.25 13.13 L11.25 6.97 A1.25 1.25 0 0 1 12.5 5.72 Z"/></>,
 'user-round-search':(id)=><><mask id={id + "-m0"} maskUnits="userSpaceOnUse" x="0" y="0" width="16" height="16" stroke="none"><rect width="16" height="16" fill="#fff"/><path d="M9.65 10.68 A2.06 2.06 0 1 0 13.78 10.68 A2.06 2.06 0 1 0 9.65 10.68 Z" fill="#000" stroke="#000" strokeWidth="4" strokeLinejoin="round"/></mask><g mask={"url(#" + id + "-m0)"}><circle cx="6.34" cy="4.90" r="2.47"/><path d="M1.80 14.19 A4.54 3.92 0 0 1 10.89 14.19"/></g><path d="M9.65 10.68 A2.06 2.06 0 1 0 13.78 10.68 A2.06 2.06 0 1 0 9.65 10.68 Z"/><path d="M13.24 12.21 L14.60 13.57"/></>,
 'user-round-plus':()=><><circle cx="6.47" cy="4.87" r="2.35"/><path d="M2.16 13.69 A4.31 3.72 0 0 1 10.79 13.69"/><path d="M12.75 4.29 L12.75 8.21 M10.79 6.25 L14.71 6.25"/></>,
 'plus':()=><><path d="M8.25 3.25 L8.25 13.24 M3.25 8.25 L13.24 8.25"/></>,
 'trash':()=><><path d="M1.69 3.75 L14.81 3.75 M6.25 3.75 L6.25 3.25 A1.36 1.36 0 0 1 7.75 1.75 L8.75 1.75 A1.36 1.36 0 0 1 10.25 3.25 L10.25 3.75"/><path d="M3.28 3.75 L4.06 11.24 C4.37 14.25 4.92 14.75 8.09 14.75 L8.40 14.75 C11.57 14.75 12.12 14.25 12.43 11.24 L13.21 3.75"/><path d="M6.5 6.95 L6.75 11.54 M10 6.95 L9.75 11.54"/></>,
 'x':()=><><path d="M3.84 3.84 L12.16 12.16 M12.16 3.84 L3.84 12.16"/></>,
 'pencil':()=><><path d="M1.93 12.73 L2.33 10.54 A0.91 0.91 0 0 1 2.58 10.05 L9.06 3.58 A2.18 2.18 0 0 1 12.15 3.58 L12.41 3.84 A2.18 2.18 0 0 1 12.41 6.93 L5.94 13.41 A0.91 0.91 0 0 1 5.46 13.66 L3.26 14.06 A1.14 1.14 0 0 1 1.93 12.73 Z"/><path d="M9.48 5.10 L10.89 6.51"/></>,
 'grip':()=><><circle cx="5.96" cy="3.71" r="1.30" fill="currentColor" stroke="none"/><circle cx="10.04" cy="3.71" r="1.30" fill="currentColor" stroke="none"/><circle cx="5.96" cy="7.79" r="1.30" fill="currentColor" stroke="none"/><circle cx="10.04" cy="7.79" r="1.30" fill="currentColor" stroke="none"/><circle cx="5.96" cy="11.87" r="1.30" fill="currentColor" stroke="none"/><circle cx="10.04" cy="11.87" r="1.30" fill="currentColor" stroke="none"/></>,
 'list-filter':()=><><path d="M2.6 3.75 L13.4 3.75 M4.6 7.75 L11.4 7.75 M6.6 11.75 L9.4 11.75"/></>,
 'message-square-text':()=><><path d="M6.59 1.75 L9.40 1.75 C13.56 1.75 14.25 2.46 14.25 6.68 L14.25 7.39 C14.25 11.12 13.64 11.75 10.00 11.75 L6.22 11.75 A1.36 1.36 0 0 0 5.40 12.03 L3.75 13.34 A1.27 1.27 0 0 1 1.75 12.34 L1.75 6.68 C1.75 2.46 2.43 1.75 6.59 1.75 Z"/><path d="M5.09 5.25 L10.90 5.25 M5.09 8.25 L8.67 8.25"/></>,
 'chevron-left':()=><><path d="M9.87 4.25 L7.30 6.82 C6.65 7.47 6.65 8.52 7.30 9.17 L9.87 11.74"/></>,
 'chevron-right':()=><><path d="M6.12 4.25 L8.69 6.82 C9.34 7.47 9.34 8.52 8.69 9.17 L6.12 11.74"/></>,
 'chevron-down':()=><><path d="M4.25 6.12 L6.82 8.69 C7.47 9.34 8.52 9.34 9.17 8.69 L11.74 6.12"/></>,
 'minus':()=><><path d="M3.00 8.25 L12.99 8.25"/></>,
 'arrow-up-right':()=><><path d="M4.32 11.67 L10.95 5.04 M5.54 4.75 L10.23 4.75 C10.79 4.75 11.25 5.20 11.25 5.76 L11.25 10.45"/></>,
};

export function Icon({name,size=16}){
 const id=useId();
 const draw=icons[name];
 return draw?<svg className="ui-icon" width={size} height={size} viewBox="0 0 16 16" fill="none"
  stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
  {draw(id)}
 </svg>:null;
}
