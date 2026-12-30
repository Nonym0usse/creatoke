import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ProspectService, SavedTemplate } from 'src/app/core/services/api/prospect.service';
import { SongService } from 'src/app/core/services/api/song.service';
import { CategoryService } from 'src/app/core/services/api/category.service';
import { NotifyService } from 'src/app/core/services/global/notify.service';
import { checkResponse } from 'src/app/core/utils/check-response';

type Status = 'draft' | 'active' | 'replied' | 'closed';

interface HistoryLine {
  date: string;
  label: string;
  error: string;
}

/** Contact prêt à afficher */
interface ContactRow {
  id: string;
  data: any;
  name: string;
  status: Status;
  detail: string; // où en est ce contact, en une phrase
  warn: boolean;
  hasSong: boolean;
  history: HistoryLine[];
  search: string;
}

interface AutoTemplate {
  key: string;
  label: string;
  subject: string;
  body: string;
  custom: boolean;
}

/**
 * Un seul éditeur pour tous les textes :
 * - write : e-mail écrit à un contact ;
 * - auto : présentation ou rappel envoyé par le site ;
 * - saved : modèle personnel.
 */
interface EmailEditor {
  kind: 'write' | 'auto' | 'saved';
  contact: ContactRow | null;
  id: string; // clé de l'e-mail automatique ou identifiant du modèle (vide = nouveau)
  custom: boolean;
  source: string; // write : modèle de départ (« saved:id », « auto:clé » ou vide)
  naming: boolean; // write : enregistrement comme modèle en cours
  name: string;
  subject: string;
  body: string;
}

const DAY = 24 * 60 * 60 * 1000;
const STATUSES: Status[] = ['draft', 'active', 'replied', 'closed'];

// Ce que le site fera après l'étape atteinte, et combien de jours après la présentation
const NEXT_STEPS: Record<number, { days: number; label: string }> = {
  1: { days: 10, label: '1er rappel' },
  2: { days: 30, label: '2e rappel' },
  3: { days: 60, label: '3e et dernier rappel' },
  4: { days: 90, label: 'Clôture sans réponse' },
};

const AUTO_TEXTS: Record<string, { label: string; when: string }> = {
  presentation: { label: 'Présentation', when: 'Quand vous l’envoyez' },
  'relance-1': { label: '1er rappel', when: '10 jours après' },
  'relance-2': { label: '2e rappel', when: '30 jours après' },
  'relance-3': { label: '3e et dernier rappel', when: '60 jours après' },
};

const normalize = (text: string) =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// L'API renvoie des dates ISO ; l'ancien format Firestore reste accepté.
const toDate = (value: any): Date | null => {
  if (!value) return null;
  const seconds = value._seconds ?? value.seconds;
  const date = new Date(seconds !== undefined ? seconds * 1000 : value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const dayLabel = (date: Date): string =>
  date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });

/** Les rappels partent à 9 h, le premier matin où le délai est écoulé (ou le prochain, si en retard). */
const nextSending = (start: Date, days: number): Date => {
  const due = Math.max(start.getTime() + days * DAY, Date.now());
  const morning = new Date(due);
  morning.setHours(9, 0, 0, 0);
  if (morning.getTime() < due) morning.setDate(morning.getDate() + 1);
  return morning;
};

