/**
 * Cabeçalho opcional para a UI autenticar nas rotas de API quando
 * `PREDBASK_API_TOKEN` está configurado no servidor.
 *
 * Defina `NEXT_PUBLIC_PREDBASK_API_TOKEN` com o mesmo valor para que o
 * navegador envie o token. Sem essas variáveis, as rotas ficam abertas.
 */
export function getApiAuthHeaders(): Record<string, string> {
  const token = process.env.NEXT_PUBLIC_PREDBASK_API_TOKEN;
  return token ? { 'x-api-key': token } : {};
}
