import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  dateParts,
  groupItems,
  groupKey,
  monthGrid,
  normalizeItem,
  normalizeTime,
  arrangeDay,
  progressOf,
  relativeLabel,
  shanghaiToday,
} from '../src/logic.mjs';

test('2026-11-29 formats as the Beijing calendar date', () => {
  const parts = dateParts('2026-11-29');
  assert.equal(parts.long, '2026年11月29日 星期日');
  assert.equal(parts.year, '2026');
  assert.equal(parts.month, '十一月');
  assert.equal(parts.day, '29');
  assert.equal(parts.weekday, '星期日');
});

test('single-digit months and days are not zero-padded in the heading', () => {
  assert.equal(dateParts('2026-01-05').long, '2026年1月5日 星期一');
});

test('the month grid follows the viewed date and marks that day', () => {
  const november = monthGrid('2026-11-29');
  assert.equal(november.label, '2026年11月');
  assert.deepEqual(november.heads, ['日', '一', '二', '三', '四', '五', '六']);
  assert.equal(november.weeks[0][0], '2026-11-01');
  assert.equal(november.weeks.flat().filter(Boolean).includes('2026-11-29'), true);
  assert.equal(november.weeks.flat().includes('2026-12-01'), false);

  const december = monthGrid('2026-12-15');
  assert.equal(december.label, '2026年12月');
  assert.equal(december.weeks[0][0], null);
  assert.equal(december.weeks[0][1], null);
  assert.equal(december.weeks[0][2], '2026-12-01');
  assert.equal(december.weeks.flat().includes('2026-12-15'), true);
  assert.equal(december.weeks.flat().includes('2026-11-29'), false);
});

test('invalid calendar dates are rejected', () => {
  assert.equal(dateParts('2026-02-31'), null);
  assert.equal(dateParts('2026-13-01'), null);
  assert.equal(addDays('nope', 1), null);
});

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2024-02-29', 1), '2024-03-01');
});

test('today follows Asia/Shanghai, not UTC', () => {
  assert.equal(shanghaiToday(new Date('2026-11-28T16:30:00.000Z')), '2026-11-29');
  assert.equal(shanghaiToday(new Date('2026-11-29T15:30:00.000Z')), '2026-11-29');
  assert.equal(shanghaiToday(new Date('2026-11-29T16:00:00.000Z')), '2026-11-30');
});

test('relative labels sit around today', () => {
  const today = '2026-11-29';
  assert.equal(relativeLabel(today, today), '今天');
  assert.equal(relativeLabel('2026-11-28', today), '昨天');
  assert.equal(relativeLabel('2026-11-30', today), '明天');
  assert.equal(relativeLabel('2026-12-02', today), '另一天');
});

test('time values are normalized to HH:MM', () => {
  assert.equal(normalizeTime('9:05'), '09:05');
  assert.equal(normalizeTime('09:05:00'), '09:05');
  assert.equal(normalizeTime(''), null);
  assert.equal(normalizeTime(null), null);
  assert.equal(normalizeTime('24:00'), null);
  assert.equal(normalizeTime('12:60'), null);
});

test('blank titles are dropped and whitespace is collapsed', () => {
  assert.equal(normalizeItem({ title: '   ' }), null);
  const item = normalizeItem({ id: 'a', title: '  去  邮局 \n', note: ' 带上  信封 ', time: '8:00', done: 1 });
  assert.deepEqual(item, {
    id: 'a',
    title: '去 邮局',
    note: '带上 信封',
    time: '08:00',
    done: true,
    pinned: false,
    createdAt: '',
  });
});

test('items group by time of day and untimed items stay in 随时', () => {
  assert.equal(groupKey('04:30'), 'dawn');
  assert.equal(groupKey('05:00'), 'morning');
  assert.equal(groupKey(null), 'anytime');

  const groups = groupItems([
    { id: '1', title: '买牛奶', note: '', time: null, done: false, createdAt: '2026-11-29T01:00:00.000Z' },
    { id: '2', title: '晚饭', note: '', time: '18:05', done: false, createdAt: '2026-11-29T02:00:00.000Z' },
    { id: '3', title: '晨跑', note: '', time: '09:00', done: false, createdAt: '2026-11-29T03:00:00.000Z' },
    { id: '4', title: '午饭', note: '', time: '12:30', done: true, createdAt: '2026-11-29T04:00:00.000Z' },
    { id: '5', title: '回邮件', note: '', time: null, done: false, createdAt: '2026-11-29T05:00:00.000Z' },
    { id: '6', title: '拉伸', note: '', time: '23:10', done: false, createdAt: '2026-11-29T00:00:00.000Z' },
    { id: '7', title: '早起喝水', note: '', time: '04:10', done: false, createdAt: '2026-11-29T00:30:00.000Z' },
  ]);

  assert.deepEqual(groups.map((group) => group.label), ['凌晨', '上午', '下午', '晚上', '随时']);
  assert.deepEqual(groups.find((group) => group.key === 'dawn').items.map((item) => item.title), ['早起喝水']);
  assert.deepEqual(groups.find((group) => group.key === 'morning').items.map((item) => item.title), ['晨跑']);
  assert.deepEqual(groups.find((group) => group.key === 'afternoon').items.map((item) => item.title), ['午饭']);
  assert.deepEqual(groups.find((group) => group.key === 'evening').items.map((item) => item.title), ['晚饭', '拉伸']);
  assert.deepEqual(groups.find((group) => group.key === 'anytime').items.map((item) => item.title), ['买牛奶', '回邮件']);
});

