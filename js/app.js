import { createClient } from './vendor/supabase.js';
import { OFFICIAL } from './stats.js';
import { MAP } from './map.js';
import { SUPABASE_URL, SUPABASE_KEY, TERMS_VERSION, SECTOR } from './config.js';
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
const $ = s => document.querySelector(s), app = $('#app'), NS = 'http://www.w3.org/2000/svg';
const S = { session: null, profile: null, depts: [], fields: [], mine: [] }, F = { dept: '', to: '', level: '' };
// h(): crea nodos con textContent, nunca innerHTML (evita XSS).
const h = (t, p = {}, ...c) => { const e = document.createElement(t);
  for (const [k, v] of Object.entries(p)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'bg') e.style.background = v; else if (k === 'class') e.className = v; else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v); }
  e.append(...c.flat().filter(x => x != null && x !== false)); return e; };
const ic = n => { const s = document.createElementNS(NS, 'svg'), u = document.createElementNS(NS, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', 'icons/icons.svg#' + n); s.append(u); return s; };
const dname = c => S.depts.find(d => d.code === c)?.name || c;
const toast = m => { const t = h('div', { class: 'toast', role: 'status' }, m); document.body.append(t); setTimeout(() => t.remove(), 3800); };
const err = e => toast(e?.message || 'Algo salió mal. Intenta de nuevo.');
const modal = build => new Promise(res => { const d = h('dialog'); d.append(...build(v => d.close(v)));
  d.addEventListener('close', () => { d.remove(); res(d.returnValue); }); document.body.append(d); d.showModal(); });
const signIn = () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
const fieldOpts = k => S.fields.find(f => f.key === k)?.options || [];

async function loadCatalog() {
  try { const [d, f] = await withTimeout(Promise.all([sb.from('departments').select('*').order('name'), sb.from('sector_fields').select('*').eq('sector_id', SECTOR)]), 8000);
    if (d.error || f.error) throw 0; S.depts = d.data; S.fields = ['level', 'subject', 'shift', 'hours'].map(k => f.data.find(x => x.key === k)).filter(Boolean);
    localStorage.setItem('cache_cat', JSON.stringify([S.depts, S.fields]));
  } catch { [S.depts, S.fields] = JSON.parse(localStorage.getItem('cache_cat') || '[[],[]]'); }
}
async function loadProfile() { S.profile = null; if (!S.session) return;
  const { data } = await sb.from('profiles').select('*').eq('id', S.session.user.id).maybeSingle(); S.profile = data; }
async function loadMine() { if (!S.session) { S.mine = []; return; }
  const { data } = await sb.from('swaps').select('*').in('status', ['active', 'hidden']).order('created_at'); S.mine = data || []; }

function header() {
  const on = k => (location.hash.slice(1) || 'inicio') === k ? 'on' : '';
  $('#top').replaceChildren(h('a', { class: 'brand', href: '#inicio' }, ic('swap'), 'Permutas BO'),
    h('nav', {}, h('a', { href: '#inicio', class: on('inicio') }, 'Inicio'), h('a', { href: '#publicar', class: on('publicar') }, 'Publicar'), h('a', { href: '#panel', class: on('panel') }, 'Mi panel')),
    S.session ? h('button', { class: 'btn ghost sm', onclick: async () => { await sb.auth.signOut(); } }, 'Salir') : h('button', { class: 'btn sm', onclick: signIn }, 'Entrar con Google'));
}
function notice() { if (localStorage.getItem('notice_off')) return;
  $('#notice').replaceChildren(h('span', {}, 'No verificamos identidad. Nunca pagues por una permuta. ', h('a', { href: '#seguridad' }, 'Ver consejos')),
    h('button', { class: 'noticex', 'aria-label': 'Cerrar aviso', onclick: () => { localStorage.setItem('notice_off', '1'); $('#notice').replaceChildren(); } }, ic('x'))); }

const gate = msg => app.replaceChildren(h('h1', {}, 'Inicia sesión'), h('p', {}, msg), h('p', {}, h('button', { class: 'btn', onclick: signIn }, 'Continuar con Google')));
async function ensureTerms() {
  if (S.profile?.terms_version === TERMS_VERSION) return true;
  const r = await modal(close => { const cb = h('input', { type: 'checkbox' }), ok = h('button', { class: 'btn', disabled: true, onclick: () => close('ok') }, 'Continuar');
    cb.addEventListener('change', () => ok.disabled = !cb.checked);
    return [h('h2', {}, 'Antes de continuar'), h('p', {}, 'Esta plataforma no verifica identidad ni garantiza las publicaciones. Nunca publiques datos personales ni pagues por una permuta. Tu contacto solo se comparte si tú aceptas. La plataforma solo cruza información: los acuerdos los hacen las dos partes en privado.'),
      h('label', { class: 'chk' }, cb, 'Entiendo y acepto las condiciones'), h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => close('no') }, 'Cancelar'), ok)]; });
  if (r !== 'ok') return false;
  const { error } = await sb.rpc('accept_terms', { v: TERMS_VERSION }); if (error) { err(error); return false; }
  S.profile.terms_version = TERMS_VERSION; return true;
}
function contactFields() {
  const ch = h('select', {}, h('option', { value: 'whatsapp' }, 'WhatsApp'), h('option', { value: 'email' }, 'Correo electrónico')),
    v = h('input', { type: 'text', placeholder: '+591 7xxxxxxx', autocomplete: 'off', maxlength: '120' });
  ch.addEventListener('change', () => v.placeholder = ch.value === 'email' ? 'correo@ejemplo.com' : '+591 7xxxxxxx');
  return { nodes: [h('label', {}, 'Medio de contacto', ch), h('label', {}, 'Tu dato de contacto', v), h('p', { class: 'hint' }, 'Se guarda en privado. La otra persona solo lo ve si ambos aceptan.')], get: () => ({ p_ch: ch.value, p_v: v.value }) };
}

