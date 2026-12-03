import SwiftUI
import SafariServices
import Security

func storageKey() throws -> Data {
    let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "local.mile.SafariBilingual", kSecAttrAccount as String: "storage-key"]
    var result: CFTypeRef?
    let status = SecItemCopyMatching(query.merging([kSecReturnData as String: true]) { _, b in b } as CFDictionary, &result)
    if status == errSecSuccess, let data = result as? Data { return data }
    guard status == errSecItemNotFound else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(status)) }
    var bytes = [UInt8](repeating: 0, count: 32)
    let random = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
    guard random == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(random)) }
    let data = Data(bytes)
    let inserted = SecItemAdd(query.merging([kSecValueData as String: data,
        kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { _, b in b } as CFDictionary, nil)
    guard inserted == errSecSuccess else { throw NSError(domain: NSOSStatusErrorDomain, code: Int(inserted)) }
    return data
}

final class Service: ObservableObject {
    @Published var status = "正在连接翻译服务…"
    private let input = Pipe()
    private let output = Pipe()
    private let task = Process()
    func start() {
        guard task.executableURL == nil else { return }
        let node = ["/usr/local/bin/node", "/opt/homebrew/bin/node"].first(where: FileManager.default.isExecutableFile(atPath:))
        guard let node else { status = "请先安装 Node.js 24。"; return }
        task.executableURL = URL(fileURLWithPath: node)
        task.arguments = [Bundle.main.url(forResource: "bridge", withExtension: "cjs")!.path]
        var env = ProcessInfo.processInfo.environment
        if let settings = CFNetworkCopySystemProxySettings()?.takeRetainedValue() as? [String: Any] {
            for type in ["HTTP", "HTTPS"] {
                if settings[type+"Enable"] as? Int == 1, let host = settings[type+"Proxy"], let port = settings[type+"Port"] {
                    env[type+"_PROXY"] = "http://\(host):\(port)"
                }
            }
        }
        env["NODE_USE_ENV_PROXY"] = "1"
        task.environment = env
        task.standardInput = input
        task.standardOutput = output
        output.fileHandleForReading.readabilityHandler = { handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil; return }
            if let message = String(data: data, encoding: .utf8)?.split(separator: "\n").last {
                DispatchQueue.main.async { self.status = String(message) }
            }
        }
        task.terminationHandler = { _ in DispatchQueue.main.async { self.status = "服务已停止。请关闭其他版本后重开双语阅读。" } }
        do {
            let key = try storageKey()
            try task.run()
            send(key.base64EncodedString())
        } catch { status = error.localizedDescription }
    }
    func send(_ value: String) {
        guard task.isRunning else { return }
        try? input.fileHandleForWriting.write(contentsOf: Data((value+"\n").utf8))
    }
}

@main struct BilingualApp: App {
    @StateObject private var service = Service()
    @State private var apiKey = ""
    @State private var keyProvider = "openai"
    var body: some Scene {
        WindowGroup("双语阅读") {
            VStack(alignment: .leading, spacing: 14) {
                Text(service.status)
                HStack {
                    Button("使用 ChatGPT 登录") { service.send("login") }
                    Button("断开连接") { service.send("logout") }
                }
                HStack {
                    Picker("密钥", selection: $keyProvider) {
                        Text("OpenAI").tag("openai")
                        Text("DeepSeek").tag("deepseek")
                    }.onChange(of: keyProvider) { _ in apiKey = "" }
                    SecureField("API Key", text: $apiKey)
                    Button("保存密钥") {
                        service.send(keyProvider + "-key " + apiKey.trimmingCharacters(in: .whitespacesAndNewlines))
                        apiKey = ""
                    }.disabled(apiKey.isEmpty || apiKey.contains(where: { $0.isNewline }))
                }
                Text("保持本应用运行。在允许访问的网站点击右下角的「翻译」，或先选中文字。在网页「供应商与模型」中选供应商。OpenAI API 使用密钥所属组织的额度；赠送额度用完后可能继续使用付费余额。")
                Button("打开 Safari 扩展设置") {
                    SFSafariApplication.showPreferencesForExtension(withIdentifier: "local.mile.SafariBilingual.Translator")
                }
                Link("管理 ChatGPT 使用额度", destination: URL(string: "https://chatgpt.com/settings/usage")!)
            }.padding(24).frame(width: 400).onAppear { service.start() }
        }
    }
}
