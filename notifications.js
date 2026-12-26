(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tokenKey = 'meal-push-token-v1';
  const status = text => { $('push-status').textContent = text; };
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const inApp = /KAKAOTALK|Instagram|NAVER\(/i.test(navigator.userAgent);
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  let registration, publicKey, token, active = false, ready = false;
  const setBusy = busy => { for (const id of ['push-enable', 'push-disable', 'push-test']) $(id).disabled = busy || !ready; };
  function render() {
    $('push-enable').textContent = active ? '알림 시간 저장하기' : '알림 받기';
    $('push-active-actions').hidden = !active;
  }
  async function call(path, body = {}, method = 'POST') {
    const response = await fetch(`/api/push/${path}`, {method, headers: {'Content-Type': 'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify(body), signal: AbortSignal.timeout(15000)});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '알림 설정을 저장하지 못했어요.');
    return data;
  }
  function newToken() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function applicationKey(value) {
    return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  }
  function savedMessage() { return `${$('push-weekdays').checked ? '평일' : '매일'} ${$('push-time').value} · 이 기기에서 알림을 받아요.`; }
  $('push-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    let created = null;
    try {
      // Keep the permission request directly inside the user's click gesture (iOS).
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('알림 권한이 허용되지 않았어요. 아래 기기별 안내에서 허용 방법을 확인해 주세요.');
      if (!token) { token = newToken(); localStorage.setItem(tokenKey, token); }
      let subscription = await registration.pushManager.getSubscription();
      if (subscription && !active) { await subscription.unsubscribe(); subscription = null; }
      if (!subscription) { subscription = await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: applicationKey(publicKey)}); created = subscription; }
      await call('subscription', {subscription: subscription.toJSON(), time: $('push-time').value, weekdays: $('push-weekdays').checked});
      active = true; render(); status(savedMessage());
    } catch (error) {
      if (created) await created.unsubscribe().catch(() => {});
      status(error.message || '알림 설정 중 문제가 생겼어요.'); $('push-guide').open = true;
    } finally { setBusy(false); }
  });
  $('push-disable').addEventListener('click', async () => {
    setBusy(true);
    try {
      await call('subscription', {}, 'DELETE');
      active = false; render();
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) await subscription.unsubscribe();
      localStorage.removeItem(tokenKey); token = null;
      status('알림을 껐어요. 서버의 구독 정보도 삭제했습니다.');
    } catch (error) { status(error.message); }
    finally { setBusy(false); }
  });
  $('push-test').addEventListener('click', async () => {
    setBusy(true);
    try { await call('test'); status('테스트 알림을 발송 대기열에 넣었어요. 잠시 후 휴대폰 알림창을 확인해 주세요.'); }
    catch (error) { status(error.message); }
    finally { setBusy(false); }
  });
  $('push-copy-url').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/`); $('push-copy-url').textContent = '주소를 복사했어요'; }
    catch { status(`Safari 또는 Chrome에서 ${location.host}를 열어 주세요.`); }
  });
  async function init() {
    if (inApp || (ios && !standalone)) {
      status(ios ? '아이폰은 홈 화면에 추가한 뒤 알림을 켤 수 있어요. 아래 안내를 따라 주세요.' : '앱 안에서는 Chrome 등 외부 브라우저로 열어 주세요.');
      $('push-guide').open = true; return;
    }
    if (!supported) { status('이 브라우저는 웹 알림을 지원하지 않아요. 아래 기기별 안내를 확인해 주세요.'); return; }
    try {
      token = localStorage.getItem(tokenKey);
      const response = await fetch('/api/push/config', {cache: 'no-store', signal: AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error('알림 서버에 연결하지 못했어요. 새로고침 후 다시 시도해 주세요.');
      const config = await response.json();
      if (!config.enabled || !config.publicKey) throw new Error('알림 서비스를 준비 중이에요. 잠시 후 다시 방문해 주세요.');
      publicKey = config.publicKey;
      await navigator.serviceWorker.register('/sw.js', {scope: '/', updateViaCache: 'none'});
      registration = await Promise.race([navigator.serviceWorker.ready, new Promise((_, reject) => setTimeout(() => reject(new Error('알림 준비에 시간이 걸리고 있어요. 새로고침해 주세요.')), 12000))]);
      if (token) {
        const settings = await call('status');
        active = settings.subscribed;
        if (active) { $('push-time').value = settings.time; $('push-weekdays').checked = settings.weekdays; }
      }
      ready = true; render(); setBusy(false);
      status(Notification.permission === 'denied' ? '알림이 차단되어 있어요. 기기 설정에서 허용한 뒤 다시 신청해 주세요.' : active ? savedMessage() : '아직 알림을 받지 않고 있어요. 시간을 정하고 알림을 켜 주세요.');
    } catch (error) { status(error.message); }
  }
  init();
})();
