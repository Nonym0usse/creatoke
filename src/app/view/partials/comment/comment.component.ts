// Angular
import { Component, Input, OnChanges, ChangeDetectionStrategy } from '@angular/core';
import {
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
} from '@angular/forms';
import { CommentService } from '../../../core/services/api/comment.service';
import { CaptchaService } from '../../../core/services/global/captcha.service';
import { NotifyService } from '../../../core/services/global/notify.service';
import { checkResponse, unwrap } from '../../../core/utils/check-response';
import { parseCommentDate } from '../../../core/utils/comment-date';

interface PublicComment {
  id: string;
  name: string;
  initial: string;
  rating: number;
  comment: string;
  time: number;
  date: string;
}

// Avis affichés d'abord (« Voir les … avis » montre le reste)
const FIRST_COMMENTS = 5;

@Component({
  selector: 'app-comment',
  templateUrl: './comment.component.html',
  styleUrls: ['./comment.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CommentComponent implements OnChanges {
  // Chanson affichée
  @Input() data: any | undefined;

  readonly stars = [1, 2, 3, 4, 5];
  readonly labels = ['Décevant', 'Moyen', 'Bien', 'Très bien', 'Excellent'];

  comments: PublicComment[] = [];
  average = ''; // « 4,5 », vide sans note
  shown = FIRST_COMMENTS;
  loaded = false;
  loadError = false;

  hovered = 0; // étoile survolée
  sending = false;
  private songId = '';

  // Holds form
  form!: UntypedFormGroup;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private commentService: CommentService,
    private notify: NotifyService,
    public captcha: CaptchaService
  ) {
    this.buildForm();
  }

  ngOnChanges(): void {
    const id = String(this.data?.id ?? '');
    if (id === this.songId) return;
    this.songId = id;
    this.comments = [];
    this.average = '';
    this.shown = FIRST_COMMENTS;
    this.loaded = false;
    this.form.reset();
    if (id) this.load();
  }

  private async load(): Promise<void> {
    const id = this.songId;
    let rows: any[] | null = null;
    try {
      rows = checkResponse(await this.commentService.listComment(id)).data ?? [];
    } catch (e) {
      console.error(e);
    }
    if (id !== this.songId) return; // une autre chanson a été ouverte entre-temps
    this.loaded = true;
    this.loadError = !rows;
    if (!rows) return;

    this.comments = rows
      .map((c) => {
        const name = String(c.name ?? '').trim() || 'Anonyme';
        const time = parseCommentDate(c.created_at);
        return {
          id: c.id,
          name,
          initial: [...name][0].toUpperCase(),
          rating: Math.min(5, Math.max(0, Math.round(Number(c.ratings) || 0))),
          comment: c.comment ?? '',
          time,
          date: time
            ? new Date(time).toLocaleDateString('fr-FR', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })
            : '',
        };
      })
      .sort((a, b) => b.time - a.time);

    const rated = this.comments.filter((c) => c.rating);
    this.average = rated.length
      ? (rated.reduce((sum, c) => sum + c.rating, 0) / rated.length).toLocaleString('fr-FR', {
          maximumFractionDigits: 1,
        })
      : '';
  }

  /** Erreur à montrer : champ quitté sans être bien rempli, ou envoi tenté */
  invalid(name: string): boolean {
    const control = this.form.get(name);
    return !!control && control.invalid && control.touched;
  }

  /**
   * Build comment form
   */
  buildForm(): void {
    this.form = this.formBuilder.group({
      ratings: new UntypedFormControl('', [Validators.required]),
      email: new UntypedFormControl('', [
        Validators.required,
        Validators.email,
        Validators.maxLength(40),
      ]),
      name: new UntypedFormControl('', [Validators.required, Validators.maxLength(40)]),
      comment: new UntypedFormControl('', [Validators.required, Validators.maxLength(1000)]),
      created_at: new UntypedFormControl(''),
      music_id: new UntypedFormControl(''),
    });
  }

  async createComment(): Promise<void> {
    if (this.sending) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.form.patchValue({ created_at: this.getCurrentFormattedDate(), music_id: this.data.id });
    this.sending = true;
    try {
      const captcha = await this.captcha.getToken('comment');
      await unwrap(this.commentService.createComment({ ...this.form.value, captcha }));
      this.notify.success('Merci ! Votre commentaire a été publié.');
      this.form.reset();
      await this.load();
    } catch (e) {
      console.error(e);
      // Le texte reste dans le formulaire
      this.notify.error(
        this.captcha.isCaptchaError(e)
          ? "La vérification anti-spam n'a pas abouti. Merci de réessayer."
          : "Votre commentaire n'a pas pu être publié. Merci de réessayer."
      );
    } finally {
      this.sending = false;
    }
  }

  getCurrentFormattedDate() {
    const now = new Date();

    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0'); // Month is zero-based
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');

    return `${day}-${month}-${year} ${hours}:${minutes}`;
  }
}
