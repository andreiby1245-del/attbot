/* Bmax 2.0 v3.1.0 — Telemetria integrada + ações rápidas no painel local.
 * Injeta dentro de .content (antes de .head), usa /v3/telemetry e reaproveita
 * as rotas POST /update existentes (check/apply/rollback). Não altera IDs originais. */
(function initBmaxV31() {
  if (window.__bmaxV31) return;
  window.__bmaxV31 = true;

  function fmtMs(ms) {
    const n = Number(ms || 0);
    if (!n) return '—';
    return n >= 1000 ? (n / 1000).toFixed(2).replace('.', ',') + ' s' : Math.round(n) + ' ms';
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function toast(msg, isErr) {
    let el = document.getElementById('v31-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'v31-toast';
      document.body.appendChild(el);
    }
    el.className = isErr ? 'show err' : 'show';
    el.textContent = msg;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.className = ''; }, 3600);
  }

  function ensureShell() {
    let host = document.getElementById('v31-telemetry');
    if (host) return host;
    const content = document.querySelector('.content');
    host = document.createElement('div');
    host.id = 'v31-telemetry';
    host.innerHTML =
      '<div id="v31-update-banner"><span class="pulse"></span><span class="grow"></span><span class="v31-actions" style="margin:0"></span></div>' +
      '<div class="v31-kpis"></div>' +
      '<div class="v31-spark" style="display:none"><canvas width="440" height="88"></canvas><div class="meta"></div></div>' +
      '<div class="v31-actions">' +
      '<button class="v31-btn" data-act="check">↻ Verificar GitHub</button>' +
      '<button class="v31-btn pri" data-act="apply">⬇ Importar atualização</button>' +
      '<button class="v31-btn" data-act="rollback">↩ Desfazer última</button>' +
      '<button class="v31-btn" data-act="copy">⧉ Copiar /api/update</button>' +
      '</div>';
    if (content) {
      const head = content.querySelector('.head');
      if (head) content.insertBefore(host, head);
      else content.prepend(host);
    } else {
      document.body.prepend(host);
    }
    // Remove barra legada v3.0 se existir (evita duplicar no topo do body)
    const legacy = document.getElementById('v3-telemetry-bar');
    if (legacy && legacy !== host) legacy.remove();
    host.addEventListener('click', onAction);
    return host;
  }

  async function postUpdate(action) {
    const res = await fetch('/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || ('Falha ao executar ' + action));
    return json;
  }

  async function onAction(ev) {
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    try {
      if (act === 'copy') {
        const url = window.location.origin.replace(':3001', ':3000') + '/api/update';
        try { await navigator.clipboard.writeText(url); toast('URL copiada: ' + url); }
        catch { toast(url); }
        return;
      }
      btn.disabled = true;
      if (act === 'check') {
        const r = await postUpdate('check');
        const n = r?.update?.changed?.length || 0;
        toast(r?.update?.available ? `Atualização disponível: ${n} arquivo(s).` : 'Tudo em dia: bot igual à origem.');
      } else if (act === 'apply') {
        const r = await postUpdate('apply');
        const applied = r?.result?.applied || 0;
        toast(applied ? `Importados ${applied} arquivo(s)${r?.result?.restarting ? ' · religando sem novo QR…' : ' · hot-reload aplicado!'}` : 'Nada para importar.');
      } else if (act === 'rollback') {
        const r = await postUpdate('rollback');
        toast(`Backup restaurado (${r?.result?.restored || 0} arquivo(s)).`);
      }
      setTimeout(refresh, 800);
    } catch (e) {
      toast(String(e.message || e), true);
    } finally {
      btn.disabled = false;
    }
  }

  function drawSpark(canvas, points) {
    try {
      const ctx = canvas.getContext('2d');
      const W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      if (!points.length) return;
      const max = Math.max(...points, 1);
      const step = W / Math.max(1, points.length - 1);
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, 'rgba(182,237,133,0.5)');
      grad.addColorStop(1, 'rgba(182,237,133,0.02)');
      ctx.beginPath();
      points.forEach((v, i) => {
        const x = i * step;
        const y = H - 8 - (v / max) * (H - 18);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#b6ed85';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      points.forEach((v, i) => {
        const x = i * step;
        const y = H - 8 - (v / max) * (H - 18);
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#b6ed85';
        ctx.fill();
      });
    } catch {}
  }

  async function refresh() {
    let data = null;
    try {
      const res = await fetch('/v3/telemetry', { cache: 'no-store' });
      if (!res.ok) return;
      data = await res.json();
    } catch { return; }
    const host = ensureShell();
    const rows = Array.isArray(data.timings) ? data.timings : [];
    const recent = Array.isArray(data.recentTimings) ? data.recentTimings : [];
    const total = rows.reduce((a, r) => a + (r.count || 0), 0);
    const weighted = total ? Math.round(rows.reduce((a, r) => a + (r.avg || 0) * (r.count || 0), 0) / total) : 0;
    const boot = data.startup || {};
    const bootSteps = Array.isArray(boot.steps) ? boot.steps : [];
    const okSteps = bootSteps.filter(s => s.status === 'ok').length;
    const upd = data.update || {};
    const files = Array.isArray(upd.changed) ? upd.changed.length : 0;

    const kpis = host.querySelector('.v31-kpis');
    kpis.innerHTML = [
      `<div class="v31-kpi"><div class="v31-kpi-label">Versão &amp; Origem</div><div class="v31-kpi-val green">v${esc(data.version || '3.1.0')}</div><div class="v31-kpi-sub">${esc(data.repo || 'andreiby1245-del/attbot')} · ${esc(data.branch || 'main')}</div></div>`,
      `<div class="v31-kpi"><div class="v31-kpi-label">Tempo médio · Figurinha</div><div class="v31-kpi-val">${fmtMs(weighted)}</div><div class="v31-kpi-sub"><b>${total}</b> gerada(s) · 512×512</div></div>`,
      `<div class="v31-kpi"><div class="v31-kpi-label">Rotinas de boot</div><div class="v31-kpi-val ${okSteps === bootSteps.length && bootSteps.length ? 'green' : ''}">${okSteps}/${bootSteps.length || 12} OK</div><div class="v31-kpi-sub">Boot em <b>${fmtMs(boot.totalMs || 0)}</b></div></div>`,
      `<div class="v31-kpi"><div class="v31-kpi-label">Sessão WhatsApp</div><div class="v31-kpi-val green">Protegida</div><div class="v31-kpi-sub">Auto <b>${data.autoUpdate ? 'ligado' : 'manual'}</b> · @todos <b>${data.mentionAll ? 'sim' : 'não'}</b></div></div>`,
      `<div class="v31-kpi"><div class="v31-kpi-label">Atualização Git</div><div class="v31-kpi-val ${upd.available ? 'amber' : 'green'}">${upd.available ? files + ' novo(s)' : 'Em dia'}</div><div class="v31-kpi-sub">${esc(upd.remoteVersion ? 'remota v' + upd.remoteVersion : 'sem pendências')}</div></div>`,
      `<div class="v31-kpi"><div class="v31-kpi-label">Lembretes · Sons</div><div class="v31-kpi-val blue">${Number(data.remindersPending || 0)} pend.</div><div class="v31-kpi-sub"><b>${Number(data.memeSounds || 0)}</b> sons em cache</div></div>`,
    ].join('');

    const banner = host.querySelector('#v31-update-banner');
    if (upd.available) {
      banner.classList.add('show');
      banner.querySelector('.grow').innerHTML = `<strong>v${esc(upd.remoteVersion || '')} disponível</strong> — ${files} arquivo(s) · ${data.hotReloadOnly ? 'hot-reload sem cair' : 'via supervisor sem novo QR'}`;
      banner.querySelector('.v31-actions').innerHTML = '<button class="v31-btn pri" data-act="apply">Importar agora</button>';
    } else {
      banner.classList.remove('show');
    }

    const spark = host.querySelector('.v31-spark');
    if (recent.length >= 2) {
      spark.style.display = 'flex';
      const pts = recent.slice(0, 16).reverse().map(r => Number(r.ms || 0));
      drawSpark(spark.querySelector('canvas'), pts);
      const last = recent[0];
      spark.querySelector('.meta').innerHTML =
        `Última: <b>${esc(last.kind || '')}</b> em <b>${fmtMs(last.ms)}</b>${last.kb ? ` · ${last.kb} KB` : ''} · 512×512<br>` +
        `Média geral <b>${fmtMs(weighted)}</b> em ${total} figurinha(s)`;
    } else {
      spark.style.display = 'none';
    }
  }

  setTimeout(refresh, 350);
  setInterval(refresh, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
