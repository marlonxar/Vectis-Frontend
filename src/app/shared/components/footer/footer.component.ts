import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Router, RouterLink } from '@angular/router';
import { ScrollService } from '../../../core/services/scroll.service';
import { isLandingUrl } from '../navbar/navbar.component';

const SITE_BASE = 'https://www.wearevectis.com';
function onChatbotHost(): boolean { try { return /(^|\.)aichatbot\./i.test(location.hostname); } catch { return false; } }

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, RouterLink],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
})
export class FooterComponent {
  private readonly scroll = inject(ScrollService);
  private readonly translate = inject(TranslateService);
  readonly isChatbot = onChatbotHost();

  privacyPath(): string { return this.translate.currentLang === 'en' ? '/privacy' : '/privacidad'; }
  termsPath(): string { return this.translate.currentLang === 'en' ? '/terms' : '/terminos'; }
  refoundsPath(): string { return this.translate.currentLang === 'en' ? '/refunds' : '/reembolsos'; }
  readonly year = new Date().getFullYear();
  readonly email = signal('');
  hp = ''; // honeypot — must stay empty
  readonly subscribed = signal(false);
  readonly invalid = signal(false);
  readonly subError = signal(false);
  readonly sending = signal(false);

  private readonly router = inject(Router);

  private readonly homeLinks = [
    { id: 'inicio', key: 'NAV.HOME' },
    { id: 'servicios', key: 'NAV.SERVICES' },
    { id: 'works', key: 'NAV.PORTFOLIO' },
    { id: 'nosotros', key: 'NAV.ABOUT' },
    { id: 'contacto', key: 'NAV.CONTACT' },
  ];

  /** Door Desk landing (/new). When it replaces the home, make these the default. */
  private readonly landingLinks = [
    { id: 'inicio', key: 'NAV.HOME' },
    { id: 'what', key: 'NAV.WHAT' },
    { id: 'offers', key: 'NAV.OFFERS' },
    { id: 'faq', key: 'NAV.FAQ' },
    { id: 'contacto', key: 'NAV.CTA_LANDING' },
  ];

  get navLinks() { return isLandingUrl(this.router.url) ? this.landingLinks : this.homeLinks; }

  go(id: string): void {
    if (this.isChatbot) { window.location.href = SITE_BASE + (id === 'inicio' ? '/' : '/#' + id); return; }
    this.scroll.scrollToId(id);
  }

  async subscribe(): Promise<void> {
    if (this.hp.trim()) { this.subscribed.set(true); return; } // honeypot
    const v = this.email().trim();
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
      this.subscribed.set(true); this.email.set('');
      setTimeout(() => this.subscribed.set(false), 6000);
    } catch {
      this.sending.set(false); this.subError.set(true);
    }
  }
}
