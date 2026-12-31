import React, {useRef,useState} from 'react'
import {Download, Upload, LockKeyhole, ShieldCheck, Trash2, Info, HardDrive} from 'lucide-react'
import {validate,dayKey} from './model.js'
import {protectVault,readVault,isProtected,eraseVault} from './vault.js'
import {ErrorLine} from './records.jsx'

/** 备份文件明确标注为明文。下载前二次确认，用户可以在不依赖本站的环境中读取 JSON。 */
function download(data) {
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'})
  const url=URL.createObjectURL(blob)
  const a=document.createElement('a')
  a.href=url
  a.download='知微日记-明文备份-'+dayKey()+'.json'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
export function Privacy({data,setData,notify,lock,replace,showExamples,toggleExamples}) {
  const [mode,setMode]=useState(''),[backup,setBackup]=useState(null)
  const [error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [key,setKey]=useState(''),[again,setAgain]=useState(''),[current,setCurrent]=useState('')
  const file=useRef(null)
  const secure=isProtected()
  function action(value){
    setError('');setMode(value);setKey('');setAgain('');setCurrent('')
    if(value!=='restore')setBackup(null)
  }
  async function choose(e){
    const f=e.target.files?.[0]
    e.target.value=''
    if(!f)return
    try {
      if(f.size>16*1024*1024)throw Error('备份文件过大，请检查来源')
      const loaded=validate(JSON.parse(await f.text()))
      if(!loaded.records.length)throw Error('文件没有可恢复的记录')
      setBackup(loaded);action('restore')
    } catch(err){action('');setError(err instanceof SyntaxError?'请选择知微导出的 JSON 文件':err.message)}
  }
  async function confirm(e){
    e.preventDefault()
    if(busy)return
    setBusy(true);setError('')
    try{
      // 导出、恢复、删除和更改保护方式都需要再次确认当前密码，防止临时借用设备的人操作。
      if(secure) await readVault(current)
      if(mode==='password' || mode==='remove'){
        if(mode==='password' && (key.trim().length<8 || key!==again))throw Error('两次输入需一致，密码至少 8 位')
        await protectVault(data,mode==='remove'?'':key)
        setData({...data})
        notify(mode==='remove'?'已移除密码保护':'已开启本地加密，请牢记密码')
      }
      if(mode==='download'){download(data);notify('已生成明文备份，请妥善保存')}
      if(mode==='erase'){eraseVault();setData({version:1,records:[]});toggleExamples(false);notify('本机记录已清除')}
      if(mode==='restore')await replace(backup,'已恢复 '+backup.records.length+' 条记录')
      action('')
    }catch(err){setError(err.message)}
    finally{setBusy(false)}
  }
  const labels={password:secure?'修改密码':'设置密码',remove:'关闭密码保护',erase:'清除本机记录',restore:'确认恢复',download:'下载明文备份'}
  return <section className="panel privacy">
    <div className="panel-head"><h2><ShieldCheck/>数据与隐私</h2><small>本机共 {data.records.length} 条记录</small></div>
    <p>记录保存在当前浏览器，不随 GitHub 账号同步。清除网站数据、更换设备或使用无痕模式可能导致记录丢失。请定期备份。</p>
    <div className="notice"><Info size={18}/>默认以明文保存。共用设备建议开启密码保护，并在离开时锁定日记。同一 GitHub Pages 域名下的其他项目共享浏览器存储，请只在可信环境中使用。</div>
    {mode?<form className="stack subform" onSubmit={confirm}>
      <h3>{labels[mode]}</h3>
      {mode==='password' && <><small>密码仅用于本机加密，无法找回。请妥善保管密码和备份。</small>
        <input type="password" aria-label="新密码" placeholder="新密码，至少 8 位" autoComplete="new-password" value={key} required onChange={e=>setKey(e.target.value)}/>
        <input type="password" aria-label="确认新密码" placeholder="再次输入新密码" autoComplete="new-password" value={again} required onChange={e=>setAgain(e.target.value)}/></>}
      {mode==='erase' && <p>将永久删除此浏览器的记录和密码设置。此操作不可撤销，建议先备份。</p>}
      {mode==='remove' && <p>关闭后，所有记录将以明文保存。</p>}
      {mode==='download' && <p>备份包含所有健康记录，文件本身没有加密。请保存在私密位置，勿上传到公开仓库。</p>}
      {mode==='restore' && <p>备份包含 {backup.records.length} 条记录。恢复会替换本机现有的 {data.records.length} 条记录，保留本机密码设置。此操作不可撤销。</p>}
      {secure && <input type="password" placeholder="输入当前密码以确认" aria-label="当前密码" value={current} autoComplete="current-password" required onChange={e=>setCurrent(e.target.value)}/>}
      <ErrorLine text={error}/>
      <div className="form-actions"><button className="secondary" type="button" disabled={busy} onClick={()=>action('')}>取消</button>
        <button className={['erase','remove'].includes(mode)?'danger':'primary'} disabled={busy}>确认{mode==='restore'?'恢复':mode==='password'?'保存':labels[mode]}</button></div>
    </form>:<>
      <ErrorLine text={error}/>
      <div className="setting"><b><LockKeyhole size={19}/>密码保护 · {secure?'已开启':'未开启'}</b><div>
        {secure && <><button className="secondary" onClick={()=>action('remove')}>关闭保护</button><button className="soft" onClick={lock}>立即锁定</button></>}
        <button className="primary" onClick={()=>action('password')}>{labels.password}</button></div></div>
      <div className="setting"><b><HardDrive size={19}/>备份与恢复</b><div>
        <input type="file" hidden ref={file} accept=".json,application/json" onChange={choose}/>
        <button className="secondary" onClick={()=>file.current.click()}><Upload size={16}/>导入备份</button>
        <button className="soft" disabled={!data.records.length} onClick={()=>action('download')}><Download size={16}/>导出备份</button></div></div>
      {!data.records.length && <div className="setting"><b>空白首页示例</b><button className="secondary" onClick={()=>toggleExamples(!showExamples)}>{showExamples?'隐藏示例':'显示示例'}</button></div>}
      <div className="setting"><b className="delete"><Trash2 size={18}/>清除数据</b><button className="secondary delete" disabled={!data.records.length && !secure} onClick={()=>action('erase')}>清除本机记录</button></div>
    </>}
  </section>
}
export function Locked({unlock,problem}) {
  const [password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  return <main className="gate"><form className="panel stack" onSubmit={async e=>{
    e.preventDefault()
    setBusy(true)
    try { await unlock(password) } catch(err){setError(err.message)} finally{setBusy(false)}
  }}><LockKeyhole size={34}/><h2>知微健康 · {problem?'暂时无法读取':'日记已锁定'}</h2>
    {problem?<><p>{problem}</p><button type="button" className="secondary" onClick={()=>location.reload()}>重新读取</button></>:<>
      <p>输入本机密码，继续查看你的健康记录。</p>
      <input type="password" placeholder="本机密码" aria-label="本机密码" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/>
      <ErrorLine text={error}/><button className="primary" disabled={busy}>解锁日记</button></>}
  </form></main>
}
