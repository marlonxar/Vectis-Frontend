import { Directive, ElementRef, HostListener, inject } from '@angular/core';

/**
 * Feeds the pointer position into --mx / --my so a card can draw a soft glow that
 * follows the cursor (see `.spot` in landing.component.scss). Pure CSS does the rest.
 */
@Directive({ selector: '[appSpotlight]', standalone: true, host: { class: 'spot' } })
export class SpotlightDirective {
  private readonly el = inject(ElementRef<HTMLElement>);

  @HostListener('pointermove', ['$event'])
  move(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    const host: HTMLElement = this.el.nativeElement;
    const r = host.getBoundingClientRect();
    host.style.setProperty('--mx', `${e.clientX - r.left}px`);
    host.style.setProperty('--my', `${e.clientY - r.top}px`);
  }
}
