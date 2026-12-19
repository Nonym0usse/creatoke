// Angular
import { Component, ChangeDetectionStrategy } from '@angular/core';

// Constant classes
import { Constant } from './../../core/constants/constant';

@Component({
  selector: 'app-theme',
  templateUrl: './theme.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ThemeComponent {
  // Holds header views
  headerView = Constant.HEADER_VIEW;

  // Holds footer views
  footerView = Constant.FOOTER_VIEW;

  constructor() {}
}
