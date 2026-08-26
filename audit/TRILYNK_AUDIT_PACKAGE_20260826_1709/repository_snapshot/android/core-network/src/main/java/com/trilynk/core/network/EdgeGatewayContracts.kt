package com.trilynk.core.network

import java.time.Instant

data class EdgeGatewayConfig(
    val baseUrl: String,
    val connectTimeoutMs: Long = 2_000,
    val maxAttempts: Int = 3,
) {
    init {
        require(baseUrl.startsWith("https://") || baseUrl.startsWith("http://<REDACTED_PRIVATE_IP>.1")) {
            "edge gateway must use HTTPS or localhost development HTTP"
        }
        require(maxAttempts in 1..5) { "maxAttempts out of range" }
    }
}

data class EdgeGatewayReceipt(
    val receiptId: String,
    val eventId: String,
    val outboxId: String,
    val transportId: String,
    val accepted: Boolean,
    val duplicate: Boolean,
    val receivedAt: Instant,
    val attempts: Int,
)

interface EdgeGatewayTransport {
    val config: EdgeGatewayConfig
    fun sendCot(envelope: MessageEnvelope): EdgeGatewayReceipt
}
