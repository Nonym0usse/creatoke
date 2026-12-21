import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { DomSanitizer, SafeHtml, Title } from '@angular/platform-browser';
import { SongService } from '../../../core/services/api/song.service';
import { CategoryService } from '../../../core/services/api/category.service';
import { Song } from 'src/app/core/models/song.model';
import { SeoService, SITE_URL } from 'src/app/core/services/global/seo.service';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class HomeComponent implements OnInit {
  songsHightlighted: Song[] = [];

  safeHtmlContent: SafeHtml | null = null;
  textLoading = true;

  picturebackground: any;

  text = { id: '', text: '' };

  constructor(
    private songService: SongService,
    private categorySerive: CategoryService,
    private sanitizer: DomSanitizer,
    private docTitle: Title,
    private seo: SeoService
  ) {}

  ngOnInit(): void {
    this.getSongs();
    this.getText();
    this.getBackground();
    this.docTitle.setTitle('Créatoké : chansons originales à chanter, avec paroles');
    // Nom du site affiché par Google au-dessus des résultats
    this.seo.setStructuredData({
      '@type': 'WebSite',
      name: 'Créatoké',
      alternateName: 'Creatoke',
      url: `${SITE_URL}/`,
    });
  }

  getSongs(): void {
    this.songService.highlightedSongs().then((res) => {
      this.songsHightlighted = res.data ?? [];
    });
  }

  getText(): void {
    this.textLoading = true;
    this.categorySerive
      .getLastText()
      .then((r) => {
        const item = r.data?.[0];
        this.text = { id: item?.id ?? '', text: item?.text ?? '' };

        this.safeHtmlContent = this.sanitizer.bypassSecurityTrustHtml(this.text.text);
        this.textLoading = false;
      })
      .catch(() => {
        this.safeHtmlContent = null;
        this.textLoading = false;
      });
  }

  getBackground(): void {
    this.categorySerive.getBackgroundImg().then((r) => {
      this.picturebackground = r.data?.[0]?.picture ?? null;
    });
  }
}
