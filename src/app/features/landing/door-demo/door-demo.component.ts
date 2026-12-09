import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy,
  PLATFORM_ID, inject, signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

/**
 * Hero demo: a 2 a.m. leak handled, played out as a looping animation.
 *
 * step  0  caption only            step  7  card appears, syncing
 * step  1  tenant typing…          step  8  "Work order created" ✓
 * step  2  tenant message          step  9  Priority row
 * step  3  Door Desk typing…       step 10  Plumber row
 * step  4  Door Desk reply         step 11  "You · Still asleep"
 * step  5  tenant typing…          then hold, fade out, restart
 * step  6  tenant thanks
 *
 * Every element is always in the DOM and keeps its space (no layout shift, crawlers and
 * screen readers get the full text). SSR and reduced-motion users get the final frame.
 */
const FINAL = 11;
/** How long each step stays on screen before the next one (ms). */
const HOLD: Record<number, number> = {
  0: 700, 1: 1300, 2: 900, 3: 1700, 4: 1200, 5: 1000, 6: 800,
  7: 1100, 8: 500, 9: 450, 10: 450, 11: 4200,
};
const FADE_MS = 500;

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

  readonly step = signal(FINAL);
  readonly fading = signal(false);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private io: IntersectionObserver | null = null;
  private visible = false;

  /** Bubble i (0-based): 'typing' on its typing step, 'on' once sent. */
  bubble(i: number): 'off' | 'typing' | 'on' {
    const s = this.step();
    const typingStep = i * 2 + 1;
    return s > typingStep ? 'on' : s === typingStep ? 'typing' : 'off';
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
    // Timers run outside Angular; the signals update the view on their own.
    this.zone.runOutsideAngular(() => {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (s < FINAL) {
          this.step.set(s + 1);
          this.schedule();
          return;
        }
        this.fading.set(true);
        this.timer = setTimeout(() => {
          this.timer = null;
          this.step.set(0);
          this.fading.set(false);
          this.schedule();
        }, FADE_MS);
      }, HOLD[s]);
    });
  }

  private clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
