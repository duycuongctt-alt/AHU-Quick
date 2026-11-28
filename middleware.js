// AHU Quick Select – đăng nhập mã PIN (Vercel Routing Middleware, chạy trước mọi yêu cầu). Cùng cơ chế với app Coil Designer.
// Biến môi trường (Vercel → Project → Settings → Environment Variables):
//   APP_PINS     = "PIN:Tên, PIN:Tên"   (mỗi người một mã 4–8 chữ số, cách nhau bằng dấu phẩy)
//   AUTH_SECRET  = chuỗi ngẫu nhiên dài (≥ 32 ký tự)   – đổi chuỗi này = đăng xuất tất cả
//   SESSION_DAYS = 30 (tuỳ chọn)
import { next } from '@vercel/functions';

const COOKIE = 'ahuq_session';
const PUBLIC = new Set(['/login.html', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/favicon.ico']);
const enc = new TextEncoder();

function users() {
  return String(process.env.APP_PINS || '').replace(/["'`]/g, '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean).map(s => {
    const i = s.indexOf(':'); const pin = (i < 0 ? s : s.slice(0, i)).trim(); const name = (i < 0 ? 'Người dùng' : s.slice(i + 1)).trim() || 'Người dùng';
    return { pin, name };
  }).filter(u => /^\d{4,8}$/.test(u.pin));
}
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = s => b64u(enc.encode(s));
const fromB64u = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
async function hmac(data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(process.env.AUTH_SECRET || ''), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
const pinTag = async pin => (await hmac('pin:' + pin)).slice(0, 12);    // xoá PIN khỏi APP_PINS = phiên của PIN đó hết hiệu lực
function safeEq(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
function getCookie(req, name) {
  const m = (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
async function session(req) {
  const tok = getCookie(req, COOKIE); if (!tok || !process.env.AUTH_SECRET) return null;
  const [p, sig] = tok.split('.'); if (!p || !sig) return null;
  if (!safeEq(sig, await hmac(p))) return null;
  let s; try { s = JSON.parse(fromB64u(p)); } catch { return null; }
  if (!(s.exp > Date.now() / 1000)) return null;
  for (const u of users()) if (u.name === s.n && (await pinTag(u.pin)) === s.k) return s;   // PIN vẫn còn trong APP_PINS
  return null;
}
const json = (obj, status = 200, headers = {}) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export default async function middleware(req) {
  const url = new URL(req.url), path = url.pathname;

  if (path === '/api/login' && req.method === 'POST') {
    const miss = [];
    if (!process.env.APP_PINS) miss.push('thiếu biến APP_PINS');
    else if (!users().length) miss.push('APP_PINS sai định dạng (cần dạng PIN:Tên, PIN:Tên – PIN 4–8 chữ số)');
    if (!process.env.AUTH_SECRET) miss.push('thiếu biến AUTH_SECRET');
    if (miss.length) return json({ ok: false, msg: 'Cấu hình Vercel: ' + miss.join('; ') + '. Sửa xong nhớ Redeploy.' }, 500);
    let pin = ''; try { pin = String((await req.json()).pin || ''); } catch {}
    const u = users().find(x => safeEq(x.pin, pin));
    if (!u) { await new Promise(r => setTimeout(r, 800)); return json({ ok: false, msg: 'Mã PIN không đúng' }, 401); }   // làm chậm việc dò mã
    const days = Math.max(1, +process.env.SESSION_DAYS || 30);
    const p = b64uStr(JSON.stringify({ n: u.name, k: await pinTag(u.pin), exp: Math.floor(Date.now() / 1000) + days * 86400 }));
    const cookie = `${COOKIE}=${p}.${await hmac(p)}; Path=/; Max-Age=${days * 86400}; HttpOnly; Secure; SameSite=Lax`;
    return json({ ok: true, name: u.name }, 200, { 'set-cookie': cookie });
  }
  if (path === '/api/logout') {
    return new Response(null, { status: 302, headers: { location: '/login.html', 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`, 'cache-control': 'no-store' } });
  }
  if (path === '/api/me') { const s = await session(req); return s ? json({ name: s.n }) : json({ name: null }, 401); }
  if (PUBLIC.has(path)) return next();

  const s = await session(req);
  if (s) return next();
  const isPage = path === '/' || path.endsWith('.html') || (req.headers.get('accept') || '').includes('text/html');
  if (isPage) return new Response(null, { status: 302, headers: { location: '/login.html', 'cache-control': 'no-store' } });
  return new Response('Cần đăng nhập', { status: 401, headers: { 'cache-control': 'no-store' } });
}
