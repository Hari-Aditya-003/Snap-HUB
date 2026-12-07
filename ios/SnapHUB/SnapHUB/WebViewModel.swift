import Foundation
import Observation
import UIKit
@preconcurrency import WebKit

@MainActor
@Observable
final class WebViewModel: NSObject {
    let webView: WKWebView
    private(set) var isLoading = false
    private(set) var progress = 0.0
    private(set) var currentURL: URL?
    private(set) var canGoBack = false
    private(set) var connectionMessage: String?
    var selectedSection: HostSection = .home
    private var activeNavigation: WKNavigation?
    private var requestedURL: URL?
    private var retryURL: URL?

    override init() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init()

        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.keyboardDismissMode = .interactive
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.customUserAgent = "SnapHUB-iOS/1.0"

        navigate(to: .home)
    }

    func navigate(to section: HostSection) {
        selectedSection = section
        guard let siteURL = AppConfig.siteURL,
              let url = URL(string: section.path, relativeTo: siteURL)?.absoluteURL else {
            connectionMessage = "Set the SNAPHUB_SERVER_URL build setting to your deployed HTTPS server address, then rebuild the app."
            return
        }
        load(url)
    }

    func reload() {
        if let retryURL {
            load(retryURL)
        } else if webView.url == nil {
            navigate(to: selectedSection)
        } else {
            requestedURL = webView.url
            track(webView.reload())
        }
    }

    func goBack() {
        guard webView.canGoBack else { return }
        requestedURL = webView.backForwardList.backItem?.url
        track(webView.goBack())
    }

    private func load(_ url: URL) {
        requestedURL = url
        track(webView.load(URLRequest(url: url, cachePolicy: .reloadRevalidatingCacheData, timeoutInterval: 30)))
    }

    private func track(_ navigation: WKNavigation?) {
        guard let navigation else { return }
        activeNavigation = navigation
        retryURL = nil
        connectionMessage = nil
        isLoading = true
        progress = 0.3
    }

    private func didFail(_ navigation: WKNavigation?, error: Error) {
        guard let navigation, navigation === activeNavigation else { return }
        activeNavigation = nil
        isLoading = false
        progress = 0

        let failure = error as NSError
        guard failure.domain != NSURLErrorDomain || failure.code != NSURLErrorCancelled else { return }

        retryURL = failure.userInfo[NSURLErrorFailingURLErrorKey] as? URL ?? requestedURL ?? webView.url
        connectionMessage = "Snap HUB could not load this page. Check Wi-Fi or mobile data and try again."
    }
}

extension WebViewModel: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation?) {
        track(navigation)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation?) {
        guard let navigation, navigation === activeNavigation else { return }
        requestedURL = webView.url ?? requestedURL
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation?) {
        guard let navigation, navigation === activeNavigation else { return }
        activeNavigation = nil
        isLoading = false
        progress = 1
        currentURL = webView.url
        requestedURL = nil
        canGoBack = webView.canGoBack
    }

    func webView(
        _ webView: WKWebView,
        didFailProvisionalNavigation navigation: WKNavigation?,
        withError error: Error
    ) {
        didFail(navigation, error: error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation?, withError error: Error) {
        didFail(navigation, error: error)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else {
            return .cancel
        }

        guard let siteURL = AppConfig.siteURL else { return .cancel }
        if let host = url.host, host != siteURL.host {
            await UIApplication.shared.open(url)
            return .cancel
        }
        return .allow
    }
}
