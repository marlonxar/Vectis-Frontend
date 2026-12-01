import { Component, ElementRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';

interface DayCell { date: Date | null; disabled: boolean; }
interface Slot { label: string; iso: string; }

/** Answers are stored in English so the booking notes read the same whatever the visitor's language. */
const DOOR_OPTIONS = [
  { key: 'DOORS_LT150', value: 'Under 150' },
  { key: 'DOORS_150_200', value: '150 to 200' },
  { key: 'DOORS_201_400', value: '201 to 400' },
  { key: 'DOORS_GT400', value: 'More than 400' },
];

const US_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware',
  'District of Columbia', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas',
  'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi',
  'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York',
  'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island',
  'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington',
  'West Virginia', 'Wisconsin', 'Wyoming',
];
const OUTSIDE_USA = 'Outside the USA';

/**
 * Time-Leak Diagnostic booking: step 1 collects the lead details, step 2 picks a real
 * Cal.com slot (same /api/cal-slots + /api/cal-book endpoints as the contact wizard).
 */
@Component({
  selector: 'app-diagnostic-form',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, TranslateModule],
  templateUrl: './diagnostic-form.component.html',
  styleUrl: './diagnostic-form.component.scss',
})
export class DiagnosticFormComponent {
  private readonly translate = inject(TranslateService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly doorOptions = DOOR_OPTIONS;
  readonly states = US_STATES;
  readonly outsideUsa = OUTSIDE_USA;

  form = { name: '', phone: '', email: '', doors: '', state: '', consent: false };
  hp = ''; // honeypot — must stay empty

  readonly step = signal<1 | 2>(1);
  readonly invalid = signal(false);
  readonly dupEmail = signal(false);
  readonly sending = signal(false);
  readonly error = signal(false);
  readonly booked = signal(false);

  // ---- calendar ----
  readonly availability = signal<Record<string, Slot[]>>({});
  readonly loadingSlots = signal(false);
  readonly selectedDate = signal<Date | null>(null);
  readonly selectedSlot = signal<Slot | null>(null);
  private readonly today = new Date();
  readonly viewYear = signal(this.today.getFullYear());
  readonly viewMonth = signal(this.today.getMonth());

  private get locale(): string { return this.translate.currentLang === 'es' ? 'es-ES' : 'en-US'; }
  private get tz(): string {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
  }

  readonly monthLabel = computed(() =>
    new Date(this.viewYear(), this.viewMonth(), 1).toLocaleDateString(this.locale, { month: 'long', year: 'numeric' }));

  readonly weekDays = computed(() => {
    // Monday-first short names in the current language.
    const monday = new Date(2024, 0, 1);
    return Array.from({ length: 7 }, (_, i) =>
      new Date(monday.getFullYear(), 0, 1 + i).toLocaleDateString(this.locale, { weekday: 'short' }).slice(0, 2));
  });

  readonly calendar = computed<DayCell[]>(() => {
    const y = this.viewYear(), m = this.viewMonth();
    const avail = this.availability();
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const cells: DayCell[] = [];
    const startIdx = (new Date(y, m, 1).getDay() + 6) % 7;
    for (let i = 0; i < startIdx; i++) cells.push({ date: null, disabled: true });
    const days = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= days; d++) {
      const date = new Date(y, m, d);
      const slots = avail[this.dateKey(date)];
      cells.push({ date, disabled: date < midnight || !slots || slots.length === 0 });
    }
    return cells;
  });

  readonly slots = computed<Slot[]>(() => {
    const d = this.selectedDate();
    return d ? (this.availability()[this.dateKey(d)] ?? []) : [];
  });

  readonly canGoBack = computed(() => {
    const now = new Date();
    return this.viewYear() > now.getFullYear() || this.viewMonth() > now.getMonth();
  });

  privacyPath(): string { return this.translate.currentLang === 'es' ? '/privacidad' : '/privacy'; }

