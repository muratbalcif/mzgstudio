import { emailSource, privacySource, terms, text, v1, type ProductLegal } from "../types";

const source = privacySource("https://modern2048-leaderboard.muratbalci269.workers.dev/privacy");

export default {
  privacy: v1({
    sourceUpdated: "2026-10-15", sources: [source],
    body: [
      text("The policy describes local game progress and leaderboard data including a player identifier, nickname, score, rank and move records for score verification. Other players may see the nickname and score. Cloudflare hosts the leaderboard infrastructure.", "Politika yerel oyun ilerlemesini ve oyuncu kimliği, takma ad, puan, sıra, skor doğrulaması için hamle kayıtları gibi sıralama verilerini açıklıyor. Diğer oyuncular takma adı ve puanı görebilir. Sıralama altyapısında Cloudflare kullanılır."),
      text("Where enabled, optional rewarded ads may use Google AdMob. The policy describes device identifiers, IP addresses and ad interactions for delivery, measurement and abuse prevention.", "Etkin olduğu sürümlerde isteğe bağlı ödüllü reklamlar Google AdMob kullanabilir. Politika reklam sunumu, ölçüm ve kötüye kullanımı önleme için cihaz tanımlayıcılarını, IP adresini ve reklam etkileşimlerini açıklıyor."),
    ],
    review: text("Verify the analytics SDK, device permissions, and leaderboard retention and deletion mechanics for the current release.", "Güncel sürümde analiz SDK’sını, cihaz izinlerini ve sıralama saklama ve silme süreçlerini doğrulayın."),
  }),
  terms,
  support: v1({ sources: [emailSource()], body: [text("Email the address in the privacy policy. Include the game and Android versions and, for leaderboard issues, your public nickname if relevant.", "Gizlilik politikasındaki adrese e-posta gönderin. Oyun ve Android sürümlerini, sıralama sorunlarında ilgiliyse herkese açık takma adınızı belirtin.")] }),
  "account-deletion": v1({
    sources: [source, emailSource()],
    body: [text("The privacy policy directs data deletion requests to its contact email. Ask for deletion of your leaderboard data and identify the public nickname and score if relevant. Ask support what additional information is needed to verify the request.", "Gizlilik politikası veri silme taleplerini iletişim e-postasına yönlendiriyor. Sıralama verilerinizin silinmesini isteyin ve ilgiliyse herkese açık takma adınızı ve puanınızı belirtin. Talebi doğrulamak için başka hangi bilgilerin gerektiğini desteğe sorun.")],
    review: text("A separate account-deletion feature and a deletion timeline were not verified.", "Ayrı bir hesap silme özelliği veya silme süresi doğrulanmadı."),
  }),
} satisfies ProductLegal;
