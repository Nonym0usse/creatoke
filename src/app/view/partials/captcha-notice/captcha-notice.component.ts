import { Component } from '@angular/core';

/** Mention exigée par Google quand le badge reCAPTCHA est masqué (voir styles.scss) */
@Component({
  selector: 'app-captcha-notice',
  template: `
    Ce formulaire est protégé par reCAPTCHA. Les
    <a href="https://policies.google.com/privacy" target="_blank" rel="noopener"
      >règles de confidentialité</a
    >
    et les
    <a href="https://policies.google.com/terms" target="_blank" rel="noopener"
      >conditions d’utilisation</a
    >
    de Google s’appliquent.
  `,
  styles: `
    :host {
      display: block;
      font-size: 0.8rem;
      color: var(--cr-muted);
    }
    a {
      color: var(--cr-link);
    }
  `,
  standalone: false,
})
export class CaptchaNoticeComponent {}
