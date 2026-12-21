import { Component, OnInit, ChangeDetectionStrategy, Injector } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { ContactService } from '../../../core/services/api/contact.service';
import { CategoryService } from '../../../core/services/api/category.service';
import { Title } from '@angular/platform-browser';
import { ReCaptchaV3Service } from 'ng-recaptcha';
import { firstValueFrom, timeout } from 'rxjs';

@Component({
  selector: 'app-contact',
  templateUrl: './contact.component.html',
  styleUrls: ['./contact.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContactComponent implements OnInit {
  contactForm: UntypedFormGroup;
  error: string | undefined;
  success: string | undefined;
  sending = false;
  picturebackground: any;

  constructor(
    private fb: UntypedFormBuilder,
    private contactService: ContactService,
    private categoryService: CategoryService,
    private docTitle: Title,
    private injector: Injector
  ) {
    this.contactForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      name: ['', Validators.required],
      message: ['', [Validators.required, Validators.maxLength(2000)]],
      tel: ['', [Validators.required, Validators.pattern('[0-9]+')]],
    });
  }

  ngOnInit(): void {
    this.getBackground();
    this.docTitle.setTitle('Contactez-nous | Creatoke');
  }

  async getBackground() {
    this.categoryService.getBackgroundImg().then((r) => {
      this.picturebackground = r.data[0]?.picture;
    });
  }

  // Créer le service charge le script de Google : on attend que le visiteur utilise le formulaire.
  loadCaptcha(): ReCaptchaV3Service {
    return this.injector.get(ReCaptchaV3Service);
  }

  async onSubmit() {
    if (this.sending) return;
    this.error = '';
    this.sending = true;
    try {
      // Sans réponse (script bloqué par une extension, réseau coupé), on n'attend pas indéfiniment.
      const captcha = await firstValueFrom(
        this.loadCaptcha().execute('contact').pipe(timeout(15_000))
      ).catch(() => {
        throw new Error('INVALID_CAPTCHA');
      });
      await this.contactService.sendEmail({ ...this.contactForm.value, captcha });
      this.success = 'Merci, votre message a été envoyé.';
      this.contactForm.reset();
    } catch (err: any) {
      const code = err?.response?.data?.error ?? err?.message;
      this.error =
        code === 'INVALID_CAPTCHA'
          ? "La vérification anti-spam n'a pas abouti. Réessayez, ou écrivez-nous à contact@creatoke.fr."
          : "Une erreur s'est produite.";
      this.success = '';
    } finally {
      this.sending = false;
    }
  }
}
