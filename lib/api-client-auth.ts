/**
 * Cabeçalho opcional de sessão emitido pelo servidor para a UI autenticar
 * nas rotas de API quando `PREDBASK_API_TOKEN` está configurado no servidor,
 * sem precisar expor nenhuma variável `NEXT_PUBLIC_`.
 */
let uiSessionToken: string | null = null;

export function setApiSessionToken(token: string | null): void {
  uiSessionToken = token;
}

export function getApiAuthHeaders(): Record<string, string> {
  return uiSessionToken ? { 'x-predbask-session': uiSessionToken } : {};
}
