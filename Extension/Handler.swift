import CryptoKit
import SafariServices
import Security

final class Handler: NSObject, NSExtensionRequestHandling {
    func beginRequest(with context: NSExtensionContext) {
        let item = context.inputItems.first as? NSExtensionItem
        var scope = "default"
        if #available(macOS 14.0, *), let profile = item?.userInfo?[SFExtensionProfileKey] as? UUID {
            scope = profile.uuidString
        }
        let reply = NSExtensionItem()
        do {
            guard let message = item?.userInfo?[SFExtensionMessageKey] as? [String:String],
                  let provider = message["provider"], ["openai","deepseek"].contains(provider) else {
                throw NSError(domain: NSOSStatusErrorDomain, code: Int(errSecParam))
            }
            let query: [String:Any] = [kSecClass as String:kSecClassGenericPassword,
                kSecAttrService as String:"local.mile.SafariBilingual.Translator.api."+scope,
                kSecAttrAccount as String:provider]
            var response: [String:Any] = [:]
            switch message["action"] {
            case "get", "has":
                var value: CFTypeRef?
                let get = message["action"] == "get"
                let lookup = query.merging([kSecReturnData as String:get]) { _, new in new }
                let status = SecItemCopyMatching(lookup as CFDictionary, &value)
                if status != errSecItemNotFound { try check(status) }
                response["saved"] = status == errSecSuccess
                if let data = value as? Data { response["value"] = String(decoding:data, as:UTF8.self) }
            case "remove":
                let status = SecItemDelete(query as CFDictionary)
                if status != errSecItemNotFound { try check(status) }
            case "save", "import":
                let data: Data
                if message["action"] == "import" {
                    guard let encoded = message["value"], let box = Data(base64Encoded:encoded),
                          (29...16384).contains(box.count) else { throw CocoaError(.fileReadCorruptFile) }
                    var master: CFTypeRef?
                    let legacy: [String:Any] = [kSecClass as String:kSecClassGenericPassword,
                        kSecAttrService as String:"local.mile.SafariBilingual", kSecAttrAccount as String:"storage-key",
                        kSecReturnData as String:true]
                    try check(SecItemCopyMatching(legacy as CFDictionary,&master))
                    guard let key = master as? Data else { throw CocoaError(.fileReadCorruptFile) }
                    let sealed = try AES.GCM.SealedBox(nonce:AES.GCM.Nonce(data:box.prefix(12)),
                        ciphertext:box.dropFirst(28), tag:box[12..<28])
                    data = try AES.GCM.open(sealed,using:SymmetricKey(data:key))
                } else { data = Data((message["value"] ?? "").utf8) }
                guard !data.isEmpty, data.count <= 16384 else { throw CocoaError(.fileReadCorruptFile) }
                let update = [kSecValueData as String:data]
                let status = SecItemUpdate(query as CFDictionary,update as CFDictionary)
                if status == errSecItemNotFound {
                    try check(SecItemAdd(query.merging(update){ _, new in new } as CFDictionary,nil))
                } else { try check(status) }
            default: throw CocoaError(.featureUnsupported)
            }
            reply.userInfo = [SFExtensionMessageKey:response]
        } catch { reply.userInfo = [SFExtensionMessageKey:["error":error.localizedDescription]] }
        context.completeRequest(returningItems:[reply])
    }

    private func check(_ status: OSStatus) throws {
        if status != errSecSuccess { throw NSError(domain:NSOSStatusErrorDomain,code:Int(status)) }
    }
}