async function interest(id) {
  if (!S.session) { sessionStorage.setItem('pending', JSON.stringify({ id })); return signIn(); }
  if (!(await ensureTerms())) return;
  await loadMine();
  if (!S.mine.some(m => m.status === 'active')) { sessionStorage.setItem('pending', JSON.stringify({ id })); toast('Primero publica tu permuta.'); location.hash = '#publicar'; return; }
  modal(close => { const sel = h('select', {}, ...S.mine.filter(m => m.status === 'active').map(m => h('option', { value: m.id }, `${dname(m.dept_code)}, ${m.attrs.subject}`))), cf = contactFields();
    const go = h('button', { class: 'btn', onclick: async () => { go.disabled = true; const { error } = await sb.rpc('request_contact', { p_from: sel.value, p_to: id, ...cf.get() });
      if (error) { err(error); go.disabled = false; return; } toast('Solicitud enviada.'); close('ok'); } }, 'Enviar solicitud');
    return [h('h2', {}, 'Pedir contacto'), h('p', { class: 'warn' }, 'Nunca pagues por una permuta.'),
      h('label', {}, 'Tu permuta', sel), ...cf.nodes, h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => close('no') }, 'Cancelar'), go)]; });
}
function resumePending() { const p = sessionStorage.getItem('pending'); if (!p || !S.session) return; sessionStorage.removeItem('pending'); interest(JSON.parse(p).id); }

