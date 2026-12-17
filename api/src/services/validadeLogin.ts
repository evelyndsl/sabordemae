// O login do admin vale até o próximo 22:45 (Brasília), e no máximo 12 h. Assim o painel esquecido
// aberto à noite cai para a tela de login e para de consultar a API, e o banco (Neon) pode suspender.
// A recusa do token (401) não consulta o banco.
export const CORTE_LOGIN_ADMIN = "22:45";
const VALIDADE_MAXIMA_S = 12 * 3600;
const DIA_S = 24 * 3600;
// Brasília é UTC-3 o ano todo (sem horário de verão desde 2019).
const FUSO_BRASILIA_S = -3 * 3600;

/** Segundos de validade de um login feito em `agora`. */
export function validadeLoginAdmin(agora: Date, corte = CORTE_LOGIN_ADMIN): number {
  const [h, m] = corte.split(":").map(Number);
  const agoraS = (((Math.floor(agora.getTime() / 1000) + FUSO_BRASILIA_S) % DIA_S) + DIA_S) % DIA_S;
  let ateCorte = h! * 3600 + m! * 60 - agoraS;
  if (ateCorte <= 0) ateCorte += DIA_S;
  return Math.min(ateCorte, VALIDADE_MAXIMA_S);
}
