import { Directive, ElementRef, Input, OnDestroy, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * Counts the numbers inside an element up from 0 when it scrolls into view (once).
 * "$44,400/yr" → $0 … $44,400/yr. Prefixes/suffixes and thousands separators are kept.
 *
 * It only rewrites the existing text nodes while animating and puts the original text
 * back at the end, so the prerendered HTML, translations and language switches stay intact.
 */
@Directive({ selector: '[appCountUp]', standalone: true })
export class CountUpDirective implements OnInit, OnDestroy {
  /** Animation length (ms). */
  @Input() countMs = 1400;
  /** Wait before starting (ms), e.g. to line up with a reveal. */
  @Input() countDelay = 0;

  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private io?: IntersectionObserver;
  private raf = 0;
  private timer?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    if (!this.isBrowser || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    this.io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      this.io?.disconnect();
      this.timer = setTimeout(() => this.run(), this.countDelay);
    }, { threshold: 0.4 });
    this.io.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.io?.disconnect();
    if (this.timer) clearTimeout(this.timer);
    if (this.isBrowser && this.raf) cancelAnimationFrame(this.raf); // not defined on the server
  }

  private run(): void {
    const el: HTMLElement = this.host.nativeElement;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes: { node: Text; original: string }[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (/\d/.test(n.nodeValue ?? '')) nodes.push({ node: n as Text, original: n.nodeValue! });
    }
    if (!nodes.length) return;

    const start = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / this.countMs);
      for (const { node, original } of nodes) {
        node.nodeValue = t >= 1 ? original : original.replace(/\d[\d,]*/g, (m) => {
          const target = Number(m.replace(/,/g, ''));
          const v = Math.round(target * ease(t));
          return m.includes(',') ? v.toLocaleString('en-US') : String(v);
        });
      }
      if (t < 1) this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }
}