test('same clock time keeps creation order', () => {
  const groups = groupItems([
    { id: 'b', title: '第二件', note: '', time: '09:00', done: false, createdAt: '2026-11-29T02:00:00.000Z' },
    { id: 'a', title: '第一件', note: '', time: '09:00', done: false, createdAt: '2026-11-29T01:00:00.000Z' },
  ]);
  assert.deepEqual(groups[0].items.map((item) => item.title), ['第一件', '第二件']);
});

test('progress counts finished items', () => {
  assert.deepEqual(progressOf([]), { done: 0, total: 0, remaining: 0 });
  assert.deepEqual(
    progressOf([{ done: true }, { done: false }, { done: true }]),
    { done: 2, total: 3, remaining: 1 },
  );
});

const mk = (id, title, time, done = false, pinned = undefined, minute = 0) => {
  const mm = String(minute).padStart(2, '0');
  const item = { id, title, note: '', time, done, createdAt: '2026-12-23T01:' + mm + ':00.000Z' };
  if (pinned !== undefined) item.pinned = pinned;
  return item;
};
const layout = (items) => arrangeDay(items).map((g) => g.label + ': ' + g.items.map((i) => i.title).join('、'));

test('old items without a pinned field are treated as not pinned', () => {
  const item = normalizeItem({ id: 'a', title: '旧数据', done: false });
  assert.equal(item.pinned, false);
  assert.equal(normalizeItem({ title: 'x', pinned: true }).pinned, true);
  assert.equal(normalizeItem({ title: 'x', pinned: 'yes' }).pinned, false);
});

test('finished plans move to the end and unfinished ones take their place', () => {
  const items = [
    mk('1', '早起喝水', '04:10', false, false, 1),
    mk('2', '晨跑', '09:00', true, false, 2),
    mk('3', '午饭', '12:30', false, false, 3),
    mk('4', '开会', '15:00', true, false, 4),
    mk('5', '晚饭', '18:30', false, false, 5),
    mk('6', '买牛奶', null, false, false, 6),
  ];
  assert.deepEqual(layout(items), [
    '凌晨: 早起喝水',
    '下午: 午饭',
    '晚上: 晚饭',
    '随时: 买牛奶',
    '已完成: 晨跑、开会',
  ]);
  assert.deepEqual(items.map((i) => i.title), ['早起喝水', '晨跑', '午饭', '开会', '晚饭', '买牛奶']);
});

test('un-finishing a plan returns it to its original relative place', () => {
  const items = [
    mk('1', '晨跑', '09:00', false, false, 1),
    mk('2', '午饭', '12:30', true, false, 2),
    mk('3', '开会', '15:00', false, false, 3),
  ];
  assert.deepEqual(layout(items), ['上午: 晨跑', '下午: 开会', '已完成: 午饭']);
  items[1].done = false;
  assert.deepEqual(layout(items), ['上午: 晨跑', '下午: 午饭、开会']);
});

test('pinned unfinished plans come before all other unfinished plans, any number of them', () => {
  const items = [
    mk('1', '早起喝水', '04:10', false, false, 1),
    mk('2', '晨跑', '09:00', false, true, 2),
    mk('3', '午饭', '12:30', false, false, 3),
    mk('4', '写稿', null, false, true, 4),
    mk('5', '晚饭', '18:30', false, true, 5),
  ];
  assert.deepEqual(layout(items), [
    '置顶: 晨跑、晚饭、写稿',
    '凌晨: 早起喝水',
    '下午: 午饭',
  ]);
  items[1].pinned = false;
  assert.deepEqual(layout(items), ['置顶: 晚饭、写稿', '凌晨: 早起喝水', '上午: 晨跑', '下午: 午饭']);
});

test('a pinned plan that is finished goes to the finished area and returns to pinned when reopened', () => {
  const items = [
    mk('1', '晨跑', '09:00', true, true, 1),
    mk('2', '午饭', '12:30', false, false, 2),
    mk('3', '写稿', null, false, true, 3),
    mk('4', '开会', '15:00', true, false, 4),
  ];
  assert.deepEqual(layout(items), ['置顶: 写稿', '下午: 午饭', '已完成: 晨跑、开会']);
  items[0].done = false;
  assert.deepEqual(layout(items), ['置顶: 晨跑、写稿', '下午: 午饭', '已完成: 开会']);
});

test('a day with everything finished only shows the finished area', () => {
  assert.deepEqual(layout([mk('1', '甲', '09:00', true), mk('2', '乙', null, true)]), ['已完成: 甲、乙']);
  assert.deepEqual(arrangeDay([]), []);
});
