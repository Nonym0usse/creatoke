import { Component, OnDestroy, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { DomSanitizer, SafeUrl, Title } from '@angular/platform-browser';
import { CategoryService } from 'src/app/core/services/api/category.service';
import { SongService } from 'src/app/core/services/api/song.service';
import { NotifyService } from 'src/app/core/services/global/notify.service';
import {
  NetworkId,
  PublishedVideo,
  PublishResult,
  VideoPostStatus,
  VideoPublishService,
} from 'src/app/core/services/api/video-publish.service';
import { unwrap } from 'src/app/core/utils/check-response';

// Limites appliquées par l'API (routes/admin/videoPublish.ts) : 512 Mo, description tronquée à 280 caractères.
const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
const MAX_DESCRIPTION = 280;
// Lien facultatif d'une chanson : fiche du site + prise de rendez-vous Calendly (?promote=1)
const SITE_URL = 'https://creatoke.com';

interface SongOption {
  slug: string;
  title: string;
  artist: string;
  category: string;
  image: string;
  search: string;
}

// Recherche sans tenir compte des accents ni des majuscules
const normalize = (text: string) =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
// Suivi de la publication (faite en arrière-plan par l'API via Upload-Post)
const POLL_INTERVAL_MS = 5000;
const POLL_MAX_MS = 45 * 60 * 1000;
// Vidéos déjà publiées affichées d'un coup (« Voir plus » ajoute les suivantes)
const HISTORY_PAGE = 8;

/** Upload-Post n'a pas confirmé à temps : la vidéo est peut-être en ligne, on ne la renvoie pas d'office */
const isUncertain = (r: PublishResult) =>
  r.status === 'error' && /^Toujours en cours/.test(r.message ?? '');

@Component({
  selector: 'app-publish-video',
  templateUrl: './publish-video.component.html',
  styleUrls: ['./publish-video.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class PublishVideoComponent implements OnInit, OnDestroy {
  picturebackground: string = '';
  videoForm: UntypedFormGroup;

  // Un seul écran à la fois : le formulaire, le suivi de l'envoi, puis le résultat
  tab: 'new' | 'history' = 'new';
  step: 'form' | 'upload' | 'publish' | 'result' = 'form';
  progress = 0; // envoi du fichier, en %
  formError = '';

  readonly maxDescription = MAX_DESCRIPTION;

  // Réseaux de publication (via Upload-Post), dans l'ordre de l'API.
  // configured : null tant que l'API n'a pas répondu ; selected : coché pour cette publication
  platforms: {
    id: NetworkId;
    name: string;
    icon: string;
    configured: boolean | null;
    selected: boolean;
  }[] = [
    {
      id: 'instagram',
      name: 'Instagram',
      icon: 'ri-instagram-line',
      configured: null,
      selected: true,
    },
    { id: 'tiktok', name: 'TikTok', icon: 'ri-music-2-line', configured: null, selected: true },
    { id: 'youtube', name: 'YouTube', icon: 'ri-youtube-line', configured: null, selected: true },
    {
      id: 'facebook',
      name: 'Facebook',
      icon: 'ri-facebook-circle-line',
      configured: null,
      selected: true,
    },
    {
      id: 'linkedin',
      name: 'LinkedIn',
      icon: 'ri-linkedin-box-line',
      configured: null,
      selected: true,
    },
    {
      id: 'twitter',
      name: 'X (Twitter)',
      icon: 'ri-twitter-line',
      configured: null,
      selected: true,
    },
    { id: 'threads', name: 'Threads', icon: 'ri-at-line', configured: null, selected: true },
    { id: 'bluesky', name: 'Bluesky', icon: 'ri-cloud-line', configured: null, selected: true },
  ];
  networksError = '';

  // Chanson jointe (facultatif) : recherche dans le catalogue
  songs: SongOption[] = [];
  songQuery = '';
  songListOpen = false;
  selectedSong: SongOption | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private historyTimer: ReturnType<typeof setTimeout> | null = null;

  // Vidéos déjà publiées, et celle que l'on republie (son fichier est déjà sur le serveur)
  history: PublishedVideo[] = [];
  historyShown = HISTORY_PAGE;
  historyError = false;
  playing = 0; // vidéo ouverte en grand dans la liste
  reused: PublishedVideo | null = null;

  // Dernière publication : bilan et détail par réseau
  outcome: 'success' | 'partial' | 'error' = 'success';
  outcomeMessage = '';
  results: PublishResult[] = [];
  private lastPostId = 0;

  // Vidéo choisie : nom, taille et aperçu local
  fileName = '';
  fileSize = '';
  previewUrl: string | null = null;
  // Angular bloque les adresses blob: (« unsafe:blob:… ») : celle-ci vient du fichier choisi, on la déclare sûre
  previewSafeUrl: SafeUrl | null = null;
  fileError = '';

  constructor(
    private categoryService: CategoryService,
    private fb: UntypedFormBuilder,
    private videoPublishService: VideoPublishService,
    private title: Title,
    private sanitizer: DomSanitizer,
    private songService: SongService,
    private notify: NotifyService
  ) {
    this.videoForm = this.fb.group({
      title: ['', Validators.required],
      description: ['', [Validators.required, Validators.maxLength(MAX_DESCRIPTION)]],
      // Fichier choisi sur l'ordinateur, ou vidéo déjà publiée
      video: [null as File | PublishedVideo | null, Validators.required],
    });
  }

  ngOnInit(): void {
    this.getBackground();
    this.getNetworks();
    this.getSongs();
    this.getHistory();
    this.title.setTitle('Créatoke | Publier une vidéo sur les plateformes');
  }

  ngOnDestroy(): void {
    this.clearPreview();
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.historyTimer) clearTimeout(this.historyTimer);
  }

  async getBackground() {
    this.categoryService.getBackgroundImg().then((r) => {
      this.picturebackground = r.data[0]?.picture;
    });
  }

  async getNetworks() {
    try {
      const res = await unwrap(this.videoPublishService.getNetworks());
      this.networksError = res.data.error ?? '';
      for (const n of res.data.networks) {
        const platform = this.platforms.find((p) => p.id === n.id);
        if (!platform) continue;
        platform.configured = n.configured;
        platform.selected = n.configured;
      }
    } catch (e) {
      console.error(e);
      this.networksError = 'Les réseaux connectés n’ont pas pu être lus. Rechargez la page.';
    }
  }

  async getSongs() {
    try {
      const res = await this.songService.getAllSongs();
      this.songs = (res?.data ?? [])
        .filter((s: any) => s?.slug && s?.category)
        .map((s: any) => ({
          slug: s.slug,
          title: s.title ?? '',
          artist: s.artist ?? '',
          category: s.category,
          image: s.image ?? '',
          search: normalize(`${s.title} ${s.artist}`),
        }))
        .sort((a: SongOption, b: SongOption) => a.title.localeCompare(b.title, 'fr'));
    } catch (e) {
      console.error(e);
    }
  }

  async getHistory() {
    if (this.historyTimer) clearTimeout(this.historyTimer);
    try {
      const { data } = await unwrap(this.videoPublishService.listPosts());
      this.history = Array.isArray(data) ? data : [];
      this.historyError = false;
    } catch (e) {
      console.error(e);
      this.historyError = !this.history.length;
    }
    // Une publication lancée plus tôt se termine peut-être : on met la liste à jour
    if (this.history.some((p) => this.isRunning(p)))
      this.historyTimer = setTimeout(() => this.getHistory(), 2 * POLL_INTERVAL_MS);
  }

  /** Au-delà du délai maximum, une publication restée « en cours » a été interrompue */
  isRunning(post: PublishedVideo): boolean {
    return (
      post.status === 'running' && Date.now() - new Date(post.createdAt).getTime() < POLL_MAX_MS
    );
  }

  get visibleHistory(): PublishedVideo[] {
    return this.history.slice(0, this.historyShown);
  }

  showMoreHistory() {
    this.historyShown += HISTORY_PAGE;
  }

  postDate(post: PublishedVideo): string {
    return new Date(post.createdAt).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  platformOf(id: NetworkId) {
    return this.platforms.find((p) => p.id === id);
  }

  nameOf(id: NetworkId): string {
    return this.platformOf(id)?.name ?? id;
  }

  readonly isUncertain = isUncertain;

  /** Ce qui s'est passé sur un réseau, en clair */
  problemOf(r: PublishResult): string {
    if (isUncertain(r)) return 'à vérifier sur le réseau, la confirmation n’est pas arrivée';
    return `non publiée. ${r.message ?? ''}`.trim();
  }

  /** Réseaux en échec sur lesquels on peut retenter sans risque de doublon */
  failedOn(results: PublishResult[]): NetworkId[] {
    return results
      .filter((r) => r.status !== 'ok' && !isUncertain(r))
      .map((r) => r.network)
      .filter((id) => this.platformOf(id)?.configured);
  }

  namesOf(ids: NetworkId[]): string {
    return ids.map((id) => this.nameOf(id)).join(', ');
  }

  /**
   * Remplit le formulaire avec une vidéo déjà publiée : rien ne part avant « Publier ».
   * Seuls les réseaux où elle manque sont cochés, pour ne pas la publier deux fois.
   */
  async reuse(post: PublishedVideo) {
    if (this.sending) return;
    if (
      this.step === 'form' &&
      (this.videoForm.dirty || this.videoForm.value.video instanceof File)
    ) {
      const ok = await this.notify.confirm({
        title: 'Remplacer ce que vous avez préparé ?',
        message: `Le formulaire sera rempli avec « ${post.title} ».`,
        confirmLabel: 'Remplacer',
      });
      if (!ok) return;
    }
    this.reset();
    this.videoForm.patchValue({ title: post.title, description: post.description });
    const slug = post.link?.split('?')[0].replace(/\/$/, '').split('/').pop();
    this.selectedSong = this.songs.find((s) => s.slug === slug) ?? null;
    if (post.videoUrl) {
      this.reused = post;
      this.videoForm.patchValue({ video: post });
      this.previewUrl = post.videoUrl;
      this.previewSafeUrl = post.videoUrl;
      this.fileName = 'Vidéo déjà publiée';
      const sent = this.alreadySent;
      const failed = this.failedOn(post.results).filter((id) => !sent.includes(id));
      const missing = this.availablePlatforms.map((p) => p.id).filter((id) => !sent.includes(id));
      const target = failed.length ? failed : missing;
      // Déjà partout : tout reste coché, avec un avertissement
      if (target.length)
        for (const p of this.availablePlatforms) p.selected = target.includes(p.id);
    } else {
      this.notify.info(
        'Le fichier de cette vidéo n’est plus sur le site : choisissez-le sur votre ordinateur.'
      );
    }
    this.tab = 'new';
    this.scrollToTop();
  }

  /** Réseaux où la vidéo reprise a déjà été envoyée, toutes publications confondues */
  get alreadySent(): NetworkId[] {
    const url = this.reused?.videoUrl;
    if (!url) return [];
    const sent = this.history
      .filter((p) => p.videoUrl === url)
      .flatMap((p) => p.results.filter((r) => r.status === 'ok' || isUncertain(r)))
      .map((r) => r.network);
    return this.platforms.map((p) => p.id).filter((id) => sent.includes(id));
  }

  /** Parmi eux, ceux qui sont cochés : la vidéo y serait en double */
  get duplicates(): NetworkId[] {
    const selected = this.selectedNetworks;
    return this.alreadySent.filter((id) => selected.includes(id));
  }

  private scrollToTop() {
    setTimeout(() => {
      const top = document.getElementById('pv-top');
      if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
    });
  }

  /** Chansons correspondant à la recherche (toutes si le champ est vide) */
  get songMatches(): SongOption[] {
    const words = normalize(this.songQuery).split(/\s+/).filter(Boolean);
    return this.songs.filter((s) => words.every((w) => s.search.includes(w))).slice(0, 8);
  }

  selectSong(song: SongOption) {
    this.selectedSong = song;
    this.songQuery = '';
    this.songListOpen = false;
  }

  clearSong() {
    this.selectedSong = null;
  }

  // Laisse le temps au clic sur une chanson d'être pris en compte avant de fermer la liste
  closeSongList() {
    setTimeout(() => (this.songListOpen = false), 150);
  }

  private get songLink(): string | null {
    const s = this.selectedSong;
    return s ? `${SITE_URL}/song/${s.category}/${s.slug}?promote=1` : null;
  }

  /** Réseaux connectés */
  get availablePlatforms() {
    return this.platforms.filter((p) => p.configured);
  }

  /** Réseaux cochés pour cette publication */
  get selectedNetworks(): NetworkId[] {
    return this.platforms.filter((p) => p.configured && p.selected).map((p) => p.id);
  }

  /** Réseaux non connectés (ou à reconnecter) */
  get unavailableNames(): string[] {
    return this.platforms.filter((p) => p.configured === false).map((p) => p.name);
  }

  get networksLoading(): boolean {
    return !this.networksError && this.platforms.every((p) => p.configured === null);
  }

  get sending(): boolean {
    return this.step === 'upload' || this.step === 'publish';
  }

  /** Ce qu'il manque pour pouvoir publier */
  get missing(): string {
    const invalid = (name: string) => this.videoForm.get(name)?.invalid;
    return [
      invalid('video') ? 'la vidéo' : '',
      invalid('title') ? 'le titre' : '',
      this.videoForm.get('description')?.hasError('maxlength')
        ? 'un texte plus court'
        : invalid('description')
          ? 'le texte'
          : '',
      !this.selectedNetworks.length ? 'un réseau' : '',
    ]
      .filter(Boolean)
      .join(', ');
  }

  get hasContent(): boolean {
    const { title, description, video } = this.videoForm.value;
    return !!(title || description || video || this.selectedSong);
  }

  togglePlatform(id: NetworkId) {
    const platform = this.platforms.find((p) => p.id === id);
    if (platform?.configured) platform.selected = !platform.selected;
  }

  get descriptionLength(): number {
    return (this.videoForm.get('description')?.value ?? '').length;
  }

  onFileChange(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0] || null;
    this.selectFile(file);
    input.value = ''; // permet de re-sélectionner le même fichier
  }

  onDrop(ev: DragEvent) {
    ev.preventDefault();
    const file = ev.dataTransfer?.files?.[0] || null;
    if (file && !file.type.startsWith('video/')) {
      this.fileError = "Ce fichier n'est pas une vidéo.";
      return;
    }
    this.selectFile(file);
  }

  removeFile() {
    this.selectFile(null);
  }

  private selectFile(file: File | null) {
    this.clearPreview();
    this.fileError = '';
    if (file && file.size > MAX_VIDEO_BYTES) {
      this.fileError = 'Vidéo trop lourde : 512 Mo maximum.';
      file = null;
    }
    this.videoForm.patchValue({ video: file });
    this.videoForm.get('video')?.markAsTouched();
    if (file) {
      this.fileName = file.name;
      this.fileSize = this.formatSize(file.size);
      this.previewUrl = URL.createObjectURL(file);
      this.previewSafeUrl = this.sanitizer.bypassSecurityTrustUrl(this.previewUrl);
    }
  }

  private clearPreview() {
    if (this.previewUrl && !this.reused) URL.revokeObjectURL(this.previewUrl);
    this.reused = null;
    this.previewUrl = null;
    this.previewSafeUrl = null;
    this.fileName = '';
    this.fileSize = '';
  }

  private formatSize(bytes: number): string {
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
      : `${Math.ceil(bytes / 1024)} Ko`;
  }

  // Formulaire vide, tous les réseaux connectés cochés
  private clearForm() {
    this.videoForm.reset();
    this.selectedSong = null;
    this.clearPreview();
    for (const p of this.platforms) p.selected = p.configured !== false;
  }

  reset() {
    this.clearForm();
    this.fileError = '';
    this.formError = '';
    this.results = [];
    this.step = 'form';
  }

  async publish() {
    if (this.videoForm.invalid || this.sending || !this.selectedNetworks.length) return;

    this.formError = '';
    this.results = [];
    this.progress = 0;
    this.scrollToTop();

    const { title, description, video } = this.videoForm.value as any;
    const link = this.songLink;
    const networks = this.selectedNetworks.join(',');

    try {
      // L'API répond dès la vidéo reçue ; compression et publication continuent de son côté
      let id: number;
      if (this.reused) {
        this.step = 'publish';
        const body = { title, description, networks, ...(link ? { link } : {}) };
        id = (await unwrap(this.videoPublishService.republish(this.reused.id, body))).data.id;
      } else {
        this.step = 'upload';
        const form = new FormData();
        form.append('title', title);
        form.append('description', description);
        if (link) form.append('link', link);
        form.append('networks', networks);
        form.append('video', video);
        const request = this.videoPublishService.publish(form, (p) => (this.progress = p));
        id = (await unwrap(request)).data.id;
        this.step = 'publish';
      }
      this.lastPostId = id;
      this.waitForPost(id, title, Date.now());
    } catch (e: any) {
      console.error(e);
      // Le formulaire reste rempli. L'API renvoie { status: "error", message } en cas d'échec
      this.step = 'form';
      const detail = e?.response?.data?.message;
      this.formError =
        typeof detail === 'string'
          ? `La vidéo n'a pas été publiée : ${detail}`
          : "La vidéo n'a pas pu être envoyée. Réessayez dans quelques minutes.";
    }
  }

  private waitForPost(id: number, title: string, started: number) {
    this.pollTimer = setTimeout(async () => {
      let post: VideoPostStatus | null = null;
      try {
        post = (await unwrap(this.videoPublishService.getPost(id))).data;
      } catch (e) {
        console.error(e); // incident passager : on réessaie
      }
      if (post && post.status !== 'running') {
        await this.getHistory();
        this.showResult(post, title);
      } else if (Date.now() - started > POLL_MAX_MS) {
        this.step = 'result';
        this.outcome = 'partial';
        this.outcomeMessage =
          'La publication prend plus de temps que prévu. Ne la relancez pas : vérifiez sur vos réseaux dans un moment.';
        this.clearForm();
      } else {
        this.waitForPost(id, title, started);
      }
    }, POLL_INTERVAL_MS);
  }

  private showResult(post: VideoPostStatus, title: string) {
    this.step = 'result';
    this.results = post.results ?? [];
    const published = this.results.filter((r) => r.status === 'ok').length;
    const others = this.results.length - published;

    if (post.status === 'failed' || !published) {
      const uncertain = this.results.some(isUncertain);
      this.outcome = uncertain ? 'partial' : 'error';
      this.outcomeMessage = uncertain
        ? 'La publication n’est pas confirmée : vérifiez sur vos réseaux.'
        : `La vidéo n'a pas été publiée.${post.error ? ' ' + post.error : ''}`;
      if (uncertain) this.clearForm();
      return;
    }
    this.outcome = others ? 'partial' : 'success';
    this.outcomeMessage = `« ${title} » est publiée sur ${published} réseau${published > 1 ? 'x' : ''}${others ? ` sur ${this.results.length}` : ''}.`;
    this.clearForm();
  }

  /** Remet dans le formulaire la vidéo qui vient de partir, pour les seuls réseaux en échec */
  retry() {
    const post = this.history.find((p) => p.id === this.lastPostId);
    if (post) this.reuse(post);
  }
}
