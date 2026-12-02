package `in`.co.tabled.app

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Receives new-order push messages from the Tabled backend and shows a native
 * notification. The payload carries a `path` so tapping opens the right screen.
 */
class TabledFirebaseService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val title = data["title"] ?: message.notification?.title ?: "New order"
        val body = data["body"] ?: message.notification?.body ?: "A new order just came in."
        val path = data["path"] ?: "/dashboard/orders"
        TabledNotifications.show(this, title, body, path)
    }

    override fun onNewToken(token: String) {
        // The WebView re-registers the current token whenever a dashboard loads.
    }
}
