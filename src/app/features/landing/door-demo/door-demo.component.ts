import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy,
  PLATFORM_ID, inject, signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

/**
 * Hero demo: a 2 a.m. leak handled, played out as a looping animation.
 *
 * step  0  phone buzzes            step  7  card appears, syncing
 * step  1  tenant typing…          step  8  "Work order created" ✓
 * step  2  tenant message          step  9  Priority row
 * step  3  Door Desk writes reply  step 10  Plumber row
 * step  4  reply sent              step 11  "You · Still asleep"
 * step  5  tenant typing…          then hold, fade out, restart
 * step  6  tenant thanks
 *
 * Every element is always in the DOM and keeps its space (no layout shift, crawlers and
 * screen readers get the full text). SSR and reduced-motion users get the final frame.
 */
const FINAL = 11;
/** How long each step stays on screen before the next one (ms). */
const HOLD: Record<number, number> = {
  0: 1300, 1: 1300, 2: 900, 3: 1700, 4: 1200, 5: 1000, 6: 800,
  7: 1100, 8: 500, 9: 450, 10: 450, 11: 4200,
};
/** Messages/app window leave the screen. */
const FADE_MS = 600;
/** Door Desk's reply streams in letter by letter: base delay + jitter, longer pause after punctuation. */
const CHAR_MS = 24, CHAR_JITTER_MS = 26, PUNCT_PAUSE_MS = 220, AFTER_WRITE_MS = 900;
const WRITE_STEP = 3;
/** Hidden pause while the steps reset (bubble/row transitions finish out of sight). */
const RESET_MS = 550;

@Component({
  selector: 'app-door-demo',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './door-demo.component.html',
  styleUrl: './door-demo.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoorDemoComponent implements AfterViewInit, OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly zone = inject(NgZone);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly translate = inject(TranslateService);

  readonly step = signal(FINAL);
  readonly fading = signal(false);
  /** True while the phone vibrates at the start of each round (only while on screen). */
  readonly buzzing = signal(false);
  /** Characters of Door Desk's reply shown so far; null = the whole text (SSR, finished, reduced motion). */
  readonly typed = signal<number | null>(null);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private io: IntersectionObserver | null = null;
  private visible = false;

  /** Bubble i (0-based): 'typing' (dots) or, for Door Desk's reply, 'writing' on its step; 'on' once sent. */
  bubble(i: number): 'off' | 'typing' | 'writing' | 'on' {
    const s = this.step();
    const typingStep = i * 2 + 1;
    if (s > typingStep) return 'on';
    if (s < typingStep) return 'off';
    return typingStep === WRITE_STEP ? 'writing' : 'typing';
  }

  /** The visible part of Door Desk's reply. */
  shown(text: string): string {
    const n = this.typed();
    return n === null ? text : text.slice(0, n);
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') return; // keep the final frame

    this.step.set(0);
    this.io = new IntersectionObserver(([e]) => {
      this.visible = e.isIntersecting;
      if (this.visible) this.schedule(); else this.clear();
    }, { threshold: 0.35 });
    this.io.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.clear();
    this.io?.disconnect();
  }

  /** Advance one step after the current step's hold time; loops while on screen. */
  private schedule(): void {
    if (this.timer || !this.visible) return;
    const s = this.step();
    this.buzzing.set(s === 0);
    if (s === WRITE_STEP) { this.zone.runOutsideAngular(() => this.write()); return; }
    // Timers run outside Angular; the signals update the view on their own.
    this.zone.runOutsideAngular(() => {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (s < FINAL) {
          this.step.set(s + 1);
          this.schedule();
          return;
        }
        // Loop: the messages drift up and out and the app window slides away (frames stay put),
        // the steps reset while everything is hidden, then the empty thread comes back.
        this.fading.set(true);
        this.timer = setTimeout(() => {
          this.step.set(0);
          this.timer = setTimeout(() => {
            this.timer = null;
            this.fading.set(false);
            this.schedule();
          }, RESET_MS);
        }, FADE_MS);
      }, HOLD[s]);
    });
  }

  /** Streams Door Desk's reply in, one character at a time (resumes where it left off). */
  private write(): void {
    const text: string = this.translate.instant('LANDING.DEMO.D1');
    const n = this.typed() ?? 0;
    if (n >= text.length) {
      this.typed.set(null);
      this.timer = setTimeout(() => {
        this.timer = null;
        this.step.set(WRITE_STEP + 1);
        this.schedule();
      }, AFTER_WRITE_MS);
      return;
    }
    this.typed.set(n + 1);
    const pause = /[.,!?¡¿]/.test(text[n]) ? PUNCT_PAUSE_MS : 0;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.visible) this.write();
    }, CHAR_MS + Math.random() * CHAR_JITTER_MS + pause);
  }

  private clear(): void {
    this.buzzing.set(false);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
