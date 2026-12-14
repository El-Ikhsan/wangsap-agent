import type { Logger } from '@recap/config';
import { getUrlInfo, type WAMediaUploadFunction, type WAUrlInfo } from 'baileys';

/** Batas waktu membuka link + mengambil gambarnya (pesan tetap dikirim bila habis). */
const TIMEOUT_MS = 10_000;
/** Lebar thumbnail kecil (dipakai bila unggah gambar besar gagal). */
const THUMBNAIL_WIDTH = 192;
/** Sebagian situs (mis. Google Maps) hanya memberi judul & gambar ke perayap pratinjau. */
const HEADERS = { 'User-Agent': 'WhatsApp/2.23.20.0' };
const URL_RE = /https?:\/\/[^\s<>"'*]+/i;

/** Link pertama di teks (tanpa tanda baca penutup kalimat). */
export const firstUrl = (text: string) => text.match(URL_RE)?.[0]?.replace(/[.,;:!?)\]_~]+$/, '');

/**
 * Pratinjau link (judul + gambar) seperti saat mengirim dari HP — mis. peta Google Maps di
 * pesan undangan. Baileys hanya mengikuti redirect di domain yang sama, sedangkan link pendek
 * `maps.app.goo.gl` pindah ke `google.com`, jadi redirect diikuti di sini dulu.
 * Gagal/habis waktu → undefined (pesan dikirim tanpa pratinjau).
 */
export async function buildLinkPreview(
  text: string,
  upload: WAMediaUploadFunction | undefined,
  log: Logger,
): Promise<WAUrlInfo | undefined> {
  const url = firstUrl(text);
  if (!url) return undefined;
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: HEADERS,
    });
    await res.body?.cancel();
    const opts = {
      thumbnailWidth: THUMBNAIL_WIDTH,
      fetchOpts: { timeout: TIMEOUT_MS, headers: HEADERS },
    };
    const info =
      (upload
        ? await getUrlInfo(res.url, { ...opts, uploadImage: upload }).catch(() => undefined)
        : undefined) ?? (await getUrlInfo(res.url, opts));
    if (!info) return undefined;
    // Teks pesan tetap memuat link asli; WhatsApp mencocokkan pratinjau dengan teks itu.
    return { ...info, 'matched-text': url, 'canonical-url': url };
  } catch (err) {
    // Link tidak ikut dicatat utuh (bisa saja berisi data); cukup host-nya.
    log.warn({ err, host: new URL(url).host }, 'pratinjau link gagal — kirim tanpa pratinjau');
    return undefined;
  }
}