const summary = (a, zone) => [...S.fields.map(f => h('p', {}, `${f.label}: ${a[f.key]}`)), zone && h('p', {}, `Zona: ${zone}`)];
const PIN = { Inicial: '#D9577A', Primaria: '#2F6DB5', Secundaria: '#C0392B', Especial: '#2E8B57' };
const pin = lv => { const e = h('span', { class: 'pin', 'aria-hidden': 'true' }); e.style.setProperty('--pin', PIN[lv] || '#777'); return e; };
function chalkMap() { const b = $('.board'); if (!b || b.querySelector('.chalkmap')) return; const sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', `0 0 ${MAP.w} ${MAP.h}`); sv.setAttribute('class', 'chalkmap'); sv.setAttribute('aria-hidden', 'true');
  Object.values(MAP.depts).forEach(m => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', m.d); p.setAttribute('fill-rule', 'evenodd'); sv.append(p); }); b.prepend(sv); }
function card(s) { const mine = S.mine.some(m => m.id === s.id), a = s.attrs, [f0, f1, f2, f3] = S.fields;
  if (!f3) return h('article', { class: 'swap' }, h('p', { style: 'padding:14px' }, dname(s.dept_code)));
  return h('article', { class: 'swap' }, pin(a[f0.key]), h('div', { class: 'sides' },
    h('div', { class: 'side' }, h('p', { class: 'lbl' }, 'Ofrece'), h('h3', {}, dname(s.dept_code)),
      h('div', { class: 'tags' }, h('span', { class: 'tag' }, a[f0.key]), h('span', { class: 'tag' }, a[f2.key]), h('span', { class: 'tag' }, s.zone)),
      h('p', {}, a[f1.key]), h('p', { class: 'hint' }, `${f3.label}: ${a[f3.key]}`)),
    h('span', { class: 'swapic' }, ic('swap')),
    h('div', { class: 'side want' }, h('p', { class: 'lbl' }, 'Busca'), h('div', { class: 'tags' }, s.wants.map(w => h('span', { class: 'tag' }, dname(w)))))),
    h('footer', {}, h('span', { class: 'who' }, h('span', { class: 'av', bg: s.color }, s.alias.slice(-2)), s.alias, s.score != null && h('strong', {}, ` ${s.score}% coincide`)),
      mine ? h('span', { class: 'hint' }, 'Tu permuta') : h('button', { class: 'btn sm', onclick: () => interest(s.id) }, 'Me interesa')),
    s.reasons?.length ? h('p', { class: 'hint', style: 'padding:0 14px 10px' }, 'Coincide en: ' + s.reasons.join(', ')) : null);
}
const PAGE = 10;
async function home() {
  const dOpts = S.depts.map(d => [d.code, d.name]), sel = (label, key, opts) => { const s = h('select', {}, h('option', { value: '' }, 'Todos'), ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = F[key]; s.addEventListener('change', () => { F[key] = s.value; home(); }); return h('label', {}, label, s); };
  const tiles = h('div', { class: 'mapbox mapsheet' }), live = h('p', { class: 'hint' }, 'Cargando…');
  app.replaceChildren(
    h('section', { class: 'hero' }, h('div', { class: 'frame' }, h('div', { class: 'board' }, h('div', {}, h('p', { class: 'kick' }, 'Para el magisterio boliviano'), h('h1', {}, 'Permuta tu ítem sin exponer tus datos.'), h('p', {}, 'Publica lo que tienes y a dónde irías. Si hay coincidencia, tú decides si compartes tu contacto.'),
      h('div', { class: 'cta' }, h('button', { class: 'btn', onclick: () => $('#list').scrollIntoView({ behavior: 'smooth' }) }, 'Ver permutas'), h('a', { class: 'btn ghost', href: '#publicar' }, 'Publicar la mía'))), h('img', { src: 'icons/hero.svg', alt: '', width: '320', height: '140' }))), h('div', { class: 'ledge' })),
    h('h2', {}, 'Permutas disponibles'), h('div', { class: 'livebar' }, live, h('button', { class: 'btn ghost sm', onclick: () => { const m = document.getElementById('mapa'); if (!m) return toast('No encontré el mapa.'); m.scrollIntoView({ behavior: 'smooth', block: 'start' }); m.focus({ preventScroll: true }); } }, 'Ver mapa')), h('div', { class: 'filters' }, sel('Ofrece en', 'dept', dOpts), sel('Busca ir a', 'to', dOpts), sel('Nivel', 'level', fieldOpts('level').map(x => [x, x]))), h('div', { id: 'list', class: 'list cork' }, h('p', { class: 'hint' }, 'Cargando…')),
    h('h2', { id: 'mapa', tabindex: '-1' }, 'Explora por departamento'), tiles, h('div', { class: 'legend' }, h('span', {}, 'Pocas'), h('i'), h('span', {}, 'Muchas')), h('p', { class: 'hint' }, 'Toca un departamento para filtrar la lista.'),
    h('h2', {}, 'El magisterio boliviano en cifras'), h('div', { class: 'facts' }, ...OFFICIAL.map(o => h('div', {}, h('strong', {}, o.valor), h('span', {}, o.texto), h('small', {}, 'Fuente: ' + o.fuente)))),
    h('h2', {}, 'Cómo funciona'), h('ol', { class: 'steps' }, ...[['Publica', 'sin datos personales'], ['Cruza', 'coincidencias de dos lados'], ['Habla', 'en privado, si aceptas']].map(([t, d], i) => h('li', {}, h('span', {}, i + 1), h('b', {}, t), d))));
  chalkMap();
  (async () => { let data = [], bad = false; try { const r = await withTimeout(sb.rpc('public_counts', { p_sector: SECTOR }), 8000); if (r.error) throw r.error; data = r.data; } catch { bad = true; }
    try {
      const n = {}; let tot = 0; data.forEach(r => { n[r.dept_code] = Number(r.n); tot += Number(r.n); }); const max = Math.max(1, ...Object.values(n));
      live.textContent = bad ? 'No pudimos cargar los conteos.' : tot ? tot === 1 ? '1 permuta activa ahora.' : `${tot} permutas activas ahora.` : 'Aún no hay permutas. Sé de los primeros en publicar.';
      const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `0 0 ${MAP.w} ${MAP.h}`); svg.setAttribute('class', 'bomap'); svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'Mapa de Bolivia por departamento');
      const lab = []; S.depts.forEach(d => { const m = MAP.depts[d.code]; if (!m) return; const c = n[d.code] || 0, i = c / max, el = t => document.createElementNS(NS, t), g = el('g'), p = el('path'), t1 = el('text'), t2 = el('text'), ink = i >= .5 && c ? '#fff' : '#1B2430';
        g.setAttribute('class', 'dep' + (F.dept === d.code ? ' on' : '')); g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', `${d.name}: ${c} permutas`);
        p.setAttribute('d', m.d); p.setAttribute('fill-rule', 'evenodd'); p.style.fill = `color-mix(in srgb, #1F3A5F ${Math.round(i * 100)}%, #E9ECF1)`;
        t1.textContent = d.name; t2.textContent = c; t1.setAttribute('class', 'dn'); t2.setAttribute('class', 'dc'); [t1, t2].forEach(t => { t.setAttribute('x', m.x); t.setAttribute('fill', ink); t.setAttribute('stroke', ink === '#fff' ? '#1F3A5F' : '#fff'); t.setAttribute('stroke-width', '3'); t.setAttribute('stroke-linejoin', 'round'); t.setAttribute('paint-order', 'stroke'); });
        t1.setAttribute('y', m.y - 2); if (m.fs) t1.style.fontSize = m.fs + 'px'; t2.setAttribute('y', m.y + 14);
        if (m.co) { t1.setAttribute('x', m.co[0]); t2.setAttribute('x', m.co[0]); t1.setAttribute('y', m.co[1]); t2.setAttribute('y', m.co[1] + 17); [t1, t2].forEach(t => { t.style.textAnchor = 'start'; t.setAttribute('fill', '#1B2430'); t.setAttribute('stroke', '#fff'); }); t1.style.fontSize = '11px';
          const ln = el('line'); ln.setAttribute('x1', m.x); ln.setAttribute('y1', m.y); ln.setAttribute('x2', m.co[0] - 4); ln.setAttribute('y2', m.co[1] - 4); ln.setAttribute('stroke', '#1B2430'); ln.setAttribute('stroke-width', '1'); lab.push(ln); }
        const go = () => { F.dept = F.dept === d.code ? '' : d.code; home(); }; g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
        g.append(p); svg.append(g); lab.push(t1, t2); });
      svg.append(...lab); tiles.append(svg);
    } catch { live.textContent = 'No pudimos mostrar el mapa.'; } })();
  await loadMine(); let off = 0; const more = h('button', { class: 'btn ghost', onclick: () => load() }, 'Ver más'); more.hidden = true;
  const empty = () => h('div', { class: 'empty' }, h('p', {}, F.dept || F.to || F.level ? 'No hay permutas con estos filtros.' : 'Todavía no hay permutas publicadas.'), h('a', { class: 'btn', href: '#publicar' }, 'Publicar mi permuta'));
  const load = async () => { more.disabled = true; let rows, full = false;
    try { let q = sb.from('swaps_public').select('*').eq('sector_id', SECTOR).order('created_at', { ascending: false }).range(off, off + PAGE - 1);
      if (F.dept) q = q.eq('dept_code', F.dept); if (F.to) q = q.contains('wants', [F.to]); if (F.level) q = q.eq('attrs->>level', F.level);
      const { data, error } = await withTimeout(q, 8000); if (error) throw error; rows = data; full = data.length === PAGE;
      if (!off && !F.dept && !F.to && !F.level) localStorage.setItem('cache_swaps', JSON.stringify(data));
    } catch { if (off) { err({ message: 'No pudimos cargar más. Intenta de nuevo.' }); more.disabled = false; return; }
      rows = JSON.parse(localStorage.getItem('cache_swaps') || '[]'); $('#list').before(h('p', { class: 'warn' }, 'Sin conexión o servidor lento. Mostrando lo último que viste. ', h('a', { href: '#inicio', onclick: e => { e.preventDefault(); home(); } }, 'Reintentar'))); }
    const list = $('#list'); if (!off) list.replaceChildren(); list.append(...(rows.length || off ? rows.map(card) : [empty()]));
    off += rows.length; more.hidden = !full; more.disabled = false; };
  $('#list').after(more); await load();
}

async function publish() {
  if (!S.session) return gate('Para publicar tu permuta, entra con tu cuenta de Google.');
  if (!(await ensureTerms())) return;
  const P = { dept: '', zone: 'Urbano', attrs: {}, wants: new Set() };
  const step1 = () => { const dept = h('select', {}, h('option', { value: '' }, 'Elige…'), ...S.depts.map(d => h('option', { value: d.code }, d.name))); dept.value = P.dept;
    const inputs = S.fields.map(f => { const el = f.options ? h('select', {}, h('option', { value: '' }, 'Elige…'), ...f.options.map(o => h('option', { value: o }, o))) : h('input', { type: 'number', min: f.int_min, max: f.int_max, inputmode: 'numeric' });
      el.value = P.attrs[f.key] ?? ''; el.addEventListener('input', () => P.attrs[f.key] = el.value); return h('label', {}, f.label, el); });
    const zone = h('div', { class: 'chips' }, ...['Urbano', 'Rural'].map(z => { const r = h('input', { type: 'radio', name: 'zone', value: z }); r.checked = P.zone === z; r.addEventListener('change', () => P.zone = z); return h('label', { class: 'chip' }, r, z); }));
    app.replaceChildren(h('h1', {}, 'Publica tu permuta'), h('p', { class: 'hint' }, 'Paso 1 de 2: lo que tienes hoy'), h('p', { class: 'warn' }, 'No escribas nombre, teléfono ni carnet. Aquí solo eliges opciones.'),
      h('div', { class: 'form sheet' }, h('label', {}, 'Departamento donde está tu ítem', dept), h('div', {}, h('label', {}, 'Zona'), zone), ...inputs,
        h('button', { class: 'btn', onclick: () => { P.dept = dept.value; if (!P.dept || S.fields.some(f => !P.attrs[f.key])) return toast('Completa todos los campos.'); step2(); } }, 'Siguiente: a dónde quieres ir'))); };
  const step2 = () => { app.replaceChildren(h('h1', {}, 'Publica tu permuta'), h('p', { class: 'hint' }, 'Paso 2 de 2: a dónde aceptarías ir (puedes marcar varios)'),
      h('div', { class: 'chips sheet' }, ...S.depts.map(d => { const c = h('input', { type: 'checkbox' }); c.checked = P.wants.has(d.code); c.addEventListener('change', () => c.checked ? P.wants.add(d.code) : P.wants.delete(d.code)); return h('label', { class: 'chip' }, c, d.name); })),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: step1 }, 'Atrás'), h('button', { class: 'btn', onclick: async e => {
        if (!P.wants.size) return toast('Marca al menos un destino.'); e.target.disabled = true;
        const attrs = {}; S.fields.forEach(f => attrs[f.key] = f.options ? P.attrs[f.key] : Number(P.attrs[f.key]));
        const { error } = await sb.from('swaps').insert({ user_id: S.session.user.id, sector_id: SECTOR, dept_code: P.dept, zone: P.zone, attrs, wants: [...P.wants] });
        if (error) { err(error); e.target.disabled = false; return; } toast('Permuta publicada.'); location.hash = '#inicio'; setTimeout(resumePending, 300); } }, 'Publicar'))); };
  step1();
}

