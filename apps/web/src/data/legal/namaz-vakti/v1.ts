import { emailSource, privacySource, supportSource, terms, text, v1, type ProductLegal } from "../types";

const source = privacySource("https://yonababy.com/namaz-vakti/gizlilik-politikasi");
const apple = supportSource("https://apps.apple.com/tr/app/namaz-vakti-ezan-ve-kuran/id6827946788", "iOS App Privacy disclosure", "iOS uygulama gizliliği beyanı");

export default {
  privacy: v1({
    sourceUpdated: "2026-10-21", sources: [source, apple],
    body: [
      text("The Android privacy page describes on-device location processing for prayer times, Qibla and nearby mosques, and local settings, counters, and Quran listening history. It says Quran requests can expose technical connection details such as IP address. Notifications and exact alarms may use Android permissions. The Qibla compass uses device sensors.", "Android gizlilik sayfası namaz vakitleri, kıble ve yakındaki camiler için konumun cihazda işlendiğini; ayarların, sayaçların ve Kur’an dinleme geçmişinin cihazda tutulduğunu belirtiyor. Kur’an isteklerinde IP adresi gibi bağlantı bilgileri işlenebilir. Bildirimler ve kesin alarmlar Android izinlerini kullanabilir. Kıble pusulası cihaz sensörlerini kullanır."),
      text("The Android policy lists Google AdMob and analytics services, with device or ad identifiers and technical events depending on configuration. The iOS App Store disclosure separately reports no developer data collection. Consult the platform-specific source for the version you use.", "Android politikası Google AdMob ve analiz hizmetlerini, yapılandırmaya göre cihaz veya reklam tanımlayıcılarını ve teknik olayları listeliyor. iOS App Store beyanı ayrıca geliştiricinin veri toplamadığını bildiriyor. Kullandığınız sürümün platform kaynağına bakın."),
    ],
    review: text("Verify the Android analytics SDK and release settings. Confirm iOS permissions and SDK configuration separately before reconciling the disclosures.", "Android analiz SDK’sını ve üretim ayarlarını doğrulayın. Beyanları karşılaştırmadan önce iOS izinlerini ve SDK yapılandırmasını ayrıca doğrulayın."),
  }),
  terms,
  support: v1({ sources: [emailSource()], body: [text("Email the published product support address. Include Android or iOS, the app version, and the affected feature. Omit precise location and other private details.", "Yayımlanan ürün destek adresine e-posta gönderin. Android veya iOS’u, uygulama sürümünü ve etkilenen özelliği belirtin. Kesin konum ve diğer özel bilgileri paylaşmayın.")] }),
  "account-deletion": v1({
    sources: [source, emailSource()],
    body: [text("The Android policy points to clearing the app’s data from Android Settings for local preferences and history. This clears local content and does not erase third-party or server records. Email published support for a data deletion inquiry.", "Android politikası yerel tercihler ve geçmiş için Android Ayarları’ndan uygulama verilerini temizlemeyi tarif ediyor. Bu işlem yerel içeriği siler; üçüncü taraf veya sunucu kayıtlarını silmez. Veri silme talebi için yayımlanan destek adresine yazın.")],
    review: text("No product account creation or account-deletion flow was verified. Confirm applicability on both platforms.", "Ürün hesabı oluşturma veya hesap silme akışı doğrulanmadı. Her iki platformda uygulanabilirliği doğrulayın."),
  }),
} satisfies ProductLegal;
