import { Capacitor, CapacitorHttp } from '@capacitor/core';

/** O que o lado Android devolve: o JSON já vem aberto, e texto entre aspas vem sem elas. */
type Reply = { status: number; data: unknown; headers: Record<string, string> };
export function toResponse({ status, data, headers }: Reply): Response {
  const h = new Headers();
  for (const [k, v] of Object.entries(headers ?? {})) try { if (!/^(content-encoding|content-length|transfer-encoding)$/i.test(k)) h.set(k, v); } catch { /* a linha de status vem como cabeçalho sem nome */ }
  const empty = status === 204 || status === 205 || status === 304, json = /json/i.test(h.get('content-type') ?? '');
  return new Response(empty ? null : typeof data === 'string' ? (json && data ? JSON.stringify(data) : data) : JSON.stringify(data ?? null), { status, headers: h });
}

/**
 * Com a tela apagada, depois de uns minutos o Android segura os pedidos de internet feitos pela página, e o ao vivo parava.
 * Os que saem pelo lado do aplicativo continuam. Com a tela acesa, tudo segue pelo caminho normal.
 */
export const throughApp: typeof fetch = async (input, init) => {
  // PDF e foto são binários, e por ali só passa texto
  if (!Capacitor.isNativePlatform() || /\/storage\/v1\//.test(String(input)) || document.visibilityState !== 'hidden' || typeof input === 'object' && 'body' in input || (init?.body != null && typeof init.body !== 'string')) return fetch(input, init);
  const gone = () => new DOMException('aborted', 'AbortError');
  if (init?.signal?.aborted) throw gone();
  const ask = CapacitorHttp.request({ url: String(input), method: init?.method ?? 'GET', headers: Object.fromEntries(new Headers(init?.headers).entries()), ...(init?.body != null && { data: init.body }), responseType: 'text', connectTimeout: 15000, readTimeout: 20000 }).then(toResponse, () => { throw new TypeError('Failed to fetch'); });
  return init?.signal ? Promise.race([ask, new Promise<never>((_, no) => init.signal!.addEventListener('abort', () => no(gone()), { once: true }))]) : ask;
};
