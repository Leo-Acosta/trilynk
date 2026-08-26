package com.trilynk.core.network

import org.junit.Assert.assertThrows
import org.junit.Test

class EdgeGatewayContractsTest {
    @Test
    fun rejectsPlainHttpExceptLocalhost() {
        assertThrows(IllegalArgumentException::class.java) {
            EdgeGatewayConfig(baseUrl = "http://<REDACTED_PRIVATE_IP>:8787")
        }
    }

    @Test
    fun allowsHttpsAndLocalhostDevelopment() {
        EdgeGatewayConfig(baseUrl = "https://core.trilynk.local")
        EdgeGatewayConfig(baseUrl = "http://<REDACTED_PRIVATE_IP>.1:8787")
    }
}
