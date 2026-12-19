import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { CommentService } from '../../../core/services/api/comment.service';
import { CategoryService } from '../../../core/services/api/category.service';
import { SongService } from '../../../core/services/api/song.service';
import { NotifyService } from '../../../core/services/global/notify.service';
import { checkResponse } from '../../../core/utils/check-response';

interface CommentRow {
  id: string;
  musicId: string;
  name: string;
  email: string;
  text: string;
  rating: number; // 0 = sans note
  date: number; // 0 = date inconnue
  dateLabel: string;
  song?: { title: string; category: string; slug: string; image?: string };
  search: string;
}

type Sort = 'recent' | 'low' | 'high';

// Recherche sans tenir compte des accents ni des majuscules
const normalize = (text: string) =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// Les commentaires sont enregistrés avec une date « 19-12-2026 14:05 »
const parseDate = (value: string): number => {
  const m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(value);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0)).getTime() : 0;
};

// Commentaires des visiteurs (page /comments, administrateurs)
@Component({
  selector: 'app-comments-admin',
  templateUrl: './comments-admin.component.html',
  styleUrls: ['./comments-admin.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class CommentsAdminComponent implements OnInit {
  readonly stars = [1, 2, 3, 4, 5];
  picturebackground: any;
  loading = true;
  failed = false;
  songsLoaded = false;
  deleting = '';

  rows: CommentRow[] = [];
  query = '';
  ratingFilter = 0;
  sort: Sort = 'recent';

  // Recalculés par refresh() quand la liste, la recherche, le filtre ou le tri change
  visible: CommentRow[] = [];
  bars: { rating: number; count: number; percent: number }[] = [];
  averageLabel = '–';
  roundedAverage = 0;

  private songs = new Map<string, any>();

  constructor(
    private commentService: CommentService,
    private categoryService: CategoryService,
    private songService: SongService,
    private title: Title,
    private notify: NotifyService
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Créatoke | Gestion des commentaires');
    this.categoryService.getBackgroundImg().then((r) => {
      this.picturebackground = r.data[0]?.picture;
    });
    this.loadSongs();
    this.load();
  }

  async load(force = false) {
    this.loading = true;
    this.failed = false;
    try {
      const { data } = checkResponse(await this.commentService.getAllComments({ force }));
      this.rows = (Array.isArray(data) ? data : []).map((c: any) => this.toRow(c));
    } catch {
      this.failed = true;
    }
    this.loading = false;
    this.refresh();
  }

  // Sans les chansons, les commentaires restent lisibles : on n'affiche pas d'erreur.
  private async loadSongs() {
    try {
      const response = await this.songService.getAllSongs();
      if (!Array.isArray(response?.data)) return;
      this.songs = new Map(response.data.map((s: any) => [String(s.id), s]));
      this.songsLoaded = true;
      this.rows.forEach((row) => this.attachSong(row));
      this.refresh();
    } catch {
      this.songsLoaded = false;
    }
  }

  private toRow(c: any): CommentRow {
    const raw = String(c.created_at ?? '');
    const date = parseDate(raw);
    const row: CommentRow = {
      id: String(c.id),
      musicId: String(c.music_id ?? ''),
      name: String(c.name ?? '').trim() || 'Anonyme',
      email: String(c.email ?? '').trim(),
      text: String(c.comment ?? '').trim(),
      rating: Math.min(5, Math.max(0, Math.round(Number(c.ratings) || 0))),
      date,
      dateLabel: date
        ? new Date(date).toLocaleDateString('fr-FR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })
        : raw,
      search: '',
    };
    this.attachSong(row);
    return row;
  }

  private attachSong(row: CommentRow) {
    row.song = this.songs.get(row.musicId);
    row.search = normalize(`${row.name} ${row.email} ${row.text} ${row.song?.title ?? ''}`);
  }

  private refresh() {
    const rated = this.rows.filter((r) => r.rating);
    const average = rated.reduce((sum, r) => sum + r.rating, 0) / (rated.length || 1);
    this.roundedAverage = Math.round(average);
    this.averageLabel = rated.length
      ? average.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
      : '–';
    this.bars = [5, 4, 3, 2, 1].map((rating) => {
      const count = rated.filter((r) => r.rating === rating).length;
      return { rating, count, percent: rated.length ? (count / rated.length) * 100 : 0 };
    });

    const words = normalize(this.query).split(/\s+/).filter(Boolean);
    this.visible = this.rows
      .filter((r) => !this.ratingFilter || r.rating === this.ratingFilter)
      .filter((r) => words.every((w) => r.search.includes(w)))
      .sort((a, b) => this.compare(a, b));
  }

  // Les commentaires sans note vont à la fin quand on trie par note
  private compare(a: CommentRow, b: CommentRow): number {
    if (this.sort !== 'recent' && a.rating !== b.rating) {
      if (!a.rating || !b.rating) return a.rating ? -1 : 1;
      return this.sort === 'low' ? a.rating - b.rating : b.rating - a.rating;
    }
    return b.date - a.date;
  }

  setQuery(value: string) {
    this.query = value;
    this.refresh();
  }

  setSort(value: string) {
    this.sort = value === 'low' || value === 'high' ? value : 'recent';
    this.refresh();
  }

  toggleRating(rating: number) {
    this.ratingFilter = this.ratingFilter === rating ? 0 : rating;
    this.refresh();
  }

  reset() {
    this.query = '';
    this.ratingFilter = 0;
    this.refresh();
  }

  async delete(row: CommentRow) {
    const ok = await this.notify.confirm({
      title: `Supprimer le commentaire de ${row.name} ?`,
      message: 'Il disparaîtra du site. Cette action est définitive.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    this.deleting = row.id;
    try {
      checkResponse(await this.commentService.deleteComment(row.id));
    } catch {
      this.notify.error("Le commentaire n'a pas pu être supprimé. Réessayez dans un instant.");
      return;
    } finally {
      this.deleting = '';
    }
    this.rows = this.rows.filter((r) => r.id !== row.id);
    // Plus rien à montrer pour la note filtrée : on revient à la liste complète
    if (this.ratingFilter && !this.rows.some((r) => r.rating === this.ratingFilter))
      this.ratingFilter = 0;
    this.refresh();
    this.notify.success('Le commentaire a été supprimé.');
  }
}
