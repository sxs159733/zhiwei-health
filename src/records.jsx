import React, {useState} from 'react'
import {Pencil, Trash2, BookOpen, ChevronRight, Link2, Check, Info, Plus} from 'lucide-react'
import {dayKey, clock, offset, friendlyDay, formatDate, stamp, types, statuses, severity, moods, sweatLevels, qualities, makeRecord, titleOf, spanText, duration, recordError} from './model.js'
import {Badge, MoodBar, Rows, Empty, SearchBox, SectionLink} from './ui.jsx'
import {medicines, symptoms} from './knowledge.js'

/** 因素标签保持统一，统计只汇总用户自己选过的标签，绝不猜测病因。 */
const factors=['辛辣饮食','饮食过量','睡眠不足','环境温度','压力','运动','其他']
const situations=['运动后','天气炎热','紧张时','安静休息','工作学习','睡觉时','其他']
const common=['口腔溃疡','舌头起泡','脸上长痘','咽痛','流鼻涕','腹胀','头痛']
const routes=['口服','外用','含漱','含服','喷雾','滴用','吸入','注射','其他']

/** 单选与多选都使用实体按钮，避免表单中按快捷标签触发默认提交。 */
function Choices({values,value,set,multi=false}) {
  return <div className="choices">{values.map(v=>{
    const active=multi?value.includes(v):v===value
    return <button type="button" key={v} aria-pressed={active} onClick={()=>set(multi?(active?value.filter(t=>t!==v):[...value,v]):v)}>{v}</button>
  })}</div>
}
function Field({label,children}) {
  return <label className="field"><span>{label}</span>{children}</label>
}
export function ErrorLine({text}) {
  return text?<p role="alert" className="error">{text}</p>:null
}

