import React, {useEffect, useRef, useState} from 'react'
import {HeartPulse, MoonStar, Droplets, Pill, NotebookPen, Smile, ChevronLeft, ChevronRight, X, Plus, CalendarDays, ArrowUpRight, Search, BookOpen} from 'lucide-react'
import {dayKey, weekdays, localDate, offset, formatDate, friendlyDay, types, moods, titleOf, subtitleOf} from './model.js'

/** 通用图标和短语。列表、弹窗、快捷入口共用同一套颜色和形状，不能只依靠颜色辨认分类。 */
export const icons = {symptom:HeartPulse, sleep:MoonStar, sweat:Droplets, med:Pill, event:NotebookPen, mood:Smile}
export const actions = [
  ['symptom','记录不适','症状与可能诱因'], ['sleep','记录睡眠','时长与睡眠质量'],
  ['sweat','记录手汗','程度与发生场景'], ['med','记录用药','药名与实际用量'],
  ['event','记录事件','饮食、作息与环境'], ['mood','记录感受','今天的整体状态']
]
export function Badge({type, size=22}) {
  const Icon = icons[type]
  return <span className={'badge ' + type}><Icon size={size} aria-hidden="true" strokeWidth={2}/></span>
}
export function QuickActions({add,all=false}) {
  return <div className={'quick ' + (all ? 'all' : '')}>
    {actions.slice(0, all ? 6 : 4).map(([type,label,hint]) =>
      <button key={type} className="quick-item" onClick={()=>add(type)}>
        <Badge type={type} size={25}/><span><strong>{label}</strong><small>{hint}</small></span>
        <Plus className="quick-plus" size={17} strokeWidth={2.2} aria-hidden="true"/>
      </button>)}
  </div>
}

/** 五个原创表情用独立的眼睛、眉毛和嘴型表现程度，文字标签一直可见。 */
export function Face({index:i}) {
  const [skin,ink,cheek] = [
    ['#6AD1AD','#155b49','#36b78c'], ['#AFDA77','#426330','#88c355'],
    ['#FFDC75','#875921','#ffb844'], ['#FFAD71','#864826','#f5854d'], ['#FF8D86','#8f3638','#f05d64']
  ][i]
  return <svg viewBox="0 0 48 48" aria-hidden="true" className="face">
    <circle cx="24" cy="24" r="22.5" fill={skin}/>
    <path d="M5 26a21 21 0 0 0 39 5A21 21 0 0 1 5 26" fill={ink} opacity=".07"/>
    <g fill={cheek} opacity=".82"><ellipse cx="10.7" cy="27" rx="3.6" ry="2.15"/><ellipse cx="37.3" cy="27" rx="3.6" ry="2.15"/></g>
    <g stroke={ink} strokeWidth="2.35" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {i===0 ? <path d="M11.5 21q3.5-7 7 0m11 0q3.5-7 7 0"/> : i===4 ? <path d="m12 17 6 4-6 2m24-6-6 4 6 2"/> :
        <path d="M15.5 19v2.3M32.5 19v2.3" strokeWidth="3.25"/>}
      {i===3 && <path d="m11.5 15 5-2m20 2-5-2" strokeWidth="1.9"/>}
      <path d={['M16 27 Q24 29 32 27 C30 37 18 37 16 27Z','M17 28q7 8 14 0','M19 30h10','M18 32q6-7 12 0','M17 33q7-11 14 0Z'][i]} fill={i===0||i===4?ink:'none'}/>
    </g>
  </svg>
}
export function MoodBar({selected, onPick}) {
  return <div className="moods">{moods.map((m,i)=><button type="button" key={m} aria-pressed={m===selected}
    className={m===selected?'picked':''} onClick={()=>onPick(m)}><Face index={i}/><span>{m}</span></button>)}</div>
}

