import React, {useId,useState} from 'react'
import {ChevronDown, ChevronRight, BookHeart, Stethoscope, Pill, MoonStar, Info, Droplets, ChartNoAxesCombined} from 'lucide-react'
import {formatDate, dayKey, offset, series, spanText, sweatLevels, weekdays, localDate} from './model.js'
import {Empty, SearchBox, Sources, SectionLink} from './ui.jsx'
import {symptoms, medicines} from './knowledge.js'

/** 相邻有效点之间画单调的平滑曲线，控制点保持在两端之间。
 * 缺测时结束本段填充，之后从新起点开始，不做虚假的跨日连线。
 */
function paths(points) {
  const parts=[]
  let block=[]
  for (const point of [...points,null]) {
    if (point) {block.push(point); continue}
    if (block.length>1) {
      const first=block[0], last=block.at(-1)
      let line='M'+first.x+','+first.y
      for (let i=1;i<block.length;i++){
        const {x,y}=block[i], prev=block[i-1], dx=(x-prev.x)*.42
        line+=' C'+(prev.x+dx)+' '+prev.y+','+(x-dx)+' '+y+','+x+' '+y
      }
      parts.push({line,area:line+' L'+last.x+' 136 H'+first.x+'Z'})
    }
    block=[]
  }
  return parts
}

/** 纵轴按数据自动扩展，单位为小时或手汗等级。坐标和触摸区域按比例设置，适配窄屏。 */
function Curve({data,kind}) {
  const [focus,setFocus]=useState(null)
  const uid=useId().replaceAll(':','')
  const sleep=kind==='sleep'
  const hours=data.filter(d=>d.value!==null).map(d=>d.value/60)
  const min=sleep?Math.max(0,Math.min(5,Math.floor(Math.min(...hours))-1)):0
  const step=sleep?Math.max(1,Math.ceil((Math.max(9,...hours)-min)/4)):1
  const grid=sleep?4:3
  const points=data.map((d,i)=>d.value===null?null:{
    x:i/(data.length-1)*340,y:136-((sleep?d.value/60:d.value)-min)/(step*grid)*136
  })
  const selected=data[focus]
  return <div className={'chart '+kind}>
    <div className="plot">
      {Array.from({length:grid+1},(_,i)=><div className="gridline" style={{top:i/grid*100+'%'}} key={i}>
        <span>{sleep?(min+(grid-i)*step)+'h':['无','微湿','明显','汗滴'][grid-i]}</span></div>)}
      <svg viewBox="0 0 340 136" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".23"/>
          <stop offset="100%" stopColor="currentColor" stopOpacity=".012"/>
        </linearGradient></defs>
        {paths(points).map(({line,area},i)=><g key={i}>
          <path d={area} fill={'url(#'+uid+')'}/><path d={line} stroke="currentColor" strokeWidth="2.8" fill="none" vectorEffect="non-scaling-stroke"/>
        </g>)}
      </svg>
      {data.map((d,i)=>{
        const pt=points[i], left=i/(data.length-1)*100+'%', text=d.value===null?'未记录':sleep?spanText(d.value):sweatLevels[d.value]
        const long=data.length>7
        return <React.Fragment key={d.date}>
          {pt && <span className={'point '+(long?'tiny':'')} style={{left,top:pt.y/136*100+'%'}}/>}
          {(!long || (i% (data.length===14?3:6)===0 && i<data.length-2) || i===data.length-1) && <span className="x-label" style={{left}}>{long?Number(d.date.slice(5,7))+'/'+Number(d.date.slice(8)):'周'+weekdays[localDate(d.date).getDay()]}</span>}
          <button className="hit" aria-label={formatDate(d.date)+' '+text} style={{left,width:100/data.length+'%'}}
            onFocus={()=>setFocus(i)} onBlur={()=>setFocus(null)} onMouseEnter={()=>setFocus(i)} onMouseLeave={()=>setFocus(null)} onClick={()=>setFocus(i)}/>
        </React.Fragment>
      })}
      {selected && <span className="tip" style={{left:Math.max(18,Math.min(82,focus/(data.length-1)*100))+'%'}}>
        {formatDate(selected.date)} · {selected.value===null?'未记录':sleep?spanText(selected.value):sweatLevels[selected.value]}</span>}
    </div>
  </div>
}
export function ExampleLabel() {
  return <span className="example">示例</span>
}
export function Trend({records,end,add,kind='sleep',sample=false}) {
  const [days,setDays]=useState(7)
  const sleep=kind==='sleep', data=series(records,end,days,kind)
  const observed=data.filter(d=>d.value!==null)
  const average=Math.round(observed.reduce((s,d)=>s+d.value,0)/observed.length)
  return <section className="panel trend">
    <div className="panel-head"><h2>{sleep?'睡眠趋势':'手汗趋势'}{sample && <ExampleLabel/>}</h2>
      <label className="range"><select aria-label={(sleep?'睡眠':'手汗')+'趋势时段'} value={days} onChange={e=>setDays(+e.target.value)}>
        {[7,14,30].map(v=><option value={v} key={v}>近 {v} 天</option>)}</select><ChevronDown size={14}/></label></div>
    {observed.length?<><div className="metric">
      {sleep?<><strong>{Math.floor(average/60)}</strong>小时<strong>{average%60}</strong>分钟<span>平均睡眠</span></>:
        <><strong>{observed.filter(d=>d.value>0).length}</strong>天<span>有出汗 · 按每日最高程度</span></>}
      </div><Curve data={data} kind={kind}/>
      <small className="caption">{formatDate(data[0].date)} – {formatDate(end)}<span>已记录 {observed.length} / {days} 天</span></small></>:
      <Empty title="这段时间还没有记录" text={sleep?'记下入睡和起床时间，查看睡眠变化。':'每天记下手心是否出汗。'} onClick={()=>add(kind)} label={sleep?'记录睡眠':'记录手汗'} icon={sleep?MoonStar:Droplets}/>}
  </section>
}

