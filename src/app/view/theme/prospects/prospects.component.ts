import { Component, OnInit } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { ProspectService, SavedTemplate } from 'src/app/core/services/api/prospect.service';
import { SongService } from 'src/app/core/services/api/song.service';
import { CategoryService } from 'src/app/core/services/api/category.service';
import { NotifyService } from 'src/app/core/services/global/notify.service';

/**
 * Éditeur d'e-mail. Avec un contact : e-mail personnalisé à lui envoyer ;
 * sans contact : création ou modification d'un modèle.
 */
interface EmailEditor {
    prospect: any | null;
    source: string;             // modèle choisi dans la liste (« saved:id », « sequence:clé » ou vide)
    template: SavedTemplate | null; // modèle personnel d'origine, que l'on peut mettre à jour
    naming: boolean;            // champ « nom du modèle » affiché
    name: string;
    subject: string;
    body: string;
    loaded: string;             // texte de départ, pour savoir s'il a été modifié
}

@Component({
    selector: 'app-prospects',
    templateUrl: './prospects.component.html',
    styleUrls: ['./prospects.component.scss']
})
export class ProspectsComponent implements OnInit {

    prospects: any[] = [];
    songs: any[] = [];
    picturebackground: any;
    loading = false;

    showForm = false;
    editingId: string | null = null;
    form = this.emptyForm();

    expandedId: string | null = null;

    // Encadré « Comment ça marche » : ouvert par défaut tant qu'il n'y a aucun contact
    showHow = true;

    // Édition des emails de la séquence (sujet + corps texte).
    showTemplates = false;
    templates: any[] = [];
    selectedTemplateKey = '';
    templateForm = { subject: '', body: '' };
    templateLoading = false;
    placeholders = ['{prenom}', '{nom}', '{societe}', '{titre}', '{lien}'];

    // Modèles personnels et éditeur d'e-mail
    showSaved = false;
    savedTemplates: SavedTemplate[] = [];
    editor: EmailEditor | null = null;

    statusLabels: any = {
        draft: 'Brouillon',
        active: 'Séquence en cours',
        replied: 'A répondu',
        closed: 'En attente (J+90)'
    };

    stepLabels: any = {
        0: 'Non envoyé',
        1: 'Envoi initial (J0)',
        2: '1er rappel (J+10)',
        3: '2e rappel (J+30)',
        4: '3e rappel (J+60)'
    };

    constructor(
        private prospectService: ProspectService,
        private songService: SongService,
        private categoryService: CategoryService,
        private title: Title,
        private notify: NotifyService
    ) { }

    ngOnInit(): void {
        this.loadProspects();
        this.loadSavedTemplates();
        this.songService.getAllSongs().then((music) => this.songs = music.data).catch((err) => console.error(err));
        this.getBackground();
        this.title.setTitle('Créatoke | Contacts');
    }

    emptyForm() {
        return {
            nom: '',
            prenom: '',
            email: '',
            societe: '',
            id_song: '',
            notes: ''
        };
    }

    loadProspects() {
        this.prospectService.listProspects()
            .then(r => {
                this.prospects = r.data;
                if (this.prospects?.length) this.showHow = false;
            })
            .catch((err) => console.error(err));
    }

    async openCreate() {
        if (!(await this.canDropText())) return;
        this.closePanels();
        this.editingId = null;
        this.form = this.emptyForm();
        this.showForm = true;
    }

    async openEdit(prospect: any) {
        if (!(await this.canDropText())) return;
        this.closePanels();
        this.editingId = prospect.id;
        this.form = {
            nom: prospect.nom ?? '',
            prenom: prospect.prenom ?? '',
            email: prospect.email ?? '',
            societe: prospect.societe ?? '',
            id_song: prospect.id_song ?? '',
            notes: prospect.notes ?? ''
        };
        this.showForm = true;
    }

    cancelForm() {
        this.showForm = false;
        this.editingId = null;
    }

    private songFields() {
        const song = this.songs.find(s => s.id === this.form.id_song);
        if (!song) return { id_song: '', lien_musique: '', titre_chanson: '' };
        return {
            id_song: song.id,
            lien_musique: `${window.location.origin}/song/${song.category}/${song.slug}`,
            titre_chanson: song.title
        };
    }

