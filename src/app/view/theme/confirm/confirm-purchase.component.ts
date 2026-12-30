import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { downloadAudio } from 'src/app/core/utils/download-audio';

@Component({
  selector: 'app-confirm-purchase',
  templateUrl: './confirm-purchase.component.html',
  styleUrls: ['./confirm-purchase.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ConfirmPurchaseComponent implements OnInit {
  songUrlDownload: string | undefined;
  songName: string | undefined;
  downloading = false;
  downloadError = false;

  constructor(
    private router: Router,
    private docTitle: Title
  ) {
    const navigation = this.router.getCurrentNavigation();
    this.songUrlDownload = navigation?.extras.state?.['songUrlDownload'];
    this.songName = navigation?.extras.state?.['songName'];
  }

  ngOnInit(): void {
    this.docTitle.setTitle("Confirmation d'achat | Creatoke");
    // Persistance pour survivre à un rechargement de la page.
    if (this.songUrlDownload) {
      sessionStorage.setItem('songUrlDownload', this.songUrlDownload);
    } else {
      this.songUrlDownload = sessionStorage.getItem('songUrlDownload') || undefined;
    }
    if (this.songName) {
      sessionStorage.setItem('songName', this.songName);
    } else {
      this.songName = sessionStorage.getItem('songName') || undefined;
    }
  }

  async downloadFile() {
    if (!this.songUrlDownload) {
      console.error('No song URL available for download');
      return;
    }

    this.downloading = true;
    this.downloadError = false;
    try {
      await downloadAudio(this.songUrlDownload, this.songName || '');
    } catch (error) {
      console.error('Error downloading file:', error);
      this.downloadError = true;
    } finally {
      this.downloading = false;
    }
  }
}
