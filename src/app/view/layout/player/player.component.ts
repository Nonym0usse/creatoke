// Angular
import {
  AfterViewInit,
  Component,
  HostBinding,
  OnInit,
  ViewChild,
  ElementRef,
  OnDestroy,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
} from '@angular/core';

import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';

// Services
import { PlayerService } from './../../../core/services/design/player.service';
import { ThemeService } from './../../../core/services/design/theme.service';

// Constant classes
import { Constant } from './../../../core/constants/constant';

@Component({
  selector: 'app-player',
  templateUrl: './player.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class PlayerComponent implements OnInit, AfterViewInit, OnDestroy {
  // Component attributes
  @HostBinding('id') id = 'player';
  @HostBinding('class') classes = '';
  @HostBinding('attr.' + Constant.PLAYER) attrPlayer = '';

  // Curseur de volume
  @ViewChild('volume') volume: ElementRef<HTMLInputElement> | undefined;

  // Volume en %, et dernier volume avant d'avoir coupé le son
  volumeLevel = 50;
  private lastVolume = 50;

  // Rien n'a encore été écouté depuis l'ouverture du site : le bouton lecture attire l'œil
  waiting = true;

  // Holds song object
  song: any = {};

  // Holds playlist
  playlist: any = [];

  // Router subscription
  private routerSubscription: Subscription | undefined;

  // Song subscription
  private songSubscription: Subscription | undefined;

  // Playlist subscription
  private playlistSubscription: Subscription | undefined;

  // Player theme subscription
  private playerSubscription: Subscription | undefined;

  constructor(
    private router: Router,
    private ref: ChangeDetectorRef,
    private playerService: PlayerService,
    private themeService: ThemeService
  ) {}

  ngOnInit(): void {
    this.routerSubscription = this.router.events?.subscribe((event) => {
      if (event instanceof NavigationEnd && this.playerService.isPlaying) {
        setTimeout(() => {
          this.playerService.buttonAddClass();
        }, 10);
      }
    });

    this.songSubscription = this.playerService.song.subscribe((value) => {
      this.song = value;
      this.ref.detectChanges();
    });

    this.playlistSubscription = this.playerService.playlist.subscribe((value) => {
      this.playlist = value;
      this.ref.detectChanges();
    });

    this.playerSubscription = this.themeService.player.subscribe((color) => {
      this.attrPlayer = color;
    });
  }

  ngAfterViewInit(): void {
    this.playerService.setupPlayer(this.volume?.nativeElement);
    this.playerService.onFirstPlay(() => {
      this.waiting = false;
      this.ref.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe();
    this.songSubscription?.unsubscribe();
    this.playlistSubscription?.unsubscribe();
    this.playerSubscription?.unsubscribe();
  }

  /**
   * Play pause song on click
   */
  playPause(): void {
    this.playerService.onSongChange();
  }

  next(): void {
    this.playerService.next();
  }

  /**
   * Pause and hide player bar
   */
  closePlayer(): void {
    this.playerService.closePlayer();
  }

  /** Le volume lui-même est réglé par la bibliothèque audio, qui écoute le même curseur */
  onVolumeChange(): void {
    this.volumeLevel = Number(this.volume?.nativeElement.value ?? 50);
    if (this.volumeLevel) this.lastVolume = this.volumeLevel;
    this.playerService.volumeBackground();
  }

  toggleMute(): void {
    const slider = this.volume?.nativeElement;
    if (!slider) return;
    slider.value = String(this.volumeLevel ? 0 : this.lastVolume);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
