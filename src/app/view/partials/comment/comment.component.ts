// Angular
import { Component, Input, OnInit, ChangeDetectionStrategy } from '@angular/core';
import {
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  Validators,
} from '@angular/forms';
import { CommentService } from '../../../core/services/api/comment.service';
import { NotifyService } from '../../../core/services/global/notify.service';

@Component({
  selector: 'app-comment',
  templateUrl: './comment.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CommentComponent implements OnInit {
  // Holds id from parent
  @Input() id: number | undefined;

  // Holds type for comment like {song, album, artist}
  @Input() data: any | undefined;

  @Input() music: string | undefined;

  comments: any = [];
  // Holds form
  form!: UntypedFormGroup;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private commentService: CommentService,
    private notify: NotifyService
  ) {
    this.buildForm();
  }

  ngOnInit(): void {
    this.commentService.listComment(this.data?.id).then((data) => (this.comments = data.data));
  }
  // Inside your component class
  getStarsArray(ratings: number): number[] {
    return Array.from({ length: ratings }, (_, index) => index + 1);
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
  createComment() {
    this.form.patchValue({ created_at: this.getCurrentFormattedDate(), music_id: this.data.id });
    this.commentService
      .createComment(this.form.value)
      .then(() => {
        this.notify.success('Merci ! Votre commentaire a été publié.');
        this.form.reset();
        // Recharge la liste pour afficher le nouveau commentaire.
        return this.commentService
          .listComment(this.data?.id)
          .then((data) => (this.comments = data.data));
      })
      .catch(() =>
        this.notify.error("Votre commentaire n'a pas pu être publié. Merci de réessayer.")
      );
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
