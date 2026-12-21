// Constant classes
import {
  AfterViewInit,
  Component,
  ElementRef,
  HostBinding,
  Input,
  NgZone,
  OnDestroy,
  OnInit,
  QueryList,
  TemplateRef,
  ViewChild,
  ViewChildren,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Subscription } from 'rxjs';

// NPM modules
import Swiper from 'swiper';
import { A11y, Autoplay, Pagination, Scrollbar } from 'swiper/modules';
import type { SwiperOptions } from 'swiper/types';

@Component({
  selector: 'app-carousel',
  templateUrl: './carousel.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CarouselComponent implements OnInit, AfterViewInit, OnDestroy {
  // Element class
  @HostBinding('class') @Input() classes = '';

  // Elements handed to Swiper
  @ViewChild('container', { static: true }) container!: ElementRef<HTMLElement>;
  @ViewChild('paginationEl') paginationEl?: ElementRef<HTMLElement>;
  @ViewChild('scrollbarEl') scrollbarEl?: ElementRef<HTMLElement>;
  @ViewChildren('slide') slideElements!: QueryList<ElementRef<HTMLElement>>;

  // Slide template from parent
  @Input() slideTemplate: TemplateRef<any> | undefined;

  // Slide data from parent
  @Input() slideData: any;

  // Inputs to configure swiper options
  @Input() slides: number = 1;
  @Input() speed: number = 500;
  @Input() autoplay: boolean = true;
  @Input() pagination: boolean = false;
  @Input() navigation: boolean = false;
  @Input() scrollbar: boolean = false;

  options: SwiperOptions = {};

  private swiper?: Swiper;
  private slidesSubscription?: Subscription;

  constructor(private zone: NgZone) {}

  ngOnInit(): void {
    this.classes = 'swiper-carousel ' + this.classes;
  }

  ngAfterViewInit(): void {
    this.carouselOptions();
    this.refresh();
    this.slidesSubscription = this.slideElements.changes.subscribe(() => this.refresh());
  }

  ngOnDestroy(): void {
    this.slidesSubscription?.unsubscribe();
    this.swiper?.destroy();
  }

  /**
   * Les slides arrivent après la réponse de l'API : Swiper démarre à leur
   * affichage, puis se recalcule si la liste change.
   */
  private refresh(): void {
    if (this.slideElements.length === 0) return;

    // Hors d'Angular : le défilement automatique ne doit pas relancer la détection de changements.
    this.zone.runOutsideAngular(() => {
      if (this.swiper) {
        this.swiper.update();
        return;
      }
      this.swiper = new Swiper(this.container.nativeElement, {
        modules: [A11y, Autoplay, Pagination, Scrollbar],
        ...this.options,
      });
    });
  }

  /**
   * Configure carousel options
   */
  carouselOptions(): void {
    const desktopSpace = 24;
    const mobileSpace = 16;

    // Set responsive slide
    let tablet = 1;
    let mobile = 2;

    if (this.slides === 1) {
      tablet = mobile = 1;
    } else {
      if (this.slides > 1 && this.slides < 5) {
        tablet = 2;
        mobile = 1;
      } else if (this.slides >= 5) {
        tablet = 3;
        // La troisième vignette dépasse : on voit que la liste se fait glisser
        mobile = 2.25;
      }
    }

    // Swiper options
    this.options = {
      speed: this.speed,
      slidesPerView: mobile,
      slidesPerGroup: Math.floor(mobile),
      spaceBetween: mobileSpace,
      // Marge après la dernière vignette, la liste allant jusqu'au bord de l'écran
      slidesOffsetAfter: 12,

      breakpoints: {
        576: {
          slidesPerView: tablet,
          slidesPerGroup: tablet,
          slidesOffsetAfter: 0,
        },
        1200: {
          slidesPerView: this.slides,
          slidesPerGroup: this.slides,
          spaceBetween: desktopSpace,
          slidesOffsetAfter: 0,
        },
      },
    };

    if (this.autoplay) {
      this.options.autoplay = {
        delay: 5000,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      };
    }

    if (this.pagination) {
      this.options.pagination = { clickable: true, el: this.paginationEl?.nativeElement };
    }

    if (this.scrollbar) {
      this.options.scrollbar = { draggable: true, el: this.scrollbarEl?.nativeElement };
    }
  }

  /**
   * Carousel button events
   */
  slideNext(): void {
    this.swiper?.slideNext(this.speed);
  }

  slidePrev(): void {
    this.swiper?.slidePrev(this.speed);
  }
}
