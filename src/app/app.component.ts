// Angular
import { AfterViewInit, Component, ChangeDetectionStrategy } from '@angular/core';
import { Subscription } from 'rxjs';

// Services
import { LoaderService } from './core/services/design/loader.service';
import { SeoService } from './core/services/global/seo.service';
import { ListenCounterService } from './core/services/global/listen-counter.service';
import { VisitService } from './core/services/global/visit.service';

// Constant classes
import { Constant } from './core/constants/constant';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AppComponent implements AfterViewInit {
  constant = Constant;
  // Theme subscription
  themeSubscription: Subscription | undefined;

  constructor(
    private loaderService: LoaderService,
    seoService: SeoService,
    private visitService: VisitService,
    private listenCounter: ListenCounterService
  ) {
    this.loaderService.startLoading();
    seoService.init();
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      this.loaderService.stopLoading();
    }, 200);
    // Compteur de visites (un signal par chargement, sans cookie)
    this.visitService.ping();
    this.listenCounter.start();
  }
}
