-- Órbita Play: Quebra-cabeça e Caça-palavras. Só acrescenta valores.
ALTER TYPE "PlayGameType" ADD VALUE IF NOT EXISTS 'PUZZLE';
ALTER TYPE "PlayGameType" ADD VALUE IF NOT EXISTS 'WORD_SEARCH';
