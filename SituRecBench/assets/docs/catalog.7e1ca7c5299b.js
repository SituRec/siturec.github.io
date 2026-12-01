
(() => {
  const search = document.getElementById('search');
  const cards = Array.from(document.querySelectorAll('.catalog-card'));
  const subgroups = Array.from(document.querySelectorAll('.catalog-subgroup'));
  const sections = Array.from(document.querySelectorAll('.catalog-section'));
  const count = document.getElementById('catalog-result-count');
  const clear = document.getElementById('catalog-clear');
  const empty = document.getElementById('catalog-empty');
  const searchableCards = cards.map(card => [card, (card.dataset.text || '').toLowerCase()]);
  function applySearch() {
    if (!search) return;
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const keys = new Set();
    let shown = 0;
    for (const [card, text] of searchableCards) {
      card.hidden = !terms.every(term => text.includes(term));
      if (!card.hidden) { shown++; keys.add(card.dataset.productKey); }
    }
    for (const group of [...subgroups, ...sections]) {
      group.hidden = !group.querySelector('.catalog-card:not([hidden])');
    }
    count.textContent = `${keys.size} ${terms.length ? 'matching ' : ''}product${keys.size === 1 ? '' : 's'}` + (shown !== keys.size ? ` · ${shown} display cards` : '');
    empty.hidden = shown !== 0;
    clear.hidden = terms.length === 0;
    document.dispatchEvent(new Event('catalog:filtered'));
  }
  search?.addEventListener('input', applySearch);
  function resetSearch() { if (search) { search.value = ''; applySearch(); } }
  clear?.addEventListener('click', () => { resetSearch(); search.focus(); });
  search?.addEventListener('keydown', event => {
    if (event.key === 'Escape' && search.value) { event.preventDefault(); resetSearch(); }
  });
  document.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('.catalog-tools a[href^="#"], .catalog-map-key a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    const target = hash && document.getElementById(hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (target.closest('[hidden]')) resetSearch();
    if (target.tagName === 'DETAILS') target.open = true;
    const ancestorDetails = target.closest('details');
    if (ancestorDetails) ancestorDetails.open = true;
    requestAnimationFrame(() => {
      const nav = document.querySelector('.top-nav');
      const stickyNav = nav && window.getComputedStyle(nav).position === 'sticky';
      const offset = stickyNav ? Math.max(0, nav.getBoundingClientRect().bottom) + 20 : 24;
      window.scrollTo({top:target.getBoundingClientRect().top + window.scrollY - offset, behavior:'auto'});
      history.pushState(null, '', hash);
      target.setAttribute('tabindex', '-1');
      target.focus({preventScroll:true});
    });
  });
  applySearch();
})();
