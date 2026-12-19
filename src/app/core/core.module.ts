// Angular
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';

// NPM modules
import { BaseChartDirective, provideCharts, withDefaultRegisterables } from 'ng2-charts';

// Directives
import { ValidationDirective } from './directives/validation.directive';
import { TabsDirective } from './directives/tabs.directive';


@NgModule({
  declarations: [
    ValidationDirective,
    TabsDirective
  ],
  imports: [
    CommonModule,
    BaseChartDirective
  ],
  exports: [
    // Angular
    FormsModule,
    ReactiveFormsModule,

    // NPM modules
    BaseChartDirective,

    // Directives
    ValidationDirective,
    TabsDirective
  ],
  providers: [provideCharts(withDefaultRegisterables())]
})
export class CoreModule { }
