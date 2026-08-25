import { randomUUID } from 'node:crypto';
import type { Player } from '../types/game.js';

const BOT_NAMES = ['Robot Alpha', 'Robot Beta', 'Robot Gamma', 'Robot Delta'] as const;

/** Synthetic bot ids — never registered in identity.ts. */
export function isBotUserId(userId: string): boolean {
  return userId.startsWith('bot_');
}

export function createBotUserId(): string {
  return `bot_${randomUUID()}`;
}

export function createBotDisplayName(index: number): string {
  return BOT_NAMES[index % BOT_NAMES.length];
}

/** Builds a room player entry for a bot (no socket, always connected). */
export function createBotPlayer(name: string, userId: string = createBotUserId()): Player {
  return {
    userId,
    socketId: null,
    name,
    hand: [],
    eliminated: false,
    connected: true,
    // Un robot ne quitte jamais la table de lui-même.
    left: false,
  };
}