  // ---- step 1 ----
  private valid(): boolean {
    const f = this.form;
    return f.name.trim().length >= 2
      && (f.phone.match(/\d/g) || []).length >= 8
      && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())
      && !!f.doors && !!f.state;
  }

  toTimes(): void {
    if (!this.valid()) { this.invalid.set(true); return; }
    this.invalid.set(false);
    this.dupEmail.set(false);
    this.step.set(2);
    this.loadAvailability();
    this.scrollIntoView();
  }

  back(): void { this.step.set(1); this.error.set(false); this.scrollIntoView(); }

  // ---- step 2 ----
  prevMonth(): void {
    if (!this.canGoBack()) return;
    let m = this.viewMonth() - 1, y = this.viewYear();
    if (m < 0) { m = 11; y--; }
    this.viewMonth.set(m); this.viewYear.set(y); this.onMonthChange();
  }
  nextMonth(): void {
    let m = this.viewMonth() + 1, y = this.viewYear();
    if (m > 11) { m = 0; y++; }
    this.viewMonth.set(m); this.viewYear.set(y); this.onMonthChange();
  }
  private onMonthChange(): void { this.selectedDate.set(null); this.selectedSlot.set(null); this.loadAvailability(); }

  pickDate(c: DayCell): void { if (!c.disabled && c.date) { this.selectedDate.set(c.date); this.selectedSlot.set(null); } }
  isSelected(c: DayCell): boolean { return !!c.date && c.date.toDateString() === this.selectedDate()?.toDateString(); }

  /** True once a month's availability has loaded and it has no open days. */
  readonly noTimes = computed(() => !this.loadingSlots() && !this.slotsFailed()
    && !Object.values(this.availability()).some((s) => s?.length));
  readonly slotsFailed = signal(false);
  private autoAdvanced = false;

  private loadAvailability(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.slotsFailed.set(false);
    const y = this.viewYear(), m = this.viewMonth();
    const now = new Date();
    const monthStart = new Date(y, m, 1);
    const from = monthStart < now ? now : monthStart;
    const to = new Date(y, m + 1, 0, 23, 59, 59);
    this.loadingSlots.set(true);
    const url = `/api/cal-slots?start=${encodeURIComponent(from.toISOString())}`
      + `&end=${encodeURIComponent(to.toISOString())}&timeZone=${encodeURIComponent(this.tz)}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('slots'))))
      .then((data: Record<string, Slot[]>) => {
        this.availability.set(data || {});
        this.loadingSlots.set(false);
        // Late in the month there may be nothing left: jump to next month once.
        if (!this.autoAdvanced && this.noTimes()) { this.autoAdvanced = true; this.nextMonth(); }
      })
      .catch(() => { this.availability.set({}); this.slotsFailed.set(true); this.loadingSlots.set(false); });
  }

  async confirm(): Promise<void> {
    const slot = this.selectedSlot();
    if (!slot?.iso || this.sending()) return;
    if (this.hp.trim()) { this.booked.set(true); return; } // honeypot: pretend success
    this.error.set(false);
    this.sending.set(true);
    const f = this.form;
    try {
      const res = await fetch('/api/cal-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start: slot.iso,
          name: f.name.trim(),
          email: f.email.trim(),
          phone: f.phone.trim(),
          service: 'Time-Leak Diagnostic (Door Desk)',
          notes: [
            `Doors managed: ${f.doors}`,
            `Where they manage: ${f.state}`,
            `Call/text consent: ${f.consent ? 'yes' : 'no'}`,
          ].join('\n'),
          timeZone: this.tz,
          language: this.translate.currentLang === 'es' ? 'es' : 'en',
        }),
      });
      this.sending.set(false);
      if (res.status === 409) { this.dupEmail.set(true); this.step.set(1); this.scrollIntoView(); return; }
      if (!res.ok) { this.error.set(true); return; }
      this.booked.set(true);
      this.scrollIntoView();
    } catch {
      this.sending.set(false);
      this.error.set(true);
    }
  }

  bookedLabel(): string {
    const d = this.selectedDate();
    if (!d) return '';
    const day = d.toLocaleDateString(this.locale, { weekday: 'long', day: 'numeric', month: 'long' });
    return `${day}, ${this.selectedSlot()?.label ?? ''}`;
  }

  private scrollIntoView(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    setTimeout(() => (this.host.nativeElement as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  private dateKey(d: Date): string {
    return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;
  }
}