/** 记录表单在弹窗内持有独立草稿。保存失败时不关闭弹窗，便于改正或复制。 */
export function Editor({record,records,save,close}) {
  const [r,setR]=useState(record), [error,setError]=useState(''), [busy,setBusy]=useState(false)
  const edit=patch=>{setR(old=>({...old,...patch}));setError('')}
  const input=(name,placeholder='',props={})=><input value={r[name]} placeholder={placeholder} maxLength={160}
    onChange={e=>edit({[name]:e.target.value})} {...props}/>
  const choices=(key,values,multi=false)=><Choices values={values} value={r[key]} set={v=>edit({[key]:v})} multi={multi}/>
  const sleep=r.type==='sleep', symptom=r.type==='symptom', min=duration(r.bed,r.time,r.awake)
  const recent=records.filter(x=>['sleep','event','med'].includes(x.type) && stamp(x)<=stamp(r) && x.date>=offset(r.date || dayKey(),-7))
  async function submit(e) {
    e.preventDefault()
    if(busy)return
    const clean={...r}
    for(const k of Object.keys(clean)) if(typeof clean[k]==='string')clean[k]=clean[k].trim()
    if(sleep && !clean.awake)clean.awake='0'
    if(symptom && !clean.trigger){clean.triggerDate=clean.date;clean.triggerTime=''}
    const reason=recordError(clean)
    if(reason)return setError(reason)
    setBusy(true)
    try {await save(clean)} catch(err){setError(err.message);setBusy(false)}
  }
  return <form className="stack" onSubmit={submit}>
    <div className="two">
      <Field label={sleep?'起床日期':symptom?'出现日期':'日期'}>{input('date','',{type:'date',min:'1900-01-01',max:dayKey(),required:true,onChange:e=>{
        const date=e.target.value
        edit(symptom && r.triggerDate===r.date && !r.trigger?{date,triggerDate:date}:{date})
      }})}</Field>
      <Field label={sleep?'起床时间':symptom?'出现时间':'时间'}>{input('time','',{type:'time',required:true})}</Field>
    </div>
    {symptom && <>
      <Field label="哪里不舒服？">{input('name','例如：舌头侧面有一个疼痛的小泡',{required:true,maxLength:80})}</Field>
      {choices('name',common)}
      <div className="two selectable">
        <div><h4>不适程度</h4>{choices('level',severity)}</div>
        <div><h4>目前状态</h4>{choices('status',statuses)}</div>
      </div>
      <div className="subform">
        <Field label="之前发生了什么？（可选）">{input('trigger','记录饮食、环境或作息变化')}</Field>
        {!!recent.length && <label className="link-past"><Link2 size={16}/><select aria-label="引用过去七天的记录" value="" onChange={e=>{
          const row=recent.find(x=>x.id===e.target.value)
          // 复制当时事实而非链接 ID，删除原事件不会悄悄改写已记录的症状。
          if(row)edit({trigger:titleOf(row),triggerDate:row.date,triggerTime:row.time,tags:row.tags||[]})
        }}><option disabled value="">从此前 7 天的记录中选取</option>
        {recent.map(x=><option key={x.id} value={x.id}>{friendlyDay(x.date)} {x.time} · {titleOf(x)}</option>)}</select></label>}
        {!!r.trigger && <div className="two">
          <Field label="事件日期">{input('triggerDate','',{type:'date',required:true,max:r.date,min:'1900-01-01'})}</Field>
          <Field label="事件时间（可选）">{input('triggerTime','',{type:'time'})}</Field>
        </div>}
        <h4>可能的诱因（可多选）</h4>{choices('tags',factors,true)}
        <small>先后发生不代表有因果关系。不确定时可留空。</small>
      </div>
      <Field label="处理与恢复（可后续补充）">{input('follow','做了什么、何时好转或恢复')}</Field>
    </>}
    {r.type==='event' && <>
      <Field label="发生了什么？">{input('name','例如：晚餐吃了火锅，或午休时开着空调',{required:true})}</Field>
      {choices('tags',factors,true)}<small>记录后，可在添加身体不适时引用此前 7 天的事件。</small>
    </>}
    {sleep && <>
      <div className="two">
        <Field label={r.bed>r.time?'入睡时间（前一晚）':'入睡时间（当天）'}>{input('bed','',{type:'time',required:true})}</Field>
        <Field label="中途清醒（分钟）">{input('awake','0',{type:'number',min:0,max:1439})}</Field>
      </div>
      <div className="subform purple"><b>睡眠时长　{min>0?spanText(min):'请核对时间'}</b>
        <small>每天记录一段主要睡眠，时长已扣除中途清醒时间。</small></div>
      <div><h4>睡眠质量</h4>{choices('quality',qualities)}</div>
    </>}
    {r.type==='sweat' && <>
      <div><h4>手心出汗程度</h4>{choices('level',sweatLevels)}</div>
      <div><h4>当时的场景（可多选）</h4>{choices('tags',situations,true)}</div>
    </>}
    {r.type==='med' && <>
      <Field label="药品名称与规格">{input('name','按包装填写药名与规格',{list:'med-names',required:true})}</Field>
      <datalist id="med-names">{[...new Set([...records.filter(x=>x.type==='med').map(x=>x.name),...medicines.map(m=>m.title)])].map(name=><option key={name} value={name}/>)}</datalist>
      <div className="two"><Field label="本次实际用量">{input('dose','请带单位，如片、mg 或 mL',{required:true})}</Field>
        <Field label="用法"><select value={r.route} onChange={e=>edit({route:e.target.value})}>{routes.map(v=><option key={v}>{v}</option>)}</select></Field>
      </div>
      <Field label="用药原因">{input('reason','针对什么症状？')}</Field>
      <Field label="效果或不良反应">{input('response','可稍后补记')}</Field>
      <small>这里只记录已使用的药物。请按医嘱或手中药品说明书用药。</small>
    </>}
    {r.type==='mood' && <MoodBar selected={r.level} onPick={level=>edit({level})}/>}
    <Field label="备注（可选）"><textarea maxLength={2000} rows={2} placeholder="还有什么想记下来的？" value={r.note} onChange={e=>edit({note:e.target.value})}/></Field>
    <div className="save-footer"><ErrorLine text={error}/>
    <div className="form-actions"><button type="button" className="secondary" onClick={close}>取消</button><button disabled={busy} className="primary" type="submit"><Check size={17}/>保存记录</button></div></div>
  </form>
}

