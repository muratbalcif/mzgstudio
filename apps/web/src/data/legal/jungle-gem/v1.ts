import { emailSource, privacySource, terms, text, v1, type ProductLegal } from "../types";

const source = privacySource("https://yonababy.com/jungle-gem/privacy-policy");

export default {
  privacy: v1({
    sourceUpdated: "2026-11", sources: [source],
    body: [
      text("The policy says core gameplay does not require an account. Scores, progress, daily puzzles and settings may be stored locally. Optional puzzle reminders depend on notification permissions and can be disabled in device settings.", "Politika temel oyun için hesap gerekmediğini belirtiyor. Puan, ilerleme, günlük bulmacalar ve ayarlar cihazda saklanabilir. İsteğe bağlı bulmaca hatırlatmaları bildirim iznine bağlıdır ve cihaz ayarlarından kapatılabilir."),
      text("Google AdMob may process device identifiers and ad interactions for delivery and measurement. The policy mentions performance data depending on services used.", "Google AdMob reklam sunumu ve ölçümü için cihaz tanımlayıcıları ile reklam etkileşimlerini işleyebilir. Politika, kullanılan hizmetlere bağlı olarak performans verilerinden söz ediyor."),
    ],
    review: text("The specific analytics SDK, complete permission list and production retention schedule were not verified.", "Analiz SDK’sı, tam izin listesi ve üretim saklama süreleri doğrulanmadı."),
  }),
  terms,
  support: v1({ sources: [emailSource()], body: [text("Use the published Google Play support address. Include the game and Android versions, and the puzzle or level where the issue occurred.", "Yayımlanan Google Play destek adresini kullanın. Oyun ve Android sürümünü, ayrıca sorunun görüldüğü bulmacayı veya bölümü belirtin.")] }),
  "account-deletion": v1({
    sources: [source, emailSource()],
    body: [text("Core gameplay does not require an account according to the policy. To remove local game progress, clear the app’s data in Android Settings or uninstall the app. The policy says this does not erase data already collected by third-party providers. For a data request, email the published support address.", "Politikaya göre temel oyun için hesap gerekmez. Yerel oyun ilerlemesini kaldırmak için Android Ayarları’nda uygulama verilerini temizleyin veya uygulamayı kaldırın. Politika, bu işlemin üçüncü tarafların daha önce topladığı verileri silmediğini belirtiyor. Veri talebi için yayımlanan destek adresine yazın.")],
    review: text("Confirm whether optional features add any online profile or deletion steps.", "İsteğe bağlı özelliklerin çevrimiçi profil veya silme adımı ekleyip eklemediğini doğrulayın."),
  }),
} satisfies ProductLegal;
