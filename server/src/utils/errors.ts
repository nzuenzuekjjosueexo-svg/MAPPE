// [MODIF] Codes d'erreur structurés renvoyés par le serveur pour permettre la localisation client (i18n).

export type ServerErrorCode =
  | 'RATE_LIMITED'
  | 'IP_BLOCKED'
  | 'AUTH_FAILED'
  | 'ACCOUNT_BANNED'
  | 'NAME_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'NAME_PROFANITY'
  | 'NAME_RESERVED'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NOT_HOST'
  | 'GAME_ALREADY_STARTED'
  | 'INVALID_CARD'
  | 'INVALID_ACTION'
  | 'INSUFFICIENT_COINS'
  | 'INSUFFICIENT_SHARDS'
  | 'NO_PACK_AVAILABLE'
  | 'REPORT_INVALID'
  | 'AMBIGUOUS_PLAYER'
  | 'PLAYER_NOT_FOUND'
  | 'EXPORT_FAILED'
  | 'INTERNAL_ERROR';

export function serverError(
  code: ServerErrorCode,
  error: string,
  extra?: Record<string, unknown>,
): { ok: false; code: ServerErrorCode; error: string } & Record<string, unknown> {
  return {
    ok: false,
    code,
    error,
    ...(extra ?? {}),
  };
}
