<?php
/**
 * Plan du site pour Google et les autres moteurs (déclaré dans robots.txt).
 * Construit à la demande à partir du catalogue : une nouvelle chanson y figure
 * tout de suite, une chanson supprimée en disparaît.
 */

const SITE = 'https://creatoke.com';
const API = 'https://api.creatoke.fr';

function lire(string $chemin): ?array
{
    $url = API . $chemin;
    if (function_exists('curl_init')) {
        $c = curl_init($url);
        curl_setopt_array($c, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_USERAGENT => 'Creatoke-Plan-du-site',
        ]);
        $corps = curl_exec($c);
        if (curl_getinfo($c, CURLINFO_RESPONSE_CODE) !== 200) return null;
    } else {
        $corps = @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 8]]));
    }
    $json = json_decode((string) $corps, true);
    if (!is_array($json)) return null;
    return isset($json['data']) && is_array($json['data']) ? $json['data'] : $json;
}

function xml(string $texte): string
{
    return htmlspecialchars($texte, ENT_QUOTES | ENT_XML1 | ENT_SUBSTITUTE, 'UTF-8');
}

$chansons = lire('/admin/list-music');
if ($chansons === null) {
    // Catalogue indisponible : le moteur repassera, plutôt que de croire le site vide
    http_response_code(503);
    header('Retry-After: 3600');
    header('Cache-Control: no-store');
    exit;
}

$pages = [['url' => '/'], ['url' => '/aide'], ['url' => '/contact'], ['url' => '/contrats-licence']];

// Catégories qui contiennent au moins une chanson
$categories = array_unique(array_filter(array_map(fn($s) => $s['category'] ?? '', $chansons)));
foreach ($categories as $categorie) {
    $pages[] = ['url' => '/song/' . rawurlencode($categorie)];
}

foreach ($chansons as $s) {
    if (empty($s['slug']) || empty($s['category'])) continue;
    $pages[] = [
        'url' => '/song/' . rawurlencode($s['category']) . '/' . rawurlencode($s['slug']),
        'image' => str_replace(' ', '%20', $s['image'] ?? ''),
    ];
}

header('Content-Type: application/xml; charset=utf-8');
header('Cache-Control: public, max-age=3600');
echo '<?xml version="1.0" encoding="UTF-8"?>', "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">', "\n";
foreach ($pages as $p) {
    echo '  <url><loc>', xml(SITE . $p['url']), '</loc>';
    if (!empty($p['image'])) echo '<image:image><image:loc>', xml($p['image']), '</image:loc></image:image>';
    echo "</url>\n";
}
echo "</urlset>\n";