    submit() {
        if (!this.form.email || (!this.form.nom && !this.form.prenom)) {
            this.notify.warning('Renseignez au minimum un nom ou un prénom, et une adresse email.');
            return;
        }
        this.loading = true;
        const payload = { ...this.form, ...this.songFields() };
        const request = this.editingId
            ? this.prospectService.updateProspect({ id: this.editingId, ...payload })
            : this.prospectService.createProspect(payload);

        request
            .then(() => {
                this.notify.success(this.editingId ? 'Le contact est mis à jour.' : 'Le contact est ajouté.');
                this.showForm = false;
                this.editingId = null;
                this.loadProspects();
            })
            .catch(() => this.notify.error('Le contact n\'a pas pu être enregistré. Réessayez dans un instant.'))
            .finally(() => this.loading = false);
    }

    async sendPresentation(prospect: any) {
        const ok = await this.notify.confirm({
            title: `Envoyer l'email de présentation à ${prospect.prenom} ${prospect.nom} ?`,
            message: `Il partira à ${prospect.email}.\nLes relances automatiques (J+10, J+30, J+60) démarreront ensuite.`,
            confirmLabel: 'Envoyer',
        });
        if (!ok) return;
        this.loading = true;
        this.prospectService.sendPresentation(prospect.id)
            .then(() => {
                this.notify.success(`L'email de présentation est parti à ${prospect.email}.`);
                this.loadProspects();
            })
            .catch(() => this.notify.error('L\'email n\'a pas pu être envoyé. Réessayez dans un instant.'))
            .finally(() => this.loading = false);
    }

    async markReplied(prospect: any) {
        const ok = await this.notify.confirm({
            title: `${prospect.prenom} ${prospect.nom} a répondu ?`,
            message: 'Les relances automatiques seront arrêtées pour ce contact.',
            confirmLabel: 'Oui, a répondu',
        });
        if (!ok) return;
        this.prospectService.markReplied(prospect.id)
            .then(() => {
                this.notify.success('Contact marqué « A répondu » : les relances sont arrêtées.');
                this.loadProspects();
            })
            .catch(() => this.notify.error('Le contact n\'a pas pu être mis à jour. Réessayez dans un instant.'));
    }

    async delete(prospect: any) {
        const ok = await this.notify.confirm({
            title: `Supprimer ${prospect.prenom} ${prospect.nom} ?`,
            message: 'Le contact et son historique seront supprimés. Cette action est définitive.',
            confirmLabel: 'Supprimer',
            danger: true,
        });
        if (!ok) return;
        this.prospectService.deleteProspect(prospect.id)
            .then(() => {
                this.notify.success('Le contact a été supprimé.');
                this.loadProspects();
            })
            .catch(() => this.notify.error('Le contact n\'a pas pu être supprimé. Réessayez dans un instant.'));
    }

    // Un seul panneau ouvert à la fois
    private closePanels() {
        this.showForm = false;
        this.showTemplates = false;
        this.showSaved = false;
        this.editor = null;
    }

    // ---------------- E-mails personnalisés et modèles personnels ----------------

    async loadSavedTemplates() {
        try {
            this.savedTemplates = (await this.prospectService.listSavedTemplates()).data;
        } catch (err) {
            console.error(err);
        }
    }

    async toggleSaved() {
        if (!(await this.canDropText())) return;
        const open = !this.showSaved;
        this.closePanels();
        this.showSaved = open;
        if (open) this.loadSavedTemplates();
    }

    private openEditor(values: Partial<EmailEditor>) {
        this.closePanels();
        this.editor = {
            prospect: null, source: '', template: null, naming: false, name: '', subject: '', body: '', loaded: '', ...values
        };
        this.editor.loaded = this.editorText;
        setTimeout(() => document.getElementById('pr-editor')?.scrollIntoView({ block: 'start' }));
    }

    async writeTo(prospect: any) {
        if (!(await this.canDropText())) return;
        this.openEditor({ prospect });
        // Textes de la séquence proposés comme point de départ
        if (!this.templates.length) {
            this.prospectService.listTemplates().then(r => this.templates = r.data).catch((err) => console.error(err));
        }
    }

    newTemplate() {
        this.openEditor({ naming: true });
    }

    editSaved(template: SavedTemplate) {
        this.openEditor({ naming: true, template, name: template.name, subject: template.subject, body: template.body });
    }

    async closeEditor() {
        if (!(await this.canDropText())) return;
        const backToList = !this.editor?.prospect;
        this.closePanels();
        this.showSaved = backToList;
    }

    private get editorText(): string {
        return this.editor ? `${this.editor.subject}\n${this.editor.body}` : '';
    }

