import { useId } from "react";
import type { PhonePage } from "@kernel/phone";

export function PhoneStatus() {
  return <div className="phone-status">
    <span>{new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false })}</span>
    <i aria-hidden="true" />
    <svg viewBox="0 0 44 16" width="39" height="15" aria-hidden="true">
      <g fill="currentColor"><rect x="1" y="10" width="2.5" height="4" rx=".8"/><rect x="5" y="7" width="2.5" height="7" rx=".8"/><rect x="9" y="4" width="2.5" height="10" rx=".8"/><rect x="13" y="1" width="2.5" height="13" rx=".8"/></g>
      <path d="M19 5q6-6 12 0M21 8q4-4 8 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="25" cy="11" r="1.3" fill="currentColor"/>
      <rect x="33" y="4" width="9" height="8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.2"/><rect x="34.5" y="5.5" width="6" height="5" rx="1" fill="currentColor"/><path d="M43 7v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  </div>;
}

function PhotoPreview({ text }: { text: string }) {
  const id = useId().replace(/:/g, "");
  const night = /夜|星|月|凌晨|灯光/.test(text);
  const city = /城市|街|楼|建筑|车站|站台|霓虹/.test(text);
  const landscape = /山|海|湖|天空|日落|日出|树林|森林|河|草原|云/.test(text);
  if (!city && !landscape) return <div className="phone-photo-placeholder" aria-hidden="true">
    <svg viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="4" y="5" width="24" height="22" rx="4"/><circle cx="11" cy="12" r="2"/><path d="m6 23 7-7 4 4 4-5 5 7"/></svg>
  </div>;
  return <svg className="phone-photo-preview" viewBox="0 0 300 210" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor={night ? "#25324e" : "#83aac8"}/><stop offset="1" stopColor={night ? "#67718c" : "#e4d6c1"}/></linearGradient></defs>
    <rect width="300" height="210" fill={"url(#"+id+")"}/>
    <circle cx="225" cy="45" r={night ? 13 : 21} fill={night ? "#e1e1d6" : "#f7d9a4"}/>
    {city ? <g fill={night ? "#25314a" : "#647789"}>{[78,105,65,120,90,130,75,101,86].map((h,i)=><g key={i}><rect x={i*35-5} y={190-h} width="32" height={h+20}/>{night && [0,1,2].map(j=><path key={j} d={"M"+(i*35+1)+" "+(197-h+j*14)+"h5m5 0h5"} stroke="#d3ac78" strokeWidth="3" opacity=".75"/>)}</g>)}</g> : <>
      <path d="M0 130 46 84 91 119 144 72 206 123 251 94 300 126V210H0Z" fill={night ? "#52617c" : "#819ba9"}/>
      <path d="M0 148 62 125 106 145 167 110 224 143 270 124 300 138V210H0Z" fill={night ? "#344760" : "#62828c"}/>
      <path d="M0 164q76-17 151 0t149-2v48H0Z" fill={night ? "#243b52" : "#789ca9"}/>
      <path d="M0 179q84-7 159 1t141-2" fill="none" stroke="#c3d1d4" opacity=".5"/>
    </>}
  </svg>;
}

export function PhonePageVisual({ page }: { page: PhonePage }) {
  if (page.app === "messages") return <article className="phone-message-view">
    <header><span className="phone-contact-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0z"/></svg></span><strong>{page.title}</strong></header>
    <p className="phone-message-bubble">{page.text}</p>
  </article>;
  if (page.app === "notes") return <article className="phone-note-view"><h3>{page.title}</h3><p>{page.text}</p></article>;
  return <article className="phone-photo-view"><PhotoPreview text={page.title + " " + page.text}/><h3>{page.title}</h3><p>{page.text}</p></article>;
}
