import {
  Component,
  NgZone,
  OnInit,
  OnDestroy,
  OnChanges,
  ChangeDetectionStrategy,
} from '@angular/core';
import { SongService } from '../../../../core/services/api/song.service';
import { ActivatedRoute, Router } from '@angular/router';
import { PlayerService } from '../../../../core/services/design/player.service';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { LicenceService } from '../../../../core/services/api/licence.service';
import { ICreateOrderRequest } from 'ngx-paypal';
import { PaypalService } from '../../../../core/services/api/paypal.service';
import { DomSanitizer, SafeResourceUrl, SafeUrl, Title } from '@angular/platform-browser';
import { CategoryService } from '../../../../core/services/api/category.service';
import { Song } from 'src/app/core/models/song.model';
import { SectionService } from 'src/app/core/services/api/section.service';
import { NotifyService } from 'src/app/core/services/global/notify.service';
import { SeoService, SITE_URL } from 'src/app/core/services/global/seo.service';
import { AuthenticationService } from 'src/app/core/services/global/authentication.service';
import { downloadAudio } from 'src/app/core/utils/download-audio';

// Lien partagé (?promote=1) : la prise de rendez-vous s'ouvre après 15 secondes d'écoute
const CALENDLY_AFTER_SECONDS = 15;

// Au-delà, on explique à l'acheteur pourquoi les boutons PayPal peuvent manquer
const PAYPAL_SLOW_MS = 10_000;

declare global {
  interface Window {
    Calendly?: { initPopupWidget: (opts: { url: string }) => void };
  }
}