    /** Demande confirmation avant de perdre un texte modifié */
    private async canDropText(): Promise<boolean> {
        if (!this.editor || !this.editorText.trim() || this.editorText === this.editor.loaded) return true;
        return this.notify.confirm({
            title: 'Abandonner ce texte ?',
            message: 'Vos modifications ne sont pas enregistrées.',
            confirmLabel: 'Abandonner',
            danger: true,
        });
    }

    async chooseSource(source: string) {
        const editor = this.editor;
        if (!editor) return;
        const previous = editor.source;
        editor.source = source;
        if (!(await this.canDropText())) {
            editor.source = previous;
            return;
        }
        const [kind, id] = [source.split(':')[0], source.slice(source.indexOf(':') + 1)];
        const saved = kind === 'saved' ? this.savedTemplates.find(t => t.id === id) : undefined;
        const template = saved ?? (kind === 'sequence' ? this.templates.find(t => t.key === id) : undefined);
        editor.template = saved ?? null;
        editor.name = saved?.name ?? '';
        editor.naming = false;
        editor.subject = template?.subject ?? '';
        editor.body = template?.body ?? '';
        editor.loaded = this.editorText;
    }

    /** Ajoute une variable à l'endroit du curseur */
    insertPlaceholder(placeholder: string, area: HTMLTextAreaElement) {
        if (!this.editor) return;
        const { selectionStart: start, selectionEnd: end } = area;
        this.editor.body = this.editor.body.slice(0, start) + placeholder + this.editor.body.slice(end);
        setTimeout(() => {
            area.focus();
            area.setSelectionRange(start + placeholder.length, start + placeholder.length);
        });
    }

    private valueOf(placeholder: string): string {
        const p = this.editor?.prospect;
        const values: Record<string, string> = {
            '{prenom}': p?.prenom, '{nom}': p?.nom, '{societe}': p?.societe, '{titre}': p?.titre_chanson, '{lien}': p?.lien_musique
        };
        return values[placeholder] ?? '';
    }

    /** Texte tel que le contact le recevra */
    preview(text: string): string {
        return this.placeholders.reduce((result, p) => result.split(p).join(this.valueOf(p)), text);
    }

    /** Variables utilisées alors que la fiche du contact ne les renseigne pas */
    get emptyPlaceholders(): string[] {
        return this.placeholders.filter(p => this.editorText.includes(p) && !this.valueOf(p).trim());
    }

    private checkEditor(): boolean {
        if (this.editor?.subject.trim() && this.editor.body.trim()) return true;
        this.notify.warning('Le sujet et le texte de l\'e-mail doivent être remplis.');
        return false;
    }

    async sendCustomEmail() {
        const editor = this.editor;
        if (!editor?.prospect || this.loading || !this.checkEditor()) return;
        const { prospect } = editor;
        const missing = this.emptyPlaceholders;
        const ok = await this.notify.confirm({
            title: `Envoyer cet e-mail à ${prospect.prenom} ${prospect.nom} ?`,
            message: `Il partira tout de suite à ${prospect.email}.`
                + (missing.length ? `\nAttention, sa fiche ne renseigne pas : ${missing.join(', ')}. Ces mots seront vides.` : ''),
            confirmLabel: 'Envoyer',
        });
        if (!ok) return;
        this.loading = true;
        try {
            await this.prospectService.sendEmail(prospect.id, { subject: editor.subject.trim(), body: editor.body.trim() });
            this.notify.success(`L'e-mail est parti à ${prospect.email}.`);
            this.closePanels();
        } catch {
            this.notify.error('L\'e-mail n\'a pas pu être envoyé. Votre texte est toujours là : réessayez dans un instant.');
        } finally {
            this.loading = false;
            this.loadProspects();
        }
    }

    /** Enregistre le texte comme modèle : met à jour celui d'origine, ou en crée un nouveau */
    async saveAsTemplate(update: boolean) {
        const editor = this.editor;
        if (!editor || this.templateLoading || !this.checkEditor()) return;
        const name = editor.name.trim();
        if (!name) {
            this.notify.warning('Donnez un nom au modèle pour le retrouver.');
            return;
        }
        const data = { name, subject: editor.subject.trim(), body: editor.body.trim() };
        this.templateLoading = true;
        try {
            const saved = (update && editor.template
                ? await this.prospectService.updateSavedTemplate(editor.template.id, data)
                : await this.prospectService.createSavedTemplate(data)).data;
            await this.loadSavedTemplates();
            this.notify.success(`Le modèle « ${saved.name} » est enregistré.`);
            if (!editor.prospect) {
                this.closePanels();
                this.showSaved = true;
                return;
            }
            // E-mail en cours : on reste dessus, rattaché au modèle enregistré
            editor.template = saved;
            editor.source = `saved:${saved.id}`;
            editor.naming = false;
            editor.loaded = this.editorText;
        } catch {
            this.notify.error('Le modèle n\'a pas pu être enregistré. Réessayez dans un instant.');
        } finally {
            this.templateLoading = false;
        }
    }

