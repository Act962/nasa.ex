// Código da sala da partida ao vivo (spec 0205).

type RandomSource = () => number;

/** Código da sala: 4 caracteres, sem 0/O/1/I (fáceis de confundir no telão). */
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newRoomCode(random: RandomSource = Math.random): string {
  return Array.from({ length: 4 }, () => ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)]).join("");
}

export function normalizeRoomCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}
