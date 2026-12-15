/* Bmax 2.0 v3.0.0 — Barra de telemetria de figurinhas (512×512 + tempo) e boot no painel local. */
(function initBmaxV3() {
  function fmtMs(ms) {
    const n = Number(ms || 0);
    if (!n) return '—';
    return n >= 1000 ? (n / 1000).toFixed(2).replace('.', ',') + ' s' : Math.round(n) + ' ms';
  }

  async function refresh() {
    try {
      const res = await fetch('/v3/telemetry', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const host = document.querySelector('main') || document.body;
      let bar = document.getElementById('v3-telemetry-bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'v3-telemetry-bar';
        bar.className = 'v3-telemetry-bar';
        host.prepend(bar);
      }
      const rows = Array.isArray(data.timings) ? data.timings : [];
      const total = rows.reduce((acc, r) => acc + (r.count || 0), 0);
      const weighted = total ? Math.round(rows.reduce((acc, r) => acc + (r.avg || 0) * (r.count || 0), 0) / total) : 0;
      const boot = data.startup || {};
      const okSteps = (boot.steps || []).filter(s => s.status === 'ok').length;
      const totalSteps = (boot.steps || []).length;
      bar.innerHTML = [
        `<div class="v3-kpi"><div class="v3-kpi-label">Versão &amp; Origem</div><div class="v3-kpi-val">v${data.version || '3.0.0'}</div><div class="v3-kpi-sub">${data.repo || 'andreiby1245-del/attbot'}</div></div>`,
        `<div class="v3-kpi"><div class="v3-kpi-label">Tempo Médio · Figurinha</div><div class="v3-kpi-val">${fmtMs(weighted)}</div><div class="v3-kpi-sub">${total} gerada(s) · padrão 512×512</div></div>`,
        `<div class="v3-kpi"><div class="v3-kpi-label">Rotinas de Boot</div><div class="v3-kpi-val">${okSteps}/${totalSteps || 5} OK</div><div class="v3-kpi-sub">Boot em ${fmtMs(boot.totalMs || 0)}</div></div>`,
        `<div class="v3-kpi"><div class="v3-kpi-label">Sessão WhatsApp</div><div class="v3-kpi-val">Protegida</div><div class="v3-kpi-sub">Auto-import: ${data.autoUpdate ? 'Ativo' : 'Manual'} · @todos: ${data.mentionAll ? 'Sim' : 'Não'}</div></div>`,
      ].join('');
    } catch {}
  }

  setTimeout(refresh, 400);
  setInterval(refresh, 15000);
})();
