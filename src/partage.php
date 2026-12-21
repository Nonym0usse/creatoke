<?php
/**
 * Aperçu des liens partagés (Facebook, WhatsApp, LinkedIn, X…).
 *
 * Ces robots n'exécutent pas le JavaScript du site : le .htaccess leur envoie
 * cette page à la place de index.html. Elle renvoie le même index.html, avec le
 * titre, la description et la pochette de la chanson. Les visiteurs ne passent
 * jamais par ici.
 *
 *   partage.php?categorie=…&slug=…   index.html complété (slug facultatif)
 *   partage.php?pochette=<slug>      image de partage 1200 × 630 de la chanson
 *
 * Si l'API ne répond pas, on renvoie index.html (ou l'image du site) tel quel.
 */

const SITE = 'https://creatoke.com';
const API = 'https://api.creatoke.fr';
const LARGEUR = 1200;
const HAUTEUR = 630;

function telecharger(string $url): ?string
{
    if (function_exists('curl_init')) {
        $c = curl_init($url);
        curl_setopt_array($c, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_USERAGENT => 'Creatoke-Partage',
        ]);
        $corps = curl_exec($c);
        $ok = $corps !== false && curl_getinfo($c, CURLINFO_RESPONSE_CODE) === 200;
        return $ok ? $corps : null;
    }
    $corps = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 6]]));
    return $corps === false ? null : $corps;
}

/** Paramètre d'adresse : lettres, chiffres, tirets ; sinon chaîne vide. */
function parametre(string $nom): string
{
    $v = $_GET[$nom] ?? '';
    return is_string($v) && preg_match('/^[\p{L}\p{N}_-]{1,200}$/u', $v) ? $v : '';
}

function chanson(string $slug): ?array
{
    $s = json_decode(telecharger(API . '/admin/single-music/' . rawurlencode($slug)) ?? '', true);
    return is_array($s) && !empty($s['title']) ? $s : null;
}

function rubrique(string $slug): ?array
{
    $r = json_decode(telecharger(API . '/sections') ?? '', true);
    foreach ($r['data'] ?? [] as $s) {
        if (($s['slug'] ?? '') === $slug) return $s;
    }
    return null;
}