// Contacts éditeurs (page /prospects, administrateurs)
@Component({
  selector: 'app-prospects',
  templateUrl: './prospects.component.html',
  styleUrls: ['./prospects.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ProspectsComponent implements OnInit {
  picturebackground: any;
  loading = true;
  failed = false;
  busy = false; // enregistrement ou envoi en cours

  // Un seul écran à la fois : la liste (deux onglets), une fiche, ou l'éditeur de texte
  view: 'list' | 'contact' | 'editor' = 'list';
  tab: 'contacts' | 'emails' = 'contacts';

  rows: ContactRow[] = [];
  visible: ContactRow[] = [];
  counts: Record<string, number> = {};
  filter: Status | '' = '';
  query = '';

  contact: ContactRow | null = null; // fiche ouverte (null = nouveau contact)
  form = this.emptyForm();
  songs: any[] = [];

  autoTemplates: AutoTemplate[] = [];
  savedTemplates: SavedTemplate[] = [];
  templatesFailed = false;
  editor: EmailEditor | null = null;

  readonly statuses = STATUSES;
  readonly autoTexts = AUTO_TEXTS;
  readonly statusLabels: Record<Status, string> = {
    draft: 'À présenter',
    active: 'En cours',
    replied: 'A répondu',
    closed: 'Sans réponse',
  };
  readonly placeholders = [
    { code: '{prenom}', label: 'Prénom', field: 'prenom', example: 'Camille' },
    { code: '{nom}', label: 'Nom', field: 'nom', example: 'Durand' },
    { code: '{societe}', label: 'Société', field: 'societe', example: 'Éditions Exemple' },
    {
      code: '{titre}',
      label: 'Titre de la chanson',
      field: 'titre_chanson',
      example: 'Ma chanson',
    },
    {
      code: '{lien}',
      label: 'Lien de la chanson',
      field: 'lien_musique',
      example: 'https://creatoke.com/song/…',
    },
  ];

  private clean = ''; // contenu de départ de la fiche ou de l'éditeur, pour repérer une modification

  constructor(
    private prospectService: ProspectService,
    private songService: SongService,
    private categoryService: CategoryService,
    private title: Title,
    private notify: NotifyService
  ) {}

  ngOnInit(): void {
    this.title.setTitle('Créatoke | Contacts');
    this.categoryService.getBackgroundImg().then((r) => {
      this.picturebackground = r.data[0]?.picture;
    });
    this.songService
      .getAllSongs()
      .then((r) => (this.songs = Array.isArray(r?.data) ? r.data : []))
      .catch((err) => console.error(err));
    this.load();
    this.loadTemplates();
  }

  // ---------------- Contacts : liste ----------------

  async load() {
    try {
      const { data } = checkResponse(await this.prospectService.listProspects());
      this.rows = (Array.isArray(data) ? data : []).map((p: any) => this.toRow(p));
      this.failed = false;
      if (this.contact) this.contact = this.rows.find((r) => r.id === this.contact?.id) ?? null;
    } catch {
      // Une liste déjà affichée reste à l'écran
      if (!this.rows.length) this.failed = true;
    }
    this.loading = false;
    this.refresh();
  }

  private toRow(p: any): ContactRow {
    const history: any[] = p.history ?? [];
    const status: Status = STATUSES.includes(p.sequenceStatus) ? p.sequenceStatus : 'draft';
    const name = `${p.prenom ?? ''} ${p.nom ?? ''}`.trim() || p.email;
    // Dernier envoi fait par le site, sans compter les e-mails personnalisés
    const lastAuto = history.filter((h) => !String(h.label).startsWith('E-mail')).pop();
    const warn = status === 'active' && lastAuto?.ok === false;
    return {
      id: p.id,
      data: p,
      name,
      status,
      warn,
      hasSong: !!p.lien_musique,
      detail: warn
        ? `Le dernier envoi a échoué. Nouvel essai le ${dayLabel(nextSending(new Date(), 0))}.`
        : this.detailOf(p, status),
      history: history
        .map((h) => {
          const date = toDate(h.sentAt);
          return {
            date: date ? dayLabel(date) : '',
            label: String(h.label ?? '')
              .replace(/\s*\(J\+?\d+\)/, '')
              .replace('Envoi initial', 'Présentation')
              .replace(/^Clôture.*/, 'Clôture sans réponse'),
            error: h.ok === false ? h.error || 'raison inconnue' : '',
          };
        })
        .reverse(),
      search: normalize(`${name} ${p.email} ${p.societe} ${p.titre_chanson}`),
    };
  }

  private detailOf(p: any, status: Status): string {
    if (status === 'replied') return 'Les rappels sont arrêtés.';
    if (status === 'closed') return 'Aucune réponse après 3 rappels.';
    if (status === 'draft')
      return p.lien_musique ? 'Rien n’a encore été envoyé.' : 'Il manque la chanson à présenter.';
    const start = toDate(p.presentationSentAt);
    const next = NEXT_STEPS[p.currentStep];
    return start && next ? `${next.label} le ${dayLabel(nextSending(start, next.days))}.` : '';
  }

  private refresh() {
    const words = normalize(this.query).split(/\s+/).filter(Boolean);
    const matching = this.rows.filter((r) => words.every((w) => r.search.includes(w)));
    this.counts = { '': matching.length };
    for (const r of matching) this.counts[r.status] = (this.counts[r.status] ?? 0) + 1;
    this.visible = matching.filter((r) => !this.filter || r.status === this.filter);
  }

  setQuery(value: string) {
    this.query = value;
    this.refresh();
  }

  setFilter(value: Status | '') {
    this.filter = value;
    this.refresh();
  }

  // ---------------- Navigation ----------------

  private show(view: 'list' | 'contact' | 'editor') {
    this.view = view;
    if (view !== 'editor') this.editor = null;
    if (view === 'list') this.contact = null;
    this.clean = this.content;
    // Revient en haut du nouvel écran s'il commence au-dessus de la partie visible
    setTimeout(() => {
      const top = document.getElementById('pr-top');
      if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
    });
  }

  private get content(): string {
    if (this.view === 'contact') return JSON.stringify(this.form);
    if (this.view === 'editor') {
      const { name, subject, body } = this.editor ?? {};
      return JSON.stringify([name, subject, body]);
    }
    return '';
  }

  get changed(): boolean {
    return this.content !== this.clean;
  }

  /** Demande confirmation avant de perdre une saisie */
  private async canLeave(): Promise<boolean> {
    if (!this.changed) return true;
    return this.notify.confirm({
      title: 'Quitter sans enregistrer ?',
      message: 'Vos modifications seront perdues.',
      confirmLabel: 'Quitter',
      cancelLabel: 'Continuer',
      danger: true,
    });
  }

  async back() {
    if (!(await this.canLeave())) return;
    this.leave();
  }

  /** Après un e-mail écrit depuis une fiche, on revient à cette fiche */
  private leave() {
    if (this.view === 'editor' && this.contact) this.openContact(this.contact);
    else this.show('list');
  }

  // ---------------- Contacts : fiche ----------------

  private emptyForm() {
    return { prenom: '', nom: '', email: '', societe: '', id_song: '', notes: '' };
  }

  openContact(row: ContactRow | null) {
    this.contact = row;
    this.form = this.emptyForm();
    if (row) {
      for (const key of Object.keys(this.form) as (keyof typeof this.form)[])
        this.form[key] = row.data[key] ?? '';
    }
    this.show('contact');
  }

  /** Chanson de la fiche qui n'est plus (ou pas encore) dans la liste des chansons */
  get missingSong(): string {
    const id = this.contact?.data.id_song;
    if (!id || this.songs.some((s) => s.id === id)) return '';
    return this.contact?.data.titre_chanson || 'Chanson actuelle';
  }

  private songFields() {
    const song = this.songs.find((s) => s.id === this.form.id_song);
    if (song)
      return {
        id_song: song.id,
        lien_musique: `${window.location.origin}/song/${song.category}/${song.slug}`,
        titre_chanson: song.title,
      };
    // Chanson introuvable mais inchangée : on garde son lien au lieu de l'effacer
    if (this.form.id_song) return {};
    return { id_song: '', lien_musique: '', titre_chanson: '' };
  }

  async saveContact(thenSend = false) {
    const form = this.form;
    form.email = form.email.trim();
    if (!form.prenom.trim() && !form.nom.trim()) {
      this.notify.warning('Indiquez au moins un prénom ou un nom.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(form.email)) {
      this.notify.warning("L'adresse e-mail est absente ou incomplète.");
      return;
    }
    if (thenSend && !form.id_song) {
      this.notify.warning('Choisissez la chanson à présenter avant d’envoyer.');
      return;
    }
    if (this.busy) return;
    const payload = { ...form, ...this.songFields() };
    const existing = this.contact;
    let id = existing?.id;
    this.busy = true;
    try {
      if (existing) {
        checkResponse(await this.prospectService.updateProspect({ id: existing.id, ...payload }));
      } else {
        id = checkResponse(await this.prospectService.createProspect(payload)).data?.id;
      }
      this.clean = this.content;
      await this.load();
    } catch {
      this.notify.error("Le contact n'a pas pu être enregistré. Réessayez dans un instant.");
      return;
    } finally {
      this.busy = false;
    }
    if (!existing) {
      this.filter = '';
      this.query = '';
      this.refresh();
      this.show('list');
    }
    const row = this.rows.find((r) => r.id === id);
    if (thenSend && row) {
      await this.sendPresentation(row);
      return;
    }
    this.notify.success(existing ? 'Le contact est mis à jour.' : 'Le contact est ajouté.');
  }

  async sendPresentation(row: ContactRow) {
    if (this.busy) return;
    if (this.view === 'contact' && this.changed) {
      this.notify.warning("Enregistrez d'abord vos modifications.");
      return;
    }
    const ok = await this.notify.confirm({
      title: `Présenter « ${row.data.titre_chanson} » à ${row.name} ?`,
      message: `L'e-mail part tout de suite à ${row.data.email}.\nSans réponse, le site envoie un rappel après 10, 30 et 60 jours.`,
      confirmLabel: 'Envoyer',
    });
    if (!ok) return;
    this.busy = true;
    try {
      checkResponse(await this.prospectService.sendPresentation(row.id));
      this.notify.success(`La présentation est partie à ${row.data.email}.`);
    } catch {
      this.notify.error(
        "L'e-mail n'a pas pu être envoyé. Le contact reste « À présenter » : réessayez dans un instant."
      );
    } finally {
      this.busy = false;
    }
    await this.load();
  }

  async markReplied(row: ContactRow) {
    const ok = await this.notify.confirm({
      title: `${row.name} a répondu ?`,
      message: 'Les rappels automatiques seront arrêtés définitivement pour ce contact.',
      confirmLabel: 'Oui, arrêter les rappels',
    });
    if (!ok) return;
    try {
      checkResponse(await this.prospectService.markReplied(row.id));
      this.notify.success('Les rappels sont arrêtés.');
    } catch {
      this.notify.error("Les rappels n'ont pas pu être arrêtés. Réessayez dans un instant.");
    }
    await this.load();
  }

  async deleteContact(row: ContactRow) {
    const ok = await this.notify.confirm({
      title: `Supprimer ${row.name} ?`,
      message:
        'Le contact et son historique seront supprimés, et ses rappels arrêtés. Cette action est définitive.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      checkResponse(await this.prospectService.deleteProspect(row.id));
    } catch {
      this.notify.error("Le contact n'a pas pu être supprimé. Réessayez dans un instant.");
      return;
    }
    this.notify.success('Le contact a été supprimé.');
    this.show('list');
    await this.load();
  }

  // ---------------- Textes des e-mails ----------------

  async loadTemplates() {
    try {
      const [auto, saved] = await Promise.all([
        this.prospectService.listTemplates(),
        this.prospectService.listSavedTemplates(),
      ]);
      const autoData = checkResponse(auto).data;
      const savedData = checkResponse(saved).data;
      this.autoTemplates = Array.isArray(autoData) ? autoData : [];
      this.savedTemplates = Array.isArray(savedData) ? savedData : [];
      this.templatesFailed = false;
    } catch {
      this.templatesFailed = true;
    }
  }

  private openEditor(values: Partial<EmailEditor> & Pick<EmailEditor, 'kind'>) {
    this.editor = {
      contact: null,
      id: '',
      custom: false,
      source: '',
      naming: false,
      name: '',
      subject: '',
      body: '',
      ...values,
    };
    this.show('editor');
  }

  async writeTo(row: ContactRow) {
    if (!(await this.canLeave())) return;
    this.openEditor({ kind: 'write', contact: row });
  }

  editAuto(t: AutoTemplate) {
    this.openEditor({
      kind: 'auto',
      id: t.key,
      custom: t.custom,
      name: this.autoTexts[t.key]?.label ?? t.label,
      subject: t.subject,
      body: t.body,
    });
  }

  editSaved(t: SavedTemplate | null) {
    this.openEditor({
      kind: 'saved',
      id: t?.id ?? '',
      name: t?.name ?? '',
      subject: t?.subject ?? '',
      body: t?.body ?? '',
    });
  }

  async chooseSource(source: string) {
    const editor = this.editor;
    if (!editor) return;
    const previous = editor.source;
    editor.source = source;
    if (this.changed && (editor.subject || editor.body)) {
      const ok = await this.notify.confirm({
        title: 'Remplacer votre texte ?',
        message: 'Le texte déjà écrit sera perdu.',
        confirmLabel: 'Remplacer',
        danger: true,
      });
      if (!ok) {
        editor.source = previous;
        return;
      }
    }
    const id = source.slice(source.indexOf(':') + 1);
    const template = source.startsWith('saved:')
      ? this.savedTemplates.find((t) => t.id === id)
      : this.autoTemplates.find((t) => t.key === id);
    editor.subject = template?.subject ?? '';
    editor.body = template?.body ?? '';
    this.clean = this.content;
  }

  /** Ajoute une information du contact à l'endroit du curseur */
  insert(code: string, area: HTMLTextAreaElement) {
    if (!this.editor) return;
    const { selectionStart: start, selectionEnd: end } = area;
    this.editor.body = this.editor.body.slice(0, start) + code + this.editor.body.slice(end);
    setTimeout(() => {
      area.focus();
      area.setSelectionRange(start + code.length, start + code.length);
    });
  }

  private valueOf(p: (typeof this.placeholders)[number]): string {
    const contact = this.editor?.contact;
    return contact ? (contact.data[p.field] ?? '') : p.example;
  }

  /** Texte tel que le contact le recevra */
  preview(text: string): string {
    return this.placeholders.reduce((t, p) => t.split(p.code).join(this.valueOf(p)), text);
  }

  /** Informations utilisées dans le texte mais absentes de la fiche du contact */
  get emptyFields(): string {
    const text = `${this.editor?.subject} ${this.editor?.body}`;
    return this.placeholders
      .filter((p) => text.includes(p.code) && !this.valueOf(p).trim())
      .map((p) => p.label.toLowerCase())
      .join(', ');
  }

  private checkText(): boolean {
    if (this.editor?.subject.trim() && this.editor.body.trim()) return true;
    this.notify.warning("Remplissez l'objet et le texte de l'e-mail.");
    return false;
  }

  async sendEmail() {
    const editor = this.editor;
    const row = editor?.contact;
    if (!editor || !row || this.busy || !this.checkText()) return;
    const missing = this.emptyFields;
    const ok = await this.notify.confirm({
      title: `Envoyer cet e-mail à ${row.name} ?`,
      message:
        `Il part tout de suite à ${row.data.email}.` +
        (missing ? `\nAttention, sa fiche n'indique pas : ${missing}. Ces mots seront vides.` : ''),
      confirmLabel: 'Envoyer',
    });
    if (!ok) return;
    this.busy = true;
    try {
      checkResponse(
        await this.prospectService.sendEmail(row.id, {
          subject: editor.subject.trim(),
          body: editor.body.trim(),
        })
      );
      this.notify.success(`L'e-mail est parti à ${row.data.email}.`);
      await this.load();
      this.leave();
    } catch {
      this.notify.error(
        "L'e-mail n'a pas pu être envoyé. Votre texte est toujours là : réessayez dans un instant."
      );
    } finally {
      this.busy = false;
    }
  }

  /** Demande le nom du modèle : l'objet est proposé, il reste à valider */
  nameTemplate() {
    const editor = this.editor;
    if (!editor || !this.checkText()) return;
    editor.name = editor.subject.trim().slice(0, 120);
    editor.naming = true;
    setTimeout(() => {
      const field = document.getElementById('pr-new-name') as HTMLInputElement | null;
      field?.focus();
      field?.select();
    });
  }

  async saveText() {
    const editor = this.editor;
    if (!editor || this.busy || !this.checkText()) return;
    const name = editor.name.trim();
    if (!name) {
      this.notify.warning('Donnez un nom au modèle pour le retrouver.');
      return;
    }
    const text = { subject: editor.subject.trim(), body: editor.body.trim() };
    this.busy = true;
    try {
      const response =
        editor.kind === 'auto'
          ? await this.prospectService.updateTemplate(editor.id, text)
          : editor.kind === 'saved' && editor.id
            ? await this.prospectService.updateSavedTemplate(editor.id, { name, ...text })
            : await this.prospectService.createSavedTemplate({ name, ...text });
      const { data } = checkResponse(response);
      await this.loadTemplates();
      this.notify.success(
        editor.kind === 'auto'
          ? 'Les prochains envois utiliseront ce texte.'
          : `Le modèle « ${name} » est enregistré.`
      );
      if (editor.kind === 'write') {
        // On reste sur l'e-mail en cours d'écriture, avec le nouveau modèle choisi dans la liste
        editor.naming = false;
        editor.name = '';
        if (this.savedTemplates.some((t) => t.id === data?.id)) editor.source = 'saved:' + data.id;
        this.clean = this.content;
      } else {
        this.leave();
      }
    } catch {
      this.notify.error("Le texte n'a pas pu être enregistré. Réessayez dans un instant.");
    } finally {
      this.busy = false;
    }
  }

  async resetAuto() {
    const editor = this.editor;
    if (!editor) return;
    const ok = await this.notify.confirm({
      title: `Rétablir le texte d'origine ?`,
      message: `Votre version de « ${editor.name} » sera supprimée.`,
      confirmLabel: 'Rétablir',
      danger: true,
    });
    if (!ok) return;
    try {
      const { data } = checkResponse(await this.prospectService.resetTemplate(editor.id));
      editor.subject = data.subject;
      editor.body = data.body;
      editor.custom = false;
      this.clean = this.content;
      this.notify.success("Le texte d'origine est rétabli.");
      await this.loadTemplates();
    } catch {
      this.notify.error("Le texte n'a pas pu être rétabli. Réessayez dans un instant.");
    }
  }

  async deleteSaved() {
    const editor = this.editor;
    if (!editor) return;
    const ok = await this.notify.confirm({
      title: 'Supprimer ce modèle ?',
      message: 'Les e-mails déjà envoyés ne changent pas. Cette action est définitive.',
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      checkResponse(await this.prospectService.deleteSavedTemplate(editor.id));
    } catch {
      this.notify.error("Le modèle n'a pas pu être supprimé. Réessayez dans un instant.");
      return;
    }
    this.notify.success('Le modèle a été supprimé.');
    this.leave();
    await this.loadTemplates();
  }
}
