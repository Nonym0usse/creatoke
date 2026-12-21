// Angular
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';

// Modules
import { AppRoutingModule } from './app-routing.module';
import { PartialsModule } from './view/partials/partials.module';

// Default component
import { AppComponent } from './app.component';
import { RECAPTCHA_V3_SITE_KEY, RecaptchaV3Module } from 'ng-recaptcha';
import { NgxPayPalModule } from 'ngx-paypal';
import { LicenceComponent } from './view/theme/licence/licence.component';
import { CommentsAdminComponent } from './view/theme/comments-admin/comments-admin.component';
import { BackgroundimageComponent } from './view/theme/backgroundimage/backgroundimage.component';
import { LoaderComponent } from './view/partials/loader/loader.component';
import { PublishVideoComponent } from './view/theme/publish-video/publish-video.component';

@NgModule({
  declarations: [
    // Default component
    AppComponent,
    LoaderComponent,
    LicenceComponent,
    CommentsAdminComponent,
    BackgroundimageComponent,
    PublishVideoComponent,
  ],
  bootstrap: [AppComponent],
  imports: [
    // Angular
    BrowserModule,
    AppRoutingModule,
    RecaptchaV3Module,
    NgxPayPalModule,
    // Modules
    PartialsModule,
  ],
  providers: [
    {
      // Clé de site reCAPTCHA v3 (publique) ; la clé secrète est dans le .env de l'API
      provide: RECAPTCHA_V3_SITE_KEY,
      useValue: '6LcIUk0uAAAAAM5Uu8PEdwDut2sCIYl-U3J5Kr4_',
    },
    provideHttpClient(withXhr(), withInterceptorsFromDi()),
  ],
})
export class AppModule {}