/** Texte sur une ligne, sans balises, coupé à la fin d'un mot. */
function propre(?string $texte, int $max): string
{
    $t = html_entity_decode(strip_tags($texte ?? ''), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $t = trim(preg_replace('/[\s\x{00A0}]+/u', ' ', $t) ?? '');
    if (!preg_match('/^.{' . $max . '}./us', $t)) return $t;
    preg_match('/^.{1,' . ($max - 1) . '}(?=\s)/us', $t, $m);
    return rtrim($m[0] ?? '', ' ,;:.') . '…';
}

/** Pochette entière au centre, sur un fond flou tiré de la pochette. */
function imagePartage(string $source): ?string
{
    if (!function_exists('imagecreatefromstring')) return null;
    $taille = @getimagesizefromstring($source);
    // Au-delà de 40 millions de pixels, le serveur manquerait de mémoire
    if (!$taille || $taille[0] * $taille[1] > 40000000) return null;
    @ini_set('memory_limit', '256M');
    $img = @imagecreatefromstring($source);
    if (!$img) return null;

    $l = imagesx($img);
    $h = imagesy($img);
    $cote = min($l, $h);

    // Fond : la pochette réduite à quelques pixels, floutée puis agrandie
    $mini = imagecreatetruecolor(48, 25);
    $bande = min($h, (int) round($l * HAUTEUR / LARGEUR));
    imagecopyresampled($mini, $img, 0, 0, 0, intdiv($h - $bande, 2), 48, 25, $l, $bande);
    for ($i = 0; $i < 4; $i++) imagefilter($mini, IMG_FILTER_GAUSSIAN_BLUR);
    // Agrandie par étapes et refloutée à chaque fois : sinon, on voit des carrés
    $fond = $mini;
    foreach ([[150, 79], [400, 210], [LARGEUR, HAUTEUR]] as [$fl, $fh]) {
        $etape = imagecreatetruecolor($fl, $fh);
        imagecopyresampled($etape, $fond, 0, 0, 0, 0, $fl, $fh, imagesx($fond), imagesy($fond));
        for ($i = 0; $i < 10; $i++) imagefilter($etape, IMG_FILTER_GAUSSIAN_BLUR);
        $fond = $etape;
    }
    imagefilledrectangle($fond, 0, 0, LARGEUR, HAUTEUR, imagecolorallocatealpha($fond, 21, 12, 48, 60));

    // Pochette carrée, comme sur le site
    $c = 550;
    imagecopyresampled(
        $fond, $img, intdiv(LARGEUR - $c, 2), intdiv(HAUTEUR - $c, 2),
        intdiv($l - $cote, 2), intdiv($h - $cote, 2), $c, $c, $cote, $cote
    );

    ob_start();
    imagejpeg($fond, null, 84);
    return ob_get_clean() ?: null;
}

// ---------- Image de partage ----------
if (isset($_GET['pochette'])) {
    $slug = parametre('pochette');
    $s = $slug !== '' ? chanson($slug) : null;
    $url = str_replace(' ', '%20', $s['image'] ?? '');
    // Uniquement nos propres fichiers
    $source = strpos($url, API . '/uploads/') === 0 ? telecharger($url) : null;
    $jpeg = $source !== null ? imagePartage($source) : null;

    if ($jpeg === null) {
        header('Cache-Control: no-store');
        header('Location: ' . ($source !== null ? $url : SITE . '/assets/images/partage.jpg'), true, 302);
        exit;
    }
    header('Content-Type: image/jpeg');
    header('Content-Length: ' . strlen($jpeg));
    header('Cache-Control: public, max-age=86400');
    echo $jpeg;
    exit;
}

// ---------- Page ----------
header('Content-Type: text/html; charset=utf-8');
// Jamais en cache : la même adresse sert index.html aux visiteurs
header('Cache-Control: no-store, private');
header('Vary: User-Agent');

$page = file_get_contents(__DIR__ . '/index.html');
$categorie = parametre('categorie');
$slug = parametre('slug');
$infos = null;

if ($slug !== '' && ($s = chanson($slug))) {
    $titre = propre($s['title'], 120);
    $artiste = propre($s['artist'] ?? '', 80);
    $infos = [
        'type' => 'music.song',
        'titre' => $titre . ' | Créatoké',
        'texte' => propre($s['description'] ?? '', 200)
            ?: ($artiste !== '' ? $artiste . '. ' : '') . 'À écouter sur Créatoké.',
        'url' => SITE . '/song/' . rawurlencode($s['category'] ?? $categorie) . '/' . rawurlencode($s['slug'] ?? $slug),
        // Le nom du fichier change avec la pochette : les réseaux reprennent alors la nouvelle
        'image' => SITE . '/partage.php?pochette=' . rawurlencode($slug) . '&v=' . substr(md5($s['image'] ?? ''), 0, 8),
        'alt' => 'Pochette de ' . $titre,
    ];
} elseif ($slug === '' && $categorie !== '' && ($r = rubrique($categorie))) {
    $infos = [
        'type' => 'website',
        'titre' => propre($r['label'] ?? '', 120) . ' | Créatoké',
        'texte' => propre($r['description'] ?? '', 200),
        'url' => SITE . '/song/' . rawurlencode($categorie),
        'image' => SITE . '/assets/images/partage.jpg',
        'alt' => 'Créatoké',
    ];
}

if ($infos) {
    $e = array_map(fn($v) => htmlspecialchars($v, ENT_QUOTES, 'UTF-8'), $infos);
    $balises = <<<HTML
<title>{$e['titre']}</title>
    <meta name="description" content="{$e['texte']}">
    <link rel="canonical" href="{$e['url']}">
    <meta property="og:site_name" content="Créatoké">
    <meta property="og:locale" content="fr_FR">
    <meta property="og:type" content="{$e['type']}">
    <meta property="og:title" content="{$e['titre']}">
    <meta property="og:description" content="{$e['texte']}">
    <meta property="og:url" content="{$e['url']}">
    <meta property="og:image" content="{$e['image']}">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="{$e['alt']}">
    <meta name="twitter:card" content="summary_large_image">
HTML;
    // Les balises générales du site laissent la place à celles de la page
    $nettoyee = preg_replace('/<meta\s+(?:property="og:|name="(?:twitter:|description"))[^>]*>\s*/i', '', $page);
    $complete = $nettoyee === null ? null
        : preg_replace_callback('/<title>.*?<\/title>/is', fn() => $balises, $nettoyee, 1);
    if ($complete) $page = $complete;
}

echo $page;
