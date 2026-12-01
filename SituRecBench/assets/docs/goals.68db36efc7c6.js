
(() => {
  const page = document.querySelector('.shopping-goals-page');
  const sampleData = document.querySelector('[data-goal-layout-samples]');
  const card = page && page.querySelector('.shopping_goal-card');
  if (!sampleData || !card) return;
  const samples = JSON.parse(sampleData.textContent);
  const context = document.createElement('canvas').getContext('2d');
  let ready = !document.fonts;
  let signature = '';
  let pending = false;
  const measure = () => {
    if (!ready) return;
    const heading = card.querySelector('.shopping_goal-heading');
    const title = heading.querySelector('.shopping_goal-text');
    const profile = page.querySelector('.profile-heading');
    const name = profile.querySelector('.profile-name');
    const headingStyle = getComputedStyle(heading);
    const profileStyle = getComputedStyle(profile);
    const titleWidth = heading.clientWidth - parseFloat(headingStyle.paddingRight);
    const profileWidth = profile.clientWidth - parseFloat(profileStyle.paddingRight)
      - profile.querySelector('.profile-number').getBoundingClientRect().width - parseFloat(profileStyle.columnGap);
    const next = `${titleWidth}|${profileWidth}`;
    if (signature === next) return;
    signature = next;
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.inert = true;
    probe.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;contain:layout style;';
    const nodes = [];
    const heights = {};
    const styles = {heading:getComputedStyle(title), profile:getComputedStyle(name)};
    Object.entries(samples).forEach(([slot, values]) => {
      const style = styles[slot];
      const width = slot === 'heading' ? titleWidth : profileWidth;
      heights[slot] = parseFloat(style.lineHeight);
      if (context) {
        context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      }
      values.forEach((value) => {
        if (context && !/[\r\n]/.test(value) && context.measureText(value).width + 8 <= width) return;
        const node = document.createElement('div');
        node.dataset.goalSlot = slot;
        node.textContent = value;
        Object.assign(node.style, {
          display:'block', boxSizing:'border-box', margin:'0', width:`${width}px`,
          font:style.font, lineHeight:style.lineHeight, letterSpacing:style.letterSpacing,
          fontVariationSettings:style.fontVariationSettings, whiteSpace:'normal', overflowWrap:'anywhere',
          padding:'0',
        });
        probe.append(node);
        nodes.push(node);
      });
    });
    if (nodes.length) document.body.append(probe);
    nodes.forEach((node) => {
      const slot = node.dataset.goalSlot;
      heights[slot] = Math.max(heights[slot] || 0, node.getBoundingClientRect().height);
    });
    probe.remove();
    Object.entries(heights).forEach(([slot, height]) => page.style.setProperty(`--goal-${slot}-height`, `${height}px`));
  };
  const queue = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; measure(); });
  };
  if (ready) measure();
  new ResizeObserver(queue).observe(page.querySelector('.profile-shopping-goals'));
  window.addEventListener('resize', queue);
  if (document.fonts) document.fonts.ready.then(() => { ready = true; signature = ''; queue(); });
})();
