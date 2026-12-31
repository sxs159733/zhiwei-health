import React, {useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {LayoutGrid, BookHeart, Pill, ChartSpline, Stethoscope, BookOpenText, ShieldCheck, Plus, LockKeyhole, Menu, X, ChevronRight, ArrowRight, NotebookPen, CalendarDays} from 'lucide-react'
import {dayKey,clock,types,examples,makeRecord,upsert,blank,validate} from './model.js'
import {inspectVault, readVault,saveVault, lockVault,isProtected,STORAGE_KEY} from './vault.js'
import {QuickActions, MoodBar, Modal, Calendar, DateButton, Rows, SectionLink, Empty} from './ui.jsx'
import {Editor,Detail,History} from './records.jsx'
import {Trend,Trends,ExampleLabel,Library,Article} from './insights.jsx'
import {Privacy,Locked} from './privacy.jsx'
import {symptoms,medicines} from './knowledge.js'

/** 仅使用本地页面状态。记录内容和搜索词不进入 URL、浏览历史或网络请求。 */
const pages={
  home:['健康概览',LayoutGrid],log:['健康日记',BookHeart],med:['用药记录',Pill],trends:['趋势分析',ChartSpline],
  symptoms:['症状指南',Stethoscope],medicines:['药品百科',BookOpenText],privacy:['数据与隐私',ShieldCheck]
}
function Sidebar({page,go,mobile,close}){
  return <>
    {mobile && <button aria-label="收起导航" className="shade" onClick={close}/>}
    <aside className={mobile?'sidebar expanded':'sidebar'}>
      <div className="brand"><img src="./mark.svg" alt=""/>知微健康<button className="icon-button mobile" onClick={close} aria-label="关闭导航"><X size={20}/></button></div>
      <nav aria-label="主导航">
        {Object.entries(pages).slice(0,6).map(([key,[name,Icon]])=><React.Fragment key={key}>
          {key==='symptoms' && <div className="nav-divider">健康知识</div>}
          <button className={key===page?'current':''} aria-current={key===page?'page':undefined} onClick={()=>go(key)}><Icon size={20} strokeWidth={1.9}/>{name}</button>
        </React.Fragment>)}
      </nav>
      <footer>
        <img className="desk" src="./desk.svg" alt=""/>
        <button className={'privacy-btn '+(page==='privacy'?'current':'')} onClick={()=>go('privacy')}>
          <ShieldCheck size={22}/><span>数据与隐私<small>{isProtected()?'本地加密已开启':'数据仅保存在本机'}</small></span><ChevronRight size={15}/>
        </button>
      </footer>
    </aside>
  </>
}

/** 初次访问只在概览显示带标签的示例，首条真实记录保存以后自动隐藏。 */
function Overview({records,date,showExamples,hideExamples,add,pickMood,open,read,go}){
  const today=date===dayKey(), hour=new Date().getHours()
  const preview=!records.length && showExamples && today
  const samples=useMemo(()=>preview?examples(date):[],[preview,date])
  const recent=preview?samples:records.filter(r=>today || r.date===date)
  const mood=records.find(r=>r.date===date&&r.type==='mood')
  const greeting=hour<5?'夜深了':hour<11?'早上好':hour<14?'中午好':hour<18?'下午好':'晚上好'
  return <>
    <section className="hero" aria-label="每日感受">
      <div className="hero-content">
        <h2>{today?greeting+'，今天感觉怎么样？':'这一天，感觉怎么样？'}</h2>
        <MoodBar selected={mood?.level} onPick={level=>pickMood(level,mood)}/>
      </div>
    </section>
    <QuickActions add={add}/>
    <div className="duo home-panels">
      <section className="panel recent">
        <div className="panel-head"><h2>{today?'最近记录':'当天记录'}{preview && <ExampleLabel/>}</h2>
          <SectionLink onClick={()=>go('log',today?'':date)}>查看全部</SectionLink></div>
        {recent.length?<Rows records={recent.slice(0,4)} open={open}/>:<Empty title={today?'今天想记点什么？':'当天没有记录'} text="记下身体的变化，也可以先记一件生活小事。" onClick={()=>add('event')} label="记录事件" icon={NotebookPen}/>}
      </section>
      <Trend end={date} records={preview?samples:records} add={add} sample={preview}/>
    </div>
    {preview && <div className="example-hint">以上为示例，首次记录后将自动隐藏。<button className="text-link" onClick={hideExamples}>隐藏示例</button></div>}
    <section className="panel guide">
      <div className="panel-head"><h2>健康小贴士</h2><SectionLink onClick={()=>go('symptoms')}>更多知识</SectionLink></div>
      <div>{[symptoms[0],symptoms[2],medicines[0],medicines[2]].map((a,i)=><button key={a.id} onClick={()=>read(a)}>
        <span>{['舌头起泡怎么办？','脸上长红痘痘怎么办？','布洛芬怎么用？','健胃消食片怎么吃？'][i]}</span><ArrowRight size={16}/></button>)}</div>
    </section>
  </>
}

/** 加载、锁定、跨页更新都经过这个入口，锁定时卸载整个工作区，清掉所有记录和草稿。 */
function Root(){
  const [data,setData]=useState(null), [ready,setReady]=useState(false),[problem,setProblem]=useState('')
  async function unlock(password) {
    const loaded=await readVault(password)
    setData(loaded?validate(loaded):blank())
    setProblem('')
  }
  function lock(){lockVault();setData(null)}
  useEffect(()=>{
    if(inspectVault()==='locked')setReady(true)
    else unlock().catch(err=>setProblem(err.message)).finally(()=>setReady(true))
    const onStorage=e=>{
      if(e.key===null || e.key===STORAGE_KEY) {
        lock()
        if(inspectVault()!=='locked')setProblem('其他页面已更改记录，请重新读取最新数据。')
      }
    }
    // 返回浏览器缓存的页面时也不能直接恢复此前已解锁的界面。
    const onHide=()=>{if(isProtected())lock()}
    window.addEventListener('storage',onStorage)
    window.addEventListener('pagehide',onHide)
    return ()=>{window.removeEventListener('storage',onStorage);window.removeEventListener('pagehide',onHide)}
  },[])
  if(!ready)return <main className="gate">正在读取本机日记…</main>
  if(!data)return <Locked unlock={unlock} problem={problem}/>
  return <Workspace data={data} setData={setData} lock={lock}/>
}
function Workspace({data,setData,lock}){
  const {records}=data
  const [page,setPage]=useState('home'),[date,setDate]=useState(dayKey),[logDate,setLogDate]=useState('')
  const [mobile,setMobile]=useState(false),[modal,setModal]=useState(null),[toast,setToast]=useState('')
  const [showExamples,setShowExamples]=useState(()=>localStorage.getItem(STORAGE_KEY+'.hideExamples')!=='yes')
  const timer=useRef(null), pending=useRef(false)
  const close=()=>setModal(null)
  function notify(t){
    clearTimeout(timer.current);setToast(t)
    timer.current=setTimeout(()=>setToast(''),2700)
  }
  useEffect(()=>{
    const key=e=>{if(e.key==='Escape')setMobile(false)}
    document.addEventListener('keydown',key)
    let last=dayKey()
    const interval=setInterval(()=>{
      const now=dayKey()
      if(last!==now){setDate(d=>d===last?now:d);last=now}
    },30000)
    return ()=>{clearTimeout(timer.current);clearInterval(interval);document.removeEventListener('keydown',key)}
  },[])
  function toggleExamples(enable){
    setShowExamples(enable)
    try {localStorage.setItem(STORAGE_KEY+'.hideExamples',enable?'no':'yes')} catch{notify('浏览器暂时无法记住显示偏好')}
  }
  function go(key,filter=''){
    close();setMobile(false);setLogDate(filter);setPage(key)
    if(key==='home')setDate(dayKey())
    window.scrollTo(0,0)
  }
  /** 写入完成之后再提交 React 状态，配额不足或跨页冲突时保留旧数据。 */
  async function replace(next,message) {
    if(pending.current)throw Error('正在保存，请稍后再试')
    pending.current=true
    try{await saveVault(next);setData(next);close();notify(message)}
    finally{pending.current=false}
  }
  async function save(r){
    await replace(upsert(data,r),'已保存到本机')
  }
  async function pickMood(level,prior){
    try{
      if(prior?.level===level){open(prior);return}
      await save({...prior || makeRecord('mood',date),time:clock(),level})
    }catch(e){notify(e.message)}
  }
  function edit(r,existing=true){setModal({kind:'edit',title:(existing?'编辑':'记录')+types[r.type],r})}
  function add(type) {
    if(!type){setModal({kind:'pick',title:'新建记录'});return}
    const d=page==='home'?date:page==='log' && logDate?logDate:dayKey()
    const prior=['sleep','mood'].includes(type) && records.find(r=>r.type===type&&r.date===d)
    edit(prior||makeRecord(type,d),!!prior)
  }
  function open(r){setModal({kind:'detail',title:types[r.type]+'详情',r})}
  function read(article){setModal({kind:'read',title:article.title,article})}
  const current=modal?.r
  return <>
    <Sidebar page={page} go={go} mobile={mobile} close={()=>setMobile(false)}/>
    <main className="content"><div className="wrap">
      <header className="top">
        <button className="icon-button mobile" onClick={()=>setMobile(true)} aria-label="打开导航"><Menu size={23}/></button>
        <h1>{pages[page][0]}</h1>
        {page==='home' && <DateButton date={date} open={()=>setModal({kind:'date',title:'选择日期'})}/>}
        <div className="tools">
          {isProtected() && <button className="icon-button" title="立即锁定" aria-label="立即锁定" onClick={lock}><LockKeyhole size={19}/></button>}
          <button className="primary" onClick={()=>add(page==='med'?'med':'')}><Plus size={20} strokeWidth={2.3}/>{page==='med'?'记录用药':'新建记录'}</button>
        </div>
      </header>
      {page==='home' && <Overview {...{records,date,showExamples,add,pickMood,open,read,go}} hideExamples={()=>toggleExamples(false)}/>}
      {['log','med'].includes(page) && <History key={page} records={records} med={page==='med'} open={open} add={add} readDrugs={()=>go('medicines')} date={logDate} setDate={setLogDate}/>}
      {page==='trends' && <Trends records={records} add={add}/>}
      {['symptoms','medicines'].includes(page) && <Library key={page} drugs={page==='medicines'} navigate={go} open={read}/>}
      {page==='privacy' && <Privacy {...{data,setData,notify,lock,replace,showExamples,toggleExamples}}/>}
    </div></main>
    {modal && <Modal key={modal.kind+modal.title} title={modal.title} wide={modal.kind==='read'||modal.kind==='pick'} close={close}>
      {modal.kind==='date' && <Calendar value={date} records={records} onSelect={d=>{setDate(d);close()}}/>}
      {modal.kind==='pick' && <QuickActions add={add} all/>}
      {modal.kind==='edit' && <Editor record={current} records={records} save={save} close={close}/>}
      {modal.kind==='detail' && <Detail r={current} onEdit={()=>edit(current)} onAdd={()=>add(current.type)} onRead={read}
        onDelete={()=>replace({...data,records:records.filter(r=>r.id!==current.id)},'已删除记录')}/>}
      {modal.kind==='read' && <Article article={modal.article} open={read}/>}
    </Modal>}
    {toast && <div className="toast" role="status">{toast}</div>}
  </>
}
createRoot(document.getElementById('root')).render(<Root/>)
