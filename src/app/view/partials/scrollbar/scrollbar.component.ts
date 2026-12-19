// Angular
import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
  ChangeDetectionStrategy,
} from '@angular/core';

// NPM modules
import PerfectScrollbar from 'perfect-scrollbar';

/**
 * Zone défilante avec une barre fine (perfect-scrollbar).
 *   <perfect-scrollbar class="sidebar-body">…</perfect-scrollbar>
 */
@Component({
  // Nom conservé de l'ancienne bibliothèque : les styles du site s'appuient dessus.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'perfect-scrollbar',
  template: `<div #container class="ps">
    <div #content class="ps-content"><ng-content></ng-content></div>
  </div>`,
  styleUrls: ['./scrollbar.component.scss'],
  // Les styles doivent atteindre le DOM créé par perfect-scrollbar.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ScrollbarComponent implements AfterViewInit, OnDestroy {
  @ViewChild('container', { static: true }) container!: ElementRef<HTMLElement>;
  @ViewChild('content', { static: true }) content!: ElementRef<HTMLElement>;

  private scrollbar?: PerfectScrollbar;
  private observer?: ResizeObserver;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    // Hors d'Angular : le défilement ne doit pas relancer la détection de changements.
    this.zone.runOutsideAngular(() => {
      this.scrollbar = new PerfectScrollbar(this.container.nativeElement, {
        wheelSpeed: 2,
        suppressScrollX: true,
        swipeEasing: true,
        wheelPropagation: false,
        minScrollbarLength: 40,
        // Tolère l'arrondi d'un pixel : sans cela, la barre s'affiche alors que tout tient à l'écran
        scrollYMarginOffset: 1,
      });

      // Barre recalculée quand la zone ou son contenu change de taille
      this.observer = new ResizeObserver(() => this.scrollbar?.update());
      this.observer.observe(this.container.nativeElement);
      this.observer.observe(this.content.nativeElement);
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.scrollbar?.destroy();
  }
}
