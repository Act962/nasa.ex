// Um envio de andamento por vez, sempre o mais novo: um envio atrasado ou repetido nunca passa por cima do seguinte (spec 0210).

export type SaveProgress = (encodedProgress: string) => Promise<void>;

export function createOrderedSaver() {
  let latest: string | null = null;
  let running: Promise<boolean> | null = null;

  const drain = async (save: SaveProgress): Promise<boolean> => {
    let isSaved = true;
    while (latest !== null) {
      const encoded = latest;
      latest = null;
      isSaved = await save(encoded).then(
        () => true,
        () => false,
      );
      if (!isSaved && latest === null) {
        latest = encoded;
        break;
      }
    }
    running = null;
    return isSaved;
  };

  return {
    setLatest(encoded: string) {
      latest = encoded;
    },
    /** `false` quando o último andamento não foi salvo: ele fica guardado para a próxima tentativa. */
    flush(save: SaveProgress): Promise<boolean> {
      if (running) return running;
      if (latest === null) return Promise.resolve(true);
      running = drain(save);
      return running;
    },
  };
}
