// Keep StPageFlip's corner constraints and release animation. Its canvas is
// the stationary page. During a fold, composite the two cached page images
// above it instead of rasterizing several full-screen layers every frame.
export function createFoldLayers(root, pageFlip) {
  const renderer = pageFlip.getRender();
  const style = document.createElement('style');
  style.textContent = `
    .fold, .reveal, .edge, .fold canvas, .reveal canvas {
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
  const sheet = layer(root, 'fold');
  const inner = layer(sheet, 'edge');
  const reveal = layer(root, 'reveal');
  const outer = layer(reveal, 'edge');
  let face, next, extent, forward;
  const translate = (x, y) => `translate3d(${x}px,${y}px,0)`;
  const rotate = angle => `rotate(${angle}rad)`;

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
    // A rotated overflow rectangle acts as a half-plane on the far side
    // of the crease. The inverse transform keeps the next page stationary.
    extent = Math.ceil(Math.hypot(pageWidth, height)) + 2;
    reveal.style.width = extent + 'px';
    reveal.style.height = extent * 2 + 'px';
    inner.style.height = reveal.style.height;
    next = pages.getPage(index + 1).image;
    next.style.width = pageWidth + 'px';
    next.style.height = height + 'px';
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
    reveal.style.transform = crease;
    if (reveal.hidden) reveal.hidden = false;
    next.style.transform = translate(0, extent) + rotate(-angle / 2) + translate(-x, -y);
    const progress = calc.getFlippingProgress() / 100;
    const spread = pageWidth * .75 * progress / 64;
    outer.style.transform = `scaleX(${spread})`;
    inner.style.transform = rotate(-angle) + translate(-p.x, -p.y) + crease + `scaleX(${-.75 * spread})`;
    outer.style.opacity = inner.style.opacity = 1 - progress;
  }
  return { begin, update, hide };
}
