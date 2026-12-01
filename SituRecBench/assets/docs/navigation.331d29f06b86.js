
(() => {
  const rail = document.querySelector('.floating-rail');
  if (!rail) return;
  const railHost = rail.closest('.section-nav');
  const sectionMenu = document.querySelector('.section-menu');
  const sectionSummary = sectionMenu && sectionMenu.querySelector('summary');
  const compact = window.matchMedia('(max-width: 1399px)');
  const syncRail = () => {
    if (!sectionMenu) return;
    const focused = document.activeElement;
    const hadRailFocus = rail.contains(focused);
    const hadSummaryFocus = focused === sectionSummary;
    sectionMenu.open = false;
    (compact.matches ? sectionMenu.querySelector('.section-menu-slot') : railHost).appendChild(rail);
    if (compact.matches && hadRailFocus) sectionSummary.focus();
    if (!compact.matches && (hadRailFocus || hadSummaryFocus)) {
      (rail.querySelector('[aria-current="location"]') || rail.querySelector('a'))?.focus();
    }
  };
  compact.addEventListener('change', syncRail);
  syncRail();
  if (sectionMenu) {
    sectionMenu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !sectionMenu.open) return;
      event.preventDefault();
      sectionMenu.open = false;
      sectionSummary.focus();
    });
    document.addEventListener('click', (event) => {
      if (sectionMenu.open && !sectionMenu.contains(event.target)) {
        const hadFocus = sectionMenu.contains(document.activeElement);
        sectionMenu.open = false;
        if (hadFocus) sectionSummary.focus({preventScroll:true});
      }
    });
  }
  const linksBox = rail.querySelector('.floating-rail-links');
  const slug = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);
  const profileGroups = Array.from(document.querySelectorAll('.shopping-goals-page .profile-group[data-nav-label]'));
  const promptRoles = Array.from(document.querySelectorAll('.prompt-roles > .prompt-role > .prompt-role-heading'));
  const headings = profileGroups.length ? profileGroups : promptRoles.length ? promptRoles : Array.from(document.querySelectorAll('main h1, main h2, main:not(.product-page-shell) h3[id]')).filter((node) => (node.textContent || '').trim() && !(node.tagName === 'H3' && node.closest('.actions-page')) && !node.closest('.reference-fold-body'));
  const seen = new Set();
  const items = headings.map((node, index) => {
    if (!node.id) {
      const base = slug(node.textContent) || `section-${index + 1}`;
      let id = base;
      let count = 2;
      while (document.getElementById(id) || seen.has(id)) id = `${base}-${count++}`;
      node.id = id;
    }
    seen.add(node.id);
    // Preserve existing title deep links without repeating the title in the chapter menu.
    if (node.tagName === 'H1') return null;
    const link = document.createElement('a');
    link.href = `#${node.id}`;
    link.textContent = (node.dataset.navLabel || node.textContent || '').trim().replace(/\s+/g, ' ');
    linksBox.appendChild(link);
    link.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (sectionMenu) sectionMenu.open = false;
      let ancestor = node.parentElement;
      while (ancestor) {
        if (ancestor.tagName === 'DETAILS') ancestor.open = true;
        ancestor = ancestor.parentElement;
      }
      const top = node.getBoundingClientRect().top + window.scrollY - topOffset();
      window.scrollTo({top:Math.max(0, top), behavior:'auto'});
      history.replaceState(null, '', `#${node.id}`);
      node.setAttribute('tabindex', '-1');
      node.focus({preventScroll:true});
      setActive();
    });
    return {node, link};
  }).filter(Boolean);
  if (!items.length) { (rail.closest('.section-nav') || rail).remove(); return; }
  const topOffset = () => 24;
  const setActive = () => {
    const offset = topOffset();
    const offsetValue = `${offset}px`;
    if (document.documentElement.style.getPropertyValue('--anchor-offset') !== offsetValue) {
      document.documentElement.style.setProperty('--anchor-offset', offsetValue);
    }
    const visible = items.filter((item) => {
      const hidden = Boolean(item.node.closest('[hidden]'));
      item.link.hidden = hidden;
      return !hidden && item.node.getClientRects().length > 0;
    });
    let active = visible[0];
    for (const item of visible) {
      if (item.node.getBoundingClientRect().top <= offset + 2) active = item;
    }
    if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) active = visible[visible.length - 1];
    items.forEach((item) => {
      item.link.classList.toggle('active', item === active);
      if (item === active) item.link.setAttribute('aria-current', 'location');
      else item.link.removeAttribute('aria-current');
    });
  };
  let pending = false;
  const queueActive = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; setActive(); });
  };
  document.addEventListener('scroll', queueActive, {passive:true});
  window.addEventListener('resize', queueActive);
  document.addEventListener('catalog:filtered', queueActive);
  document.querySelector('main') && new MutationObserver(queueActive).observe(document.querySelector('main'), {subtree:true, attributes:true, attributeFilter:['hidden']});
  setActive();
})();
(() => {
  if (!document.querySelector('.reference-page')) return;
  const revealHash = (hash = location.hash) => {
    let target;
    try { target = document.getElementById(decodeURIComponent(hash.slice(1))); }
    catch (_) { return; }
    if (!target || !target.closest('.reference-page')) return;
    let opened = false;
    for (let ancestor = target.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor.tagName === 'DETAILS' && !ancestor.open) {
        ancestor.open = true;
        opened = true;
      }
    }
    if (opened) window.scrollTo({top:Math.max(0, target.getBoundingClientRect().top + window.scrollY - 24), behavior:'auto'});
  };
  revealHash();
  window.addEventListener('hashchange', () => revealHash());
})();


