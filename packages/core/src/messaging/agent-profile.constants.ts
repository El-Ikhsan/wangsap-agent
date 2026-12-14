import type { AgentProfile } from './messaging.types';

/** Profil bawaan asisten; ditimpa pengaturan global lalu per bot (app_settings 'agent.profile'). */
export const DEFAULT_AGENT_PROFILE: AgentProfile = {
  enabled: false,
  senderName: 'Tim Rekrutmen',
  company: '',
  // Tanpa panggilan (Kak/Mas/Mbak, …): asisten hanya memakai panggilan bila disebut di gaya bahasa.
  style: 'Sopan, hangat, santai; kalimat pendek seperti chat WhatsApp.',
  workDays: [1, 2, 3, 4, 5],
  workStart: '08:00',
  workEnd: '17:00',
  holdingInHours: 'Baik, pertanyaannya saya cek dulu ya. Nanti saya kabari kembali 🙏',
  holdingOffHours:
    'Terima kasih pesannya. Saat ini sudah di luar jam kerja, {{hari_kerja_berikutnya}} ' +
    'akan saya cek dan saya informasikan kembali 🙏',
};
