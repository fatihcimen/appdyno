import SwiftUI

/// Controls named in Turkish, with every letter it has beyond ASCII (ı İ ş Ş ğ ü Ü ö Ö ç Ç), and a field that takes
/// letters as they are typed: what reads a screen by its picture, or types by key position, is checked against them.
struct TurkishScreen: View {
    static let controls: [(id: String, title: String)] = [
        ("tr_login", "Giriş yap"), ("tr_password", "Şifremi unuttum"), ("tr_join", "Üye ol"),
        ("tr_payment", "Ödeme yöntemi"), ("tr_exit", "Çıkış"), ("tr_cancel", "İptal"), ("tr_change", "Değiştir"),
        ("tr_send", "Gönder"), ("tr_delete", "Kaydı sil"), ("tr_network", "Ağ ayarları")
    ]
    @State private var pressed = ""
    @State private var typed = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Self.controls, id: \.id) { control in
                Button(control.title) { pressed = control.title }.accessibilityIdentifier(control.id)
            }
            // no correction or capital: what arrives is what the keys made
            TextField("Yazı", text: $typed)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("tr_input")
            Text("Basılan: \(pressed)").accessibilityIdentifier("tr_pressed")
            Text("Yazılan: \(typed)").accessibilityIdentifier("tr_typed")
            Spacer()
        }
        .padding()
    }
}