/** 用原生 dialog 提供焦点限制和 Esc 键关闭。只在点到真正的遮罩时关闭，避免拖选文本时误操作。 */
export function Modal({title, children, close, wide=false}) {
  const ref=useRef(null), backdrop=useRef(false)
  useEffect(()=>{
    const dialog=ref.current
    dialog.showModal()
    document.body.classList.add('dialog-open')
    return ()=>{dialog.close(); document.body.classList.remove('dialog-open')}
  },[])
  return <dialog ref={ref} aria-labelledby="dialog-title" className={wide?'wide':''}
    onCancel={e=>{e.preventDefault();close()}} onPointerDown={e=>{backdrop.current=e.target===ref.current}}
    onClick={e=>{if(e.target===ref.current && backdrop.current)close()}}>
    <section><header className="panel-head"><h2 id="dialog-title">{title}</h2><button className="icon-button" onClick={close} aria-label="关闭"><X size={21}/></button></header>
      {children}
    </section>
  </dialog>
}
export function Empty({title,text,onClick,label='记一笔',icon:Icon=BookOpen}) {
  return <div className="empty"><Icon size={32} strokeWidth={1.65}/><strong>{title}</strong><small>{text}</small>
    {onClick && <button className="soft" onClick={onClick}><Plus size={16}/>{label}</button>}</div>
}
export function SearchBox({value,onChange,placeholder}) {
  return <div className="search"><Search size={18}/><input type="search" aria-label={placeholder} placeholder={placeholder} value={value} onChange={e=>onChange(e.target.value)}/></div>
}
export function SectionLink({children,onClick}) {
  return <button className="text-link" onClick={onClick}>{children}<ChevronRight size={16}/></button>
}

/** 日历按周一开始。标记点只来自本地真实记录，不能让示例误导用户。 */
export function Calendar({value,records,onSelect}) {
  const [month,setMonth]=useState(value.slice(0,7)+'-01')
  const now=dayKey(), marked=new Set(records.map(r=>r.date))
  const first=offset(month,-((localDate(month).getDay()+6)%7))
  return <div className="calendar">
    <div className="spread"><button className="icon-button" aria-label="上个月" disabled={month<='1900-01-01'} onClick={()=>setMonth(offset(month,-1).slice(0,7)+'-01')}><ChevronLeft/></button>
      <b>{month.slice(0,4)} 年 {Number(month.slice(5,7))} 月</b>
      <button className="icon-button" aria-label="下个月" disabled={month.slice(0,7)>=now.slice(0,7)} onClick={()=>setMonth(offset(month,32).slice(0,7)+'-01')}><ChevronRight/></button></div>
    <div className="day-grid">{Array.from('一二三四五六日',w=><small key={w}>{w}</small>)}
      {Array.from({length:42},(_,i)=>{
        const key=offset(first,i)
        return <button key={key} aria-label={formatDate(key,true)} disabled={key>now || key<'1900-01-01'}
          className={[key===value?'active':'',marked.has(key)?'marked':'',key.slice(0,7)!==month.slice(0,7)?'faint':''].join(' ')}
          onClick={()=>onSelect(key)}>{Number(key.slice(-2))}</button>
      })}
    </div>
    <div className="spread"><small>小圆点表示当天有记录</small><button onClick={()=>onSelect(now)} className="soft">回到今天</button></div>
  </div>
}
export function DateButton({date,open}) {
  return <button onClick={open} className="date-btn"><CalendarDays size={17}/>{formatDate(date,true)}<span>星期{weekdays[localDate(date).getDay()]}</span></button>
}

/** 概览使用短列表，日记页沿用相同条目。可点击整行，方便手机单手回看详情。 */
export function Rows({records,open,showDay=true}) {
  return <div className="rows">{records.map(r=>
    <button className="entry" key={r.id} onClick={()=>open(r)}>
      <Badge type={r.type} size={20}/>
      <span className="entry-copy"><span className="entry-title"><b>{titleOf(r)}</b>
        {r.type==='symptom' && <em className={r.status==='已恢复'?'resolved':''}>{r.status==='观察中'?r.level:r.status}</em>}
      </span><small>{subtitleOf(r)}</small></span>
      <time>{showDay && <>{friendlyDay(r.date)} </>}{r.time}</time>
    </button>)}</div>
}
/** 对外仅跳转到知识库中随站点发布的固定来源，不拼接任何用户输入或浏览器地址。 */
export function Sources({sources}) {
  return <div className="sources"><h3>参考资料</h3>{sources.map(({title,url})=>
    <a key={url} href={url} target="_blank" rel="noreferrer noopener">{title}<ArrowUpRight size={15}/></a>)}</div>
}
