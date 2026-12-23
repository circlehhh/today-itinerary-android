// 日历日一律按北京时间计算，不看电脑当前时区。
const TIME_ZONE = 'Asia/Shanghai';

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
export const WEEKDAY_HEADS = ['日', '一', '二', '三', '四', '五', '六'];
const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

const GROUP_ORDER = ['dawn', 'morning', 'afternoon', 'evening', 'anytime'];
const GROUP_LABELS = {
  dawn: '凌晨',
  morning: '上午',
  afternoon: '下午',
  evening: '晚上',
  anytime: '随时',
};

export function parseISODate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day, utc };
}

export function shanghaiToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const read = (type) => (parts.find((part) => part.type === type)?.value || '').replace(/\D/g, '');
  return `${read('year')}-${read('month').padStart(2, '0')}-${read('day').padStart(2, '0')}`;
}

export function addDays(iso, delta) {
  const parsed = parseISODate(iso);
  if (!parsed || !Number.isInteger(delta)) return null;
  const utc = new Date(parsed.utc.getTime());
  utc.setUTCDate(utc.getUTCDate() + delta);
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dateParts(iso) {
  const parsed = parseISODate(iso);
  if (!parsed) return null;
  const weekday = WEEKDAYS[parsed.utc.getUTCDay()];
  return {
    year: String(parsed.year),
    month: MONTHS[parsed.month - 1],
    day: String(parsed.day),
    weekday,
    long: `${parsed.year}年${parsed.month}月${parsed.day}日 ${weekday}`,
  };
}

export function monthGrid(iso) {
  const parsed = parseISODate(iso);
  if (!parsed) return null;
  const firstWeekday = new Date(Date.UTC(parsed.year, parsed.month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(parsed.year, parsed.month, 0)).getUTCDate();
  const cells = Array(firstWeekday).fill(null);
  for (let day = 1; day <= daysInMonth; day += 1) {
    const month = String(parsed.month).padStart(2, '0');
    const date = String(day).padStart(2, '0');
    cells.push(`${parsed.year}-${month}-${date}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return {
    year: parsed.year,
    month: parsed.month,
    label: `${parsed.year}年${parsed.month}月`,
    heads: WEEKDAY_HEADS,
    weeks,
  };
}

export function relativeLabel(iso, today) {
  if (!parseISODate(iso) || !parseISODate(today)) return '另一天';
  if (iso === today) return '今天';
  if (iso === addDays(today, -1)) return '昨天';
  if (iso === addDays(today, 1)) return '明天';
  return '另一天';
}

export function normalizeTime(value) {
  if (value == null) return null;
  const text = String(value).trim();
  if (!text) return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] == null ? 0 : Number(match[3]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!title) return null;
  const note = String(raw.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const id = String(raw.id ?? '').trim().slice(0, 80);
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt.slice(0, 40) : '';
  return {
    id,
    title,
    note,
    time: normalizeTime(raw.time),
    done: Boolean(raw.done),
    // 计划置顶。旧数据没有这个字段时视为未置顶。与窗口「固定」无关。
    pinned: raw.pinned === true,
    createdAt,
  };
}

export function groupKey(time) {
  if (!time) return 'anytime';
  const hour = Number(String(time).slice(0, 2));
  if (!Number.isFinite(hour)) return 'anytime';
  if (hour < 5) return 'dawn';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function compareItems(a, b) {
  const groupDelta = GROUP_ORDER.indexOf(groupKey(a.time)) - GROUP_ORDER.indexOf(groupKey(b.time));
  if (groupDelta !== 0) return groupDelta;
  if (a.time && b.time && a.time !== b.time) return a.time < b.time ? -1 : 1;
  const createdDelta = (a.createdAt || '').localeCompare(b.createdAt || '');
  if (createdDelta !== 0) return createdDelta;
  return a.title.localeCompare(b.title, 'zh-Hans');
}

export function groupItems(items) {
  const buckets = new Map(GROUP_ORDER.map((key) => [key, []]));
  for (const item of [...items].sort(compareItems)) {
    buckets.get(groupKey(item.time)).push(item);
  }
  return GROUP_ORDER.filter((key) => buckets.get(key).length > 0).map((key) => ({
    key,
    label: GROUP_LABELS[key],
    items: buckets.get(key),
  }));
}

// 当天列表的显示顺序：
// 1. 置顶且未完成的计划，单独放在最前面的「置顶」区，区内按原来的时间顺序；
// 2. 其余未完成的计划，按原来的时间分组（凌晨、上午、下午、晚上、随时）；
// 3. 已完成的计划（包括置顶的）集中放在最后的「已完成」区，按原来的时间顺序。
// 只改变显示顺序，不改动保存的数据；取消完成或取消置顶后，计划自动回到对应位置。
export function arrangeDay(items) {
  const pinnedOpen = [];
  const open = [];
  const done = [];
  for (const item of items) {
    if (item.done) done.push(item);
    else if (item.pinned === true) pinnedOpen.push(item);
    else open.push(item);
  }
  const sections = [];
  if (pinnedOpen.length) {
    sections.push({ key: 'pinned', label: '置顶', items: pinnedOpen.sort(compareItems) });
  }
  sections.push(...groupItems(open));
  if (done.length) {
    sections.push({ key: 'done', label: '已完成', items: done.sort(compareItems) });
  }
  return sections;
}

export function progressOf(items) {
  const total = items.length;
  const done = items.reduce((count, item) => count + (item.done ? 1 : 0), 0);
  return { done, total, remaining: total - done };
}
