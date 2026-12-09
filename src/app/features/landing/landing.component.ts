import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { RevealDirective } from '../../core/directives/reveal.directive';
import { ScrollService } from '../../core/services/scroll.service';
import { DiagnosticFormComponent } from './diagnostic-form/diagnostic-form.component';
import { DoorDemoComponent } from './door-demo/door-demo.component';
import { CountUpDirective } from './fx/count-up.directive';
import { SpotlightDirective } from './fx/spotlight.directive';

/**
 * Door Desk landing page (property managers, 150+ doors).
 * Lives at /new for now; it is meant to replace the home page.
 * Section ids `inicio`, `faq` and `contacto` match the ones the navbar/footer already use.
 */
@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateModule, RevealDirective, DiagnosticFormComponent, DoorDemoComponent, CountUpDirective, SpotlightDirective],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.scss',
})
export class LandingComponent implements OnInit, OnDestroy {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly translate = inject(TranslateService);
  private readonly doc = inject(DOCUMENT);
  readonly scroll = inject(ScrollService);

  readonly pains = ['I1', 'I2', 'I3'];
  readonly jobs = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'];
  readonly built = ['I1', 'I2', 'I3'];
  readonly ddStack = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
  readonly customStack = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7'];
  readonly faqs = ['I1', 'I2', 'I3', 'I4', 'I5'];

  // Weekly email (same /api/newsletter endpoint as the footer)
  email = '';
  hp = ''; // honeypot — must stay empty
  readonly subscribed = signal(false);
  readonly invalid = signal(false);
  readonly subError = signal(false);
  readonly sending = signal(false);

  privacyPath(): string { return this.translate.currentLang === 'es' ? '/privacidad' : '/privacy'; }
  termsPath(): string { return this.translate.currentLang === 'es' ? '/terminos' : '/terms'; }

  ngOnInit(): void {
    this.translate.get('LANDING.META_TITLE').subscribe((t: string) => this.title.setTitle(t));
    // While this lives at /new it duplicates the future home: keep it out of search results.
    this.meta.updateTag({ name: 'robots', content: 'noindex, follow' });
    // Lifts the back-to-top button and chat bubble above the mobile sticky CTA (see styles.scss).
    this.doc.body.classList.add('has-sticky-cta');
  }

  ngOnDestroy(): void {
    this.meta.removeTag("name='robots'");
    this.doc.body.classList.remove('has-sticky-cta');
  }

  go(id: string): void { this.scroll.scrollToId(id); }

  async subscribe(): Promise<void> {
    if (this.hp.trim()) { this.subscribed.set(true); return; }
    const v = this.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { this.invalid.set(true); this.subError.set(false); return; }
    this.invalid.set(false); this.subError.set(false); this.sending.set(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: v, hp: this.hp }),
      });
      const data = await res.json().catch(() => ({} as Record<string, unknown>));
      this.sending.set(false);
      if (!res.ok || !data['ok']) { this.subError.set(true); return; }
      this.subscribed.set(true); this.email = '';
    } catch {
      this.sending.set(false); this.subError.set(true);
    }
  }
}
