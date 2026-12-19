import { Component, HostListener, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { CategoryService } from '../../../core/services/api/category.service';
import { Title } from '@angular/platform-browser';
import { NotifyService } from '../../../core/services/global/notify.service';
import { unwrap } from '../../../core/utils/check-response';

@Component({
  selector: 'app-editext',
  templateUrl: './editext.component.html',
  styleUrls: ['./editext.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class EditextComponent implements OnInit {
  editor = '';
  touched = false; // l'éditeur a été utilisé
  loading = true;
  loadError = false;
  saving = false;
  picturebackground: any;

  private id = '';
  private saved = ''; // texte en ligne

  constructor(
    private categoryService: CategoryService,
    private title: Title,
    private notify: NotifyService
  ) {}

  ngOnInit(): void {
    this.title.setTitle("Créatoke | Texte d'accueil");
    this.load();
    this.getBackground();
  }

  get changed(): boolean {
    return this.editor !== this.saved;
  }

  get empty(): boolean {
    return !this.editor.replace(/<[^>]*>|&nbsp;/g, '').trim();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.loadError = false;
    try {
      const { data } = await unwrap(this.categoryService.getLastText({ force: true }));
      // Sans la liste attendue, enregistrer remplacerait le texte en ligne par un éditeur vide
      if (!Array.isArray(data)) throw new Error('Réponse inattendue');
      this.id = data[0]?.id ?? '';
      this.editor = this.saved = data[0]?.text ?? '';
      this.touched = false;
    } catch (e) {
      console.error(e);
      this.loadError = true;
    } finally {
      this.loading = false;
    }
  }

  onTextChange(text: string): void {
    this.editor = text;
    if (!this.touched) this.saved = text;
  }

  cancel(): void {
    this.editor = this.saved;
  }

  async onSubmit(): Promise<void> {
    if (!this.changed || this.empty || this.saving) return;
    const text = this.editor;
    this.saving = true;
    try {
      await unwrap(this.categoryService.modifyText({ id: this.id, text }));
      this.saved = text;
      this.notify.success("Le texte de l'accueil est enregistré.");
    } catch (e) {
      console.error(e);
      this.notify.error("Le texte n'a pas pu être enregistré. Réessayez dans un instant.");
    } finally {
      this.saving = false;
    }
  }

  // Fermer ou recharger la page avec un texte non enregistré : le navigateur demande confirmation
  @HostListener('window:beforeunload', ['$event'])
  warnBeforeLeaving(event: BeforeUnloadEvent): void {
    if (this.changed) event.preventDefault();
  }

  getBackground(): void {
    this.categoryService.getBackgroundImg().then((r) => {
      this.picturebackground = r.data?.[0]?.picture;
    });
  }
}
