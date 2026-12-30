/**
 * Télécharge un mp3 ou un wav sous un nom lisible.
 *
 * Les fichiers sont sur un autre domaine que le site : un simple lien, même avec l'attribut
 * « download », ouvre le lecteur du navigateur au lieu de télécharger. On lit donc le fichier,
 * puis on l'enregistre depuis la page.
 *
 * L'hébergeur sert /uploads/… lui-même, sans l'en-tête CORS nécessaire à cette lecture. Avec
 * l'extension doublée (« titre.mp3.mp3 »), la demande passe par l'API, qui l'ajoute (voir app.ts).
 */
export async function downloadAudio(url: string, title: string): Promise<void> {
  const extension = /\.(mp3|wav)$/i.exec(url)?.[0] ?? '';
  const response = await fetch(url + extension);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blobUrl = URL.createObjectURL(await response.blob());

  const link = document.createElement('a');
  link.href = blobUrl;
  // Sans les points de fin du titre : « Titre... » donnerait « Titre....mp3 »
  const name =
    title
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/[.…\s]+(?=$| \()/g, '')
      .trim() || 'creatoke';
  link.download = name + (extension.toLowerCase() || '.mp3');
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Safari lit le fichier après le clic : le libérer tout de suite annulerait le téléchargement
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}