/** 仅通过显式关键词提供相关科普入口；不根据文本生成诊断结果或药量。 */
function related(r) {
  if(r.type==='med')return medicines.find(x=>r.name.includes(x.title.split(/[（( ]/)[0]) || r.name.includes(x.tags[0]))
  const id=r.type==='sweat'?'sweat':r.type==='symptom'?
    [['lips',/嘴唇|唇疱/],['mouth',/口腔|溃疡|舌|嘴巴/],['acne',/痘|痤疮/],['cold',/感冒|流鼻|咽|鼻塞/],['digestion',/腹胀|胃|消化/],['sweat',/手汗/]].find(([,p])=>p.test(r.name))?.[0]:null
  return symptoms.find(x=>x.id===id)
}
export function Detail({r,onEdit,onDelete,onRead,onAdd}) {
  const [confirm,setConfirm]=useState(false),[error,setError]=useState('')
  const article=related(r)
  const lines={
    symptom:[['不适程度',r.level],['状态',r.status],['此前的事件',r.trigger && [formatDate(r.triggerDate,true),r.triggerTime,r.trigger].filter(Boolean).join(' · ')],['可能诱因',r.tags?.join('、')],['处理与恢复',r.follow]],
    event:[['相关标签',r.tags?.join('、')]],med:[['实际用量',r.dose],['用法',r.route],['原因',r.reason],['用后反应',r.response]],
    sleep:[['入睡',r.bed>r.time?'前一晚 '+r.bed:r.bed],['起床',r.time],['中途清醒',(r.awake||0)+' 分钟'],['睡眠质量',r.quality]],
    sweat:[['当时场景',r.tags?.join('、')]],mood:[]
  }[r.type]
  return <div className="stack">
    <div className="detail-title"><Badge type={r.type}/><div><h3>{titleOf(r)}</h3><small>{formatDate(r.date,true)}　{r.time}</small></div></div>
    <dl>{[...lines,['备注',r.note]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {r.type==='symptom' && <small>记录的是自己观察到的线索，无法确认病因。</small>}
    {article && <button className="soft" onClick={()=>onRead(article)}><BookOpen size={18}/>相关科普 · {article.title}<ChevronRight size={16}/></button>}
    {r.sample?<><div className="notice"><Info size={18}/>这是预览示例，不会保存到你的日记。</div><button className="primary" onClick={onAdd}><Plus size={18}/>记录我的{types[r.type]}</button></>:
      confirm?<><div className="notice caution">确定删除这条记录？删除后无法撤销。</div><ErrorLine text={error}/><div className="form-actions"><button className="secondary" onClick={()=>setConfirm(false)}>取消</button>
        <button className="danger" onClick={async()=>{try{await onDelete()}catch(e){setError(e.message)}}}>确认删除</button></div></>:
      <div className="spread"><button className="icon-button delete" onClick={()=>setConfirm(true)}><Trash2 size={17}/>删除</button>
        <button className="primary" onClick={onEdit}><Pencil size={16}/>{r.type==='symptom'?'编辑与跟进':'编辑记录'}</button></div>}
  </div>
}

/** 日记和用药页支持关键词以及类型或时间范围筛选，保留真实的每次用药，绝不合并不同剂型的剂量。 */
export function History({records,med=false,open,add,readDrugs,date,setDate}) {
  const [search,setSearch]=useState(''),[kind,setKind]=useState('')
  const [days,setDays]=useState('30'),[limit,setLimit]=useState(40)
  const all=med?records.filter(r=>r.type==='med'):records
  const visible=all.filter(r=>(!kind || r.type===kind) && (!date || r.date===date)
    && (!med || !+days || r.date>=offset(dayKey(),1-Number(days)))
    && [titleOf(r),r.note,r.trigger,r.follow,r.tags?.join(' '),r.reason,r.response,r.level,r.status,r.route,r.dose,r.date,types[r.type]].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const names=new Set(visible.map(r=>r.name))
  return <section className="panel history">
    <div className="panel-head"><h2>{med?'最近用药':'全部记录'}</h2>
      {med?<SectionLink onClick={readDrugs}>查常用药</SectionLink>:<button className="soft" onClick={()=>add('event')}><Plus size={16}/>生活事件</button>}</div>
    <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder={med?'搜索药名、用药原因或反应':'搜索症状、诱因或备注'}/>
      {med?<select aria-label="用药时间范围" value={days} onChange={e=>setDays(e.target.value)}>
        <option value="7">近 7 天</option><option value="30">近 30 天</option><option value="90">近 90 天</option><option value="0">全部时间</option></select>:
        <><select aria-label="记录分类" value={kind} onChange={e=>setKind(e.target.value)}><option value="">全部类型</option>{Object.entries(types).map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>
        <input aria-label="按日期筛选" type="date" max={dayKey()} min="1900-01-01" value={date} onChange={e=>setDate(e.target.value)}/></>}
    </div>
    <div className="spread"><small>{med?'共 '+names.size+' 种药品 · '+visible.length+' 次用药':'共 '+visible.length+' 条记录'}</small>
      {(date || kind || search || (med && days!=='0')) && <button className="text-link" onClick={()=>{setKind('');setDate('');setSearch('');setDays('0')}}>查看全部</button>}</div>
    {visible.length?<Rows records={visible.slice(0,limit)} open={open}/>:<Empty title={all.length?'没有符合条件的记录':med?'还没有用药记录':'开始第一篇健康日记'}
      text={all.length?'可以换个关键词或调整筛选范围。':med?'用药后，记下实际用量和身体反应。':'从一个小变化开始，慢慢积累自己的健康线索。'} onClick={all.length?null:()=>add(med?'med':kind || '')} label={med?'记录用药':'新建记录'}/>}
    {visible.length>limit && <button className="soft" onClick={()=>setLimit(limit+40)}>加载更多</button>}
  </section>
}
