/**
 * 日记数据层。所有日期都表示用户设备所在时区的自然日。
 * 这里不使用 toISOString() 截断日期，以免午夜附近的记录掉到前一天。
 * 不在日志、URL、错误或第三方服务里输出用户输入。
 */
export const pad = n => String(n).padStart(2, '0')
export function dayKey(d = new Date()) {
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
export function clock(d = new Date()) {
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
export const localDate = key => new Date(key + 'T12:00:00')
export function offset(key, days) {
  const d = localDate(key)
  d.setDate(d.getDate() + days)
  return dayKey(d)
}
export function formatDate(key, year = false) {
  const d = localDate(key)
  return (year ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日'
}
export function friendlyDay(date, today = dayKey()) {
  if (date === today) return '今天'
  if (date === offset(today, -1)) return '昨天'
  if (date === offset(today, -2)) return '前天'
  return formatDate(date, date.slice(0,4) !== today.slice(0,4))
}
export const weekdays = '日一二三四五六'
export const moods = ['很棒', '不错', '一般', '不太好', '很难受']
export const sweatLevels = ['没有出汗', '微微湿润', '明显出汗', '有汗滴']
export const qualities = ['很差', '较差', '一般', '良好', '很好']
export const severity = ['轻微', '中等', '严重']
export const statuses = ['观察中', '已好转', '已恢复']
export const types = {
  symptom: '身体不适', event: '生活事件', sleep: '睡眠', sweat: '手汗', med: '用药', mood: '感受'
}

/** 用起床日归档睡眠。跨午夜只加一天，等时刻无法区分 0/24 小时，提示重新输入。 */
export function duration(bed, wake, awake = 0) {
  const minutes = t => Number(t?.slice(0,2)) * 60 + Number(t?.slice(3))
  const span = (minutes(wake) - minutes(bed) + 1440) % 1440
  return span - Number(awake || 0)
}
export function spanText(n) {
  return ((n >= 60 ? Math.floor(n / 60) + ' 小时 ' : '') + (n % 60 || !n ? (n % 60) + ' 分钟' : '')).trim()
}
export const stamp = r => r.date + 'T' + r.time
export const newest = (a,b) => stamp(b).localeCompare(stamp(a))
export const blank = () => ({version: 1, records: []})

/** 新记录的默认值只预填表单控件，药名、剂量、症状、可能诱因都需要用户确认。 */
export function makeRecord(type, date) {
  const fields = {
    symptom: {name:'', level:'轻微', status:'观察中', trigger:'', triggerDate:date, triggerTime:'', tags:[], follow:''},
    event: {name:'', tags:[]},
    med: {name:'', dose:'', route:'口服', reason:'', response:''},
    sweat: {level:'', tags:[]},
    sleep: {bed:'23:00', time:date === dayKey() && clock() < '07:00' ? clock() : '07:00', awake:'0', quality:'一般'},
    mood: {level:''}
  }
  return {id:crypto.randomUUID(), type, date, time:clock(), note:'', ...fields[type]}
}
/** 表格、详情与关联选择器共用标题，避免把医嘱和已服用的实际剂量混在一起。 */
export function titleOf(r) {
  if (r.type === 'sleep') return '睡眠 ' + spanText(duration(r.bed,r.time,r.awake))
  if (r.type === 'sweat') return '手心 · ' + r.level
  if (r.type === 'mood') return '感受 · ' + r.level
  return r.name
}
export function subtitleOf(r) {
  const tagText = r.tags?.join('、')
  switch (r.type) {
    case 'symptom': return r.trigger || tagText ? '可能诱因：' + (r.trigger || tagText) : r.note || r.level + ' · ' + r.status
    case 'sleep': return r.bed + ' – ' + r.time + '　睡眠质量' + (r.quality === '一般' ? '一般' : ' · ' + r.quality)
    case 'med': return [r.route, r.dose, r.reason].filter(Boolean).join(' · ')
    case 'sweat': return tagText || r.note || '手心出汗程度'
    case 'event': return tagText || r.note || '生活事件'
    default: return r.note || '每日感受'
  }
}

/** 备份和表单走相同校验。白名单阻止异常类型、无效时间、无限长度文本及不兼容的备份进入 UI。 */
const timeOK = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
const dateOK = key => typeof key === 'string' && /^\d{4}-\d\d-\d\d$/.test(key) && key >= '1900-01-01' && dayKey(localDate(key)) === key
export function recordError(r) {
  if (!r || typeof r.type !== 'string' || !Object.hasOwn(types,r.type) || typeof r.id !== 'string' || !/^[\da-z-]{1,80}$/i.test(r.id)) return '记录格式不正确'
  if (!dateOK(r.date) || !timeOK(r.time)) return '请填写有效的日期和时间'
  if (stamp(r) > dayKey() + 'T' + clock()) return '只能记录已发生的事情，请调整日期或时间'
  const template = makeRecord(r.type, r.date)
  for (const key of Object.keys(template)) {
    if (key === 'tags') {
      if (!Array.isArray(r.tags) || r.tags.length > 20 || r.tags.some(t => typeof t !== 'string' || !t.trim() || t.length > 50)) return '请检查标签'
    } else if (typeof r[key] !== 'string' || r[key].length > 2000) return '字段缺失或内容过长'
  }
  if (Object.keys(r).some(k => !Object.hasOwn(template,k))) return '记录包含无法识别的字段'
  if (Object.hasOwn(r,'name') && !r.name.trim()) return '请填写名称或描述'
  if (r.type === 'symptom') {
    if (!severity.includes(r.level) || !statuses.includes(r.status)) return '请选择程度与恢复状态'
    if (!dateOK(r.triggerDate) || (r.triggerTime && !timeOK(r.triggerTime))) return '请检查事件时间'
    if (r.trigger && (r.triggerDate > r.date || (r.triggerTime && r.triggerDate + 'T' + r.triggerTime > stamp(r)))) return '可能诱因的时间不能晚于症状出现时间'
  }
  if (r.type === 'sleep' && (!timeOK(r.bed) || !/^\d{1,4}$/.test(r.awake) || !(duration(r.bed,r.time,r.awake) > 0) || !qualities.includes(r.quality))) return '请检查入睡、起床和夜间清醒时长'
  if (r.type === 'sweat' && !sweatLevels.includes(r.level)) return '请选择手心出汗程度'
  if (r.type === 'mood' && !moods.includes(r.level)) return '请选择感受'
  if (r.type === 'med' && (!r.dose.trim() || !r.route.trim())) return '请填写实际用量和用法'
  return ''
}
export function validate(data) {
  if (data?.version !== 1 || !Array.isArray(data.records)) throw Error('请使用知微导出的 JSON 备份')
  const ids = new Set(), daily = new Set()
  for (const r of data.records) {
    const error = recordError(r)
    if (error) throw Error('无法读取记录：' + error)
    if (ids.has(r.id)) throw Error('存在重复记录编号')
    ids.add(r.id)
    if (['sleep','mood'].includes(r.type)) {
      const key = r.date + r.type
      if (daily.has(key)) throw Error('同一天有重复的睡眠或感受记录')
      daily.add(key)
    }
  }
  return {version:1,records:[...data.records].sort(newest)}
}

/** 只按相同 ID 更新。每日感受和主要睡眠允许直接编辑，但移动到已有记录的日期时必须先处理冲突。 */
export function upsert(data, record) {
  const error = recordError(record)
  if (error) throw Error(error)
  const next = data.records.filter(r => r.id !== record.id)
  if (['sleep','mood'].includes(record.type) && next.some(r => r.type === record.type && r.date === record.date)) {
    throw Error('当天已有' + types[record.type] + '记录，请直接编辑原记录')
  }
  return {version:1, records:[record,...next].sort(newest)}
}

/** 生成连续的自然日，未记天数保留为 null，不能把缺失记录当作睡了 0 小时。 */
export function series(records, end, count, kind = 'sleep') {
  const buckets = new Map()
  for (const r of records) {
    if (r.type !== kind) continue
    if (kind === 'sleep') buckets.set(r.date, duration(r.bed,r.time,r.awake))
    else if (kind === 'sweat') buckets.set(r.date,Math.max(buckets.get(r.date) || 0,sweatLevels.indexOf(r.level)))
    else buckets.set(r.date, (buckets.get(r.date) || 0) + 1)
  }
  return Array.from({length:count}, (_,i) => {
    const date = offset(end,i-count+1)
    return {date,value:buckets.get(date) ?? null}
  })
}

/** 仅供首次访问者预览。示例永远不传入保存、导出、关联分析或真实历史。 */
export function examples(day) {
  const sample = (type,ago,time,fields) => ({...makeRecord(type,offset(day,-ago)),time,...fields, sample:true})
  return [
    sample('symptom',0,'14:20',{name:'口腔溃疡',level:'轻微',trigger:'昨晚吃了辛辣的食物',triggerDate:offset(day,-1),tags:['辛辣饮食']}),
    sample('med',0,'09:30',{name:'维生素 C 片',dose:'1 片',reason:'补充维生素'}),
    sample('sweat',0,'08:45',{level:'微微湿润',tags:['通勤途中','天气炎热']}),
    ...['07:32','07:05','07:48','07:12','07:55','07:10','07:30'].map((t,i) =>
      sample('sleep',i,t,{bed:['23:50','00:35','23:23','23:50','00:55','22:55','00:40'][i],quality:'良好'})),
    sample('event',1,'19:15',{name:'和朋友吃火锅', tags:['辛辣饮食']})
  ].sort(newest)
}
