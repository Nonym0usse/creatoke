import {
  Component,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';

@Component({
  selector: 'app-modal',
  templateUrl: './modal.component.html',
  styleUrls: ['./modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ModalComponent {
  @Input() open = false;
  @Input() title = '';
  @Input() closeOnBackdrop = true;
  @Input() closeOnEsc = true;
  @Input() showCloseBtn = true;

  // footer (optionnel)
  @Input() showFooter = false;
  @Input() confirmText = 'Confirmer';
  @Input() cancelText = 'Annuler';
  @Input() loading = false;
  @Input() disableConfirm = false;

  // L'entrée « title » se retrouvait aussi en attribut HTML sur <app-modal> : le navigateur
  // l'affichait en infobulle grise au survol, par-dessus le titre. On retire l'attribut.
  @HostBinding('attr.title') readonly hostTitle = null;

  @Output() openChange = new EventEmitter<boolean>();
  @Output() closed = new EventEmitter<void>();
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  @HostListener('document:keydown.escape', ['$event'])
  onEsc(event: Event) {
    if (!this.open || !this.closeOnEsc) return;
    event.preventDefault();
    this.close();
  }

  close() {
    this.open = false;
    this.openChange.emit(false);
    this.closed.emit();
  }

  onBackdropClick() {
    if (!this.closeOnBackdrop) return;
    this.close();
  }

  onCancel() {
    this.cancelled.emit();
    this.close();
  }

  onConfirm() {
    this.confirmed.emit();
  }
}
