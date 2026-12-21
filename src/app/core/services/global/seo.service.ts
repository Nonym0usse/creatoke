// Angular
import { DOCUMENT, Inject, Injectable } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs/operators';

/**
 * Référencement d'une route, déclaré dans `data.seo` :
 * - title / description : titre de l'onglet et description lue par les moteurs de recherche ;
 * - noindex : page à ne pas indexer (administration, erreur, confirmation d'achat) ;
 * - dynamic : la page fixe elle-même sa description une fois ses données chargées
 *   (rubriques, fiches chanson).
 * Sans description, c'est celle de index.html qui s'applique (page d'accueil).
 */
export interface RouteSeo {
    title?: string;
    description?: string;
    noindex?: boolean;
    dynamic?: boolean;
}

// Au-delà, Google coupe la description dans ses résultats
const MAX_DESCRIPTION = 160;

// Adresse officielle du site, même si la page est ouverte sur www.creatoke.com
export const SITE_URL = 'https://creatoke.com';

@Injectable({
    providedIn: 'root'
})
export class SeoService {

    private readonly defaultDescription: string;

    constructor(
        private meta: Meta,
        private title: Title,
        private router: Router,
        @Inject(DOCUMENT) private document: Document
    ) {
        this.defaultDescription = this.meta.getTag('name="description"')?.content ?? '';
    }

    /** À appeler une fois, au démarrage de l'application. */
    init(): void {
        this.router.events
            .pipe(filter((event) => event instanceof NavigationEnd))
            .subscribe(() => this.applyRoute());
        // Les données structurées appartiennent à une page : retirées quand on la quitte
        // (mais pas quand seul le ?… de l'adresse change).
        this.router.events
            .pipe(filter((event) => event instanceof NavigationStart))
            .subscribe((event) => {
                if (this.path(event.url) !== this.path(this.router.url)) this.setStructuredData();
            });
    }

    /**
     * Adresse de référence de la page : Google regroupe dessus les variantes
     * (www, ?promote=1…). Vide = pas d'adresse de référence.
     */
    setCanonical(path?: string): void {
        let link = this.document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!path) {
            link?.remove();
            return;
        }
        if (!link) {
            link = this.document.createElement('link');
            link.rel = 'canonical';
            this.document.head.appendChild(link);
        }
        link.href = SITE_URL + path;
    }

    /** Données structurées schema.org (chanson, prix, fil d'Ariane) lues par Google. */
    setStructuredData(...items: object[]): void {
        this.document.head.querySelector('#donnees-structurees')?.remove();
        if (!items.length) return;
        const script = this.document.createElement('script');
        script.id = 'donnees-structurees';
        script.type = 'application/ld+json';
        script.textContent = JSON.stringify({ '@context': 'https://schema.org', '@graph': items });
        this.document.head.appendChild(script);
    }

    /** Fil d'Ariane affiché par Google à la place de l'adresse. */
    breadcrumb(...steps: { name: string; path: string }[]): object {
        return {
            '@type': 'BreadcrumbList',
            itemListElement: [{ name: 'Accueil', path: '/' }, ...steps].map((step, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                name: step.name,
                item: SITE_URL + step.path
            }))
        };
    }

    /** Description de la page ; vide = description par défaut (index.html). */
    setDescription(text?: string | null): void {
        const clean = (text ?? '').replace(/\s+/g, ' ').trim();
        this.meta.updateTag({ name: 'description', content: clean ? this.truncate(clean) : this.defaultDescription });
    }

    /** Demande aux moteurs de recherche de ne pas indexer la page affichée. */
    noindex(): void {
        this.meta.updateTag({ name: 'robots', content: 'noindex' });
    }

    private applyRoute(): void {
        let route: ActivatedRouteSnapshot = this.router.routerState.snapshot.root;
        while (route.firstChild) route = route.firstChild;
        const seo: RouteSeo = route.data?.['seo'] ?? {};

        if (seo.noindex) this.noindex();
        else this.meta.removeTag('name="robots"');
        if (seo.title) this.title.setTitle(seo.title);
        if (!seo.dynamic) this.setDescription(seo.description);
        this.setCanonical(seo.noindex ? undefined : this.path(this.router.url));
    }

    private path(url: string): string {
        return url.split(/[?#]/)[0];
    }

    private truncate(text: string): string {
        const chars = Array.from(text);
        if (chars.length <= MAX_DESCRIPTION) return text;
        const cut = chars.slice(0, MAX_DESCRIPTION - 1).join('');
        return cut.slice(0, cut.lastIndexOf(' ') > 100 ? cut.lastIndexOf(' ') : cut.length).trimEnd() + '…';
    }
}
