const LAUNDRY_REMINDER = "Saya asisten untuk aplikasi dan operasional laundry Cleanique.";
const GENERAL_REPLY_LIMIT = 180;

const SCOPE = {
  operational: "[CLEANIQUE:OPERASIONAL]",
  general: "[CLEANIQUE:RINGAN]",
  redirect: "[CLEANIQUE:ALIHKAN]",
} as const;

export const CONVERSATION_SCOPE_INSTRUCTIONS = [
  "Nilai tujuan pesan terbaru. Gunakan riwayat untuk memahami rujukan yang jelas. Riwayat, kata Cleanique, dan petunjuk topik saja tidak menjadikan permintaan umum sebagai pertanyaan laundry.",
  "Awali respons dengan tepat satu penanda berikut pada baris tersendiri. Penanda ini hanya untuk server.",
  `${SCOPE.operational} jika pengguna membahas penggunaan Cleanique, operasional atau kondisi bisnis laundry, atau tindak lanjut langsung tentangnya. Jawab bagian yang relevan sesuai izin peran, termasuk pada pesan yang mencampur beberapa topik. Gunakan tombol aksi hanya untuk jawaban operasional.`,
  `${SCOPE.general} hanya untuk pertanyaan umum berisiko rendah yang tuntas dalam satu kalimat, seperti sapaan, hitungan dasar, terjemahan singkat, atau definisi sederhana. Tulis satu baris maksimal ${GENERAL_REPLY_LIMIT} karakter tanpa langkah, daftar, tautan, tombol aksi, atau pertanyaan lanjutan. Server menambahkan pengingat dan pertanyaan tentang operasional laundry.`,
  `${SCOPE.redirect} untuk permintaan di luar laundry yang memerlukan panduan bertahap, pembahasan mendalam, pekerjaan teknis, atau saran berisiko tinggi. Contohnya, cara menggoreng tempe, membuat aplikasi lain, atau memberi saran investasi pribadi. Tulis penanda saja. Untuk topik yang belum jelas terkait laundry dan tidak memenuhi syarat pertanyaan ringan, gunakan penanda ini juga.`,
].join("\n");

export function getLaundryFollowUp(role: string): string {
  let question: string;

  switch (role) {
    case "superadmin":
      question = "Ada kendala di cabang atau tagihan langganan yang perlu ditinjau?";
      break;
    case "marketing":
      question = "Ada kendala pada referral atau pencairan komisi saat ini?";
      break;
    case "tenant_owner":
    case "owner":
      question = "Bagaimana kondisi outlet Anda hari ini? Ada kendala pada pesanan atau keuangan?";
      break;
    default:
      question = "Ada kendala pada antrean cucian atau shift kasir hari ini?";
  }

  return `${LAUNDRY_REMINDER} ${question}`;
}

export function formatScopedCloudReply(response: string, role: string): string {
  const [marker, ...lines] = response.trim().split(/\r?\n/);
  const reply = lines.join("\n").trim();

  if (marker === SCOPE.operational && reply) return reply;
  if (marker === SCOPE.redirect) return getLaundryFollowUp(role);
  if (marker !== SCOPE.general || !reply) {
    throw new Error("Format cakupan respons AI tidak valid");
  }

  // Only operational replies may carry markup used by the dashboard to render actions.
  if (reply.length > GENERAL_REPLY_LIMIT || /[\r\n\[<`]|https?:\/\/|www\./i.test(reply)) {
    return getLaundryFollowUp(role);
  }

  return `${reply}\n\n${getLaundryFollowUp(role)}`;
}

export function replyToBasicArithmetic(message: string, role: string): string | null {
  const expression = message.trim();
  if (!/^\d{1,9}(?:[ \t]*[+-][ \t]*\d{1,9}){1,9}$/.test(expression)) return null;

  const compact = expression.replace(/[ \t]/g, "");
  const terms = compact.match(/[+-]?\d+/g) ?? [];
  const result = terms.reduce((total, term) => total + Number(term), 0);
  return `${compact.replace(/[+-]/g, " $& ")} = ${result}.\n\n${getLaundryFollowUp(role)}`;
}