async function panel() {
  if (!S.session) return gate('Entra para ver tu panel.');
  app.replaceChildren(h('h1', {}, 'Mi panel'), h('p', { class: 'hint' }, 'Cargando…')); await loadMine();
  const { data: reqs, error } = await sb.rpc('my_requests'); if (error) return err(error);
  const p = S.profile || {};
  const mineEl = m => { const box = h('div', { class: 'box' }), left = Math.max(0, Math.ceil((new Date(m.expires_at) - Date.now()) / 864e5));
    box.append(h('h3', {}, dname(m.dept_code)), ...summary(m.attrs, m.zone).filter(Boolean), h('p', {}, 'Busca: ' + m.wants.map(dname).join(', ')),
      h('p', { class: 'hint' }, m.status === 'hidden' ? 'En revisión por reportes.' : `Vence en ${left} días.`));
    const res = h('div'); box.append(h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm', onclick: async () => { const { data, error } = await sb.rpc('matches_for', { p_id: m.id }); if (error) return err(error); res.replaceChildren(...(data.length ? data.map(card) : [h('p', { class: 'hint' }, 'Aún no hay coincidencias de dos lados. Te avisamos cuando abras la app.')])); } }, 'Ver coincidencias'),
      h('button', { class: 'btn ghost sm', onclick: async () => { const { error } = await sb.rpc('renew_swap', { p_id: m.id }); error ? err(error) : (toast('Renovada por 60 días.'), panel()); } }, 'Renovar'),
      h('button', { class: 'btn sm', onclick: async () => { const { error } = await sb.from('swaps').update({ status: 'closed' }).eq('id', m.id); error ? err(error) : (toast('Marcada como permutada.'), panel()); } }, 'Ya permuté')), res); return box; };
  const reqEl = r => { const box = h('div', { class: 'box' }, h('p', {}, h('span', { class: 'av', bg: r.color }, r.alias.slice(-2)), ' ', h('strong', {}, r.alias)), h('p', {}, `${dname(r.dept_code)}, ${r.attrs.subject}, ${r.attrs.level}`));
    if (r.status === 'pending' && r.direction === 'received') box.append(h('div', { class: 'row' }, h('button', { class: 'btn ghost sm', onclick: async () => { const { error } = await sb.rpc('respond_request', { p_id: r.id, p_accept: false }); error ? err(error) : panel(); } }, 'Rechazar'),
      h('button', { class: 'btn sm', onclick: () => modal(close => { const cf = contactFields(); return [h('h2', {}, 'Aceptar solicitud'), h('p', { class: 'warn' }, 'Se mostrarán los contactos de ambos.'), ...cf.nodes,
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => close('no') }, 'Cancelar'), h('button', { class: 'btn', onclick: async () => { const { error } = await sb.rpc('respond_request', { p_id: r.id, p_accept: true, ...cf.get() }); if (error) return err(error); close('ok'); panel(); } }, 'Aceptar y compartir'))]; }) }, 'Aceptar')));
    else if (r.status === 'accepted') box.append(h('button', { class: 'btn sm', onclick: () => showContact(r.id) }, 'Ver contacto'));
    else box.append(h('p', { class: 'hint' }, r.status === 'pending' ? 'Esperando respuesta.' : 'No disponible.')); return box; };
  const rec = reqs.filter(r => r.direction === 'received'), sent = reqs.filter(r => r.direction === 'sent');
  app.replaceChildren(h('h1', {}, 'Mi panel'), h('div', { class: 'box' }, h('p', {}, h('span', { class: 'av', bg: p.color }, (p.alias || '?').slice(-2)), ' ', h('strong', {}, p.alias || ''), ' ', h('span', { class: 'hint' }, 'Cuenta verificada con Google. Nadie ve tu nombre ni tu correo.'))),
    h('h2', {}, 'Mis permutas'), ...(S.mine.length ? S.mine.map(mineEl) : [h('p', { class: 'hint' }, 'Aún no publicas ninguna.'), h('a', { class: 'btn', href: '#publicar' }, 'Publicar mi permuta')]),
    h('h2', {}, `Solicitudes recibidas (${rec.length})`), ...(rec.length ? rec.map(reqEl) : [h('p', { class: 'hint' }, 'Todavía no recibes solicitudes.')]),
    h('h2', {}, `Solicitudes enviadas (${sent.length})`), ...(sent.length ? sent.map(reqEl) : [h('p', { class: 'hint' }, 'No enviaste solicitudes.')]));
}
async function showContact(id) {
  const { data, error } = await sb.rpc('get_contact', { p_id: id }); if (error || !data?.length) return err(error || { message: 'No hay datos.' });
  const c = data[0], href = c.channel === 'email' ? 'mailto:' + c.value : 'https://wa.me/' + c.value.replace(/\D/g, '');
  modal(close => { const reason = h('select', {}, h('option', { value: 'dinero' }, 'Me pidió dinero'), h('option', { value: 'falsa' }, 'Parece falsa o engañosa'), h('option', { value: 'otro' }, 'Otro motivo'));
    return [h('h2', {}, c.alias), h('p', {}, c.channel === 'email' ? 'Correo' : 'WhatsApp'), h('a', { class: 'btn', href, target: '_blank', rel: 'noopener' }, c.value),
      h('p', { class: 'warn' }, 'Nunca pagues por una permuta.'),
      h('details', {}, h('summary', {}, 'Reportar a esta persona'), reason, h('button', { class: 'btn danger sm', onclick: async () => { const { error } = await sb.rpc('report_user', { p_req: id, p_reason: reason.value }); if (error) return err(error); toast('Reporte enviado.'); close('ok'); } }, 'Enviar reporte')),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => close('ok') }, 'Cerrar'))]; });
}
const safety = () => app.replaceChildren(h('h1', {}, 'Cómo permutar con seguridad'), h('ol', {}, ...[
  'Mira las permutas sin cuenta. Para pedir contacto, entra con Google y publica la tuya.',
  'Tu contacto solo se comparte cuando ambos aceptan. Nunca lo publiques en otro lugar de la plataforma.',
  'Nunca pagues dinero por una permuta. Si te lo piden, repórtalo desde la pantalla de contacto.',
  'Cuando termines, toca "Ya permuté" para retirar tu publicación.'].map(t => h('li', {}, t))),
  h('p', { class: 'hint' }, 'Esta plataforma es un tablón de anuncios: no verifica identidad, no interviene en los acuerdos y no garantiza ninguna publicación.'));

