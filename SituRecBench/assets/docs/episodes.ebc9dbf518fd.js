
(() => {
  const tabs = Array.from(document.querySelectorAll('[data-sample-tab]'));
  const selectEpisode = (tab, focus = false) => {
    document.getElementById(tab.dataset.sampleTab).hidden = false;
    tabs.forEach(item => {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      item.tabIndex = selected ? 0 : -1;
      document.getElementById(item.dataset.sampleTab).hidden = !selected;
    });
    if (focus) tab.focus({preventScroll:true});
    const panel = document.getElementById(tab.dataset.sampleTab);
    const offset = tab.closest('.sample-tabs').getBoundingClientRect().height + 16;
    const top = panel.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({top:Math.max(0,top), behavior:'auto'});
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectEpisode(tab));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault(); selectEpisode(tabs[next], true);
    });
  });
  document.querySelectorAll('[data-sample-episode]').forEach(episode => {
    const buttons = episode.querySelectorAll('[data-sample-role]');
    buttons.forEach(button => button.addEventListener('click', () => {
      const role = button.dataset.sampleRole;
      buttons.forEach(item => item.setAttribute('aria-pressed', String(item.dataset.sampleRole === role)));
      episode.querySelectorAll('[data-sample-images]').forEach(images => {
        images.hidden = images.dataset.sampleImages !== role;
      });
    }));
  });
})();
