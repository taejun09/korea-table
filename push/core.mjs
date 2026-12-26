export const ORIGIN = 'https://meal.example.com';
export const DAY = 86400000;
export function koreanDate(now = Date.now()) {
  return new Date(now + 9 * 3600000).toISOString().slice(0, 10);
}
export function nextRun(time, weekdays, now = Date.now()) {
  const [h, m] = time.split(':').map(Number);
  const local = new Date(now + 9 * 3600000);
  let candidate = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h - 9, m);
  if (candidate <= now) candidate += DAY;
  while (weekdays && [0, 6].includes(new Date(candidate + 9 * 3600000).getUTCDay())) candidate += DAY;
  return candidate;
}
export function validateSettings(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value?.time) || typeof value.weekdays !== 'boolean') throw new Error('시간과 요일 설정을 확인해 주세요.');
  return {time: value.time, weekdays: value.weekdays};
}
export function validateSubscription(sub) {
  const url = new URL(sub?.endpoint);
  const host = url.hostname;
  const allowed = host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' || host.endsWith('.push.services.mozilla.com') || host === 'web.push.apple.com' || host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !allowed || url.href.length > 2048) throw new Error('지원하지 않는 푸시 주소입니다.');
  const {p256dh, auth} = sub.keys || {};
  const decode = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !/^[\w-]+={0,2}$/.test(p256dh) || !/^[\w-]+={0,2}$/.test(auth) || decode(p256dh).length !== 65 || decode(p256dh)[0] !== 4 || decode(auth).length !== 16) throw new Error('알림 구독 키가 올바르지 않습니다.');
  return {endpoint: url.href, expirationTime: null, keys: {p256dh, auth}};
}
export async function digest(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), x => x.toString(16).padStart(2, '0')).join('');
}
export function notificationFor(data, date) {
  const rows = data?.mealServiceDietInfo?.[1]?.row;
  if (!rows?.length) {
    const code = data?.RESULT?.CODE;
    if (code === 'INFO-200') return null;
    throw new Error('Meal data unavailable');
  }
  const row = rows.find(r => String(r.MMEAL_SC_CODE) === '2') || rows[0];
  const menu = String(row.DDISH_NM || '').replace(/\([^)]*\)/g, '').split(/<br\s*\/?>/i).map(x => x.trim()).filter(Boolean).join(' · ');
  return {title: `한국 밥상 · ${date.slice(5).replace('-', '/')} 급식`, body: `${row.MMEAL_SC_NM || '오늘 메뉴'}: ${menu}`.slice(0, 240), url: `${ORIGIN}/?date=${date.replaceAll('-', '')}`, tag: `meal-${date}`};
}