const terms = () => app.replaceChildren(h('h1', {}, 'Condiciones de uso'), h('p', { class: 'warn' }, 'Borrador pendiente de revisión legal.'), h('ol', {}, ...[
  'Permutas BO es un tablón de anuncios para el magisterio boliviano. Solo cruza información.',
  'La plataforma no verifica identidad ni garantiza que una publicación sea cierta.',
  'No publiques datos personales. Tu contacto se comparte únicamente si tú aceptas.',
  'Los acuerdos se hacen en privado entre las dos partes. La plataforma no interviene ni responde por ellos.',
  'Nunca pagues dinero por una permuta. Puedes reportar a quien te lo pida.',
  'Podemos ocultar publicaciones y bloquear cuentas ante reportes o abusos.'].map(t => h('li', {}, t))));
const routes = { inicio: home, publicar: publish, panel, seguridad: safety, condiciones: terms };
const route = () => { header(); (routes[location.hash.slice(1) || 'inicio'] || home)(); scrollTo(0, 0); };
async function boot() { await Promise.all([loadProfile(), loadMine()]); route(); resumePending(); }
let dip; const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function offerInstall() { if (standalone || localStorage.getItem('inst_off')) return;
  const close = h('button', { class: 'noticex', 'aria-label': 'Cerrar', onclick: () => { localStorage.setItem('inst_off', '1'); $('#install').replaceChildren(); } }, ic('x'));
  const inApp = /FBAN|FBAV|Instagram|WhatsApp|Line/i.test(navigator.userAgent);
  const body = ios ? [h('p', {}, inApp ? 'Abre este enlace en Safari para poder instalar la app.' : 'Para instalar: toca el botón Compartir de Safari y luego "Añadir a pantalla de inicio".')]
    : dip ? [h('p', {}, 'Instala la app: entra más rápido y úsala sin señal.'), h('button', { class: 'btn sm', onclick: async () => { dip.prompt(); await dip.userChoice; $('#install').replaceChildren(); } }, 'Instalar')] : null;
  if (body) $('#install').replaceChildren(h('div', { class: 'box' }, h('h3', {}, 'Instala la app'), ...body, h('div', { class: 'row' }, close))); }
addEventListener('beforeinstallprompt', e => { e.preventDefault(); dip = e; setTimeout(offerInstall, 8000); });
addEventListener('hashchange', route);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => { await loadCatalog(); const { data } = await withTimeout(sb.auth.getSession(), 6000).catch(() => ({ data: { session: null } })); S.session = data.session; notice();
  sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') { const was = !!S.session; S.session = s; if (was !== !!s) boot(); } });
  await boot(); if (ios) offerInstall(); })();