/** 汇总同一症状下人工标记的诱因，计数单位为记录条数。分母是该症状已记录次数，不推算患病风险。 */
export function Trends({records,add}) {
  const [days,setDays]=useState(30)
  const today=dayKey()
  const rows=records.filter(r=>r.type==='symptom' && r.date>=offset(today,1-days))
  const groups=new Map()
  for(const r of rows){
    const group=groups.get(r.name) || {total:0,tags:new Map()}
    group.total++
    const tags=r.tags.length?r.tags:[r.trigger||'未标记']
    for(const t of new Set(tags)) group.tags.set(t,(group.tags.get(t)||0)+1)
    groups.set(r.name,group)
  }
  return <>
    <div className="duo"><Trend records={records} end={today} add={add}/><Trend records={records} end={today} add={add} kind="sweat"/></div>
    <section className="panel patterns">
      <div className="panel-head"><h2>不适与可能诱因</h2>
        <select value={days} aria-label="诱因统计时段" onChange={e=>setDays(+e.target.value)}>{[7,30,90,365].map(n=><option key={n} value={n}>近 {n} 天</option>)}</select></div>
      <small>按症状名称汇总你选过的标签。一条记录可以有多个标签，频次不能证明因果关系。</small>
      {groups.size?[...groups].sort((a,b)=>b[1].total-a[1].total).map(([name,g])=><div className="pattern" key={name}>
        <b>{name} · {g.total} 次</b>
        <div className="chips">{[...g.tags].sort((a,b)=>b[1]-a[1]).map(([tag,n])=><span key={tag}>{tag} {n} 次</span>)}</div></div>):
        <Empty title="还没有可汇总的不适记录" text="记录身体不适时，选一选可能相关的生活因素。" icon={ChartNoAxesCombined} label="记录不适" onClick={()=>add('symptom')}/>}
    </section>
  </>
}

/** 知识库仅做本地文本检索。药物与症状分别列出，搜索允许跨类别切换。 */
export function Library({drugs,open,navigate}) {
  const [q,setQ]=useState('')
  const clean=t=>t.toLowerCase().replace(/[\s？?，。]/g,'').replaceAll('水泡','水疱')
  const query=clean(q)
  const result=(drugs?medicines:symptoms).filter(a=>{
    const text=clean([a.title,...a.tags,a.subtitle,...a.sections.flatMap(s=>s.items)].join(' '))
    return !query || text.includes(query) || (query.length>=3 && a.tags.some(t=>query.includes(clean(t))))
  })
  const Icon=drugs?Pill:Stethoscope
  return <section className="panel library">
    <div className="panel-head"><h2>{drugs?'常用药品':'常见不适'}</h2>
      <SectionLink onClick={()=>navigate(drugs?'symptoms':'medicines')}>{drugs?'查症状':'查药品'}</SectionLink></div>
    <SearchBox value={q} onChange={setQ} placeholder={drugs?'搜索药名或适用情况':'搜索症状，如舌头起泡、红痘痘'}/>
    <div className="notice"><Info size={18}/>{drugs?'用量示例仅对应条目列明的成人用药规格。使用前请核对手中药品说明书，并遵从医嘱。':'科普仅帮助了解常见情况，不能代替诊断。呼吸困难或舌咽迅速肿胀时，请立即呼叫当地急救。'}</div>
    {result.length?<div className="articles">{result.map(a=>
      <button key={a.id} onClick={()=>open(a)}><span className={'badge '+(drugs?'med':'symptom')}><Icon size={21}/></span>
        <span><b>{a.title}</b><small>{a.subtitle}</small></span><ChevronRight size={17}/></button>)}</div>:
      <Empty title="暂未收录相关条目" text="试试更短的关键词，或咨询医生、药师。" icon={BookHeart}/>}
  </section>
}
export function Article({article:a,open}) {
  const drug=medicines.includes(a)
  const links={mouth:['lips','rinse'],lips:['mouth','aciclovir'],acne:['benzoyl'],cold:['ibuprofen','paracetamol'],digestion:['jianwei']}
  return <article className="reading">
    <div className="notice"><Info size={18}/>{drug?'仅供成人核对特定产品说明，不能套用到其他剂型、浓度或儿童。请以手中药品说明书和医嘱为准。':'仅供科普。症状相似也可能需要不同处理，无法确认时请就医。'}</div>
    <p className="lead">{a.subtitle}</p>
    {a.sections.map(s=><section key={s.title}><h3>{s.title}</h3><ul>{s.items.map(item=><li key={item}>{item}</li>)}</ul></section>)}
    {!!links[a.id] && <div className="chips">{links[a.id].map(id=>{
      const other=[...symptoms,...medicines].find(x=>x.id===id)
      return other && <button className="soft" key={id} onClick={()=>open(other)}>相关科普 · {other.title}<ChevronRight size={15}/></button>
    })}</div>}
    <Sources sources={a.sources}/>
  </article>
}
