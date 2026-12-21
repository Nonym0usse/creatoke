// Angular
import { Injectable } from '@angular/core';

// Constant classes
import { ApiConstant } from '../../constants/api-constant';
import { ADMIN_DEVICE_KEY, AUTH_TOKEN_KEY } from './authentication.service';
import { InterceptorService } from './interceptor.service';

/** Écoutes d'une chanson, mois par mois (12 nombres, janvier à décembre) */
export interface SongPlays {
  id: string;
  slug: string;
  category: string;
  title: string;
  image: string | null;
  /** « Coup de cœur », affichée sur l'accueil */
  highlighted: boolean;
  chanson: number[];
  creatoke: number[];
}

/**
 * Compteurs de visites et d'écoutes, sans cookie : un signal au chargement du site,
 * un autre quand une chanson est écoutée (voir listen-counter.service.ts).
 * L'API compte un visiteur par jour (empreinte anonyme, voir creatoke-api/services/siteVisits.ts)
 * et ignore les robots. Pas de signal :
 *  - sur un navigateur où un administrateur s'est déjà connecté (même déconnecté depuis),
 *  - sur la page de connexion (l'administrateur y arrive avant d'être reconnu),
 *  - en local, ni pour les navigateurs pilotés par un programme.
 */
@Injectable({
  providedIn: 'root'
})
export class VisitService {

  private sent = false;

  constructor(private axiosInterceptorService: InterceptorService) { }

  /** Visites par mois d'une année (12 nombres, janvier à décembre) — administrateurs */
  getVisits(year: number): Promise<{ data: { year: number; months: number[] } }> {
    return this.axiosInterceptorService.getAxiosInstance().get(ApiConstant.API + '/stats/visits', {
      params: { year },
      headers: { Authorization: `Bearer ${localStorage.getItem(AUTH_TOKEN_KEY) ?? ''}` },
    });
  }

  /** Écoutes de chaque chanson pour une année — administrateurs */
  getPlays(year: number): Promise<{ data: { year: number; songs: SongPlays[] } }> {
    return this.axiosInterceptorService.getAxiosInstance().get(ApiConstant.API + '/stats/plays', {
      params: { year },
      headers: { Authorization: `Bearer ${localStorage.getItem(AUTH_TOKEN_KEY) ?? ''}` },
    });
  }

  ping(): void {
    if (this.sent) return;
    this.sent = true;
    if (window.location.pathname.startsWith('/login')) return;
    this.signal('/stats/visit');
  }

  recordPlay(songId: string, version: 'chanson' | 'creatoke'): void {
    this.signal(`/stats/play/${encodeURIComponent(songId)}?version=${version}`);
  }

  private signal(path: string): void {
    try {
      const host = window.location.hostname;
      if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost')) return;
      if ((navigator as any).webdriver) return;
      if (localStorage.getItem(AUTH_TOKEN_KEY) || localStorage.getItem(ADMIN_DEVICE_KEY)) return;
    } catch {
      // stockage indisponible : on compte quand même
    }
    fetch(ApiConstant.API + path, { method: 'POST', keepalive: true, mode: 'cors' }).catch(() => undefined);
  }
}
