/**
 * 数据层回归测试。使用固定的历史自然日，避开“今天”随本机时区和运行时刻变化的问题。
 * 记录均为程序构造的虚拟数据，测试不会读写实际日记。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  blank, clock, dayKey, duration, examples, friendlyDay, localDate, makeRecord, offset,
  recordError, series, spanText, subtitleOf, titleOf, types, upsert, validate
} from '../src/model.js'

// 从表单模板构建六类有效记录。每次调用都生成独立的 ID 和标签数组，
// 只有需要模拟编辑或重复编号时，才通过 overrides 明确复用已有 ID。
function record(type, overrides = {}) {
  const date = overrides.date ?? '2024-02-29'
  const defaults = {
    symptom: { name: '示例不适', trigger: '示例事件', triggerTime: '08:10' },
    event: { name: '散步', tags: ['户外'] },
    med: { name: '示例药品', dose: '1 片' },
    sleep: { bed: '23:30', time: '07:15', awake: '15' },
    sweat: { level: '微微湿润' },
    mood: { level: '不错' }
  }
  return { ...makeRecord(type, date), time: '10:20', ...defaults[type], ...overrides }
}

test('自然日按本地时区取值，闰日、跨年和相对日期正确', () => {
  // 使用本地构造函数，明确要求本地凌晨仍归入当日，不能被 UTC 转换提前一天。
  const midnight = new Date(2024, 1, 29, 0, 5)
  assert.equal(dayKey(midnight), '2024-02-29')
  assert.equal(clock(midnight), '00:05')
  assert.equal(dayKey(localDate('2024-02-29')), '2024-02-29')
  assert.equal(offset('2024-03-01', -1), '2024-02-29')
  assert.equal(offset('2023-02-28', 1), '2023-03-01')
  assert.equal(offset('2023-12-31', 1), '2024-01-01')
  assert.equal(friendlyDay('2023-12-31', '2024-01-01'), '昨天')
  assert.equal(friendlyDay('2023-12-30', '2024-01-01'), '前天')
  assert.equal(friendlyDay('2023-12-29', '2024-01-01'), '2023年12月29日')
})

test('跨夜及日间睡眠都扣除清醒分钟，拒绝零时长和负时长', () => {
  assert.equal(duration('23:30', '07:15', '15'), 450)
  assert.equal(duration('12:10', '12:55', 5), 40)
  assert.equal(duration('23:59', '00:00'), 1)
  assert.equal(spanText(450), '7 小时 30 分钟')
  assert.equal(spanText(40), '40 分钟')
  assert.equal(titleOf(record('sleep')), '睡眠 7 小时 30 分钟')
  for (const changes of [
    { bed: '07:15', awake: '0' }, { awake: '465' }, { awake: '466' },
    { awake: '-1' }, { awake: '2.5' }, { bed: '24:10' }, { quality: '未知' }
  ]) {
    assert.ok(recordError(record('sleep', changes)), JSON.stringify(changes))
  }
})

test('六种表单记录可经 JSON 往返并按最新时间排序，原始数组保持不变', () => {
  const records = Object.keys(types).map((type, i) => record(type, { time: '1' + i + ':00' }))
  assert.equal(records.length, 6)
  for (const item of records) {
    assert.equal(recordError(item), '')
    assert.ok(titleOf(item).trim())
    assert.ok(subtitleOf(item).trim())
  }
  const input = JSON.parse(JSON.stringify({ version: 1, records }))
  const result = validate(input)
  assert.deepEqual(result.records, [...records].reverse())
  assert.deepEqual(input.records, records)
  assert.notEqual(result.records, input.records)
})

test('记录校验拒绝异常日期、未来日期、非法编号、未知字段和过长文本', () => {
  // 使用下一自然日，避免运行到晚上最后一分钟时“未来时间”测试失效。
  const tomorrow = offset(dayKey(), 1)
  for (const changes of [
    { date: '2023-02-29' }, { date: '2024-06-31' }, { date: '1899-12-31' },
    { date: tomorrow }, { time: '24:00' }, { time: '08:60' }, { time: '9:30' },
    { id: 'ab cd' }, { id: '' }, { id: 12 }, { id: 'x'.repeat(81) },
    { type: 'toString' }, { type: 'unknown' }, { note: 'x'.repeat(2001) },
    { extra: '不属于当前版本的字段' }, { tags: '户外' }, { tags: [' '] },
    { tags: Array(21).fill('标签') }, { tags: ['长'.repeat(51)] }, { name: '  ' }
  ]) {
    const invalid = record('event', changes)
    assert.ok(recordError(invalid), '未识别的异常字段 ' + Object.keys(changes).join(','))
    assert.throws(() => validate({ version: 1, records: [invalid] }))
  }
  // 限制应精确落在上界，避免把合法的最长文本一并拒绝。
  assert.equal(recordError(record('event', { note: '字'.repeat(2000), tags: ['长'.repeat(50)] })), '')
})

test('症状与诱因先后关系按日期和时刻判断，其他类型各自检查必填项', () => {
  assert.equal(recordError(record('symptom', { triggerDate: '2024-02-28', triggerTime: '23:59' })), '')
  assert.equal(recordError(record('symptom', { triggerTime: '10:20' })), '')
  for (const [type, fields] of [
    ['symptom', { triggerTime: '10:21' }], ['symptom', { triggerDate: '2024-03-01' }],
    ['symptom', { triggerDate: '2024-02-30' }], ['symptom', { status: '未知' }],
    ['symptom', { level: '' }], ['med', { dose: '  ' }], ['med', { route: '' }],
    ['mood', { level: '未知' }], ['sweat', { level: '' }]
  ]) {
    assert.ok(recordError(record(type, fields)), type + JSON.stringify(fields))
  }
})

test('导入拒绝错误版本、重复编号、同日重复睡眠或感受和预览数据', () => {
  const item = record('event')
  for (const invalid of [
    null, { version: 2, records: [] }, { version: 1, records: {} },
    { version: 1, records: [item, { ...item, time: '17:30' }] },
    { version: 1, records: [record('mood'), record('mood')] },
    { version: 1, records: [record('sleep'), record('sleep')] }
  ]) assert.throws(() => validate(invalid))

  // 示例只能预览。它们既不能作为整份备份导入，也不能逐条写进真实日记。
  const preview = examples('2024-02-29')
  assert.ok(preview.length > 0)
  assert.throws(() => validate({ version: 1, records: preview }))
  for (const sample of preview) {
    assert.equal(sample.sample, true)
    assert.throws(() => upsert(blank(), sample))
  }
})

test('按 ID 编辑不增加条数，移动到已有同类日记录的日期会被拒绝', () => {
  const first = record('mood', { date: '2024-02-28' })
  const second = record('mood')
  const before = upsert(upsert(blank(), first), second)
  const changed = upsert(before, { ...first, level: '很棒' })
  assert.equal(changed.records.length, 2)
  assert.equal(changed.records[1].level, '很棒')
  assert.equal(before.records[1].level, '不错')
  assert.throws(() => upsert(before, { ...first, date: second.date }))
  // 不同类型可以在同一天共存，同一日的生活事件也允许多条。
  const combined = upsert(upsert(upsert(before, record('sleep')), record('event')), record('event'))
  assert.equal(validate(combined).records.length, 5)
})

test('趋势图按自然日补齐缺口，区分未记录和零出汗，多次手汗取当日最大值', () => {
  const records = [
    record('sleep'), record('event'), record('event'),
    record('sweat', { date: '2024-02-28', level: '没有出汗' }),
    record('sweat', { level: '有汗滴' }), record('sweat', { level: '微微湿润' })
  ]
  const end = '2024-03-01'
  assert.deepEqual(series(records, end, 3), [
    { date: '2024-02-28', value: null }, { date: '2024-02-29', value: 450 },
    { date: end, value: null }
  ])
  assert.deepEqual(series(records, end, 3, 'sweat').map(p => p.value), [0, 3, null])
  assert.deepEqual(series(records, end, 3, 'event').map(p => p.value), [null, 2, null])
})
