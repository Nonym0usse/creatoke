import { firstValueFrom, isObservable } from 'rxjs';

/**
 * L'intercepteur HTTP ne rejette pas les erreurs : il renvoie une réponse sans statut.
 * À utiliser autour d'un appel à l'API pour qu'un échec soit bien traité comme un échec.
 */
export const checkResponse = <T>(response: T): T => {
  const status = (response as { status?: number } | undefined)?.status ?? 0;
  if (status < 200 || status >= 300) throw new Error('Échec de la requête');
  return response;
};

/** Même contrôle, en gardant l'erreur d'origine pour pouvoir lire le message de l'API. */
export const unwrap = async <T>(request: Promise<T>): Promise<T> => {
  const response = await request;
  if (isObservable(response)) await firstValueFrom(response); // rejette avec l'erreur d'origine
  return checkResponse(response);
};
