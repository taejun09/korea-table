export async function onRequest({request, env}) {
  if (!env.PUSH_SERVER) return Response.json({error: '알림 서버가 설정되지 않았습니다.'}, {status: 503});
  const url = new URL(request.url);
  // The proxy keeps subscriptions on the site's origin; never forward cookies.
  const headers = new Headers();
  for (const key of ['Content-Type', 'Authorization', 'Origin', 'Content-Length']) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key));
  }
  const response = await fetch(`${env.PUSH_SERVER}${url.pathname}`, {
    method: request.method, headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual'
  });
  if (response.status >= 300 && response.status < 400) return Response.json({error: '알림 서버 연결 오류입니다.'}, {status: 502});
  return response;
}
