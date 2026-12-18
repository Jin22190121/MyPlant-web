/* =========================================================
   router.js — 주소의 # 뒷부분(예: #/status/2135-431-M-PP02)으로 화면 전환
   * 해시 방식이라 서버 없이 파일을 더블클릭해서 열어도 동작
   * 페이지 등록: MyPlant.core.router.register({ path, title, render, mount })
   ========================================================= */
(function (MP) {
  const routes = [];
  let current = null; // { page, cleanup }

  /** '/equipment/:id' 같은 패턴을 정규식으로 변환 */
  function compile(path) {
    const keys = [];
    const re = new RegExp('^' + path.replace(/:([\w]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    return { re, keys };
  }

  function match(hashPath) {
    for (const r of routes) {
      const m = hashPath.match(r.re);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { page: r.page, params };
      }
    }
    return null;
  }

  async function render() {
    const outlet = document.getElementById('page');
    const [pathPart, queryPart] = (location.hash.slice(1) || MP.config.defaultRoute).split('?');
    const found = match(pathPart);

    if (current && typeof current.cleanup === 'function') current.cleanup();
    current = null;

    if (!found) {
      outlet.innerHTML = `<div class="card"><h1>페이지를 찾을 수 없습니다</h1>
        <p class="text-muted">${MP.core.utils.esc(pathPart)}</p><a href="#${MP.config.defaultRoute}">처음으로</a></div>`;
      return;
    }

    const ctx = { params: found.params, query: Object.fromEntries(new URLSearchParams(queryPart || '')), path: pathPart };
    const page = found.page;
    document.title = `${page.title} · ${MP.config.appName}`;
    outlet.className = `page page-${page.id}`;
    outlet.innerHTML = '<p class="text-muted">불러오는 중…</p>';

    try {
      outlet.innerHTML = await page.render(ctx);
      const cleanup = page.mount ? page.mount(outlet, ctx) : null;
      current = { page, cleanup };
    } catch (err) {
      console.error(err);
      outlet.innerHTML = `<div class="card"><h1>화면을 그리는 중 오류가 발생했습니다</h1><pre>${MP.core.utils.esc(err.message)}</pre></div>`;
    }
    window.dispatchEvent(new CustomEvent('myplant:routechange', { detail: { path: pathPart } }));
  }

  MP.core.router = {
    register(page) {
      const { re, keys } = compile(page.path);
      routes.push({ page, re, keys });
      MP.pages[page.id] = page;
    },
    start() {
      window.addEventListener('hashchange', render);
      if (!location.hash) location.hash = MP.config.defaultRoute;
      else render();
    },
    go(path) { location.hash = path; },
    refresh: render,
  };
})(window.MyPlant);