(() => {
  document.querySelectorAll('.page-content details > summary').forEach((summary) => {
    const button = Array.from(summary.children).find((node) => node.classList.contains('disclosure-hint'));
    if (!button) return;
    const details = summary.parentElement;
    const label = Array.from(summary.childNodes).filter((node) => node !== button)
      .map((node) => node.textContent).join(' ').replace(/\s+/g, ' ').trim();
    const sync = () => {
      button.setAttribute('aria-expanded', String(details.open));
      button.setAttribute('aria-label', `${details.open ? 'Hide' : 'View'} ${label}`);
    };
    summary.addEventListener('click', (event) => {
      if (event.target.closest('a')) return;
      event.preventDefault();
      if (!button.contains(event.target)) return;
      details.open = !details.open;
      sync();
    });
    details.addEventListener('toggle', sync);
    sync();
  });
})();


(() => {
  const menu = document.querySelector('.docs-tree');
  const connection = navigator.connection;
  if (!menu || !/^https?:$/.test(location.protocol) || connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || '')) return;
  const allowed = new Set(Array.from(menu.querySelectorAll('a[href]'))
    .filter((link) => link.origin === location.origin && link.pathname !== location.pathname && !link.hasAttribute('download'))
    .map((link) => link.href));
  const nativePrerender = typeof HTMLScriptElement.supports === 'function' && HTMLScriptElement.supports('speculationrules');
  const prepared = new Set();
  let rule = null;
  let pending = null;
  let timer = null;
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    pending = null;
  };
  const prepare = (link) => {
    if (!allowed.has(link.href)) return;
    if (nativePrerender) {
      if (rule?.dataset.target === link.href) return;
      if (rule) rule.remove();
      rule = document.createElement('script');
      rule.type = 'speculationrules';
      rule.dataset.target = link.href;
      rule.textContent = JSON.stringify({prerender:[{urls:[link.href], eagerness:'immediate'}]});
      document.head.appendChild(rule);
    } else if (!prepared.has(link.href)) {
      prepared.add(link.href);
      const hint = document.createElement('link');
      hint.rel = 'prefetch';
      hint.href = link.href;
      hint.as = 'document';
      document.head.appendChild(hint);
    }
  };
  const target = (event) => event.target.closest('a[href]');
  menu.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const link = target(event);
    if (!link || !allowed.has(link.href) || pending === link) return;
    cancel();
    pending = link;
    timer = setTimeout(() => { prepare(link); cancel(); }, 120);
  }, {passive:true});
  menu.addEventListener('pointerout', (event) => {
    if (pending && !pending.contains(event.relatedTarget)) cancel();
  }, {passive:true});
  ['focusin', 'pointerdown'].forEach((name) => menu.addEventListener(name, (event) => {
    const link = target(event);
    if (link) { cancel(); prepare(link); }
  }, {passive:true}));
  window.addEventListener('pagehide', cancel);
})();
