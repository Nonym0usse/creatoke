import { Injectable, Injector } from '@angular/core';
import { ReCaptchaV3Service } from 'ng-recaptcha';
import { firstValueFrom, timeout } from 'rxjs';

/** Protection anti-robots (reCAPTCHA v3) des formulaires publics, vérifiée par l'API. */
@Injectable({ providedIn: 'root' })
export class CaptchaService {
  constructor(private injector: Injector) {}

  // Créer le service charge le script de Google : à appeler quand le visiteur utilise le formulaire.
  load(): ReCaptchaV3Service {
    return this.injector.get(ReCaptchaV3Service);
  }

  /** Réponse à joindre à l'envoi (`captcha`) ; `action` doit être celle attendue par l'API. */
  async getToken(action: string): Promise<string> {
    try {
      // Sans réponse (script bloqué par une extension, réseau coupé), on n'attend pas indéfiniment.
      return await firstValueFrom(this.load().execute(action).pipe(timeout(15_000)));
    } catch {
      throw new Error('INVALID_CAPTCHA');
    }
  }

  /** Vrai si l'envoi a échoué à cause du captcha, côté Google ou refusé par l'API. */
  isCaptchaError(err: any): boolean {
    return (err?.response?.data?.error ?? err?.message) === 'INVALID_CAPTCHA';
  }
}
