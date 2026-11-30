import { emailSource, privacySource, terms, text, v1, type ProductLegal } from "../types";

const source = privacySource("https://yonababy.com/gizlilik-politikasi");

export default {
  privacy: v1({
    sourceUpdated: "2026-10-09", sources: [source],
    body: [
      text("The product’s draft describes email accounts and guest sessions, pregnancy dates and optional baby names, journal entries, forum activity, optional partner sharing, notification tokens and preferences. It identifies the YonaBaby API and a PostgreSQL database hosted through Cloudflare.", "Ürünün taslağı e-posta hesaplarını ve misafir oturumlarını, gebelik tarihlerini ve isteğe bağlı bebek adlarını, günlük kayıtlarını, forum etkinliğini, isteğe bağlı eş paylaşımını, bildirim belirteçlerini ve tercihlerini açıklıyor. YonaBaby API’si ve Cloudflare üzerinde barındırılan PostgreSQL veritabanı belirtiliyor."),
      text("The draft lists Firebase Authentication for sign-in, Firebase Cloud Messaging for notifications with device permission, and optional Firebase Analytics with GA4 reporting. It describes Google AdMob ads and Google UMP privacy choices. It says the app does not collect contacts, location, or health-device data in the described release.", "Taslak, giriş için Firebase Authentication, cihaz iznine bağlı bildirimler için Firebase Cloud Messaging ve GA4 raporlamalı isteğe bağlı Firebase Analytics hizmetlerini belirtiyor. Google AdMob reklamlarını ve Google UMP gizlilik tercihlerini açıklıyor. Açıklanan sürümde rehber, konum veya sağlık cihazı verisi toplanmadığı belirtiliyor."),
    ],
    review: text("The source is explicitly a draft and identifies unresolved legal bases and pregnancy data handling. Confirm the effective date, release configuration, and retention before treating it as an operative policy.", "Kaynak açıkça taslaktır; hukuki dayanaklar ve gebelik verilerinin işlenmesi konusunda eksikler belirtiliyor. Metni yürürlükteki politika olarak kullanmadan önce yürürlük tarihini, üretim yapılandırmasını ve saklama sürelerini doğrulayın."),
  }),
  terms,
  support: v1({
    sources: [emailSource()],
    body: [text("Use the support address shown on Google Play. Include your app version, Android version, and a description of the issue. Keep passwords and pregnancy or journal entries out of your message.", "Google Play’deki destek adresini kullanın. Uygulama sürümünü, Android sürümünü ve sorunun açıklamasını belirtin. Parolanızı, gebelik veya günlük kayıtlarınızı iletinize eklemeyin.")],
  }),
  "account-deletion": v1({
    sources: [source, emailSource()],
    body: [
      text("Use the in-app account deletion action to submit a request. If you cannot access the app, contact the published support address from your account email if available and ask for help with account and associated data deletion.", "Talep oluşturmak için uygulamadaki hesap silme işlemini kullanın. Uygulamaya erişemiyorsanız, mümkünse hesabınıza bağlı e-posta adresinden yayımlanan destek adresine yazarak hesabınızın ve ilişkili verilerinizin silinmesi konusunda yardım isteyin."),
      text("The draft says the action opens a request and completion changes the forum display name to a former-member label. It states that this operation leaves the Firebase identity, email, pregnancy records, journal, and other associated data in place. Ask support which records they can erase and which will remain.", "Taslağa göre işlem bir talep açar ve tamamlandığında forumdaki görünen ad eski üye etiketiyle değiştirilir. Firebase kimliği, e-posta, gebelik kayıtları, günlük ve diğer ilişkili verilerin bu işlemle silinmediği belirtiliyor. Hangi kayıtların silinebileceğini ve hangilerinin saklanacağını desteğe sorun."),
    ],
    review: text("Confirm the current in-app menu steps and a complete end-to-end deletion process, including Firebase and retention exceptions.", "Güncel uygulama menüsü adımlarını ve Firebase ile saklama istisnalarını kapsayan uçtan uca silme sürecini doğrulayın."),
  }),
} satisfies ProductLegal;
