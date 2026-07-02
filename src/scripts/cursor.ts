const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isTouch = window.matchMedia('(pointer: coarse)').matches;

if (!prefersReducedMotion && !isTouch) {
  const dot = document.getElementById('cursor-dot');
  const ring = document.getElementById('cursor-ring');

  let mouseX = 0;
  let mouseY = 0;
  let dotX = 0;
  let dotY = 0;
  let ringX = 0;
  let ringY = 0;

  const animate = () => {
    dotX += (mouseX - dotX) * 0.2;
    dotY += (mouseY - dotY) * 0.2;
    ringX += (mouseX - ringX) * 0.08;
    ringY += (mouseY - ringY) * 0.08;

    if (dot) {
      dot.style.transform = `translate(${dotX}px, ${dotY}px) translate(-50%, -50%)`;
    }
    if (ring) {
      ring.style.transform = `translate(${ringX}px, ${ringY}px) translate(-50%, -50%)`;
    }

    requestAnimationFrame(animate);
  };

  let hasMoved = false;
  document.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!hasMoved) {
      dotX = mouseX;
      dotY = mouseY;
      ringX = mouseX;
      ringY = mouseY;
      hasMoved = true;
      if (dot) dot.style.opacity = '1';
      if (ring) ring.style.opacity = '0.6';
    }
  });

  const interactiveElements = 'a, button, [role="button"], .magnetic, input, textarea, select';

  document.addEventListener('mouseover', (e) => {
    const target = e.target ? (e.target as Element).closest(interactiveElements) : null;
    if (target && ring) {
      ring.style.transform += ' scale(1.7)';
      ring.style.opacity = '0.4';
    }
  });

  document.addEventListener('mouseout', (e) => {
    const target = e.target ? (e.target as Element).closest(interactiveElements) : null;
    if (target && ring) {
      ring.style.transform = ring.style.transform.replace(' scale(1.7)', '');
      ring.style.opacity = '1';
    }
  });

  animate();
}

document.querySelectorAll<HTMLElement>('.magnetic').forEach((btn) => {
  if (prefersReducedMotion || isTouch) return;

  btn.addEventListener('mousemove', (e: MouseEvent) => {
    const rect = btn.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;

    btn.style.transform = `translate(${x * 0.18}px, ${y * 0.1}px)`;
  });

  btn.addEventListener('mouseleave', () => {
    btn.style.transition = 'transform 550ms cubic-bezier(0.34, 1.56, 0.64, 1)';
    btn.style.transform = 'translate(0, 0)';
    setTimeout(() => {
      btn.style.transition = '';
    }, 550);
  });
});