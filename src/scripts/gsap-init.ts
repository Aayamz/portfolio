import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const lenis = new Lenis({
  duration: 1.2,
  easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
  smoothWheel: !prefersReducedMotion,
  touchMultiplier: 2,
} as any);

lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => {
  lenis.raf(time * 1000);
});
gsap.ticker.lagSmoothing(0);

if (prefersReducedMotion) {
  lenis.stop();
}

function initScrollAnimations() {
  document.querySelectorAll('[data-reveal="words"]').forEach((el) => {
    const split = SplitText.create(el, { type: 'words', wordsClass: 'split-word' });
    gsap.from(split.words, {
      y: 40,
      opacity: 0,
      duration: 0.8,
      ease: 'power3.out',
      stagger: 0.06,
      scrollTrigger: {
        trigger: el,
        start: 'top 85%',
        toggleActions: 'play none none reverse',
      },
    });
  });

  document.querySelectorAll('[data-reveal="chars"]').forEach((el) => {
    const split = SplitText.create(el, { type: 'chars', charsClass: 'split-char' });
    gsap.from(split.chars, {
      y: 30,
      opacity: 0,
      duration: 0.5,
      ease: 'power3.out',
      stagger: 0.02,
      scrollTrigger: {
        trigger: el,
        start: 'top 85%',
        toggleActions: 'play none none reverse',
      },
    });
  });

  document.querySelectorAll('[data-animate-group]').forEach((group) => {
    const items = group.querySelectorAll('[data-animate="fadeup"]');
    if (items.length) {
      gsap.fromTo(
        items,
        { y: 40, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.7,
          ease: 'power3.out',
          stagger: 0.08,
          scrollTrigger: {
            trigger: group,
            start: 'top 85%',
            toggleActions: 'play none none reverse',
          },
        }
      );
    }
  });

  document.querySelectorAll<HTMLElement>('.skill-bar-fill[data-width]').forEach((bar) => {
    const targetWidth = parseFloat(bar.dataset.width || '0');
    gsap.fromTo(
      bar,
      { width: '0%' },
      {
        width: `${targetWidth}%`,
        duration: 1.2,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: bar,
          start: 'top 85%',
          toggleActions: 'play none none reverse',
        },
      }
    );
  });

  document.querySelectorAll<HTMLElement>('[data-counter]').forEach((counter) => {
    const target = parseFloat(counter.dataset.counter || '0');
    const suffix = counter.dataset.suffix || '';
    const decimals = counter.dataset.decimals ? parseInt(counter.dataset.decimals) : 0;

    gsap.to(
      { val: 0 },
      {
        val: target,
        duration: 1.8,
        ease: 'power3.out',
        onUpdate: function (this: any) {
          const val = this.targets()[0].val;
          counter.textContent = val.toFixed(decimals) + suffix;
        },
        scrollTrigger: {
          trigger: counter,
          start: 'top 85%',
          toggleActions: 'play none none reverse',
        },
      }
    );
  });

  const auricAccent = document.querySelector('.auric-accent');
  if (auricAccent) {
    gsap.to(auricAccent, {
      backgroundPosition: '200% center',
      duration: 2.8,
      ease: 'none',
      repeat: -1,
    });
  }


}

function initNavScroll() {
  const nav = document.querySelector('nav');
  if (!nav) return;

  ScrollTrigger.create({
    trigger: 'body',
    start: '80px top',
    onEnter: () => nav.classList.add('scrolled'),
    onLeaveBack: () => nav.classList.remove('scrolled'),
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    initScrollAnimations();
    initNavScroll();
  });
} else {
  initScrollAnimations();
  initNavScroll();
}

export { lenis, gsap, ScrollTrigger, SplitText };