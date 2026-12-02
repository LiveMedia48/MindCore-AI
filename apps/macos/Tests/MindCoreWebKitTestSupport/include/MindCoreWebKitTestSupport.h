#ifndef MINDCORE_WEBKIT_TEST_SUPPORT_H
#define MINDCORE_WEBKIT_TEST_SUPPORT_H

#import <WebKit/WebKit.h>

BOOL MindCoreWebKitTestSupportDidSuppressScreenTime(WKWebView * _Nonnull webView);

// Install only while the serialized permission boundary test owns the fixture.
BOOL MindCoreInstallSpeechAuthorizationFixture(void);
int MindCoreSpeechAuthorizationRequestCount(void);
void MindCoreRestoreSpeechAuthorizationFixture(void);

#endif
