// Keep StPageFlip's corner constraints and release animation. Its canvas is
// the stationary page. During a fold, composite the two cached page images
// above it instead of rasterizing several full-screen layers every frame.
export function createFoldLayers(root, pageFlip) {
  const renderer = pageFlip.getRender();
  const style = document.createElement('style');
  style.textContent = `
    .fold, .reveal, .edge, .fold canvas, .reveal canvas, .staging canvas {
      position: absolute;
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
      transform-origin: 0 0;
      will-change: transform;
    }
    .fold { background: var(--paper); }
    .fold.back, .reveal { overflow: hidden; }
    .fold.back canvas { transform: translateX(100%) scaleX(-1); }
    .edge {
      width: 64px;
      background: linear-gradient(90deg, rgba(0,0,0,.32), transparent);
      will-change: transform, opacity;
    }
    .back .edge {
      background: linear-gradient(90deg, rgba(0,0,0,.26), rgba(0,0,0,.05) 10%, rgba(0,0,0,.17) 30%, transparent);
    }
    .front .edge { left: 100%; }
  `;
  root.append(style);
  function layer(parent, className) {
    const node = document.createElement('div');
    node.className = className;
    parent.append(node);
    return node;
  }
  const staging = layer(root, 'staging');
  const sheet = layer(root, 'fold');
  const inner = layer(sheet, 'edge');
  const reveal = layer(root, 'reveal');
  const outer = layer(reveal, 'edge');
  let face, next, extent, forward;
  const translate = (x, y) => `translate3d(${x}px,${y}px,0)`;
  const rotate = angle => `rotate(${angle}rad)`;

  // Chromium defers texture uploads on invisible canvases. Stage each
  // bitmap behind the opaque app, including the previous day for reversals.
  function prepare(rasters) {
    root.host.style.zIndex = '-1';
    pageFlip.getUI().getWrapper().style.visibility = 'visible';
    staging.style.visibility = 'visible';
    staging.replaceChildren(...rasters);
  }

  function activate() {
    staging.replaceChildren();
    staging.style.visibility = '';
    pageFlip.getUI().getWrapper().style.visibility = '';
    root.host.style.zIndex = '30';
  }

  function hide() {
    sheet.hidden = reveal.hidden = true;
    for (const image of [face?.image, next]) {
      image?.remove();
      image?.removeAttribute('style');
    }
    face = next = null;
  }
  hide();

  function begin(direction, index) {
    const pages = pageFlip.getPageCollection();
    const { pageWidth, height } = renderer.getRect();
    forward = direction > 0;
    face = pages.getPage(forward ? index : index - 1);
    sheet.className = forward ? 'fold back' : 'fold front';
    face.image.style.opacity = forward ? face.pageTurnBacksideStyle.opacity : 1;
    sheet.prepend(face.image);
    if (!forward) {
      inner.style.height = '100%';
      inner.style.transform = 'scaleX(.7)';
      return;
    }
    extent = Math.ceil(Math.hypot(pageWidth, height)) + 2;
    inner.style.height = outer.style.height = 2 * extent + 'px';
    next = pages.getPage(index + 1).image;
    reveal.prepend(next);
  }

  function update(calc) {
    const p = renderer.convertToGlobal(calc.getActiveCorner());
    const angle = calc.getAngle();
    const placement = translate(p.x, p.y) + rotate(angle);
    sheet.style.transform = placement;
    // Button turns can start after the renderer's tick. Keep the layers
    // hidden until their first valid transforms replace the last fold.
    if (sheet.hidden) sheet.hidden = false;
    if (!forward) {
      inner.style.opacity = Math.sin(Math.PI * calc.getFlippingProgress() / 100);
      return;
    }
    face.pageTurnBacksideDrawCount++;
    const { pageWidth, height } = renderer.getRect();
    const corner = calc.getPosition();
    const x = (pageWidth + corner.x) / 2;
    const y = ((calc.getCorner() === 'bottom' ? height : 0) + corner.y) / 2;
    // The crease bisects the fixed corner and its reflection. The folded
    // paper rotates twice as far as the crease itself.
    const crease = translate(x, y) + rotate(angle / 2) + translate(0, -extent);
    // Clip in viewport coordinates so the text underneath never rotates
    // through an intermediate texture or shifts by a fraction of a pixel.
    const dx = extent * Math.cos(angle / 2);
    const dy = extent * Math.sin(angle / 2);
    const point = (u, v) => `${x + u}px ${y + v}px`;
    const corners = [
      point(dy, -dx), point(-dy, dx),
      point(dx - dy, dx + dy), point(dx + dy, dy - dx)
    ];
    reveal.style.clipPath = `polygon(${corners.join(',')})`;
    if (reveal.hidden) reveal.hidden = false;
    const progress = calc.getFlippingProgress() / 100;
    const spread = pageWidth * .75 * progress / 64;
    outer.style.transform = crease + `scaleX(${spread})`;
    inner.style.transform = rotate(-angle) + translate(-p.x, -p.y) + crease + `scaleX(${-.75 * spread})`;
    outer.style.opacity = inner.style.opacity = 1 - progress;
  }
  return { prepare, activate, begin, update, hide };
}
