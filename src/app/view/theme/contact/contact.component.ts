import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { ContactService } from '../../../core/services/api/contact.service';
import { CategoryService } from '../../../core/services/api/category.service';
import { Title } from '@angular/platform-browser';

@Component({
  selector: 'app-contact',
  templateUrl: './contact.component.html',
  styleUrls: ['./contact.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContactComponent implements OnInit {
  contactForm: UntypedFormGroup;
  recaptchaResponse: string = '';
  error: string | undefined;
  success: string | undefined;
  sending = false;
  picturebackground: any;

  constructor(
    private fb: UntypedFormBuilder,
    private contactService: ContactService,
    private categoryService: CategoryService,
    private docTitle: Title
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

  onSubmit() {
    if (this.sending) return;
    if (this.recaptchaResponse) {
      this.error = '';
      this.sending = true;
      this.contactService
        .sendEmail(this.contactForm.value)
        .then(() => {
          this.success = 'Merci, votre message a été envoyé.';
          this.contactForm.reset();
        })
        .catch(() => {
          this.error = "Une erreur s'est produite.";
          this.success = '';
        })
        .finally(() => (this.sending = false));
    } else {
      this.error = 'Merci de valider le captcha';
    }
  }
  // null quand le captcha expire : il faut alors le revalider
  resolved(captchaResponse: string | null) {
    this.recaptchaResponse = captchaResponse ?? '';
  }
}
