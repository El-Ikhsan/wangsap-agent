import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

/**
 * Minta input tanpa menampilkannya di terminal (untuk password).
 * Sengaja tidak menerima password lewat argumen: argumen tersimpan di history shell & `ps`.
 */
export function promptHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error('butuh terminal interaktif untuk memasukkan password'));
  }
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}