    async deleteSaved(template: SavedTemplate) {
        const ok = await this.notify.confirm({
            title: `Supprimer le modèle « ${template.name} » ?`,
            message: 'Les e-mails déjà envoyés ne changent pas. Cette action est définitive.',
            confirmLabel: 'Supprimer',
            danger: true,
        });
        if (!ok) return;
        try {
            await this.prospectService.deleteSavedTemplate(template.id);
            this.notify.success('Le modèle a été supprimé.');
        } catch {
            this.notify.error('Le modèle n\'a pas pu être supprimé. Réessayez dans un instant.');
        }
        this.loadSavedTemplates();
    }

    async toggleTemplates() {
        if (this.showTemplates) {
            this.showTemplates = false;
            return;
        }
        if (!(await this.canDropText())) return;
        this.closePanels();
        this.templateLoading = true;
        this.prospectService.listTemplates()
            .then(r => {
                this.templates = r.data;
                this.showTemplates = true;
                this.selectTemplate(this.selectedTemplateKey || this.templates[0]?.key);
            })
            .catch(() => this.notify.error('Les modèles d\'emails n\'ont pas pu être chargés. Réessayez dans un instant.'))
            .finally(() => this.templateLoading = false);
    }

    selectTemplate(key: string) {
        const template = this.templates.find(t => t.key === key);
        if (!template) return;
        this.selectedTemplateKey = key;
        this.templateForm = { subject: template.subject, body: template.body };
    }

    get selectedTemplate() {
        return this.templates.find(t => t.key === this.selectedTemplateKey);
    }

    saveTemplate() {
        if (!this.templateForm.subject.trim() || !this.templateForm.body.trim()) {
            this.notify.warning('Le sujet et le contenu de l\'email doivent être remplis.');
            return;
        }
        this.templateLoading = true;
        this.prospectService.updateTemplate(this.selectedTemplateKey, {
            subject: this.templateForm.subject.trim(),
            body: this.templateForm.body.trim()
        })
            .then(() => {
                const template = this.selectedTemplate;
                if (template) {
                    template.subject = this.templateForm.subject.trim();
                    template.body = this.templateForm.body.trim();
                    template.custom = true;
                }
                this.notify.success('Les prochains envois utiliseront ce texte.', { title: 'Modèle enregistré' });
            })
            .catch(() => this.notify.error('Le modèle n\'a pas pu être enregistré. Réessayez dans un instant.'))
            .finally(() => this.templateLoading = false);
    }

    async resetTemplate() {
        const template = this.selectedTemplate;
        if (!template) return;
        const ok = await this.notify.confirm({
            title: `Rétablir le texte par défaut pour « ${template.label} » ?`,
            message: 'Votre version personnalisée sera supprimée.',
            confirmLabel: 'Rétablir',
            danger: true,
        });
        if (!ok) return;
        this.templateLoading = true;
        this.prospectService.resetTemplate(this.selectedTemplateKey)
            .then(r => {
                template.subject = r.data.subject;
                template.body = r.data.body;
                template.custom = false;
                this.templateForm = { subject: r.data.subject, body: r.data.body };
                this.notify.success('Le texte par défaut est rétabli.');
            })
            .catch(() => this.notify.error('Le modèle n\'a pas pu être rétabli. Réessayez dans un instant.'))
            .finally(() => this.templateLoading = false);
    }

    toggleHistory(prospect: any) {
        this.expandedId = this.expandedId === prospect.id ? null : prospect.id;
    }

    lastSent(prospect: any): string {
        const history = prospect.history ?? [];
        if (!history.length) return '—';
        const last = history[history.length - 1];
        return this.formatDate(last.sentAt);
    }

    formatDate(timestamp: any): string {
        if (!timestamp) return '—';
        // L'API renvoie des dates ISO ; l'ancien format Firestore reste accepté.
        const seconds = timestamp._seconds ?? timestamp.seconds;
        const date = seconds !== undefined ? new Date(seconds * 1000) : new Date(timestamp);
        if (Number.isNaN(date.getTime())) return '—';
        return date.toLocaleDateString('fr-FR');
    }

    async getBackground() {
        this.categoryService.getBackgroundImg().then(r => { this.picturebackground = r.data[0]?.picture });
    }
}