@Component({
  selector: 'app-music-view',
  templateUrl: './music-view.component.html',
  styleUrls: ['./music-view.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class MusicViewComponent implements OnInit, OnDestroy, OnChanges {
  // Holds song data
  song: Song = {} as Song;
  licences: any = [];
  public payPalConfig: any;
  picturebackground: any;
  // Holds song data
  songs: any = [];
  showLyrics: boolean = false;
  categoryName: string = '';
  trustedDashboardUrl: SafeUrl | undefined;
  // Holds router subscription
  routerSubscription: Subscription | undefined;
  videoUrl: SafeResourceUrl | undefined;
  imgLoading = true;
  isModalOpen = false;
  // Récapitulatif affiché dans la fenêtre de paiement
  checkout: { licence: string; version: string; format: string; price: string } | null = null;
  // Boutons PayPal : affichés, ou toujours absents après quelques secondes
  paypalReady = false;
  paypalSlow = false;
  private paypalTimer: ReturnType<typeof setTimeout> | undefined;
  copied = false;
  downloading = ''; // offre gratuite en cours de téléchargement
  pageLoading = true;
  loadError = false;
  // Paiement validé côté PayPal, création de la vente en cours :
  // on l'affiche à l'acheteur et on bloque la fermeture de la modale.
  paymentProcessing = false;
  categoryLabel = '';
  // Offres affichées : la chanson ou sa version créatoké.
  purchaseTab: 'song' | 'creatoke' = 'song';

  private destroy$ = new Subject<void>();
  private promoTriggeredForUrl = new Set<string>();
  private listenTimer: ReturnType<typeof setInterval> | null = null;
  // Administrateur connecté : message de confirmation au partage
  private isAdmin = false;

  constructor(
    private router: Router,
    private activatedRoute: ActivatedRoute,
    private songService: SongService,
    private playerService: PlayerService,
    private licenceService: LicenceService,
    private paypalService: PaypalService,
    private sanitizer: DomSanitizer,
    private categoryService: CategoryService,
    private title: Title,
    private notify: NotifyService,
    private sectionService: SectionService,
    private seo: SeoService,
    private authenticationService: AuthenticationService,
    private zone: NgZone
  ) {}

  // Paiement encaissé mais lien de téléchargement absent : le message reste affiché.
  private notifyPaidButNoDownload(): void {
    this.notify.warning(
      'Un problème technique empêche de préparer votre téléchargement. Écrivez-nous à contact@creatoke.fr en indiquant votre email PayPal : nous vous enverrons votre musique au plus vite.',
      { title: 'Votre paiement a bien été reçu', duration: 0 }
    );
  }

  ngOnInit(): void {
    // Rubriques relues dans l'API : libellés mis à jour dès qu'elles arrivent.
    this.sectionService.sections$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.applySection());
    this.authenticationService
      .isAuthenticated()
      .pipe(takeUntil(this.destroy$))
      .subscribe((isAuth) => (this.isAdmin = isAuth));
    this.routerSubscription = this.activatedRoute.paramMap.subscribe((pm) => {
      const slug = pm.get('slug') || '';
      this.getSongs(slug);
    });
    // 1er chargement
    this.getLicence();
    this.getBackground();
  }

  /** Dans le lecteur, le créatoké est un titre distinct de la chanson */
  get creatokeId(): string {
    return `${this.song?.id}-creatoke`;
  }

  /** La chanson de la fiche, ou son créatoké, est en cours d'écoute */
  private get isListening(): boolean {
    const id = this.playerService.activeSong?.id;
    return this.playerService.isPlaying && (id === this.song?.id || id === this.creatokeId);
  }

  private stopListenTimer() {
    if (this.listenTimer) clearInterval(this.listenTimer);
    this.listenTimer = null;
  }

  // Compte les secondes réellement écoutées (les pauses ne comptent pas), puis ouvre Calendly
  private openCalendlyAfterListening(title?: string) {
    this.stopListenTimer();
    if (this.activatedRoute.snapshot.queryParamMap.get('promote') !== '1') return;
    let seconds = 0;
    this.zone.runOutsideAngular(() => {
      this.listenTimer = setInterval(() => {
        if (!this.isListening || ++seconds < CALENDLY_AFTER_SECONDS) return;
        this.stopListenTimer();
        this.zone.run(() => this.checkPromoteAndOpenCalendly(title));
      }, 1000);
    });
  }

  private checkPromoteAndOpenCalendly(title?: string) {
    const promote = this.activatedRoute.snapshot.queryParamMap.get('promote') === '1';
    if (!promote) return;

    const songTitle = (title ?? this.song?.title ?? '').trim();
    if (!songTitle) return;

    const pathOnly = this.router.url.split('?')[0];
    const key = `${pathOnly}::promote`;
    if (this.promoTriggeredForUrl.has(key)) return;
    this.promoTriggeredForUrl.add(key);

    setTimeout(() => {
      const base = 'https://calendly.com/contact-creatoke/creatoke';
      const url =
        `${base}` +
        `?a1=${encodeURIComponent(songTitle)}` +
        `&utm_source=creatoke&utm_campaign=promote`;

      window.Calendly?.initPopupWidget({ url });

      this.router.navigate([], {
        relativeTo: this.activatedRoute,
        queryParams: { promote: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }, 0);
  }

  async getBackground() {
    this.categoryService.getBackgroundImg().then((r) => {
      this.picturebackground = r.data[0]?.picture;
    });
  }

  sanitizeHtml(song) {
    this.trustedDashboardUrl = this.sanitizer.bypassSecurityTrustResourceUrl(song);
  }

  showLyricsBtn() {
    this.showLyrics = !this.showLyrics;
  }

  // Sinon, le message d'exclusivité saisi dans l'admin remplace les offres de la chanson.
  get songForSale(): boolean {
    return this.song?.message?.length === 0 || this.song?.exclu === 'non';
  }

  // La version créatoké n'existe que dans les rubriques qui la proposent (table sections).
  get hasCreatoke(): boolean {
    return Boolean(this.sectionService.find(this.song?.category)?.has_creatoke);
  }

  // Offres (hors licence pro) de l'onglet actif. `free` = fichier téléchargé quand le prix vaut 0.
  get plans() {
    return this.plansFor(this.purchaseTab);
  }

  private plansFor(tab: 'song' | 'creatoke'): {
    key: string;
    title: string;
    format: string;
    price: unknown;
    feature: string;
    free: unknown;
  }[] {
    const s = this.song;
    const all =
      tab === 'creatoke'
        ? [
            {
              key: 'price_base_creatoke',
              title: 'Licence de base créatoké',
              format: 'MP3',
              price: s?.price_base_creatoke,
              feature: 'basic',
              free: s?.creatoke_mp3,
              on: s?.isLicenceBaseCreatoke,
            },
            {
              key: 'price_premium_creatoke',
              title: 'Licence premium créatoké',
              format: 'WAV',
              price: s?.price_premium_creatoke,
              feature: 'base_plus',
              free: s?.creatoke_wav,
              on: s?.isPremiumCreatoke,
            },
          ]
        : [
            {
              key: 'price_base',
              title: 'Licence de base',
              format: 'MP3',
              price: s?.price_base,
              feature: 'basic',
              free: s?.chanson_mp3,
              on: s?.isLicenceBase,
            },
            {
              key: 'price_premium',
              title: 'Licence premium',
              format: 'WAV',
              price: s?.price_premium,
              feature: 'base_plus',
              free: s?.chanson_wav,
              on: s?.isPremium,
            },
          ];
    return all.filter((p) => p.on === 'oui');
  }

  // Prix absent (NULL en base) : « — » plutôt que « null€ ».
  formatPrice(price: unknown): string {
    if (price === null || price === undefined || price === '' || isNaN(Number(price))) return '—';
    return Number(price) === 0 ? 'Gratuit' : `${Number(price)} €`;
  }

  isFree(price: unknown): boolean {
    return price !== null && price !== undefined && price !== '' && Number(price) === 0;
  }

  isPaid(price: unknown): boolean {
    return Number(price) > 0;
  }

  // Libellés de la rubrique (table sections) : nom et fin du titre « Acheter … ».
  private applySection(): void {
    if (!this.song || this.loadError || Object.keys(this.song).length === 0) return;
    const section = this.sectionService.find(this.song.category);
    this.categoryName = ' ' + (section?.item_label ?? 'la chanson');
    this.categoryLabel = section?.label ?? (this.song.category || '');

    this.applySeo();
  }

  /** Ce que Google lit et affiche : titre, description, adresse de référence, données structurées. */
  private applySeo(): void {
    const { category, slug } = this.song;
    const section = this.sectionService.find(category);
    const title = (this.song.title ?? '').trim();
    // Saisi « Voix temoin:X », « Voix témoin : X » ou « X »
    const demoVoice = /^voix\s+t[ée]moin\s*:\s*/i;
    const artist = (this.song.artist ?? '').trim().replace(demoVoice, 'voix témoin : ');
    const about = (this.song.description ?? '').replace(/\s+/g, ' ').trim();
    const path = `/song/${category}/${slug}`;

    // « la chanson à chanter » → « chanson à chanter »
    const kind = (section?.item_label ?? 'musique').replace(/^(la |le |les |l['’])/i, '');
    const lyrics = this.lyricsText;
    this.title.setTitle(`${title} : ${kind}${lyrics ? ' avec paroles' : ''} | Créatoké`);

    // La description de la chanson d'abord ; trop courte, elle est complétée
    const where = this.categoryLabel ? `${this.categoryLabel} sur Créatoké` : 'Sur Créatoké';
    this.seo.setDescription(
      about.length >= 70
        ? about
        : `« ${title} »${artist ? `, ${artist}` : ''}. ${about ? `${about} ` : ''}${where}. ${section?.description ?? ''}`
    );
    this.seo.setCanonical(path);

    const url = SITE_URL + path;
    const image = this.song.image?.replace(/ /g, '%20') || undefined;
    const performer = artist.replace(demoVoice, '');
    const items: object[] = [
      this.seo.breadcrumb(
        { name: this.categoryLabel, path: `/song/${category}` },
        { name: title, path }
      ),
      {
        '@type': 'MusicRecording',
        '@id': `${url}#musique`,
        name: title,
        url,
        image,
        description: about || undefined,
        byArtist: performer ? { '@type': 'Person', name: performer } : undefined,
        recordingOf: lyrics
          ? {
              '@type': 'MusicComposition',
              name: title,
              lyrics: { '@type': 'CreativeWork', text: lyrics },
            }
          : undefined,
      },
    ];

    // Prix affichés sur la page : ceux de la chanson si elle est en vente, et du créatoké
    const plans = [
      ...(this.songForSale ? this.plansFor('song') : []),
      ...(this.hasCreatoke ? this.plansFor('creatoke') : []),
    ].filter((p) => this.isFree(p.price) || this.isPaid(p.price));
    if (plans.length) {
      items.push({
        '@type': 'Product',
        name: title,
        image,
        description: about || `${title}, ${kind} sur Créatoké`,
        category: this.categoryLabel,
        brand: { '@type': 'Brand', name: 'Créatoké' },
        offers: plans.map((p) => ({
          '@type': 'Offer',
          name: `${p.title} (${p.format})`,
          price: Number(p.price),
          priceCurrency: 'EUR',
          availability: 'https://schema.org/InStock',
          url,
        })),
      });
    }
    this.seo.setStructuredData(...items);
  }

  /** Paroles sans mise en forme (saisies dans un éditeur de texte riche). */
  private get lyricsText(): string {
    const html = (this.song?.lyrics ?? '').replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, '\n');
    const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
    return text
      .split('\n')
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  }

  getCurrentFormattedDate(): string {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0'); // Les mois sont basés sur zéro
    const year = now.getFullYear();
    return `${day}/${month}/${year}`;
  }

  openPaypalModal(price, licence_name, title) {
    this.isModalOpen = true;
    this.paypalReady = this.paypalSlow = false;
    clearTimeout(this.paypalTimer);
    this.paypalTimer = setTimeout(() => (this.paypalSlow = true), PAYPAL_SLOW_MS);
    const premium = String(licence_name).includes('premium');
    this.checkout = {
      licence: premium ? 'Licence premium' : 'Licence de base',
      version: String(licence_name).endsWith('_creatoke') ? 'Version créatoké' : 'La chanson',
      format: premium ? 'WAV' : 'MP3',
      price: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(
        Number(price) || 0
      ),
    };

    let songUrlDownload = '';
    switch (licence_name) {
      case 'price_base':
        songUrlDownload = String(this.song.chanson_mp3 ?? '');
        break;
      case 'price_premium':
        songUrlDownload = String(this.song.chanson_wav ?? '');
        break;
      case 'price_base_creatoke':
        songUrlDownload = String(this.song.creatoke_mp3 ?? '');
        break;
      case 'price_premium_creatoke':
        songUrlDownload = String(this.song.creatoke_wav ?? '');
        break;
    }

    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();

    const formatDataForSelling = {
      price: price,
      year: year,
      month: month,
      titre_chanson: this.song.title,
      id_song: this.song.id,
      licence_name: licence_name,
      songUrlDownload: songUrlDownload,
      date: this.getCurrentFormattedDate(),
    };

    const config = {
      currency: 'EUR',
      clientId: 'AUmNR3MJCKhVgZvF9z2DByyfihtVVL0M9CB6FERS_LsEAKoTZXt4ctdT30PJIDn3o5x6SYQLe3mGFV_X',
      createOrderOnClient: (_data) =>
        <ICreateOrderRequest>{
          intent: 'CAPTURE',
          purchase_units: [
            {
              amount: {
                currency_code: 'EUR',
                value: price.toString(),
                breakdown: {
                  item_total: {
                    currency_code: 'EUR',
                    value: price.toString(),
                  },
                },
              },
              items: [
                {
                  name: title,
                  quantity: '1',
                  category: 'DIGITAL_GOODS',
                  unit_amount: {
                    currency_code: 'EUR',
                    value: price.toString(),
                  },
                },
              ],
            },
          ],
        },
      advanced: {
        commit: 'true',
      },
      style: {
        label: 'paypal',
        layout: 'vertical',
        height: 48,
        borderRadius: 10,
      },
      onInit: () => {
        if (this.payPalConfig !== config) return;
        this.paypalReady = true;
        clearTimeout(this.paypalTimer);
      },
      onApprove: (data, actions) => {
        this.paymentProcessing = true;
        actions.order.get().then((details) => {
          const payer = details.payer;
          const email = payer.email_address;
          const nomClient = [payer.name?.given_name, payer.name?.surname].filter(Boolean).join(' ');
          const copyCustomerInfos = {
            ...formatDataForSelling,
            email_client: email,
            nom_client: nomClient,
          };

          this.paypalService
            .createSale(copyCustomerInfos)
            .then((response) => {
              if (response.status === 200 && response.data?.songUrlDownload) {
                this.router.navigate(['/confirm-purchase'], {
                  state: {
                    songUrlDownload: response.data.songUrlDownload,
                    songName: this.song.title,
                  },
                });
              } else {
                console.error('songUrlDownload is undefined!');
                this.notifyPaidButNoDownload();
              }
            })
            .catch((error) => {
              console.error('PayPal Sale Error:', error);
              this.notifyPaidButNoDownload();
            })
            .finally(() => {
              this.paymentProcessing = false;
            });
        });
      },
      onClientAuthorization: () => {
        // Transaction approuvée côté client : le serveur est notifié via le flux PayPal ci-dessus.
      },
      onCancel: () => {
        // Achat annulé par l'utilisateur.
      },
      onError: () => {
        // Fenêtre fermée entre-temps : aucun paiement en cours à interrompre
        if (this.payPalConfig !== config) return;
        this.notify.error(
          "Votre paiement n'a pas abouti et rien n'a été débité. La page va se recharger : vous pourrez réessayer.",
          { title: 'Paiement interrompu', duration: 6000 }
        );
        setTimeout(() => window.location.reload(), 6000);
      },
      onClick: () => {
        // Clic sur le bouton PayPal.
      },
    };
    // PayPal cherche son emplacement dans la page : on attend que la fenêtre soit affichée
    this.payPalConfig = undefined;
    setTimeout(() => {
      if (this.isModalOpen) this.payPalConfig = config;
    });
  }

  /** Fenêtre de paiement fermée : on retire les boutons PayPal */
  onCheckoutClosed() {
    clearTimeout(this.paypalTimer);
    this.payPalConfig = undefined;
  }

  contact() {
    this.router.navigate(['/contact']);
  }

  ngOnDestroy(): void {
    clearTimeout(this.paypalTimer);
    this.routerSubscription?.unsubscribe();
    this.stopListenTimer();
    this.destroy$.next();
    this.destroy$.complete();
  }

  async downloadSong(plan: { key: string; free: unknown }) {
    const url = String(plan.free ?? '');
    if (this.downloading) return;
    if (!url) {
      this.notifyDownloadFailed();
      return;
    }
    this.downloading = plan.key;
    try {
      const version = plan.key.endsWith('_creatoke') ? ' (créatoké)' : '';
      await downloadAudio(url, `${(this.song.title ?? '').trim()}${version}`);
    } catch (error) {
      console.error('downloadSong error:', error);
      this.notifyDownloadFailed();
    } finally {
      this.downloading = '';
    }
  }

  private notifyDownloadFailed(): void {
    this.notify.error("Le téléchargement n'a pas abouti. Réessayez dans un instant.");
  }

  /**
   * Get song data from default json.
   * @param slug
   */
  getSongs(slug: string): void {
    this.pageLoading = true;
    this.loadError = false;
    this.songService
      .getSongBySlug(slug)
      .then((response) => {
        this.song = response.data;
        if (!this.song || Object.keys(this.song).length === 0) {
          this.loadError = true;
          this.title.setTitle('Chanson introuvable | Creatoke');
          this.seo.setDescription();
          this.seo.noindex();
          this.seo.setCanonical();
          return;
        }
        this.applySection();
        // Chanson non vendue directement (exclusivité) : on ouvre sur les offres créatoké.
        this.purchaseTab = !this.songForSale && this.hasCreatoke ? 'creatoke' : 'song';
        this.videoUrl = this.sanitizer.bypassSecurityTrustResourceUrl(
          `https://www.youtube.com/embed/${this.song?.youtubeURL}`
        );
        this.sanitizeHtml(this.song.spotifyURL);
        this.openCalendlyAfterListening(this.song.title || '');
      })
      .catch((error) => {
        console.error('getSongBySlug error:', error);
        this.loadError = true;
      })
      .finally(() => {
        this.pageLoading = false;
        // Boutons affichés : pause sur le titre déjà en cours dans le lecteur
        setTimeout(() => this.playerService.syncButtons());
      });
  }

  getLicence() {
    this.licenceService.listLicence().then((data) => (this.licences = data.data));
  }

  copySongUrl(): void {
    // L'adresse peut déjà contenir ?promote=1 (lien partagé, rendez-vous pas encore proposé)
    const promoteUrl = `${window.location.origin}${this.router.url.split(/[?#]/)[0]}?promote=1`;

    // API moderne
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(promoteUrl)
        .then(() => this.onCopySuccess())
        .catch(() => this.fallbackCopy(promoteUrl));
    } else {
      this.fallbackCopy(promoteUrl);
    }
  }

  private fallbackCopy(text: string) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    this.onCopySuccess();
  }

  private onCopySuccess() {
    this.copied = true;
    setTimeout(() => (this.copied = false), 2000);
    // Admin : rappel que le lien copié propose la prise de rendez-vous Calendly (?promote=1)
    if (this.isAdmin) {
      const title = (this.song?.title ?? '').trim();
      this.notify.success(
        `Le lien de ${title ? `« ${title} »` : 'la chanson'} a été copié dans le presse-papiers, avec la prise de rendez-vous Calendly après ${CALENDLY_AFTER_SECONDS} secondes d'écoute.`
      );
    }
  }

  /**
   * Play song
   * @param event
   */
  play(event: any): void {
    // Chanson en exclusivité : seul le créatoké est à écouter
    this.playerService.songPlayPause(event, {
      ...this.song,
      url: this.song.url || this.song.creatoke,
    });
  }

  playCreatoke(event: any): void {
    this.playerService.songPlayPause(event, {
      ...this.song,
      id: this.creatokeId,
      title: `${this.song.title} (créatoké)`,
      url: this.song.creatoke,
    });
  }

  ngOnChanges() {
    // si song change et qu'on charge une nouvelle image => on remet le loader
    this.imgLoading = true;
  }
}
