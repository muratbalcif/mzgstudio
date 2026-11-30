import { emailSource, supportSource, terms, text, v1, type ProductLegal } from "../types";

const source = supportSource("https://rotawide.com/en/privacy-policy", "RotaWide privacy policy", "RotaWide gizlilik ilkesi");
const sourceTR = supportSource("https://rotawide.com/tr/gizlilik-ilkesi", "Privacy policy in Turkish", "Türkçe gizlilik ilkesi");
const contact = emailSource("mailto:support@rotawide.com");
const form = supportSource("https://rotawide.com/tr/iletisim", "RotaWide contact form", "RotaWide iletişim formu");

export default {
  privacy: v1({
    sourceUpdated: "2026-09-14", sources: [source, sourceTR],
    body: [
      text("The RotaWide policy describes email and name for accounts, authentication cookies, routes, trips, favorites, studio profiles and support requests. It says location is processed when shared and lists hosting, email and storage providers as service providers.", "RotaWide ilkesi hesap e-postası ve adı, oturum çerezleri, rotalar, geziler, favoriler, stüdyo profilleri ve destek taleplerini açıklıyor. Konumun paylaşıldığında işlendiğini; barındırma, e-posta ve depolama sağlayıcılarının kullanıldığını belirtiyor."),
      text("The studio panel can connect to Meta’s Instagram Graph API using OAuth. RotaWide says it can receive the Instagram account identifier, username, and public media references. Studio users can disconnect the integration in the panel.", "Stüdyo paneli, OAuth üzerinden Meta’nın Instagram Graph API hizmetine bağlanabilir. RotaWide Instagram hesap kimliği, kullanıcı adı ve herkese açık medya referanslarını alabileceğini belirtiyor. Stüdyo kullanıcıları panelden bağlantıyı kesebilir."),
    ],
    review: text("The Google Play listing reports ads. The published website policy does not verify the Android ad or analytics SDKs, permissions, or retention schedule. Confirm these against the current app release.", "Google Play kaydı reklam bildiriyor. Yayımlanan site politikası Android reklam ve analiz SDK’larını, izinleri veya saklama sürelerini doğrulamıyor. Bunları güncel uygulama sürümüyle karşılaştırın."),
  }),
  terms,
  support: v1({
    sources: [form, contact], body: [text("Use the published RotaWide contact form or support address. Include whether the issue occurred in the Android app or website, your version if available, and the steps to reproduce it.", "Yayımlanmış RotaWide iletişim formunu veya destek adresini kullanın. Sorunun Android uygulamasında mı web sitesinde mi yaşandığını, varsa sürümü ve tekrarlama adımlarını belirtin.")],
  }),
  "account-deletion": v1({
    sources: [source, sourceTR, form, contact],
    body: [text("The privacy policy directs deletion requests to the contact form or support email. Ask for deletion of your RotaWide account and associated data, identify the account using its registered email, and ask which records will be retained and why. Do not send your password.", "Gizlilik ilkesi silme taleplerini iletişim formuna veya destek e-postasına yönlendiriyor. RotaWide hesabınızın ve ilişkili verilerinizin silinmesini isteyin, hesabı kayıtlı e-posta ile belirtin ve hangi kayıtların neden saklanacağını sorun. Parolanızı göndermeyin.")],
    review: text("An in-app deletion path, fulfillment timeline and specific retention exceptions have not been verified.", "Uygulama içi silme yolu, talebin tamamlanma süresi ve saklama istisnaları doğrulanmadı."),
  }),
} satisfies ProductLegal;
