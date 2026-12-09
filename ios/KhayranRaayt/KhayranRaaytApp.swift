import SwiftUI
import WebKit

@main
struct KhayranRaaytApp: App {
    var body: some Scene {
        WindowGroup {
            AppScreen()
                .environment(\.layoutDirection, .rightToLeft)
        }
    }
}

private struct AppScreen: View {
    @State private var loading = true
    @State private var failed = false
    @State private var attempt = 0

    private var endpoint: URL? {
        guard let host = Bundle.main.object(forInfoDictionaryKey: "KhayranBackendHost") as? String,
              !host.isEmpty, host.contains("."), !host.contains("/"), !host.contains(":") else {
            return nil
        }
        var components = URLComponents()
        components.scheme = "https"
        components.host = host
        return components.url
    }

    var body: some View {
        ZStack {
            Color(red: 0.42, green: 0.24, blue: 1).ignoresSafeArea()
            if let endpoint {
                AppWebView(endpoint: endpoint, loading: $loading, failed: $failed)
                    .id(attempt)
                    .ignoresSafeArea(edges: .bottom)
                if failed {
                    VStack(spacing: 16) {
                        Text("تعذّر فتح التطبيق")
                            .font(.headline)
                        Button("حاول مرة ثانية") {
                            failed = false
                            loading = true
                            attempt += 1
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    .padding(24)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24))
                } else if loading {
                    ProgressView("جاري تحميل خيراً رأيت")
                        .padding(20)
                        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24))
                }
            } else {
                Text("عنوان خادم الاختبار غير مضبوط")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .padding(24)
            }
        }
    }
}

private struct AppWebView: UIViewRepresentable {
    let endpoint: URL
    @Binding var loading: Bool
    @Binding var failed: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator(endpoint: endpoint, loading: $loading, failed: $failed)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.load(URLRequest(url: endpoint))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        private let endpoint: URL
        @Binding private var loading: Bool
        @Binding private var failed: Bool

        init(endpoint: URL, loading: Binding<Bool>, failed: Binding<Bool>) {
            self.endpoint = endpoint
            _loading = loading
            _failed = failed
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url,
                  url.scheme == "https", url.host == endpoint.host,
                  url.port == nil || url.port == 443 else {
                decisionHandler(.cancel)
                return
            }
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                webView.load(action.request)
            } else {
                decisionHandler(.allow)
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            loading = false
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                     withError error: Error) {
            showFailure(error)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            showFailure(error)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            loading = false
            failed = true
        }

        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            let isAppOrigin = origin.protocol == "https" && origin.host == endpoint.host
                && (origin.port == 0 || origin.port == 443)
            decisionHandler(isAppOrigin && frame.isMainFrame && type == .microphone ? .prompt : .deny)
        }

        private func showFailure(_ error: Error) {
            if (error as NSError).code == NSURLErrorCancelled { return }
            loading = false
            failed = true
        }
    }
}
