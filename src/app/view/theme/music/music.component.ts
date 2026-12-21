// music.component.ts
import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { distinctUntilChanged, map, takeUntil } from 'rxjs/operators';
import { SongService } from '../../../core/services/api/song.service';
import { CategoryService } from '../../../core/services/api/category.service';
import type { Song } from 'src/app/core/models/song.model';
import { SectionService, type Section } from '../../../core/services/api/section.service';
import { SeoService } from '../../../core/services/global/seo.service';
import { PlayerService } from '../../../core/services/design/player.service';
import { unwrap } from '../../../core/utils/check-response';

interface CategoryInfo {
  label: string;
  icon: string;
  description: string;
}

const DEFAULT_CATEGORY: CategoryInfo = {
  label: 'Musiques',
  icon: 'ri-music-2-line',
  description: '',
};

@Component({
  selector: 'app-music',
  templateUrl: './music.component.html',
  styleUrls: ['./music.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MusicComponent implements OnInit, OnDestroy {
  songs: Song[] = [];
  // Coups de cœur proposés quand la catégorie est vide
  suggestions: Song[] = [];
  title = '';
  picturebackground: string | null = null;

  // Catégorie affichée (en-tête) et autres catégories (tuiles en bas de page)
  category: CategoryInfo = DEFAULT_CATEGORY;
  categoryKey = '';
  // Autres rubriques (tuiles en bas de page), lues dans l'API (SectionService).
  otherCategories: (CategoryInfo & { key: string })[] = [];
  private sections: Section[] = [];

  // Filtre par titre / interprète (affiché au-delà de FILTER_THRESHOLD titres)
  filter = '';
  readonly FILTER_THRESHOLD = 6;

  loading = false;
  error = false;

  private destroy$ = new Subject<void>();

  constructor(
    private songService: SongService,
    private categoryService: CategoryService,
    private route: ActivatedRoute,
    private docTitle: Title,
    private sectionService: SectionService,
    private seo: SeoService,
    private playerService: PlayerService
  ) {}

  ngOnInit(): void {
    // background (1x)
    this.categoryService
      .getBackgroundImg()
      .then((r) => (this.picturebackground = r?.data?.[0]?.picture ?? null))
      .catch(() => (this.picturebackground = null));

    // rubriques : d'abord celles d'origine, puis celles de l'API
    this.sectionService.sections$.pipe(takeUntil(this.destroy$)).subscribe((sections) => {
      this.sections = sections;
      this.applySection();
    });

    // category -> fetch songs
    this.route.paramMap
      .pipe(
        map((pm) => (pm.get('category') ?? '').trim()),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe((category) => {
        this.loadCategory(category);
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get filteredSongs(): Song[] {
    const q = this.normalize(this.filter);
    if (!q) return this.songs;
    return this.songs.filter((s) =>
      this.normalize(`${s.title ?? ''} ${s.artist ?? ''}`).includes(q)
    );
  }

  // En-tête, titre de l'onglet et pastilles d'après la rubrique affichée.
  private applySection() {
    const section = this.sections.find((s) => s.slug === this.categoryKey);
    this.category = section
      ? { label: section.label, icon: section.icon, description: section.description }
      : DEFAULT_CATEGORY;
    this.title = this.category.label;
    this.docTitle.setTitle(`${this.category.label} | Creatoke`);
    const about = this.category.description;
    this.seo.setDescription(
      about &&
        `${this.category.label} sur Créatoké : ${about.charAt(0).toLowerCase()}${about.slice(1)}`
    );
    this.seo.setStructuredData(
      this.seo.breadcrumb({ name: this.category.label, path: `/song/${this.categoryKey}` })
    );
    this.otherCategories = this.sections
      .filter((s) => s.slug !== this.categoryKey)
      .map((s) => ({ key: s.slug, label: s.label, icon: s.icon, description: s.description }));
  }

  private normalize(text: string): string {
    return (text ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  async loadCategory(category: string) {
    this.loading = true;
    this.error = false;
    this.songs = [];
    this.suggestions = [];
    this.filter = '';
    this.categoryKey = category;
    this.applySection();

    let songs: Song[] = [];
    let suggestions: Song[] = [];
    let error = false;
    try {
      songs = (await unwrap(this.songService.getSongByCategory({ category }))).data ?? [];
    } catch (err) {
      console.error('getSongByCategory error:', err);
      error = true;
    }
    if (!songs.length && !error) {
      try {
        suggestions = (await unwrap(this.songService.highlightedSongs())).data ?? [];
      } catch (err) {
        console.error('highlightedSongs error:', err); // simple bonus : la page s'affiche sans
      }
    }
    // Une autre catégorie a été ouverte entre-temps : cette réponse ne compte plus
    if (category !== this.categoryKey) return;
    this.songs = songs;
    this.suggestions = suggestions.slice(0, 4);
    this.error = error;
    this.loading = false;
  }

  play(event: any, song: Song): void {
    this.playerService.songPlayPause(event, { ...song, url: song.url || song.creatoke });
  }
}
