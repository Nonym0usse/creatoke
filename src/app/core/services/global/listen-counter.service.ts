// Angular
import { Injectable, NgZone } from '@angular/core';

// Amplitude js
import * as Amplitude from 'amplitudejs';

import { PlayerService } from '../design/player.service';
import { VisitService } from './visit.service';

// Une écoute compte après 10 secondes, ou la moitié d'un titre plus court (virgules sonores…)
const MIN_SECONDS = 10;

/**
 * Compteur d'écoutes, sans cookie : signale à l'API les chansons réellement écoutées,
 * d'où que la lecture soit lancée (accueil, catalogue, fiche, lecteur).
 * L'API compte une personne par chanson et par jour (creatoke-api/services/songPlays.ts).
 */
@Injectable({
  providedIn: 'root',
})
export class ListenCounterService {
  private current = '';
  private seconds = 0;
  private lastPosition = 0;
  // Déjà signalées depuis l'ouverture de la page
  private readonly sent = new Set<string>();

  constructor(
    private player: PlayerService,
    private visits: VisitService,
    private zone: NgZone
  ) {}

  /** À appeler une fois, au démarrage de l'application. */
  start(): void {
    // Hors d'Angular : ce minuteur ne doit pas relancer le rendu de la page
    this.zone.runOutsideAngular(() => setInterval(() => this.tick(), 1000));
  }

  private tick(): void {
    // Seule la musique qui avance compte : ni les pauses, ni le chargement
    const audio = Amplitude.getAudio();
    const position = Number(audio?.currentTime) || 0;
    const moving = !!audio && !audio.paused && position !== this.lastPosition;
    this.lastPosition = position;
    if (!moving) return;
    const song = this.player.activeSong;
    if (!song?.id) return;

    if (song.id !== this.current) {
      this.current = song.id;
      this.seconds = 0;
    }
    this.seconds++;
    if (this.sent.has(song.id)) return;

    const duration = Number(audio.duration);
    const needed = duration > 0 ? Math.min(MIN_SECONDS, duration / 2) : MIN_SECONDS;
    if (this.seconds < needed) return;

    this.sent.add(song.id);
    // La version créatoké a son propre identifiant dans le lecteur ; pour une exclusivité,
    // le créatoké est lu à la place de la chanson.
    const id = String(song.id).replace(/-creatoke$/, '');
    const isCreatoke = id !== String(song.id) || (!!song.creatoke && song.url === song.creatoke);
    this.visits.recordPlay(id, isCreatoke ? 'creatoke' : 'chanson');
  }
}
